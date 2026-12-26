const KEY = 'scores';
const LIMIT = 10;

/** Caso de uso: registrar corridas e consultar o placar de cada pista. */
export class ScoreboardService {
  /** @param {import('./ports.js').KeyValueStore} store */
  constructor(store, now = () => Date.now()) {
    this.store = store; this.now = now;
    const saved = store.load(KEY);
    this.data = saved && typeof saved === 'object' && saved.tracks ? saved : { tracks: {} };
  }
  _track(id) { return (this.data.tracks[id] ??= { races: [], bestLap: null, wins: 0, played: 0 }); }

  /** Retorna { place, isRecord, isBestLap }; `place` é 0 quando fica fora do top 10. */
  record(trackId, { name, kartId, time, bestLap, position }) {
    const t = this._track(trackId);
    const entry = { name, kartId, time, bestLap, position, date: this.now() };
    t.played++;
    if (position === 1) t.wins++;
    t.races.push(entry);
    t.races.sort((a, b) => a.time - b.time);
    t.races.length = Math.min(t.races.length, LIMIT);
    const isBestLap = !t.bestLap || bestLap < t.bestLap.time;
    if (isBestLap) t.bestLap = { time: bestLap, name, kartId };
    this.store.save(KEY, this.data);
    const place = t.races.indexOf(entry) + 1;
    return { place, isRecord: place === 1, isBestLap };
  }
  summary(trackId) {
    const t = this.data.tracks[trackId];
    return { races: t?.races ?? [], bestLap: t?.bestLap ?? null, wins: t?.wins ?? 0, played: t?.played ?? 0 };
  }
  clear() { this.data = { tracks: {} }; this.store.save(KEY, this.data); }
}
