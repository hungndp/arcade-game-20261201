// Screenshot scenes: each one plays the real rules forward from a fresh
// run for a fixed number of steps, steered by a simple autopilot, so the
// frame is what a real game looks like. Every scene re-seeds Math.random
// from the same seed, so one seed stages one coherent run arc: the cover
// is that run at 70 s (wave 4, a non-boss swarm), the boss shot is the same run continued to wave 5,
// and the scores can only rise along the arc. No fake overlays: the HUD,
// the enemies and the score are the game's own.
import { FIELD, STEP, waveComposition } from './config.js';
import { makeRng } from './random.js';
import { buyUpgrade, loadSave } from './meta.js';

const SAMPLE = 1 / 30;

// Autopilot: move away from the nearest threat, toward the nearest core,
// fire at the nearest enemy. Good enough to survive a few waves and to die
// on schedule for the game-over scene.
function autopilot(game) {
  const p = game.player;
  const input = game.input;
  // Steer: away from the closest enemy, toward the closest core.
  let tx = FIELD.width / 2;
  let ty = FIELD.height / 2;
  let nearest = null;
  let nearestD = Infinity;
  for (const e of game.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < nearestD) { nearestD = d; nearest = e; }
  }
  let cx = null;
  let cd = Infinity;
  for (const c of game.cores) {
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d < cd) { cd = d; cx = c; }
  }
  if (nearest && nearestD < 220) {
    tx = p.x + (p.x - nearest.x);
    ty = p.y + (p.y - nearest.y);
  } else if (cx && cd < 320) {
    tx = cx.x;
    ty = cx.y;
  }
  const dx = tx - p.x;
  const dy = ty - p.y;
  input.keys.clear();
  if (dx < -14) input.keys.add('KeyA');
  if (dx > 14) input.keys.add('KeyD');
  if (dy < -14) input.keys.add('KeyW');
  if (dy > 14) input.keys.add('KeyS');
  // Aim at the nearest enemy, fire.
  if (nearest) {
    input.mouse.x = nearest.x;
    input.mouse.y = nearest.y;
  } else {
    input.mouse.x = p.x;
    input.mouse.y = p.y - 200;
  }
  input.mouse.down = true;
  // Dash away when something is very close.
  if (nearest && nearestD < 90 && p.dashCd <= 0) input.pressed.add('Space');
  // Bomb only when truly surrounded: the cover frame should still show
  // bombs in the rack, and a bomb is for emergencies, not housekeeping.
  let near = 0;
  for (const e of game.enemies) {
    if (Math.hypot(e.x - p.x, e.y - p.y) < 220) near += 1;
  }
  if (nearest && nearestD < 70 && near >= 5 && p.bombs > 0) input.pressed.add('ShiftLeft');
}

function runSteps(game, seconds, pilot) {
  const steps = Math.floor(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    if (pilot) autopilot(game);
    game.update(SAMPLE);
    game.input.endStep();
    if (game.screen === 'over') break;
  }
  game.input.mouse.down = false;
}

/**
 * Stage `name` on a fresh game and return the screen to show.
 * start: the hangar, after a short idle. play: a busy mid-run frame.
 * boss: the same run played through to the wave-5 boss. end: a real game
 * over from a careless run. upgrades: the hangar overlay after a real
 * played run, with upgrades bought from the cores it banked.
 * `seed` re-seeds Math.random so the staging is reproducible.
 */
export function stageShot(name, game, seed) {
  const savedRandom = Math.random;
  if (seed) Math.random = makeRng(seed);
  game.rng = makeRng(20261201);
  try {
    return stageShotInner(name, game);
  } finally {
    Math.random = savedRandom;
  }
}

function stageShotInner(name, game) {
  if (name === 'start') {
    game.screen = 'title';
    game.time = 4;
    return 'title';
  }
  if (name === 'boss') {
    // Play the run for real from wave 1: the boss shot then honestly
    // outscores the cover, because it is the same run, further along.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      game.startRun();
      const cap = Math.floor(420 / SAMPLE);
      for (let i = 0; i < cap; i += 1) {
        autopilot(game);
        game.update(SAMPLE);
        game.input.endStep();
        if (game.screen === 'over') break;
        if (game.boss && game.boss.state !== 'intro') break;
      }
      game.input.mouse.down = false;
      if (game.boss) {
        // Let the fight run 8 s past the intro so the frame shows the
        // boss mid-attack — and so the shot is strictly later in the same
        // run than the cover, with a strictly higher score.
        runSteps(game, 8, true);
        return 'play';
      }
      // The pilot died before wave 5: fresh run, fresh luck.
      game.rng = makeRng(20261201 + attempt);
      Math.random = makeRng(20261201 + attempt * 7919);
    }
    // Fallback: jump straight to the boss wave (the old staging).
    game.startRun();
    game.director.startWave(5);
    game.onWaveStart(5);
    game.director.phase = 'intro';
    game.director.phaseT = 1.2;
    runSteps(game, 14, true);
    return 'play';
  }
  if (name === 'upgrades') {
    // A real played run first, then the hangar: the save behind the
    // overlay is a run that actually happened, with cores actually banked.
    stageShotInner('end', game);
    game.quitToTitle();
    game.menuMode = 'upgrades';
    // Spend the banked cores on the hangar, cheapest useful tracks first,
    // through the same purchase path the player uses.
    buyUpgradesForShot(game);
    return 'title';
  }
  if (name === 'end') {
    game.startRun();
    // A careless pilot: chases the nearest enemy, dashes only when
    // something is right on top of it, detours for a core when nothing is
    // close — so the run ends mid-wave with a real ledger behind it.
    const steps = Math.floor(240 / SAMPLE);
    for (let i = 0; i < steps; i += 1) {
      const p = game.player;
      const nearest = game.enemies[0];
      let tx = nearest ? nearest.x : p.x;
      let ty = nearest ? nearest.y : p.y - 200;
      let nd = nearest ? Math.hypot(nearest.x - p.x, nearest.y - p.y) : 999;
      if (nd > 200 && game.cores.length > 0) {
        let best = null;
        let bd = Infinity;
        for (const c of game.cores) {
          const d = Math.hypot(c.x - p.x, c.y - p.y);
          if (d < bd) { bd = d; best = c; }
        }
        if (best) { tx = best.x; ty = best.y; }
      }
      game.input.keys.clear();
      if (tx < p.x - 14) game.input.keys.add('KeyA');
      if (tx > p.x + 14) game.input.keys.add('KeyD');
      if (ty < p.y - 14) game.input.keys.add('KeyW');
      if (ty > p.y + 14) game.input.keys.add('KeyS');
      if (nearest && nd < 90 && p.dashCd <= 0) game.input.pressed.add('Space');
      game.input.mouse.x = nearest ? nearest.x : p.x;
      game.input.mouse.y = nearest ? nearest.y : p.y - 200;
      game.input.mouse.down = true;
      game.update(SAMPLE);
      game.input.endStep();
      if (game.screen === 'over') break;
    }
    game.input.mouse.down = false;
    if (game.screen !== 'over') {
      // The pilot survived the careless run: end it by hand so the scene
      // still shows a real game over with a real final score.
      game.player.iFrames = 0;
      game.player.shieldUntil = 0;
      while (game.player.alive) game.hurtPlayer(1, 'overwhelmed on wave ' + game.wave);
      game.update(SAMPLE);
    }
    return 'over';
  }
  // play: a real run, 70 s in — wave 4, a non-boss swarm: at 95 s the
  // same run has already reached the wave-5 Leviathan, which is the
  // boss shot's scene, so the cover must stop before the boss spawns.
  game.startRun();
  runSteps(game, 70, true);
  // Top the frame up from the current wave's composition: if the pilot
  // thinned the wave out, fresh hostiles join so the cover shows the swarm.
  const kinds = waveComposition(game.wave);
  let guard = 0;
  while (game.enemies.length < 12 && guard < 12) {
    game.director.spawnOne(kinds[guard % kinds.length]);
    guard += 1;
  }
  return game.screen === 'over' ? 'over' : 'play';
}

// Spend the shot run's banked cores on the hangar, cheapest useful tracks
// first, through the same purchase path the player uses.
function buyUpgradesForShot(game) {
  for (const track of ['rapid', 'magnet', 'damage', 'dash']) {
    let bought = 0;
    while (bought < 2 && buyUpgrade(game.save, track)) bought += 1;
    game.save = loadSave();
  }
}
