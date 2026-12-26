import { KARTS } from '../domain/catalog/karts.js';
import { TRACKS } from '../domain/catalog/tracks.js';
import { AI_LEVELS } from '../domain/race/Race.js';

const KEY = 'settings';
export const DEFAULT_KEYS = {
  accelerate: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  drift: ['ShiftLeft', 'ShiftRight'], item: ['Space', 'KeyE'], reset: ['KeyR'],
};
export const DEFAULTS = {
  playerName: 'Piloto', kartId: 'brasa', trackId: 'vale',
  aiLevel: 'normal', autoAccelerate: false,
  master: 0.8, music: 0.5, sfx: 0.8,
  quality: 'medium', shadows: true, bloom: true, camera: 'normal', shake: true, showFps: false,
  keys: DEFAULT_KEYS,
};
const CHOICES = {
  kartId: KARTS.map((k) => k.id), trackId: TRACKS.map((t) => t.id), aiLevel: Object.keys(AI_LEVELS),
  quality: ['low', 'medium', 'high'], camera: ['near', 'normal', 'far'],
};

/** Caso de uso: consultar e alterar preferências (validadas, persistidas e observáveis). */
export class SettingsService {
  /** @param {import('./ports.js').KeyValueStore} store */
  constructor(store, overrides = {}) {
    this.store = store;
    this.defaults = { ...DEFAULTS, ...overrides };
    this.listeners = new Set();
    this.values = this._sanitize(store.load(KEY) ?? {});
  }
  get(key) { return this.values[key]; }
  set(key, value) {
    this.values = this._sanitize({ ...this.values, [key]: value });
    this._commit(key);
  }
  /** Associa uma tecla à ação, removendo-a de qualquer outra. */
  bindKey(action, code) {
    const keys = {};
    for (const [a, codes] of Object.entries(this.values.keys)) keys[a] = a === action ? [code] : codes.filter((c) => c !== code);
    this.set('keys', keys);
  }
  /** Restaura tudo, menos a identidade do jogador (nome, kart e pista). */
  reset() {
    const { playerName, kartId, trackId } = this.values;
    this.values = this._sanitize({ playerName, kartId, trackId });
    this._commit('*');
  }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  _commit(key) {
    this.store.save(KEY, this.values);
    for (const fn of this.listeners) fn(this.values, key);
  }
  _sanitize(raw) {
    const out = {};
    for (const [k, def] of Object.entries(this.defaults)) {
      const v = raw[k];
      if (k === 'keys') {
        out.keys = {};
        for (const [a, codes] of Object.entries(def)) out.keys[a] = Array.isArray(v?.[a]) ? v[a].filter((c) => typeof c === 'string') : [...codes];
      } else if (typeof v !== typeof def) out[k] = def;
      else if (typeof def === 'number') out[k] = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : def;
      else if (CHOICES[k]) out[k] = CHOICES[k].includes(v) ? v : def;
      else if (k === 'playerName') out[k] = v.trim().slice(0, 14) || def;
      else out[k] = v;
    }
    return out;
  }
}
