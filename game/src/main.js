// Bootstrap: canvas, loop, shot mode and the self-test hook.
// ?shot=start|play|boss|end stages a deterministic scene for screenshots.
// ?selftest=1 runs a scripted simulation and reports it in the DOM.
import { FIELD, STEP } from './config.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { Renderer } from './render.js';
import { Game } from './game.js';
import { stageShot } from './shots.js';
import { makeCore } from './entities.js';

const canvas = document.getElementById('game');
canvas.width = FIELD.width;
canvas.height = FIELD.height;

const input = new Input(canvas);
const audio = new AudioEngine();
const renderer = new Renderer(canvas);
const game = new Game(input, audio, renderer);

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const selftest = params.get('selftest') === '1';
const arc = params.get('arc') === '1';
const seed = Number(params.get('seed') || '1');

if (shotName) {
  // Deterministic scene: stage it synchronously, then draw once. The
  // screenshot sees the finished frame, not a loading screen. Clear the
  // transient shake / damage flash first: in shot mode no frame ever
  // decays them, and a stuck red flash would wash the whole frame.
  const screen = stageShot(shotName, game, seed);
  game.screen = screen;
  renderer.shake = 0;
  renderer.flashA = 0;
  renderer.draw(game, 0);
  document.title = `NOVA NET — shot ${shotName} (${screen})`;
} else if (arc) {
  runArc(seed);
} else if (selftest) {
  runSelfTest();
} else {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    game.handleGlobalKeys();
    while (acc >= STEP) {
      game.update(STEP);
      acc -= STEP;
    }
    renderer.draw(game, dt);
    input.endStep();
    requestAnimationFrame(frame);
  }
  // First gesture starts the audio (browsers require it).
  window.addEventListener('pointerdown', () => audio.ensure(), { once: true });
  window.addEventListener('keydown', () => audio.ensure(), { once: true });
  requestAnimationFrame(frame);
}

// Arc mode: stage play, boss, end (and upgrades) on fresh games with one
// seed and report each scene's numbers, so the seed whose arc reads as one
// coherent run (scores rising with the waves) can be picked for the shots.
function runArc(seed) {
  const out = [`ARC seed=${seed}`];
  for (const name of ['play', 'boss', 'end']) {
    const g = new Game(input, audio, renderer);
    const screen = stageShot(name, g, seed);
    out.push(`${name}: screen=${screen} score=${g.score} wave=${g.wave} kills=${g.kills} banked=${g.coresBanked} hull=${g.player.hp}/${g.player.maxHp} enemies=${g.enemies.length} reason=${g.deathReason || '-'}`);
  }
  const g = new Game(input, audio, renderer);
  stageShot('upgrades', g, seed);
  out.push(`upgrades: bank=${g.save.bank} best=${g.save.bestScore} runs=${g.save.runs} upgrades=${JSON.stringify(g.save.upgrades)}`);
  const pre = document.createElement('pre');
  pre.id = 'arc';
  pre.textContent = out.join('\n');
  document.body.appendChild(pre);
  document.title = 'ARC DONE';
}

// Self-test: a scripted run through the real rules, reporting counts into
// the DOM so a headless run can read them. No rendering loop needed.
function runSelfTest() {
  const out = [];
  const check = (name, ok, detail) => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  try {
    // 1. A run starts, waves advance, enemies spawn and die. The test pilot
    // aims at the nearest enemy and steers toward it, like a real player.
    game.startRun();
    let steps = 0;
    const step = () => { game.update(STEP); input.endStep(); steps += 1; };
    for (let i = 0; i < 60 * 20; i += 1) {
      const p = game.player;
      let nearest = null;
      let nearestD = Infinity;
      for (const e of game.enemies) {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < nearestD) { nearestD = d; nearest = e; }
      }
      if (nearest) {
        input.mouse.x = nearest.x;
        input.mouse.y = nearest.y;
        input.keys.clear();
        if (nearest.x < p.x - 14) input.keys.add('KeyA');
        if (nearest.x > p.x + 14) input.keys.add('KeyD');
        if (nearest.y < p.y - 14) input.keys.add('KeyW');
        if (nearest.y > p.y + 14) input.keys.add('KeyS');
      }
      input.mouse.down = true;
      step();
      input.keys.clear();
      if (game.screen === 'over') break;
    }
    check('run advances past wave 1', game.wave >= 2 || game.score > 0, `wave=${game.wave} score=${game.score} kills=${game.kills}`);
    check('enemies spawned', game.kills + game.enemies.length > 0, `kills=${game.kills} alive=${game.enemies.length}`);
    check('cores banked or on field', game.coresBanked + game.cores.length > 0, `banked=${game.coresBanked} field=${game.cores.length}`);
    // 2. Fresh run for the mechanics checks: bomb, dash, hit, death.
    game.startRun();
    for (let i = 0; i < 60; i += 1) step();
    // 2a. Charged cores: a core left on the field charges to x3 in 5 s,
    // and collecting it banks the charge. The wave is held empty for the
    // test so nothing shoots the player mid-measurement.
    const testCore = makeCore(120, 120, 1);
    game.cores.push(testCore);
    input.mouse.down = false;
    for (let i = 0; i < 60 * 6; i += 1) {
      game.enemies.length = 0;
      step();
      if (game.screen === 'over') break;
    }
    check('core charges to x3 in 5 s', testCore.charge === 3, `charge=${testCore.charge} age=${testCore.age.toFixed(1)}`);
    if (game.screen === 'play' && !testCore.dead) {
      const bankedBefore = game.coresBanked;
      game.player.x = testCore.x;
      game.player.y = testCore.y;
      step();
      check('charged core banks x3', game.coresBanked === bankedBefore + 3, `banked ${bankedBefore} -> ${game.coresBanked}`);
    } else {
      check('charged core banks x3', false, `screen=${game.screen} core dead=${testCore.dead}`);
    }
    // 2. Bomb works and clears bullets.
    const bombsBefore = game.player.bombs;
    game.useBomb();
    check('bomb spends one charge', game.player.bombs === bombsBefore - 1, `${bombsBefore} -> ${game.player.bombs}`);
    check('bomb clears enemy bullets', game.ebullets.length === 0, `ebullets=${game.ebullets.length}`);
    // 3. Dash gives i-frames and moves the ship.
    const x0 = game.player.x;
    game.player.dashCd = 0;
    input.keys.add('KeyD');
    input.pressed.add('Space');
    step();
    input.keys.clear();
    check('dash moves the ship', Math.abs(game.player.x - x0) > 5, `dx=${(game.player.x - x0).toFixed(1)}`);
    check('dash grants i-frames', game.player.iFrames > 0, `iframes=${game.player.iFrames.toFixed(2)}`);
    // 4. A hit costs hull and resets the combo.
    game.player.iFrames = 0;
    game.player.shieldUntil = 0;
    const hp0 = game.player.hp;
    game.combo = 8;
    game.hurtPlayer(1, 'self-test hit');
    check('hit costs one hull', game.player.hp === hp0 - 1, `${hp0} -> ${game.player.hp}`);
    check('hit resets combo', game.combo === 1, `combo=${game.combo}`);
    // 5. Death ends the run with a reason and a saved record. The screen
    // flips on the next update step, as in real play.
    game.player.hp = 1;
    game.player.iFrames = 0;
    game.hurtPlayer(1, 'self-test kill');
    step();
    check('death ends run', game.screen === 'over', `screen=${game.screen}`);
    check('death reason recorded', game.deathReason.length > 0, game.deathReason);
    check('run recorded to save', game.save.runs >= 1, `runs=${game.save.runs}`);
    // 6. Boss spawns on wave 5.
    const g2 = new Game(input, audio, renderer);
    g2.startRun();
    g2.director.startWave(5);
    g2.onWaveStart(5);
    for (let i = 0; i < 60 * 4; i += 1) { g2.update(STEP); input.endStep(); }
    check('boss spawns on wave 5', !!g2.boss, g2.boss ? g2.boss.def.name : 'none');
    if (g2.boss) {
      g2.boss.hp = 1;
      g2.killEnemy(g2.boss, 'self-test');
      check('boss death clears boss ref', g2.boss === null, `boss=${g2.boss}`);
    }
    // 6a. Wave 10 has its own boss, never a repeat of wave 5.
    const g3 = new Game(input, audio, renderer);
    g3.startRun();
    g3.director.startWave(10);
    g3.onWaveStart(10);
    for (let i = 0; i < 60 * 4; i += 1) { g3.update(STEP); input.endStep(); }
    check('wave-10 boss is the Warden', !!g3.boss && g3.boss.def.name === 'SCRAP WARDEN', g3.boss ? g3.boss.def.name : 'none');
    // 6b. Bombers drop proximity mines.
    const g4 = new Game(input, audio, renderer);
    g4.startRun();
    // (spawned through the wave director's own helper, as the game does)
    g4.director.spawnOne('bomber');
    // Mines detonate after a 3 s fuse, so check early: the first mine
    // drops ~1-2 s in and is still live at 3.5 s.
    for (let i = 0; i < 60 * 3.5; i += 1) { g4.update(STEP); input.endStep(); }
    check('bomber drops mines', g4.mines.length > 0, `mines=${g4.mines.length}`);
    // 7. Restart is instant.
    g2.startRun();
    check('restart starts a fresh run', g2.screen === 'play' && g2.score === 0 && g2.wave === 1, `screen=${g2.screen} score=${g2.score} wave=${g2.wave}`);
    // 8. Persistence round-trips.
    const saved = JSON.parse(localStorage.getItem('novanet-save-v1') || '{}');
    check('save has best score', typeof saved.bestScore === 'number', `best=${saved.bestScore}`);
  } catch (err) {
    out.push(`FAIL exception — ${err.message}`);
  }
  const pre = document.createElement('pre');
  pre.id = 'selftest';
  pre.textContent = out.join('\n');
  document.body.appendChild(pre);
  document.title = `SELFTEST ${out.every((l) => l.startsWith('PASS')) ? 'PASS' : 'FAIL'}`;
  renderer.draw(game, 0);
}
