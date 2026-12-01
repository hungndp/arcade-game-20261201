// Meta-progression: everything that survives a run, in localStorage.
// Records, banked cores, owned ships, bought upgrades, earned feats, ranks.
import { SHIPS, UPGRADES, FEATS, RANKS } from './config.js';

const KEY = 'novanet-save-v1';

export function defaultSave() {
  return {
    bestScore: 0,
    bestWave: 0,
    totalCores: 0, // lifetime banked cores, the hangar currency
    bank: 0, // spendable cores
    runs: 0,
    kills: 0,
    shipsOwned: ['interceptor'],
    ship: 'interceptor',
    upgrades: {}, // track id -> tier owned (0..4)
    feats: [], // feat ids earned
    recentScores: [], // last 5 run scores, best first
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw);
    const save = defaultSave();
    for (const key of Object.keys(save)) {
      if (parsed[key] !== undefined) save[key] = parsed[key];
    }
    return save;
  } catch {
    return defaultSave();
  }
}

export function storeSave(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Storage full or blocked: the run still counts, it just is not kept.
  }
}

export function shipById(id) {
  return SHIPS.find((s) => s.id === id) || SHIPS[0];
}

export function upgradeTier(save, trackId) {
  return save.upgrades[trackId] || 0;
}

export function upgradeCost(trackId, tier) {
  const track = UPGRADES.find((u) => u.id === trackId);
  if (!track || tier >= track.costs.length) return null;
  return track.costs[tier];
}

export function buyUpgrade(save, trackId) {
  const tier = upgradeTier(save, trackId);
  const cost = upgradeCost(trackId, tier);
  if (cost === null || save.bank < cost) return false;
  save.bank -= cost;
  save.upgrades[trackId] = tier + 1;
  storeSave(save);
  return true;
}

export function buyShip(save, shipId) {
  const ship = shipById(shipId);
  if (save.shipsOwned.includes(shipId)) return true;
  if (save.bank < ship.cost) return false;
  save.bank -= ship.cost;
  save.shipsOwned.push(shipId);
  storeSave(save);
  return true;
}

export function rankForScore(score) {
  let rank = RANKS[0];
  for (const r of RANKS) {
    if (score >= r.score) rank = r;
  }
  return rank;
}

export function earnFeat(save, featId) {
  if (save.feats.includes(featId)) return false;
  save.feats.push(featId);
  storeSave(save);
  return true;
}

export function featById(id) {
  return FEATS.find((f) => f.id === id);
}

// Called at run end: folds the run ledger into the save and returns what
// changed, so the game-over screen can show it.
export function recordRun(save, run) {
  const changes = { newBest: false, feats: [], banked: run.coresBanked };
  if (run.score > save.bestScore) {
    save.bestScore = run.score;
    changes.newBest = true;
  }
  if (run.wave > save.bestWave) save.bestWave = run.wave;
  save.totalCores += run.coresBanked;
  save.bank += run.coresBanked;
  save.runs += 1;
  save.kills += run.kills;
  save.recentScores.push(run.score);
  save.recentScores.sort((a, b) => b - a);
  save.recentScores = save.recentScores.slice(0, 5);
  for (const featId of run.feats) {
    if (earnFeat(save, featId)) changes.feats.push(featId);
  }
  storeSave(save);
  return changes;
}
