/** KeyValueStore sobre localStorage. Se ele falhar (modo privado, cota), segue em memória. */
export class LocalStore {
  constructor(prefix = 'boost-kart:') { this.prefix = prefix; this.memory = new Map(); }
  load(key) {
    try {
      const raw = localStorage.getItem(this.prefix + key);
      return raw ? JSON.parse(raw) : this.memory.get(key) ?? null;
    } catch { return this.memory.get(key) ?? null; }
  }
  save(key, value) {
    this.memory.set(key, value);
    try { localStorage.setItem(this.prefix + key, JSON.stringify(value)); } catch { /* mantém em memória */ }
  }
}
