// Entities: the player ship, bullets, particles, pickups and floating text.
// One job: the moving things and their small behaviours. AI lives in enemies.js,
// the rules that kill them live in game.js.
import { FIELD } from './config.js';

export function makePlayer(ship, upgrades, x, y) {
  const hullBonus = upgrades.hull || 0;
  const dashBonus = upgrades.dash || 0;
  return {
    x, y, vx: 0, vy: 0, angle: -Math.PI / 2,
    radius: 16,
    hp: ship.hull + hullBonus,
    maxHp: ship.hull + hullBonus,
    speed: 340 * ship.speed,
    damage: ship.damage + (upgrades.damage || 0),
    fireInterval: 0.16 / (ship.fire * (1 + 0.12 * (upgrades.rapid || 0))),
    dashCooldown: 1.6 * (ship.dashCooldown || 1) * Math.pow(0.85, upgrades.dash || 0),
    magnetRadius: 90 * ship.magnet * (1 + 0.35 * (upgrades.magnet || 0)),
    maxBombs: 3 + (upgrades.bombs || 0),
    bombs: 3 + (upgrades.bombs || 0),
    fireCd: 0,
    dashCd: 0,
    dashTime: 0,
    dashX: 0,
    dashY: 0,
    iFrames: 0,
    shieldUntil: 0,
    spreadUntil: 0,
    rapidUntil: 0,
    magnetUntil: 0,
    slowUntil: 0,
    alive: true,
    thrust: 0,
  };
}

export function makeBullet(x, y, vx, vy, damage, friendly) {
  return {
    x, y, vx, vy, damage, friendly,
    radius: friendly ? 5 : 6,
    life: 1.6,
    dead: false,
    grazed: false,
  };
}

export function makeEnemy(kind, def, x, y, wave) {
  const hpScale = 1 + Math.floor((wave - 1) / 4);
  return {
    kind, def,
    x, y, vx: 0, vy: 0,
    angle: Math.random() * Math.PI * 2,
    radius: def.radius,
    hp: def.hp + (hpScale - 1) * (def.hp >= 3 ? 1 : 0),
    maxHp: def.hp + (hpScale - 1) * (def.hp >= 3 ? 1 : 0),
    speed: def.speed * (1 + Math.min(0.5, (wave - 1) * 0.04)),
    state: 'spawn',
    stateT: 0,
    fireCd: 1 + Math.random(),
    t: Math.random() * 10,
    flash: 0,
    dead: false,
    score: def.score,
    // AI scratch space, per-kind.
    orbitDir: Math.random() < 0.5 ? 1 : -1,
    targetX: x,
    targetY: y,
  };
}

export function makeBoss(key, def, x, y) {
  return {
    kind: 'boss', bossKey: key, def,
    x, y, vx: 0, vy: 0,
    angle: Math.PI / 2,
    radius: def.radius,
    hp: def.hp,
    maxHp: def.hp,
    speed: 70,
    state: 'intro',
    stateT: 0,
    phase: 0,
    fireCd: 1.5,
    t: 0,
    flash: 0,
    dead: false,
    score: def.score,
    orbitDir: 1,
    targetX: x,
    targetY: y,
  };
}

export function makeParticle(x, y, vx, vy, life, color, size) {
  return { x, y, vx, vy, life, maxLife: life, color, size, dead: false };
}

export function burst(particles, x, y, color, count, speed) {
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.7);
    particles.push(makeParticle(
      x, y, Math.cos(a) * s, Math.sin(a) * s,
      0.4 + Math.random() * 0.5, color, 2 + Math.random() * 3,
    ));
  }
}

export function makePickup(x, y, kind, color, label) {
  return {
    x, y, kind, color, label,
    vx: (Math.random() - 0.5) * 40,
    vy: (Math.random() - 0.5) * 40,
    radius: 13,
    life: 12,
    dead: false,
    t: Math.random() * 10,
  };
}

export function makeCore(x, y, value) {
  return {
    x, y, value,
    vx: (Math.random() - 0.5) * 120,
    vy: (Math.random() - 0.5) * 120,
    radius: 7,
    life: 9,
    age: 0, // seconds on the field; drives the charge (see CORE_CHARGE)
    charge: 1, // 1 -> 3 as the core charges; multiplies score and bank
    dead: false,
    t: Math.random() * 10,
  };
}

export function makeText(x, y, str, color, size) {
  return { x, y, str, color, size: size || 16, life: 1.1, dead: false };
}

// A proximity mine, dropped by bombers. Arms after 0.5 s, blinks faster as
// its 3 s fuse runs down, then detonates: 1 hull inside 90 px.
export function makeMine(x, y) {
  return {
    x, y, radius: 12, timer: 3.0, armed: false, armT: 0.5,
    dead: false, t: Math.random() * 10,
  };
}

// Shared motion helpers: keep things inside the field, advance a timed list.
export function clampToField(e, margin) {
  const m = margin || 0;
  if (e.x < m) e.x = m;
  if (e.x > FIELD.width - m) e.x = FIELD.width - m;
  if (e.y < m) e.y = m;
  if (e.y > FIELD.height - m) e.y = FIELD.height - m;
}

export function stepList(list, dt, fn) {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i];
    fn(item, dt);
    if (item.dead) list.splice(i, 1);
  }
}

export function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}
