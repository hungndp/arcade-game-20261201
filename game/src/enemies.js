// Enemy AI: one state machine per kind. Every kind reads differently on
// screen — that is the point: the player learns the tells, not the stats.
// States are named so the render layer can telegraph them (wind-up flashes,
// aim lines) before the damage lands.
import { FIELD } from './config.js';
import { makeBullet, makeEnemy, makeMine, dist2 } from './entities.js';

function steerToward(e, tx, ty, dt, accel) {
  const dx = tx - e.x;
  const dy = ty - e.y;
  const d = Math.hypot(dx, dy) || 1;
  e.vx += (dx / d) * accel * dt;
  e.vy += (dy / d) * accel * dt;
}

function capSpeed(e, max) {
  const s = Math.hypot(e.vx, e.vy);
  if (s > max) {
    e.vx = (e.vx / s) * max;
    e.vy = (e.vy / s) * max;
  }
}

function aimAt(e, tx, ty) {
  e.angle = Math.atan2(ty - e.y, tx - e.x);
}

function fireAimed(game, e, speed, damage) {
  aimAt(e, game.player.x, game.player.y);
  game.ebullets.push(makeBullet(
    e.x + Math.cos(e.angle) * (e.radius + 6),
    e.y + Math.sin(e.angle) * (e.radius + 6),
    Math.cos(e.angle) * speed, Math.sin(e.angle) * speed,
    damage, false,
  ));
  game.audio.enemyShoot();
}

// Each kind's step: move, change state, maybe shoot. `game` carries the
// player, bullets and audio; the enemy never touches the score itself.
export function stepEnemy(game, e, dt) {
  const p = game.player;
  e.t += dt;
  e.stateT += dt;
  if (e.flash > 0) e.flash -= dt;
  const d2 = dist2(e.x, e.y, p.x, p.y);
  const d = Math.sqrt(d2);

  switch (e.def.ai) {
    case 'wander': {
      // Drifter: lazy sine drift across the field, never chases.
      e.vx = Math.cos(e.t * 0.7) * e.speed * 0.6;
      e.vy = e.speed * 0.55 + Math.sin(e.t * 1.3) * 30;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.y > FIELD.height + 30) { e.y = -30; e.x = 60 + Math.random() * (FIELD.width - 120); }
      if (e.x < 20 || e.x > FIELD.width - 20) e.vx *= -1;
      break;
    }
    case 'chase': {
      // Chaser: patrols until the player is close, then hunts. Two states.
      if (e.state === 'spawn' || e.state === 'patrol') {
        e.vx = Math.cos(e.t * 0.9) * e.speed * 0.5;
        e.vy = Math.sin(e.t * 0.9) * e.speed * 0.5;
        if (d < 340) { e.state = 'chase'; e.stateT = 0; }
      } else {
        steerToward(e, p.x, p.y, dt, e.speed * 3.2);
        capSpeed(e, e.speed * 1.25);
        aimAt(e, p.x, p.y);
        if (d > 520) { e.state = 'patrol'; e.stateT = 0; }
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      break;
    }
    case 'strafe': {
      // Weaver: keeps its distance and strafes in a sine, firing aimed shots.
      const want = 260;
      const radial = d > want + 40 ? 1 : d < want - 40 ? -1 : 0;
      steerToward(e, p.x, p.y, dt, radial * e.speed * 2);
      // Perpendicular sine strafe, damped so it never spirals away.
      const px = -Math.sin(e.angle);
      const py = Math.cos(e.angle);
      e.vx += px * Math.sin(e.t * 2.2) * e.speed * 1.2 * dt;
      e.vy += py * Math.sin(e.t * 2.2) * e.speed * 1.2 * dt;
      e.vx *= 0.985;
      e.vy *= 0.985;
      capSpeed(e, e.speed);
      aimAt(e, p.x, p.y);
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.fireCd -= dt;
      if (e.fireCd <= 0 && d < 560) {
        fireAimed(game, e, 300, 1);
        e.fireCd = 2.2 + Math.random() * 0.8;
      }
      break;
    }
    case 'split': {
      // Splitter: slow approach, armoured. On death game.js spawns 3 mites.
      steerToward(e, p.x, p.y, dt, e.speed * 1.6);
      capSpeed(e, e.speed * 0.8);
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      break;
    }
    case 'snipe': {
      // Sniper: holds range, telegraphs with a 0.7 s aim line, then fires fast.
      if (e.state === 'spawn' || e.state === 'reposition') {
        const keep = 420;
        const radial = d > keep + 60 ? 1 : d < keep - 60 ? -1 : 0;
        steerToward(e, p.x, p.y, dt, radial * e.speed * 2.4);
        capSpeed(e, e.speed);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.stateT > 1.6 && d < 640) { e.state = 'aim'; e.stateT = 0; }
      } else if (e.state === 'aim') {
        aimAt(e, p.x, p.y);
        e.vx *= 0.9;
        e.vy *= 0.9;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.stateT > 0.7) {
          fireAimed(game, e, 620, 1);
          e.state = 'cooldown';
          e.stateT = 0;
        }
      } else {
        e.vx *= 0.92;
        e.vy *= 0.92;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.stateT > 1.4) { e.state = 'reposition'; e.stateT = 0; }
      }
      break;
    }
    case 'lunge': {
      // Dasher: circles at range, flashes white in wind-up, then lunges.
      if (e.state === 'spawn' || e.state === 'circle') {
        const orbit = 300;
        const tx = p.x + Math.cos(e.t * 0.8) * orbit * e.orbitDir;
        const ty = p.y + Math.sin(e.t * 0.8) * orbit;
        steerToward(e, tx, ty, dt, e.speed * 2.4);
        capSpeed(e, e.speed);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        if (e.stateT > 1.8 && d < 420) { e.state = 'windup'; e.stateT = 0; }
      } else if (e.state === 'windup') {
        e.vx *= 0.85;
        e.vy *= 0.85;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        aimAt(e, p.x, p.y);
        if (e.stateT > 0.45) {
          e.vx = Math.cos(e.angle) * 640;
          e.vy = Math.sin(e.angle) * 640;
          e.state = 'lunge';
          e.stateT = 0;
        }
      } else {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vx *= 0.985;
        e.vy *= 0.985;
        if (e.stateT > 0.7 || e.x < 10 || e.x > FIELD.width - 10 || e.y < 10 || e.y > FIELD.height - 10) {
          e.state = 'circle';
          e.stateT = 0;
        }
      }
      break;
    }
    case 'orbit': {
      // Orbiter: circles the player and fires 3-way radial bursts.
      const orbit = 230;
      const tx = p.x + Math.cos(e.t * 1.1 * e.orbitDir) * orbit;
      const ty = p.y + Math.sin(e.t * 1.1 * e.orbitDir) * orbit;
      steerToward(e, tx, ty, dt, e.speed * 3);
      capSpeed(e, e.speed * 1.15);
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      aimAt(e, p.x, p.y);
      e.fireCd -= dt;
      if (e.fireCd <= 0 && d < 520) {
        for (let k = -1; k <= 1; k += 1) {
          const a = e.angle + k * 0.35;
          game.ebullets.push(makeBullet(
            e.x + Math.cos(a) * (e.radius + 6), e.y + Math.sin(a) * (e.radius + 6),
            Math.cos(a) * 260, Math.sin(a) * 260, 1, false,
          ));
        }
        game.audio.enemyShoot();
        e.fireCd = 2.6 + Math.random();
      }
      break;
    }
    case 'bomb': {
      // Bomber: crosses the field in a straight line, dropping a proximity
      // mine every 2.5 s. The mines are the area denial — they punish a
      // player who camps one spot.
      if (e.state === 'spawn') {
        e.state = 'cross';
        e.stateT = 0;
        e.targetX = Math.random() < 0.5 ? FIELD.width - 40 : 40;
        e.targetY = 80 + Math.random() * (FIELD.height - 160);
        e.vx = (e.targetX - e.x) / 4;
        e.vy = (e.targetY - e.y) / 4;
        const s = Math.hypot(e.vx, e.vy) || 1;
        e.vx = (e.vx / s) * e.speed;
        e.vy = (e.vy / s) * e.speed;
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.angle = Math.atan2(e.vy, e.vx);
      e.fireCd -= dt;
      if (e.fireCd <= 0) {
        game.mines.push(makeMine(e.x, e.y));
        game.audio.enemyShoot();
        e.fireCd = 2.5;
      }
      if (e.x < 30 || e.x > FIELD.width - 30 || e.y < 30 || e.y > FIELD.height - 30) {
        // Flown off the field: gone, no kill credit, no cores.
        e.dead = true;
      }
      break;
    }
    default: {
      e.x += e.vx * dt;
      e.y += e.vy * dt;
    }
  }

  // Soft clamp: enemies slide along the walls instead of leaving the field.
  if (e.x < e.radius) { e.x = e.radius; e.vx = Math.abs(e.vx) * 0.5; }
  if (e.x > FIELD.width - e.radius) { e.x = FIELD.width - e.radius; e.vx = -Math.abs(e.vx) * 0.5; }
  if (e.y < e.radius) { e.y = e.radius; e.vy = Math.abs(e.vy) * 0.5; }
  if (e.y > FIELD.height - e.radius) { e.y = FIELD.height - e.radius; e.vy = -Math.abs(e.vy) * 0.5; }
}

// Spawn helper used by waves.js and by the splitter death in game.js.
export function spawnEnemy(game, kind, x, y) {
  const def = game.defs[kind];
  const e = makeEnemy(kind, def, x, y, game.wave);
  game.enemies.push(e);
  return e;
}

// Boss step: three phases (four on the Broker), each with its own attack.
// Phase changes at 66% / 33% hull. Every phase change clears enemy bullets
// so the player is never killed by a pattern they could not see coming.
export function stepBoss(game, b, dt) {
  const p = game.player;
  b.t += dt;
  b.stateT += dt;
  if (b.flash > 0) b.flash -= dt;
  const hpFrac = b.hp / b.maxHp;
  const phaseNames = b.def.phases;
  const newPhase = hpFrac > 0.66 ? 0 : hpFrac > 0.33 ? 1 : 2;
  if (newPhase !== b.phase) {
    b.phase = newPhase;
    b.stateT = 0;
    b.state = phaseNames[newPhase];
    game.ebullets.length = 0;
    game.audio.bossAlarm();
    game.texts.push({
      x: b.x, y: b.y - b.radius - 20,
      str: phaseNames[newPhase].toUpperCase(), color: '#ff5340', size: 22, life: 1.4, dead: false,
    });
  }
  if (b.bossKey === 'broker' && hpFrac <= 0.33 && b.phase < 3) {
    b.phase = 3;
    b.state = 'enrage';
    b.stateT = 0;
    game.ebullets.length = 0;
    game.audio.bossAlarm();
  }

  const d = Math.hypot(p.x - b.x, p.y - b.y) || 1;
  if (b.state === 'intro') {
    // Drift to the top centre, invulnerable-ish (still hittable, just slow).
    const tx = FIELD.width / 2;
    const ty = 150;
    steerToward(b, tx, ty, dt, 90);
    capSpeed(b, 90);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.stateT > 2.2) { b.state = phaseNames[b.phase]; b.stateT = 0; }
    return;
  }

  if (b.state === 'summon') {
    // Slow hover near the top, summoning escorts every few seconds.
    const tx = FIELD.width / 2 + Math.cos(b.t * 0.5) * 320;
    const ty = 150 + Math.sin(b.t * 0.8) * 40;
    steerToward(b, tx, ty, dt, 120);
    capSpeed(b, 110);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.fireCd -= dt;
    if (b.fireCd <= 0) {
      const kinds = ['drifter', 'chaser', 'mite'];
      for (let i = 0; i < 2; i += 1) {
        spawnEnemy(game, kinds[Math.floor(Math.random() * kinds.length)],
          b.x + (Math.random() - 0.5) * 120, b.y + 60);
      }
      b.fireCd = b.phase === 3 ? 2.2 : 3.4;
    }
  } else if (b.state === 'spiral') {
    // Spiral barrage: rotating streams while drifting across the top.
    const tx = FIELD.width / 2 + Math.cos(b.t * 0.4) * 380;
    const ty = 170 + Math.sin(b.t * 0.6) * 50;
    steerToward(b, tx, ty, dt, 140);
    capSpeed(b, 130);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.fireCd -= dt;
    if (b.fireCd <= 0) {
      const base = b.t * 2.1;
      const arms = b.phase === 3 ? 5 : 3;
      for (let k = 0; k < arms; k += 1) {
        const a = base + (k * Math.PI * 2) / arms;
        game.ebullets.push(makeBullet(
          b.x + Math.cos(a) * (b.radius + 8), b.y + Math.sin(a) * (b.radius + 8),
          Math.cos(a) * 210, Math.sin(a) * 210, 1, false,
        ));
      }
      b.fireCd = b.phase === 3 ? 0.5 : 0.85;
    }
  } else if (b.state === 'charge') {
    // Charge: telegraphs (flash + aim), then lunges at the player three times.
    if (b.stateT < 0.6) {
      b.vx *= 0.9;
      b.vy *= 0.9;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle = Math.atan2(p.y - b.y, p.x - b.x);
    } else if (b.stateT < 1.1) {
      b.vx = Math.cos(b.angle) * 520;
      b.vy = Math.sin(b.angle) * 520;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    } else {
      b.stateT = 0;
      b.vx *= 0.4;
      b.vy *= 0.4;
    }
    if (b.x < b.radius) { b.x = b.radius; b.vx = Math.abs(b.vx); }
    if (b.x > FIELD.width - b.radius) { b.x = FIELD.width - b.radius; b.vx = -Math.abs(b.vx); }
    if (b.y < b.radius) { b.y = b.radius; b.vy = Math.abs(b.vy); }
    if (b.y > FIELD.height - b.radius) { b.y = FIELD.height - b.radius; b.vy = -Math.abs(b.vy); }
  } else if (b.state === 'enrage') {
    // Broker only: spiral + summon at once, faster.
    const tx = FIELD.width / 2 + Math.cos(b.t * 0.9) * 360;
    const ty = 160 + Math.sin(b.t * 1.1) * 60;
    steerToward(b, tx, ty, dt, 200);
    capSpeed(b, 170);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.fireCd -= dt;
    if (b.fireCd <= 0) {
      const base = b.t * 3.0;
      for (let k = 0; k < 5; k += 1) {
        const a = base + (k * Math.PI * 2) / 5;
        game.ebullets.push(makeBullet(
          b.x + Math.cos(a) * (b.radius + 8), b.y + Math.sin(a) * (b.radius + 8),
          Math.cos(a) * 240, Math.sin(a) * 240, 1, false,
        ));
      }
      spawnEnemy(game, 'mite', b.x + 60, b.y + 40);
      b.fireCd = 0.6;
    }
  }

  // Contact damage is resolved in game.js; the boss also rams.
  void d;
}
