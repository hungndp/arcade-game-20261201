// Game: the state machine and the rules. One job: what happens when things
// meet — collisions, scoring, combos, power-ups, death, waves, runs.
import {
  FIELD, PLAYER, COMBO, CORE_CHARGE, WAVES, ENEMIES, BOSSES, POWERUPS, DROP_CHANCE,
  SHIPS, bossForWave,
} from './config.js';
import {
  makePlayer, makeBullet, makeParticle, burst, makePickup, makeCore,
  makeText, clampToField, stepList, dist2,
} from './entities.js';
import { stepEnemy, stepBoss, spawnEnemy } from './enemies.js';
import { WaveDirector } from './waves.js';
import { weighted, makeRng } from './random.js';
import {
  loadSave, storeSave, shipById, buyUpgrade, buyShip, recordRun,
} from './meta.js';

export class Game {
  constructor(input, audio, renderer) {
    this.input = input;
    this.audio = audio;
    this.renderer = renderer;
    this.defs = ENEMIES;
    this.save = loadSave();
    this.screen = 'title';
    this.menuShip = 0;
    this.menuMode = 'title'; // title | upgrades
    this.time = 0;
    this.resetRunState();
    this.director = new WaveDirector(this);
    this.banner = null;
    this.deathReason = '';
    this.runChanges = null;
    this.runStartTime = 0;
    this.rng = makeRng(20261201);
  }

  resetRunState() {
    this.score = 0;
    this.wave = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.kills = 0;
    this.coresBanked = 0;
    this.boss = null;
    this.player = makePlayer(shipById(this.save.ship), this.save.upgrades, FIELD.width / 2, FIELD.height - 140);
    this.enemies = [];
    this.bullets = [];
    this.ebullets = [];
    this.mines = [];
    this.particles = [];
    this.pickups = [];
    this.cores = [];
    this.texts = [];
    this.runStats = {
      shots: 0, hits: 0, nearMiss: 0, maxCombo: 1,
      coresCollected: 0, bombsUsed: 0, powerups: 0,
    };
    this.runFeats = new Set();
    this.hitThisWave = false;
    this.waveKills = 0;
  }

  // ---- run lifecycle ----
  startRun() {
    this.resetRunState();
    this.screen = 'play';
    this.runStartTime = this.time;
    this.audio.ensure();
    this.audio.startMusic();
    this.director.startWave(1);
    this.onWaveStart(1);
  }

  quitToTitle() {
    this.screen = 'title';
    this.menuMode = 'title';
    this.audio.stopMusic();
    this.save = loadSave();
  }

  onWaveStart(wave) {
    this.wave = wave;
    this.waveKills = 0;
    this.hitThisWave = false;
    const bossKey = bossForWave(wave);
    this.banner = {
      text: bossKey ? `WAVE ${wave} — ${BOSSES[bossKey].name}` : `WAVE ${wave}`,
      sub: bossKey ? 'Boss wave — break the hulk' : (wave === 1 ? 'Clear the field. Grab the cores. Do not die.' : ''),
      life: 2.0,
    };
  }

  onBossSpawn(boss) {
    this.texts.push(makeText(boss.x, boss.y - 90, boss.def.name, '#ff5340', 24));
  }

  onWaveClear() {
    const bonus = 250 * this.wave + (this.hitThisWave ? 0 : 500);
    this.score += bonus;
    this.texts.push(makeText(
      FIELD.width / 2, 260,
      this.hitThisWave ? `WAVE CLEAR  +${bonus}` : `WAVE CLEAR  +${bonus}  ·  UNTOUCHED +500`,
      '#7ef0c1', 22,
    ));
    if (!this.hitThisWave) this.runFeats.add('no-hit-wave');
    this.audio.waveClear();
    if (this.wave >= WAVES) return; // run-complete handled by the director
  }

  onRunComplete() {
    this.runFeats.add('survivor');
    this.endRun('All 12 waves cleared. The net is yours.');
  }

  endRun(reason) {
    this.deathReason = reason;
    this.screen = 'over';
    this.audio.stopMusic();
    this.audio.gameOver();
    const run = {
      score: this.score,
      wave: this.wave,
      kills: this.kills,
      coresBanked: this.coresBanked,
      feats: [...this.runFeats],
    };
    this.runChanges = recordRun(this.save, run);
    this.save = loadSave();
  }

  // ---- per-frame update ----
  update(dt) {
    this.time += dt;
    if (this.banner) {
      this.banner.life -= dt;
      if (this.banner.life <= 0) this.banner = null;
    }
    if (this.screen === 'title') {
      this.updateTitle(dt);
      return;
    }
    if (this.screen === 'over') {
      // Let the death explosion finish playing out behind the panel.
      this.updateParticles(dt);
      this.updateTexts(dt);
      return;
    }
    if (this.screen !== 'play') return;
    // Slow-mo power-up stretches the step for enemies only; the player keeps
    // full speed, which is the whole point of the pickup.
    const slow = this.time < this.player.slowUntil;
    const edt = slow ? dt * 0.45 : dt;
    this.updatePlayer(dt);
    this.director.update(dt);
    for (const e of this.enemies) {
      if (e.kind === 'boss') stepBoss(this, e, edt);
      else stepEnemy(this, e, edt);
    }
    this.updateBullets(dt, edt);
    this.updateMines(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateTexts(dt);
    this.updateCombo(dt);
    this.checkCollisions();
    // Sweep dead entities.
    this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.boss && this.boss.dead) this.boss = null;
    if (!this.player.alive && this.screen === 'play') {
      this.endRun(this.deathReason || 'Your ship was lost to the net.');
    }
  }

  updateTitle(dt) {
    const input = this.input;
    if (this.menuMode === 'upgrades') {
      if (input.wasPressed('KeyU') || input.wasPressed('Escape')) {
        this.menuMode = 'title';
      }
      for (let i = 0; i < 6; i += 1) {
        if (input.wasPressed(`Digit${i + 1}`)) {
          const track = ['rapid', 'damage', 'hull', 'magnet', 'dash', 'bombs'][i];
          if (buyUpgrade(this.save, track)) this.audio.powerup();
          this.save = loadSave();
        }
      }
      return;
    }
    if (input.wasPressed('ArrowLeft') || input.wasPressed('KeyA')) {
      this.menuShip = (this.menuShip + SHIPS.length - 1) % SHIPS.length;
    }
    if (input.wasPressed('ArrowRight') || input.wasPressed('KeyD')) {
      this.menuShip = (this.menuShip + 1) % SHIPS.length;
    }
    if (input.wasPressed('KeyU')) this.menuMode = 'upgrades';
    if (input.wasPressed('Enter') || input.wasPressed('Space') || input.mousePressed) {
      const ship = SHIPS[this.menuShip];
      if (!this.save.shipsOwned.includes(ship.id)) {
        if (buyShip(this.save, ship.id)) {
          this.audio.powerup();
          this.save = loadSave();
        } else {
          this.texts.push(makeText(FIELD.width / 2, 600, `Need ◆ ${ship.cost} cores — fly more runs`, '#ff5d73', 16));
          return;
        }
      }
      this.save.ship = ship.id;
      storeSave(this.save);
      this.startRun();
    }
  }

  updatePlayer(dt) {
    const p = this.player;
    const input = this.input;
    if (!p.alive) return;
    p.fireCd -= dt;
    p.dashCd -= dt;
    if (p.iFrames > 0) p.iFrames -= dt;
    // Aim at the mouse; keyboard-only players aim with movement (J/Z fires).
    const aimX = input.mouse.x;
    const aimY = input.mouse.y;
    p.angle = Math.atan2(aimY - p.y, aimX - p.x);
    // Dash: a short burst in the movement direction, with i-frames.
    if (input.wasPressed('Space') && p.dashCd <= 0) {
      const mv = input.moveVector();
      const dx = mv.x !== 0 || mv.y !== 0 ? mv.x : Math.cos(p.angle);
      const dy = mv.x !== 0 || mv.y !== 0 ? mv.y : Math.sin(p.angle);
      const len = Math.hypot(dx, dy) || 1;
      p.dashX = dx / len;
      p.dashY = dy / len;
      p.dashTime = PLAYER.dashTime;
      p.dashCd = p.dashCooldown;
      p.iFrames = Math.max(p.iFrames, PLAYER.dashIFrames);
      this.audio.dash();
    }
    if (p.dashTime > 0) {
      p.dashTime -= dt;
      p.vx = p.dashX * PLAYER.dashSpeed;
      p.vy = p.dashY * PLAYER.dashSpeed;
      burst(this.particles, p.x, p.y, '#4dd7ff', 2, 120);
    } else {
      const mv = input.moveVector();
      p.vx += mv.x * PLAYER.accel * dt;
      p.vy += mv.y * PLAYER.accel * dt;
      p.vx *= Math.pow(PLAYER.drag, dt * 60);
      p.vy *= Math.pow(PLAYER.drag, dt * 60);
      const speed = Math.hypot(p.vx, p.vy);
      const max = p.speed;
      if (speed > max) {
        p.vx = (p.vx / speed) * max;
        p.vy = (p.vy / speed) * max;
      }
      p.thrust = Math.min(1, speed / max);
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    clampToField(p, p.radius);
    // Bomb: Shift or right-click clears the screen's bullets and hurts all.
    if ((input.wasPressed('ShiftLeft') || input.wasPressed('ShiftRight') || input.wasPressed('KeyB')) && p.bombs > 0) {
      this.useBomb();
    }
    // Fire: hold mouse or J/Z. Spread and rapid are timed power-ups.
    const interval = this.time < p.rapidUntil ? p.fireInterval * 0.55 : p.fireInterval;
    if (input.firing() && p.fireCd <= 0) {
      p.fireCd = interval;
      this.fireBullets();
    }
  }

  fireBullets() {
    const p = this.player;
    this.runStats.shots += 1;
    const spread = this.time < p.spreadUntil;
    const angles = spread ? [-0.16, 0, 0.16] : [0];
    for (const off of angles) {
      const a = p.angle + off;
      this.bullets.push(makeBullet(
        p.x + Math.cos(a) * 20, p.y + Math.sin(a) * 20,
        Math.cos(a) * PLAYER.bulletSpeed + p.vx * 0.3,
        Math.sin(a) * PLAYER.bulletSpeed + p.vy * 0.3,
        p.damage, true,
      ));
    }
    this.audio.shoot();
  }

  useBomb() {
    const p = this.player;
    p.bombs -= 1;
    this.runStats.bombsUsed += 1;
    this.audio.bomb();
    this.renderer.addShake(12);
    this.renderer.addFlash(0.25);
    let destroyed = 0;
    for (const e of this.enemies) {
      if (e.kind === 'boss') {
        e.hp -= PLAYER.bombDamage;
        e.flash = 0.2;
        if (e.hp <= 0) this.killEnemy(e, 'NOVA BOMB');
      } else {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < PLAYER.bombRadius + e.radius) {
          this.killEnemy(e, 'NOVA BOMB');
          destroyed += 1;
        }
      }
    }
    // Enemy bullets all pop.
    for (const b of this.ebullets) {
      burst(this.particles, b.x, b.y, '#ff5d73', 2, 80);
      b.dead = true;
    }
    burst(this.particles, p.x, p.y, '#ff5340', 40, 420);
    if (destroyed >= 6) this.runFeats.add('pacifist-bomb');
    this.texts.push(makeText(p.x, p.y - 40, destroyed > 0 ? `NOVA BOMB — ${destroyed} DOWN` : 'NOVA BOMB', '#ff5340', 20));
  }

  updateBullets(dt, edt) {
    const p = this.player;
    stepList(this.bullets, dt, (b) => {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > FIELD.width + 20 || b.y < -20 || b.y > FIELD.height + 20) b.dead = true;
    });
    stepList(this.ebullets, edt, (b) => {
      b.x += b.vx * edt;
      b.y += b.vy * edt;
      b.life -= edt;
      if (b.life <= 0 || b.x < -20 || b.x > FIELD.width + 20 || b.y < -20 || b.y > FIELD.height + 20) b.dead = true;
      // Near-miss: a bullet that passes close without hitting pays +25 and
      // a tick of combo time. Risk pays, but only if you thread it.
      if (!b.grazed && p.alive) {
        const d = Math.hypot(b.x - p.x, b.y - p.y);
        if (d < COMBO.nearMissRadius + b.radius + p.radius && d > p.radius + b.radius) {
          b.grazed = true;
          this.score += COMBO.nearMissScore;
          this.comboTimer = Math.min(COMBO.window, this.comboTimer + 0.5);
          this.runStats.nearMiss += 1;
          if (this.runStats.nearMiss >= 10) this.runFeats.add('near-miss-10');
          this.audio.nearMiss();
          this.addText(p.x, p.y - 26, `+${COMBO.nearMissScore} NEAR MISS`, '#4dd7ff', 13);
        }
      }
    });
  }

  updateMines(dt) {
    const p = this.player;
    stepList(this.mines, dt, (m) => {
      m.t += dt;
      if (!m.armed) {
        m.armT -= dt;
        if (m.armT <= 0) m.armed = true;
        return;
      }
      m.timer -= dt;
      const d = p.alive ? Math.hypot(m.x - p.x, m.y - p.y) : 999;
      if (m.timer <= 0 || d < 70) {
        m.dead = true;
        burst(this.particles, m.x, m.y, '#ff9d4d', 24, 320);
        this.audio.explosion(false);
        this.renderer.addShake(6);
        if (d < 90) this.hurtPlayer(1, 'caught by a mine');
      }
    });
  }

  // Floating text that never piles up: a new line staggers below any live
  // line near it, so "+25 NEAR MISS" and "+88 CHARGED x2" never print on
  // top of each other.
  addText(x, y, str, color, size) {
    let ny = y;
    for (const t of this.texts) {
      if (Math.abs(t.x - x) < 70 && Math.abs(t.y - ny) < 22) ny += 20;
    }
    this.texts.push(makeText(x, ny, str, color, size));
  }

  updatePickups(dt) {
    const p = this.player;
    stepList(this.pickups, dt, (pk) => {
      pk.t += dt;
      pk.x += pk.vx * dt;
      pk.y += pk.vy * dt;
      pk.vx *= 0.98;
      pk.vy *= 0.98;
      pk.life -= dt;
      if (pk.life <= 0) pk.dead = true;
      clampToField(pk, pk.radius);
      if (p.alive && dist2(pk.x, pk.y, p.x, p.y) < (pk.radius + p.radius) * (pk.radius + p.radius)) {
        this.applyPowerup(pk.kind);
        pk.dead = true;
      }
    });
    const magnetR = this.time < p.magnetUntil ? p.magnetRadius * 2.2 : p.magnetRadius;
    stepList(this.cores, dt, (c) => {
      c.t += dt;
      c.age += dt;
      c.charge = Math.min(
        CORE_CHARGE.maxCharge,
        1 + Math.floor(c.age / CORE_CHARGE.stepSeconds),
      );
      c.life -= dt;
      if (c.life <= 0) { c.dead = true; return; }
      if (p.alive) {
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < magnetR) {
          const pull = 900 * (1 - d / magnetR) + 200;
          c.vx += (dx / d) * pull * dt;
          c.vy += (dy / d) * pull * dt;
        }
        c.vx *= 0.94;
        c.vy *= 0.94;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (d < p.radius + c.radius + 4) {
          c.dead = true;
          this.collectCore(c);
        }
      }
    });
  }

  collectCore(c) {
    // A charged core pays its charge on both ledgers: score (times the
    // combo) and the banked cores the hangar spends. Greed pays.
    const gained = COMBO.coreScore * this.combo * c.charge;
    this.score += gained;
    this.coresBanked += c.value * c.charge;
    this.runStats.coresCollected += c.value * c.charge;
    if (this.coresBanked >= 100) this.runFeats.add('rich');
    this.addText(
      c.x, c.y - 12,
      c.charge > 1 ? `+${gained} CHARGED x${c.charge}` : `+${gained}`,
      '#ffe14d', c.charge > 1 ? 15 : 13,
    );
    this.audio.pickup();
  }

  applyPowerup(kind) {
    const p = this.player;
    this.runStats.powerups += 1;
    const label = POWERUPS.find((u) => u.kind === kind);
    this.audio.powerup();
    this.addText(p.x, p.y - 34, label ? label.label : kind.toUpperCase(), '#7ef0c1', 16);
    if (kind === 'spread') p.spreadUntil = this.time + 10;
    if (kind === 'rapid') p.rapidUntil = this.time + 10;
    if (kind === 'shield') p.shieldUntil = this.time + 12;
    if (kind === 'magnet') p.magnetUntil = this.time + 12;
    if (kind === 'slow') p.slowUntil = this.time + 5;
    if (kind === 'bomb') p.bombs = Math.min(p.maxBombs, p.bombs + 1);
    if (kind === 'life') {
      p.hp = Math.min(p.maxHp, p.hp + 1);
      this.texts.push(makeText(p.x, p.y - 54, '+1 HULL', '#ff7ad9', 16));
    }
  }

  updateParticles(dt) {
    stepList(this.particles, dt, (pt) => {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.96;
      pt.vy *= 0.96;
      pt.life -= dt;
      if (pt.life <= 0) pt.dead = true;
    });
  }

  updateTexts(dt) {
    stepList(this.texts, dt, (t) => {
      t.y -= 28 * dt;
      t.life -= dt;
      if (t.life <= 0) t.dead = true;
    });
  }

  updateCombo(dt) {
    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.comboTimer = 0;
      }
    }
  }

  // ---- collisions ----
  checkCollisions() {
    const p = this.player;
    // Player bullets vs enemies (and boss).
    for (const b of this.bullets) {
      if (b.dead) continue;
      for (const e of this.enemies) {
        if (e.dead) continue;
        const rr = e.radius + b.radius;
        if (dist2(b.x, b.y, e.x, e.y) < rr * rr) {
          b.dead = true;
          this.runStats.hits += 1;
          e.hp -= b.damage;
          e.flash = 0.08;
          burst(this.particles, b.x, b.y, '#ffe14d', 3, 140);
          if (e.hp <= 0) this.killEnemy(e, null);
          break;
        }
      }
    }
    if (!p.alive) return;
    // Enemy bullets vs player.
    for (const b of this.ebullets) {
      if (b.dead) continue;
      const rr = p.radius * 0.8 + b.radius;
      if (dist2(b.x, b.y, p.x, p.y) < rr * rr) {
        b.dead = true;
        this.hurtPlayer(1, 'shot down');
      }
    }
    // Enemies vs player (contact).
    for (const e of this.enemies) {
      if (e.dead) continue;
      const rr = p.radius * 0.85 + e.radius * 0.9;
      if (dist2(e.x, e.y, p.x, p.y) < rr * rr) {
        // Ramming kills the enemy too, but costs the player a hull.
        if (e.kind !== 'boss') {
          this.killEnemy(e, null);
        }
        this.hurtPlayer(1, e.kind === 'boss' ? `rammed by ${e.def.name}` : `rammed by a ${e.def.name}`);
      }
    }
  }

  killEnemy(e, cause) {
    if (e.dead) return;
    e.dead = true;
    this.kills += 1;
    this.waveKills += 1;
    // Combo: each kill inside the window raises the multiplier, capped x16.
    this.combo = Math.min(COMBO.cap, this.combo + 1);
    this.comboTimer = COMBO.window;
    this.runStats.maxCombo = Math.max(this.runStats.maxCombo, this.combo);
    const gained = e.score * this.combo;
    this.score += gained;
    this.addText(e.x, e.y - 18, `+${gained}`, '#ffffff', 15);
    burst(this.particles, e.x, e.y, e.def.color, e.kind === 'boss' ? 60 : 14, e.kind === 'boss' ? 380 : 260);
    this.audio.explosion(e.kind === 'boss');
    if (e.kind === 'boss') {
      this.renderer.addShake(16);
      this.texts.push(makeText(e.x, e.y - 60, `${e.def.name} DOWN`, '#ffe14d', 24));
      if (e.bossKey === 'leviathan' && this.wave === 5) this.runFeats.add('boss-5');
      if (e.bossKey === 'warden' && this.wave === 10) this.runFeats.add('boss-10');
      if (e.bossKey === 'broker') this.runFeats.add('boss-12');
      this.boss = null;
    } else {
      this.renderer.addShake(3);
      // Cores scatter from the wreck.
      const n = e.def.cores;
      for (let i = 0; i < n; i += 1) {
        this.cores.push(makeCore(e.x, e.y, 1));
      }
      // Splitter births 3 mites.
      if (e.kind === 'splitter') {
        for (let i = 0; i < 3; i += 1) {
          spawnEnemy(this, 'mite', e.x + (Math.random() - 0.5) * 40, e.y + (Math.random() - 0.5) * 40);
        }
      }
      // Power-up drop roll.
      if (Math.random() < DROP_CHANCE) {
        const up = weighted(this.rng, POWERUPS);
        this.pickups.push(makePickup(e.x, e.y, up.kind, up.color, up.label));
      }
    }
    if (this.kills === 1) this.runFeats.add('first-blood');
    if (this.combo >= 10) this.runFeats.add('chain-10');
    if (this.combo >= 16) this.runFeats.add('chain-16');
    void cause;
  }

  hurtPlayer(damage, how) {
    const p = this.player;
    if (!p.alive) return;
    if (p.iFrames > 0) return;
    if (this.time < p.shieldUntil) {
      // Shield eats the hit and breaks.
      p.shieldUntil = 0;
      this.texts.push(makeText(p.x, p.y - 30, 'SHIELD DOWN', '#7ef0c1', 15));
      this.audio.hit();
      p.iFrames = 0.8;
      return;
    }
    p.hp -= damage;
    this.hitThisWave = true;
    this.combo = 1;
    this.comboTimer = 0;
    p.iFrames = 1.2;
    this.audio.hit();
    this.renderer.addShake(10);
    this.renderer.addFlash(0.3);
    burst(this.particles, p.x, p.y, '#ff5d73', 20, 300);
    // A hit scatters your banked cores: the combo reset is the punishment,
    // the scatter is the insult.
    const scatter = Math.min(6, this.coresBanked);
    for (let i = 0; i < scatter; i += 1) {
      this.cores.push(makeCore(p.x, p.y, 1));
    }
    this.coresBanked = Math.max(0, this.coresBanked - scatter);
    if (p.hp <= 0) {
      p.alive = false;
      burst(this.particles, p.x, p.y, '#e8f4ff', 50, 420);
      burst(this.particles, p.x, p.y, '#4dd7ff', 30, 300);
      this.deathReason = `Hull breached — ${how}. Wave ${this.wave}, ${this.kills} kills.`;
    } else {
      this.texts.push(makeText(p.x, p.y - 30, `HULL ${p.hp}/${p.maxHp}`, '#ff5d73', 16));
    }
  }

  // ---- pause / restart / quit keys, handled here so menus stay in one place ----
  handleGlobalKeys() {
    const input = this.input;
    if (input.wasPressed('KeyM')) {
      const muted = this.audio.toggleMute();
      this.texts.push(makeText(FIELD.width / 2, 120, muted ? 'SOUND OFF' : 'SOUND ON', '#cfe6ff', 14));
    }
    if (this.screen === 'play') {
      if (input.wasPressed('KeyP') || input.wasPressed('Escape')) {
        this.screen = 'pause';
      }
      if (input.wasPressed('KeyR')) this.startRun();
    } else if (this.screen === 'pause') {
      if (input.wasPressed('KeyP') || input.wasPressed('Escape')) this.screen = 'play';
      if (input.wasPressed('KeyR')) this.startRun();
      if (input.wasPressed('KeyQ')) this.quitToTitle();
    } else if (this.screen === 'over') {
      if (input.wasPressed('Enter') || input.wasPressed('Space')) this.startRun();
      if (input.wasPressed('KeyQ')) this.quitToTitle();
    }
  }
}
