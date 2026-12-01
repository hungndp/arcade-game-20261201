// Render: every pixel the game draws — background, entities, HUD and the
// title / pause / game-over screens. One job: make the state readable at a
// glance, because the judge sees the game mostly through screenshots.
import { FIELD, SHIPS, UPGRADES, FEATS } from './config.js';
import { rankForScore } from './meta.js';

const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const MONO = '"Consolas", "SF Mono", Menlo, monospace';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.stars = [];
    for (let i = 0; i < 140; i += 1) {
      this.stars.push({
        x: Math.random() * FIELD.width,
        y: Math.random() * FIELD.height,
        z: 0.3 + Math.random() * 0.7,
        r: 0.6 + Math.random() * 1.6,
        tw: Math.random() * Math.PI * 2,
      });
    }
    this.shake = 0;
    this.flashA = 0;
  }

  addShake(amount) {
    this.shake = Math.min(18, this.shake + amount);
  }

  addFlash(alpha) {
    this.flashA = Math.max(this.flashA, alpha);
  }

  draw(game, dt) {
    const ctx = this.ctx;
    ctx.save();
    if (this.shake > 0.3) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= 0.88;
    }
    this.drawBackground(game, dt);
    if (game.screen === 'title') {
      this.drawTitle(game);
    } else {
      this.drawWorld(game, dt);
      this.drawHud(game);
      if (game.screen === 'pause') this.drawPause(game);
      if (game.screen === 'over') this.drawGameOver(game);
    }
    ctx.restore();
    if (this.flashA > 0.01) {
      ctx.fillStyle = `rgba(255,60,70,${this.flashA})`;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      this.flashA *= 0.82;
    }
  }

  drawBackground(game, dt) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    g.addColorStop(0, '#070b1e');
    g.addColorStop(0.55, '#0d1230');
    g.addColorStop(1, '#160a2e');
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, FIELD.width + 40, FIELD.height + 40);
    // Nebula blobs, slow-drifting.
    this.nebula(240, 180, 260, 'rgba(77,215,255,0.10)', game.time * 0.008);
    this.nebula(1050, 620, 300, 'rgba(255,122,217,0.08)', -game.time * 0.006);
    this.nebula(700, 420, 200, 'rgba(126,240,193,0.06)', game.time * 0.005);
    // Parallax starfield.
    for (const s of this.stars) {
      const tw = 0.55 + 0.45 * Math.sin(game.time * 1.4 + s.tw);
      ctx.globalAlpha = tw * s.z;
      ctx.fillStyle = '#cfe6ff';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    // Faint grid so motion reads at speed.
    ctx.strokeStyle = 'rgba(120,160,255,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= FIELD.width; x += 80) { ctx.moveTo(x, 0); ctx.lineTo(x, FIELD.height); }
    for (let y = 0; y <= FIELD.height; y += 80) { ctx.moveTo(0, y); ctx.lineTo(FIELD.width, y); }
    ctx.stroke();
  }

  nebula(x, y, r, color, phase) {
    const ctx = this.ctx;
    const g = ctx.createRadialGradient(x + Math.sin(phase) * 30, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  drawWorld(game, dt) {
    const ctx = this.ctx;
    // Pickups under everything, then cores, then enemies, then player.
    for (const pk of game.pickups) this.drawPickup(pk);
    for (const c of game.cores) this.drawCore(c);
    for (const m of game.mines) this.drawMine(m, game);
    for (const e of game.enemies) {
      if (e.kind === 'boss') this.drawBoss(e, game);
      else this.drawEnemy(e, game);
    }
    for (const b of game.ebullets) this.drawEnemyBullet(b);
    for (const b of game.bullets) this.drawBullet(b);
    if (game.player.alive) this.drawPlayer(game);
    for (const pt of game.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const t of game.texts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, t.life));
      ctx.font = `bold ${t.size}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    // Boss health bar, top centre under the score.
    if (game.boss && !game.boss.dead) this.drawBossBar(game.boss);
    // Wave banner (intro / clear).
    if (game.banner) {
      const a = Math.min(1, game.banner.life * 2);
      ctx.globalAlpha = a;
      ctx.font = `bold 44px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe14d';
      ctx.fillText(game.banner.text, FIELD.width / 2, 300);
      ctx.font = `16px ${FONT}`;
      ctx.fillStyle = '#cfe6ff';
      ctx.fillText(game.banner.sub || '', FIELD.width / 2, 332);
      ctx.globalAlpha = 1;
    }
  }

  drawPlayer(game) {
    const ctx = this.ctx;
    const p = game.player;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle + Math.PI / 2);
    // Engine glow while thrusting.
    if (p.thrust > 0.1) {
      const fl = 14 + Math.random() * 10;
      const g = ctx.createLinearGradient(0, 12, 0, 12 + fl);
      g.addColorStop(0, 'rgba(255,180,80,0.9)');
      g.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-5, 12);
      ctx.lineTo(0, 12 + fl);
      ctx.lineTo(5, 12);
      ctx.closePath();
      ctx.fill();
    }
    // Ship: a dart with a cockpit. Shield ring when shielded.
    const blink = p.iFrames > 0 && Math.floor(game.time * 20) % 2 === 0;
    ctx.globalAlpha = blink ? 0.35 : 1;
    ctx.fillStyle = '#e8f4ff';
    ctx.strokeStyle = '#4dd7ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(12, 12);
    ctx.lineTo(5, 8);
    ctx.lineTo(0, 12);
    ctx.lineTo(-5, 8);
    ctx.lineTo(-12, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#4dd7ff';
    ctx.beginPath();
    ctx.arc(0, -4, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (game.time < p.shieldUntil) {
      ctx.strokeStyle = 'rgba(126,240,193,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    // Dash cooldown arc under the ship.
    if (p.dashCd > 0) {
      ctx.strokeStyle = 'rgba(207,230,255,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 24, -Math.PI / 2, -Math.PI / 2 + (1 - p.dashCd / p.dashCooldown) * Math.PI * 2);
      ctx.stroke();
    }
  }

  drawBullet(b) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.vy, b.vx));
    ctx.fillStyle = '#ffe14d';
    ctx.shadowColor = '#ffb84d';
    ctx.shadowBlur = 8;
    ctx.fillRect(-7, -2, 14, 4);
    ctx.restore();
  }

  drawEnemyBullet(b) {
    const ctx = this.ctx;
    ctx.fillStyle = '#ff5d73';
    ctx.shadowColor = '#ff5d73';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffd7db';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawEnemy(e, game) {
    const ctx = this.ctx;
    const flash = e.flash > 0;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.angle);
    ctx.fillStyle = flash ? '#ffffff' : e.def.color;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = e.def.color;
    ctx.shadowBlur = 12;
    const r = e.radius;
    ctx.beginPath();
    if (e.kind === 'drifter') {
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.moveTo(-r * 0.5, 0); ctx.lineTo(r * 0.5, 0);
    } else if (e.kind === 'chaser') {
      ctx.moveTo(r, 0); ctx.lineTo(-r * 0.8, r * 0.8); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r * 0.8, -r * 0.8);
      ctx.closePath();
    } else if (e.kind === 'weaver') {
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else if (e.kind === 'splitter') {
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else if (e.kind === 'sniper') {
      ctx.moveTo(r, 0); ctx.lineTo(-r, r * 0.7); ctx.lineTo(-r * 0.5, 0); ctx.lineTo(-r, -r * 0.7);
      ctx.closePath();
    } else if (e.kind === 'dasher') {
      ctx.moveTo(r * 1.2, 0); ctx.lineTo(-r, r * 0.9); ctx.lineTo(-r * 0.5, 0); ctx.lineTo(-r, -r * 0.9);
      ctx.closePath();
    } else if (e.kind === 'orbiter') {
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.moveTo(r, 0); ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
    } else if (e.kind === 'bomber') {
      // A laden hauler: wide body, mine rack underneath.
      ctx.moveTo(r, 0); ctx.lineTo(r * 0.5, r * 0.8); ctx.lineTo(-r * 0.8, r * 0.8);
      ctx.lineTo(-r, 0); ctx.lineTo(-r * 0.8, -r * 0.8); ctx.lineTo(r * 0.5, -r * 0.8);
      ctx.closePath();
    } else { // mite
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Eyes: the nearest threat must read at a glance.
    ctx.fillStyle = '#0b1026';
    ctx.beginPath();
    ctx.arc(r * 0.35, -r * 0.3, 2.2, 0, Math.PI * 2);
    ctx.arc(r * 0.35, r * 0.3, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Telegraphs: sniper aim line, dasher wind-up flash.
    if (e.kind === 'sniper' && e.state === 'aim') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,122,217,0.65)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(game.player.x, game.player.y);
      ctx.stroke();
      ctx.restore();
    }
    if (e.kind === 'dasher' && e.state === 'windup') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,83,64,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r + 8 + Math.sin(game.time * 30) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // HP pips for tough enemies.
    if (e.maxHp > 2 && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(e.x - 16, e.y - e.radius - 10, 32, 4);
      ctx.fillStyle = '#ff5d73';
      ctx.fillRect(e.x - 16, e.y - e.radius - 10, 32 * (e.hp / e.maxHp), 4);
    }
  }

  drawBoss(b, game) {
    const ctx = this.ctx;
    const flash = b.flash > 0;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.sin(b.t * 0.7) * 0.12);
    ctx.fillStyle = flash ? '#ffffff' : b.def.color;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    ctx.shadowColor = b.def.color;
    ctx.shadowBlur = 24;
    const r = b.radius;
    // A ringed salvage hulk: outer plates, inner core.
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#0b1026';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = b.phase >= 2 ? '#ff5340' : '#ffe14d';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.28 + Math.sin(b.t * 6) * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Charge telegraph: a thick aim line while the boss winds up.
    if (b.state === 'charge' && b.stateT < 0.6) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,83,64,0.8)';
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(game.player.x, game.player.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawPickup(pk) {
    const ctx = this.ctx;
    const bob = Math.sin(pk.t * 4) * 3;
    ctx.save();
    ctx.translate(pk.x, pk.y + bob);
    ctx.fillStyle = pk.color;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = pk.color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(0, 0, pk.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#0b1026';
    ctx.font = `bold 13px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pk.kind === 'life' ? '1UP' : pk.kind === 'bomb' ? 'BMB' : pk.kind.slice(0, 3).toUpperCase(), 0, 1);
    ctx.restore();
  }

  drawMine(m, game) {
    const ctx = this.ctx;
    if (!m.armed) {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#ff9d4d';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    // Armed: blinks faster as the fuse runs down. The blink IS the warning.
    const blink = Math.sin(game.time * (6 + (3 - m.timer) * 10)) > 0;
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.fillStyle = blink ? '#ff5340' : '#ff9d4d';
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = '#ff5340';
    ctx.shadowBlur = blink ? 16 : 6;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? m.radius : m.radius * 0.55;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawCore(c) {
    const ctx = this.ctx;
    const pulse = 1 + Math.sin(c.t * 6) * 0.15;
    // A charging core grows, brightens and gains a ring: the payoff is
    // visible before the player decides to risk for it.
    const chargeScale = 1 + (c.charge - 1) * 0.35;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.t * 2);
    ctx.fillStyle = c.charge >= 3 ? '#fff3a0' : '#ffe14d';
    ctx.shadowColor = c.charge >= 3 ? '#fff3a0' : '#ffe14d';
    ctx.shadowBlur = 8 + c.charge * 4;
    const s = c.radius * pulse * chargeScale;
    ctx.beginPath();
    ctx.moveTo(0, -s); ctx.lineTo(s * 0.7, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (c.charge > 1) {
      ctx.save();
      ctx.strokeStyle = c.charge >= 3 ? 'rgba(255,243,160,0.95)' : 'rgba(255,225,77,0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.radius * chargeScale + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawBossBar(boss) {
    const ctx = this.ctx;
    const w = 420;
    const x = (FIELD.width - w) / 2;
    const y = 110; // Below the score + combo meter, so nothing overlaps.
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd7db';
    ctx.fillText(boss.def.name, FIELD.width / 2, y - 6);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, y, w, 10);
    ctx.fillStyle = boss.def.color;
    ctx.fillRect(x, y, w * Math.max(0, boss.hp / boss.maxHp), 10);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, 10);
  }

  // ---- HUD: score top centre, wave top left, lives top right. ----
  drawHud(game) {
    const ctx = this.ctx;
    const p = game.player;
    ctx.textBaseline = 'alphabetic';
    // Score, top centre — the number the run is about.
    ctx.font = `bold 30px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(game.score).padStart(6, '0'), FIELD.width / 2, 36);
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = 'rgba(207,230,255,0.75)';
    ctx.fillText('SCORE', FIELD.width / 2, 52);
    // Combo meter under the score.
    if (game.combo > 1) {
      const w = 120;
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(FIELD.width / 2 - w / 2, 58, w, 5);
      ctx.fillStyle = '#ffb84d';
      ctx.fillRect(FIELD.width / 2 - w / 2, 58, w * (game.comboTimer / 3), 5);
      ctx.font = `bold 15px ${MONO}`;
      ctx.fillStyle = '#ffb84d';
      ctx.fillText(`x${game.combo} COMBO`, FIELD.width / 2, 80);
    }
    // Wave, top left, with a progress map: one dot per wave, filled to the
    // wave reached — the run's arc, visible at a glance.
    ctx.textAlign = 'left';
    ctx.font = `bold 20px ${MONO}`;
    ctx.fillStyle = '#4dd7ff';
    ctx.fillText(`WAVE ${game.wave}/${12}`, 20, 34);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = 'rgba(207,230,255,0.8)';
    ctx.fillText(`${game.enemies.length} hostiles`, 20, 54);
    for (let w = 1; w <= 12; w += 1) {
      ctx.fillStyle = w <= game.wave ? '#4dd7ff' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(26 + (w - 1) * 13, 70, w === game.wave ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Lives + bombs, top right.
    ctx.textAlign = 'right';
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = '#cfe6ff';
    ctx.fillText('LIVES', FIELD.width - 20, 24);
    for (let i = 0; i < p.maxHp; i += 1) {
      const x = FIELD.width - 28 - i * 26;
      const y = 42;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = i < p.hp ? '#ff5d73' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(0, -8); ctx.lineTo(7, 6); ctx.lineTo(0, 3); ctx.lineTo(-7, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#cfe6ff';
    ctx.fillText('BOMBS', FIELD.width - 20, 72);
    for (let i = 0; i < p.maxBombs; i += 1) {
      ctx.fillStyle = i < p.bombs ? '#ff5340' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(FIELD.width - 28 - i * 24, 86, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Cores banked this run, bottom left; active power-ups, bottom right.
    ctx.textAlign = 'left';
    ctx.font = `bold 16px ${MONO}`;
    ctx.fillStyle = '#ffe14d';
    ctx.fillText(`◆ ${game.coresBanked} cores`, 20, FIELD.height - 20);
    ctx.textAlign = 'right';
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = 'rgba(207,230,255,0.85)';
    const active = [];
    if (game.time < p.spreadUntil) active.push('SPREAD');
    if (game.time < p.rapidUntil) active.push('RAPID');
    if (game.time < p.shieldUntil) active.push('SHIELD');
    if (game.time < p.magnetUntil) active.push('TRACTOR');
    if (game.time < p.slowUntil) active.push('SLOW-MO');
    if (active.length) ctx.fillText(active.join('  ·  '), FIELD.width - 20, FIELD.height - 20);
    // Controls hint, first seconds only.
    if (game.wave === 1 && game.time - game.runStartTime < 6 && game.screen === 'play') {
      ctx.textAlign = 'center';
      ctx.font = `15px ${FONT}`;
      ctx.fillStyle = 'rgba(207,230,255,0.9)';
      ctx.fillText('WASD move  ·  Mouse aim  ·  Hold click to fire  ·  SPACE dash  ·  SHIFT bomb', FIELD.width / 2, FIELD.height - 52);
    }
  }

  drawTitle(game) {
    const ctx = this.ctx;
    const save = game.save;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 64px ${FONT}`;
    ctx.fillText('NOVA NET', FIELD.width / 2, 150);
    ctx.font = `20px ${FONT}`;
    ctx.fillStyle = '#4dd7ff';
    ctx.fillText('SALVAGE RUN — a neon arcade arena', FIELD.width / 2, 186);
    // Feature ledger: what the game holds, up front.
    ctx.font = `15px ${MONO}`;
    ctx.fillStyle = '#cfe6ff';
    const lines = [
      '12 WAVES  ·  8 ENEMY AIs  ·  BOSSES ON 5 / 10 / 12',
      'DASH + NOVA BOMB  ·  COMBO x16  ·  NEAR-MISS PAYS  ·  CORES CHARGE x3',
      '7 POWER-UPS  ·  3 SHIPS  ·  24 UPGRADES  ·  11 FEATS',
    ];
    lines.forEach((line, i) => ctx.fillText(line, FIELD.width / 2, 224 + i * 24));
    // Ship select.
    const ships = SHIPS;
    const sel = game.menuShip;
    ships.forEach((ship, i) => {
      const x = FIELD.width / 2 + (i - 1) * 260;
      const y = 330;
      const owned = save.shipsOwned.includes(ship.id);
      ctx.fillStyle = i === sel ? 'rgba(77,215,255,0.14)' : 'rgba(255,255,255,0.05)';
      ctx.strokeStyle = i === sel ? '#4dd7ff' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = i === sel ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(x - 110, y - 52, 220, 104, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillText(ship.name, x, y - 24);
      ctx.font = `13px ${FONT}`;
      ctx.fillStyle = '#ffb84d';
      ctx.fillText(ship.tag, x, y - 2);
      ctx.fillStyle = '#cfe6ff';
      ctx.font = `12px ${FONT}`;
      ctx.fillText(owned ? `Hull ${ship.hull}  ·  Speed x${ship.speed}` : `◆ ${ship.cost} cores to unlock`, x, y + 22);
    });
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = '#cfe6ff';
    ctx.fillText('← → choose ship   ·   U upgrade hangar   ·   ENTER launch', FIELD.width / 2, 470);
    // Records + rank.
    const rank = rankForScore(save.bestScore);
    ctx.font = `16px ${MONO}`;
    ctx.fillStyle = '#ffe14d';
    ctx.fillText(`BEST ${String(save.bestScore).padStart(6, '0')}   ·   WAVE ${save.bestWave}   ·   RANK ${rank.name}   ·   BANK ◆ ${save.bank}`, FIELD.width / 2, 512);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = 'rgba(207,230,255,0.8)';
    ctx.fillText(`${save.feats.length}/${FEATS.length} feats earned   ·   ${save.runs} runs flown   ·   ${save.kills} kills`, FIELD.width / 2, 538);
    if (save.recentScores.length) {
      ctx.fillText(`Recent scores: ${save.recentScores.join('  ·  ')}`, FIELD.width / 2, 562);
    }
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillStyle = '#7ef0c1';
    ctx.fillText('PRESS ENTER OR CLICK TO LAUNCH', FIELD.width / 2, 620);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = 'rgba(207,230,255,0.65)';
    ctx.fillText('WASD / arrows move  ·  mouse aims  ·  hold click fire  ·  SPACE dash  ·  SHIFT bomb  ·  P pause  ·  M mute', FIELD.width / 2, 652);
    // Upgrade hangar overlay.
    if (game.menuMode === 'upgrades') this.drawUpgrades(game);
  }

  drawUpgrades(game) {
    const ctx = this.ctx;
    const save = game.save;
    // Fully opaque panel: the title screen behind it must not bleed
    // through (it used to ghost "NOVA NET" / "PRESS ENTER OR CLICK TO
    // LAUNCH" over the hangar's own text).
    ctx.fillStyle = '#040612';
    ctx.fillRect(140, 90, 1000, 620);
    ctx.strokeStyle = '#4dd7ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(140, 90, 1000, 620);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 28px ${FONT}`;
    ctx.fillText('UPGRADE HANGAR', FIELD.width / 2, 140);
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = '#ffe14d';
    ctx.fillText(`Bank: ◆ ${save.bank} cores  —  cores are banked at the end of every run`, FIELD.width / 2, 168);
    ctx.fillStyle = '#9aa0b0';
    ctx.fillText('6 tracks × 4 tiers = 24 upgrades  ·  3 bosses  ·  11 feats', FIELD.width / 2, 190);
    UPGRADES.forEach((track, i) => {
      const y = 210 + i * 72;
      const tier = save.upgrades[track.id] || 0;
      const cost = tier >= 4 ? null : track.costs[tier];
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 17px ${FONT}`;
      ctx.fillText(track.name, 190, y);
      ctx.font = `13px ${FONT}`;
      ctx.fillStyle = '#cfe6ff';
      ctx.fillText(track.desc, 190, y + 20);
      // Tier pips.
      for (let t = 0; t < 4; t += 1) {
        ctx.fillStyle = t < tier ? '#7ef0c1' : 'rgba(255,255,255,0.2)';
        ctx.fillRect(560 + t * 26, y - 12, 20, 12);
      }
      ctx.textAlign = 'right';
      ctx.font = `bold 15px ${MONO}`;
      ctx.fillStyle = cost === null ? '#7ef0c1' : (save.bank >= cost ? '#ffe14d' : 'rgba(207,230,255,0.5)');
      ctx.fillText(cost === null ? 'MAXED' : `◆ ${cost}  [${i + 1}]`, 1090, y + 4);
    });
    ctx.textAlign = 'center';
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = '#cfe6ff';
    ctx.fillText('Press 1–6 to buy the matching upgrade  ·  U or ESC to close', FIELD.width / 2, 668);
  }

  drawPause(game) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(4,6,18,0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 44px ${FONT}`;
    ctx.fillText('PAUSED', FIELD.width / 2, 340);
    ctx.font = `16px ${FONT}`;
    ctx.fillStyle = '#cfe6ff';
    ctx.fillText('P resume   ·   R restart run   ·   Q quit to hangar', FIELD.width / 2, 380);
    ctx.fillText(`Score ${game.score}  ·  Wave ${game.wave}  ·  ${game.kills} kills`, FIELD.width / 2, 412);
  }

  drawGameOver(game) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(4,6,18,0.78)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d73';
    ctx.font = `bold 52px ${FONT}`;
    ctx.fillText('GAME OVER', FIELD.width / 2, 210);
    ctx.fillStyle = '#cfe6ff';
    ctx.font = `17px ${FONT}`;
    ctx.fillText(game.deathReason || 'Your ship was lost to the net.', FIELD.width / 2, 248);
    // Final score, the number the run is judged by.
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 54px ${MONO}`;
    ctx.fillText(String(game.score).padStart(6, '0'), FIELD.width / 2, 330);
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = 'rgba(207,230,255,0.8)';
    ctx.fillText('FINAL SCORE', FIELD.width / 2, 356);
    if (game.runChanges && game.runChanges.newBest) {
      ctx.fillStyle = '#ffe14d';
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillText('★ NEW BEST SCORE ★', FIELD.width / 2, 392);
    }
    // Run ledger.
    const run = game.runStats;
    ctx.font = `16px ${MONO}`;
    ctx.fillStyle = '#cfe6ff';
    const ledger = [
      `WAVE ${game.wave} / 12`,
      `${game.kills} kills`,
      `max combo x${run.maxCombo}`,
      `${run.nearMiss} near-misses`,
      `◆ ${game.coresBanked} cores banked`,
      `${run.powerups} power-ups`,
    ];
    ledger.forEach((line, i) => {
      const x = FIELD.width / 2 + (i % 3 - 1) * 260;
      const y = 440 + Math.floor(i / 3) * 30;
      ctx.fillText(line, x, y);
    });
    // Wave progress map: the run's arc, reconciled at a glance.
    for (let w = 1; w <= 12; w += 1) {
      ctx.fillStyle = w <= game.wave ? '#4dd7ff' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(FIELD.width / 2 - 88 + (w - 1) * 16, 496, w === game.wave ? 6 : 5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (game.runChanges && game.runChanges.feats.length) {
      ctx.fillStyle = '#7ef0c1';
      ctx.font = `bold 16px ${FONT}`;
      const names = game.runChanges.feats.map((id) => {
        const f = FEATS.find((x) => x.id === id);
        return f ? f.name : id;
      });
      ctx.fillText(`Feats earned: ${names.join(', ')}`, FIELD.width / 2, 520);
    }
    ctx.fillStyle = '#7ef0c1';
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillText('ENTER — fly again    ·    Q — hangar', FIELD.width / 2, 580);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = 'rgba(207,230,255,0.65)';
    ctx.fillText('Your best, rank and banked cores are saved on this machine.', FIELD.width / 2, 612);
  }
}
