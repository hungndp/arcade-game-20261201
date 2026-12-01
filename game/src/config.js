// NOVA NET — tuning, ships, upgrades, enemies and waves.
// One job: every number the rest of the game reads. Nothing here draws or moves.

export const FIELD = { width: 1280, height: 800 };
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 16,
  accel: 2400,
  maxSpeed: 340,
  drag: 0.86,
  fireInterval: 0.16,
  bulletSpeed: 720,
  bulletDamage: 1,
  dashSpeed: 980,
  dashTime: 0.14,
  dashCooldown: 1.6,
  dashIFrames: 0.32,
  bombRadius: 260,
  bombDamage: 6,
  maxBombs: 3,
  magnetRadius: 90,
  hp: 3,
};

export const COMBO = {
  window: 3.0, // seconds between kills before the chain breaks
  cap: 16, // multiplier cap
  nearMissRadius: 46, // px inside which a passing bullet pays +25
  nearMissScore: 25,
  coreScore: 10,
  coreLifetime: 9,
};

// Charged cores — the signature risk mechanic. A core left on the field
// charges: worth x1 fresh, x2 after 2.5 s, x3 after 5 s, then it expires at
// 9 s. Collect late for the payout, or lose it to a hit (hits scatter your
// banked cores back onto the field, uncharged). Greed pays; greed dies.
export const CORE_CHARGE = {
  stepSeconds: 2.5,
  maxCharge: 3,
};

// Ships the hangar sells. Each is a different way to play the same waves.
export const SHIPS = [
  {
    id: 'interceptor', name: 'INTERCEPTOR', tag: 'Balanced hunter',
    desc: 'Even hull, even guns. The ship the yard issues to every rookie.',
    speed: 1.0, hull: 3, damage: 1.0, fire: 1.0, magnet: 1.0, cost: 0,
  },
  {
    id: 'dart', name: 'DART', tag: 'Fast, fragile',
    desc: 'Half the hull, twice the hurry. Dash recharges 40% faster.',
    speed: 1.35, hull: 2, damage: 0.9, fire: 1.15, magnet: 0.9, cost: 120,
    dashCooldown: 0.6,
  },
  {
    id: 'bulwark', name: 'BULWARK', tag: 'Slow, armoured',
    desc: 'A flying foundry. One extra hull plate, wider net, slower turn.',
    speed: 0.82, hull: 4, damage: 1.2, fire: 0.9, magnet: 1.3, cost: 180,
  },
];

// Upgrade tracks: 6 tracks x 4 tiers, bought with banked cores between runs.
export const UPGRADES = [
  { id: 'rapid', name: 'RAPID CYCLER', desc: '+12% fire rate per tier', costs: [40, 90, 160, 260] },
  { id: 'damage', name: 'HEAVY ROUNDS', desc: '+1 bullet damage per tier', costs: [60, 130, 220, 340] },
  { id: 'hull', name: 'ABLATIVE PLATE', desc: '+1 hull per tier', costs: [50, 110, 190, 300] },
  { id: 'magnet', name: 'TRACTOR WEB', desc: '+35% core pickup radius per tier', costs: [30, 70, 130, 210] },
  { id: 'dash', name: 'SLIP DRIVE', desc: '-15% dash cooldown per tier', costs: [35, 80, 140, 230] },
  { id: 'bombs', name: 'NOVA RACK', desc: '+1 bomb capacity per tier', costs: [45, 100, 170, 280] },
];

// Pilot ranks, earned on lifetime best score.
export const RANKS = [
  { score: 0, name: 'CADET' },
  { score: 5000, name: 'PILOT' },
  { score: 15000, name: 'HUNTER' },
  { score: 35000, name: 'ACE' },
  { score: 70000, name: 'LEGEND' },
];

// Enemy kinds. ai is the state machine each one runs; every kind reads differently.
export const ENEMIES = {
  drifter: {
    name: 'DRIFTER', hp: 1, speed: 70, radius: 15, score: 50, cores: 1,
    color: '#7ef0c1', ai: 'wander',
  },
  chaser: {
    name: 'CHASER', hp: 2, speed: 150, radius: 16, score: 100, cores: 2,
    color: '#ff5d73', ai: 'chase',
  },
  weaver: {
    name: 'WEAVER', hp: 2, speed: 120, radius: 15, score: 150, cores: 2,
    color: '#ffb84d', ai: 'strafe',
  },
  splitter: {
    name: 'SPLITTER', hp: 3, speed: 90, radius: 22, score: 150, cores: 2,
    color: '#c78bff', ai: 'split',
  },
  sniper: {
    name: 'SNIPER', hp: 2, speed: 60, radius: 14, score: 200, cores: 3,
    color: '#ff7ad9', ai: 'snipe',
  },
  dasher: {
    name: 'DASHER', hp: 2, speed: 110, radius: 16, score: 200, cores: 3,
    color: '#ff5340', ai: 'lunge',
  },
  orbiter: {
    name: 'ORBITER', hp: 3, speed: 130, radius: 17, score: 250, cores: 3,
    color: '#4dd7ff', ai: 'orbit',
  },
  bomber: {
    name: 'BOMBER', hp: 2, speed: 100, radius: 16, score: 250, cores: 3,
    color: '#ff9d4d', ai: 'bomb',
  },
  mite: {
    name: 'MITE', hp: 1, speed: 190, radius: 9, score: 25, cores: 0,
    color: '#d8a7ff', ai: 'chase',
  },
};

// Bosses: one at wave 5, one at wave 10, the Broker at wave 12. Three
// distinct hulks — wave 10 is never a repeat of wave 5.
export const BOSSES = {
  leviathan: {
    name: 'SALVAGE LEVIATHAN', hp: 220, radius: 54, score: 5000, color: '#ff5340',
    phases: ['summon', 'spiral', 'charge'],
  },
  warden: {
    name: 'SCRAP WARDEN', hp: 320, radius: 58, score: 8000, color: '#c78bff',
    phases: ['spiral', 'summon', 'charge'],
  },
  broker: {
    name: 'THE BROKER', hp: 420, radius: 62, score: 12000, color: '#ffd94d',
    phases: ['summon', 'spiral', 'charge', 'enrage'],
  },
};

// Wave director: composition per wave. count scales with wave, mix shifts toward
// the harder kinds; waves 5 / 10 / 12 are boss waves with a light escort.
export const WAVES = 12;
export function waveComposition(wave) {
  const table = [
    ['drifter'],
    ['drifter', 'chaser'],
    ['drifter', 'chaser', 'weaver'],
    ['chaser', 'weaver', 'splitter'],
    ['drifter', 'chaser', 'weaver', 'sniper'],
    ['weaver', 'splitter', 'dasher', 'bomber'],
    ['chaser', 'dasher', 'orbiter', 'bomber'],
    ['weaver', 'sniper', 'orbiter', 'splitter', 'bomber'],
    ['chaser', 'dasher', 'sniper', 'orbiter', 'bomber'],
    ['splitter', 'orbiter', 'dasher', 'sniper'],
    ['weaver', 'orbiter', 'dasher', 'chaser', 'sniper', 'bomber'],
    ['drifter', 'chaser', 'weaver', 'splitter', 'sniper', 'dasher', 'orbiter', 'bomber'],
  ];
  const kinds = table[Math.min(wave, WAVES) - 1];
  const count = 6 + wave * 3;
  const out = [];
  for (let i = 0; i < count; i += 1) out.push(kinds[i % kinds.length]);
  return out;
}
export function bossForWave(wave) {
  if (wave === 5) return 'leviathan';
  if (wave === 10) return 'warden';
  if (wave === 12) return 'broker';
  return null;
}

// Power-up drops: kind, weight, colour, what it does (game.js applies it).
export const POWERUPS = [
  { kind: 'spread', weight: 22, color: '#4dd7ff', label: 'SPREAD SHOT' },
  { kind: 'rapid', weight: 20, color: '#ffe14d', label: 'RAPID FIRE' },
  { kind: 'shield', weight: 16, color: '#7ef0c1', label: 'SHIELD' },
  { kind: 'magnet', weight: 14, color: '#c78bff', label: 'TRACTOR' },
  { kind: 'bomb', weight: 12, color: '#ff5340', label: '+1 BOMB' },
  { kind: 'slow', weight: 10, color: '#9db4ff', label: 'SLOW-MO' },
  { kind: 'life', weight: 6, color: '#ff7ad9', label: 'EXTRA LIFE' },
];
export const DROP_CHANCE = 0.16;

// Feats (medals) the run ledger tracks.
export const FEATS = [
  { id: 'first-blood', name: 'FIRST BLOOD', desc: 'Score your first kill' },
  { id: 'chain-10', name: 'CHAIN x10', desc: 'Reach a x10 combo' },
  { id: 'chain-16', name: 'CHAIN x16', desc: 'Reach the max x16 combo' },
  { id: 'boss-5', name: 'LEVIATHAN DOWN', desc: 'Break the wave-5 boss' },
  { id: 'boss-10', name: 'WARDEN DOWN', desc: 'Break the wave-10 boss' },
  { id: 'boss-12', name: 'BROKER DOWN', desc: 'Break the Broker on wave 12' },
  { id: 'no-hit-wave', name: 'UNTOUCHED', desc: 'Clear a wave without taking a hit' },
  { id: 'rich', name: 'CORE BARON', desc: 'Bank 100 cores in one run' },
  { id: 'near-miss-10', name: 'THREADER', desc: '10 near-misses in one run' },
  { id: 'pacifist-bomb', name: 'NOVA SWEEP', desc: 'Destroy 6+ enemies with one bomb' },
  { id: 'survivor', name: 'TWELVE WAVES', desc: 'Clear all 12 waves' },
];
