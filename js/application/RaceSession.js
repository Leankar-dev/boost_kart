import { KARTS, getKart } from '../domain/catalog/karts.js';
import { TrackPath } from '../domain/race/TrackPath.js';
import { Race, STEP } from '../domain/race/Race.js';

const PLAYER_SLOT = 3;
const SNAPSHOT = ['x', 'y', 'z', 'theta', 'moveDir'];

/** Caso de uso: conduzir uma corrida do grid ao resultado, com pausa e passo fixo. */
export class RaceSession {
  /**
   * @param {{ track: object, settings: object, input?: import('./ports.js').InputPort, demo?: boolean }} opts
   * `demo` cria uma corrida só de bots, sem fim, para o fundo do menu.
   */
  constructor({ track, settings, input = null, demo = false }) {
    this.track = track; this.input = input; this.demo = demo; this.settings = settings;
    this.path = new TrackPath(track);
    this.paused = false; this.acc = 0; this.alpha = 0;
    this.listeners = [];

    const mine = getKart(settings.kartId);
    const entries = KARTS.filter((k) => demo || k !== mine).map((def) => ({ def, name: def.name }));
    if (!demo) entries.splice(PLAYER_SLOT, 0, { def: mine, name: settings.playerName, isPlayer: true });
    this.race = new Race({ path: this.path, entries, aiLevel: settings.aiLevel, endless: demo, on: (t, k, d) => this._emit(t, k, d ?? {}) });
    this._snapshot();
  }
  get player() { return this.race.player; }
  addListener(l) { this.listeners.push(l); }
  _emit(type, kart, data) { for (const l of this.listeners) l.onRaceEvent(type, kart, data); }
  _snapshot() { for (const k of this.race.karts) { const p = (k.prev ??= {}); for (const f of SNAPSHOT) p[f] = k[f]; } }

  update(dt) {
    if (this.paused) return;
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) {
      this._snapshot();
      this.race.step(this.input?.readControls());
      this.acc -= STEP;
    }
    this.alpha = this.acc / STEP;
  }
  resetPlayer() { if (this.race.phase === 'racing' && !this.player.finished) this.race.respawn(this.player); }

  /** Encerra a corrida, completa os tempos dos bots e registra o jogador no placar. */
  finish(scoreboard) {
    this.race.fastForward();
    const p = this.player, bestLap = Math.min(...p.lapTimes);
    const outcome = scoreboard.record(this.track.id, { name: p.name, kartId: p.def.id, time: p.finishTime, bestLap, position: p.rank });
    return {
      ...outcome, bestLap, time: p.finishTime, position: p.rank, lapTimes: p.lapTimes,
      standings: this.race.standings.map((k) => ({ name: k.name, kartId: k.def.id, color: k.def.color, isPlayer: k.isPlayer, time: k.finishTime, bestLap: Math.min(...k.lapTimes) })),
    };
  }
}
