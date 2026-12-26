import { clamp, lerp, mod, wrapAngle } from '../shared/math.js';
import { ClosedCurve } from './ClosedCurve.js';

/** Distância entre a borda do asfalto e a mureta. */
export const SHOULDER = 4.6;

/**
 * Geometria matemática da pista (sem malhas). Trabalha em coordenadas de pista:
 *   s   = metros percorridos a partir da largada
 *   lat = deslocamento lateral (positivo = direita)
 */
export class TrackPath {
  constructor(cfg) {
    this.cfg = cfg;
    this.half = cfg.width / 2;
    this.wall = this.half + SHOULDER;
    this.laps = cfg.laps;

    const curve = new ClosedCurve(cfg.points.map(([x, z, y]) => [x, y, z]));
    this.length = curve.length;
    const n = (this.count = Math.round(this.length / 2));
    this.ds = this.length / n;

    const pts = Array.from({ length: n }, (_, i) => curve.pointAtLength(i * this.ds));
    this.samples = pts.map((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      const tx = dx / l, tz = dz / l;
      return { x: p.x, y: p.y, z: p.z, tx, tz, nx: -tz, nz: tx, heading: Math.atan2(tx, tz), curv: 0 };
    });
    // Curvatura (rad/m), positiva = curva à esquerda.
    const w = 3;
    this.samples.forEach((s, i) => {
      const a = this.samples[mod(i - w, n)], b = this.samples[(i + w) % n];
      s.curv = wrapAngle(b.heading - a.heading) / (2 * w * this.ds);
    });

    const L = this.length, h = this.half;
    this.ramps = cfg.ramps.map((r) => ({ s0: r.t * L, len: r.len, h: r.h, lat: r.lat * h, hw: r.w * h }));
    this.ice = cfg.ice.map((r) => ({ s0: r.t * L, len: r.len, lat: r.lat * h, hw: r.w * h }));
    this.boosts = cfg.boosts.map(([t, lat]) => ({ s0: t * L, len: 7, lat: lat * h, hw: 2.4 }));
    this.hazards = cfg.hazards.map((r, i) => ({ s: r.t * L, amp: r.amp * h, speed: r.speed, phase: i * 1.7 }));
    this.itemRows = cfg.itemRows.map((t) => t * L);
  }

  /** Amostra interpolada; `s` pode ser qualquer valor (dá a volta). */
  at(s, out = {}) {
    const f = mod(s, this.length) / this.ds;
    const i = Math.floor(f) % this.count, k = f - Math.floor(f);
    const a = this.samples[i], b = this.samples[(i + 1) % this.count];
    out.x = lerp(a.x, b.x, k); out.y = lerp(a.y, b.y, k); out.z = lerp(a.z, b.z, k);
    const tx = lerp(a.tx, b.tx, k), tz = lerp(a.tz, b.tz, k), l = Math.hypot(tx, tz);
    out.tx = tx / l; out.tz = tz / l; out.nx = -out.tz; out.nz = out.tx;
    out.heading = Math.atan2(out.tx, out.tz);
    out.curv = lerp(a.curv, b.curv, k);
    return out;
  }

  toWorld(s, lat, out = {}) {
    this.at(s, out);
    out.x += out.nx * lat; out.z += out.nz * lat;
    return out;
  }

  curvAt(s) { return this.samples[Math.floor(mod(s, this.length) / this.ds) % this.count].curv; }

  /** Mundo -> pista. `hint` (índice anterior) restringe a busca, evitando saltar de trecho. */
  locate(x, z, hint = -1) {
    const n = this.count;
    let best = 0, bestD = Infinity;
    const from = hint < 0 ? 0 : hint - 10, to = hint < 0 ? n - 1 : hint + 10;
    for (let j = from; j <= to; j++) {
      const i = mod(j, n), s = this.samples[i];
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    const s = this.samples[best];
    const dx = x - s.x, dz = z - s.z;
    const along = clamp(dx * s.tx + dz * s.tz, -this.ds, this.ds);
    return { index: best, s: mod(best * this.ds + along, this.length), lat: dx * s.nx + dz * s.nz };
  }

  inStrip(strip, s, lat) {
    const d = mod(s - strip.s0, this.length);
    return d <= strip.len && Math.abs(lat - strip.lat) <= strip.hw;
  }

  groundY(s, lat) {
    let y = this.at(s, this._tmp ??= {}).y;
    for (const r of this.ramps) if (this.inStrip(r, s, lat)) y += r.h * (mod(s - r.s0, this.length) / r.len);
    return y;
  }

  gridSlot(i) {
    const s = -(7 + i * 4.2);
    return { s, lat: (i % 2 ? 1 : -1) * this.half * 0.42 };
  }
}
