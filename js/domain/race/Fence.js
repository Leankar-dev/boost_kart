import { mod } from '../shared/math.js';

const REACH = 1.05;
const BREAK_SPEED = 4;
const CLEARANCE = 1.3;
const LOSS = 0.13;

export class Fence {
  constructor(path) {
    this.path = path; this.lat = path.fence.lat;
    this.count = Math.round(path.length / path.fence.panel);
    this.step = path.length / this.count;
    this.panels = new Map();
    for (const side of [-1, 1]) for (let i = 0; i < this.count; i++) {
      const t = (i + 0.5) / this.count;
      if (path.fence.gaps.some(([a, b, k]) => (!k || k === side) && t >= a && t <= b)) continue;
      this.panels.set(this._key(i, side), { i, side, s: i * this.step, broken: false });
    }
  }
  _key(i, side) { return side * (i + 1); }
  panelAt(s, side) { return this.panels.get(this._key(Math.floor(mod(s, this.path.length) / this.step) % this.count, side)); }

  contact(kart, loc, inward) {
    const side = Math.sign(loc.lat) || 1, gap = Math.abs(loc.lat) - this.lat;
    const outside = Math.abs(kart.lat) > this.lat && Math.sign(kart.lat) === side;
    if (outside ? gap >= REACH : gap <= -REACH) return null;
    const panel = this.panelAt(loc.s, side);
    if (!panel || panel.broken || kart.y - this.path.at(loc.s, this._p ??= {}).y > CLEARANCE) return null;
    const toward = outside ? -inward : inward, crossed = outside ? gap < 0 : gap > 0;
    if (toward > BREAK_SPEED || (Math.abs(gap) < REACH * 0.6 && Math.abs(kart.speed) > BREAK_SPEED) || crossed) {
      panel.broken = true;
      return { panel, broken: true, loss: LOSS };
    }
    return { panel, broken: false, limit: side * (this.lat + (outside ? REACH : -REACH)), away: outside ? side : -side };
  }
}
