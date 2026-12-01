// Wave director: builds each wave's spawn queue, feeds enemies in over
// time, and calls the wave-clear / boss hooks. One job: pacing.
import { FIELD, WAVES, waveComposition, bossForWave, BOSSES } from './config.js';
import { makeBoss } from './entities.js';
import { spawnEnemy } from './enemies.js';

export class WaveDirector {
  constructor(game) {
    this.game = game;
    this.queue = [];
    this.spawnT = 0;
    this.spawnInterval = 0.9;
    this.bossSpawned = false;
    this.phase = 'idle'; // idle | intro | active | clear
    this.phaseT = 0;
    this.wave = 0;
  }

  startWave(wave) {
    this.wave = wave;
    this.phase = 'intro';
    this.phaseT = 0;
    this.bossSpawned = false;
    this.queue = waveComposition(wave);
    this.spawnInterval = Math.max(0.35, 0.95 - wave * 0.05);
    this.spawnT = 0;
  }

  // Edge spawn: enemies enter from a random field edge, never on top of the
  // player, so the first seconds of a wave are fair.
  spawnOne(kind) {
    const game = this.game;
    const p = game.player;
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 8; tries += 1) {
      const edge = Math.floor(Math.random() * 4);
      if (edge === 0) { x = 40 + Math.random() * (FIELD.width - 80); y = 40; }
      if (edge === 1) { x = 40 + Math.random() * (FIELD.width - 80); y = FIELD.height - 40; }
      if (edge === 2) { x = 40; y = 40 + Math.random() * (FIELD.height - 80); }
      if (edge === 3) { x = FIELD.width - 40; y = 40 + Math.random() * (FIELD.height - 80); }
      const d = Math.hypot(x - p.x, y - p.y);
      if (d > 260) break;
    }
    spawnEnemy(game, kind, x, y);
  }

  update(dt) {
    const game = this.game;
    this.phaseT += dt;
    if (this.phase === 'intro') {
      if (this.phaseT > 1.6) {
        this.phase = 'active';
        this.phaseT = 0;
        const bossKey = bossForWave(this.wave);
        if (bossKey && !this.bossSpawned) {
          const def = BOSSES[bossKey];
          const boss = makeBoss(bossKey, def, FIELD.width / 2, -80);
          game.boss = boss;
          game.enemies.push(boss);
          this.bossSpawned = true;
          game.audio.bossAlarm();
          game.onBossSpawn(boss);
        }
      }
      return;
    }
    if (this.phase === 'active') {
      if (this.queue.length > 0) {
        this.spawnT -= dt;
        const alive = game.enemies.length;
        const cap = 10 + this.wave; // never more than this many live at once
        if (this.spawnT <= 0 && alive < cap) {
          this.spawnOne(this.queue.shift());
          this.spawnT = this.spawnInterval;
        }
      } else if (game.enemies.length === 0) {
        this.phase = 'clear';
        this.phaseT = 0;
        game.onWaveClear();
      }
    }
    if (this.phase === 'clear') {
      if (this.phaseT > 2.0) {
        if (this.wave >= WAVES) {
          game.onRunComplete();
        } else {
          this.startWave(this.wave + 1);
          game.onWaveStart(this.wave);
        }
      }
    }
  }
}
