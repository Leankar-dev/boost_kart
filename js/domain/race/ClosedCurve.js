/**
 * Spline Catmull-Rom centrípeta fechada, parametrizada por comprimento de arco.
 * Implementada aqui para que o domínio não dependa de nenhuma biblioteca 3D.
 */
export class ClosedCurve {
  /** points: [[x, y, z], ...] */
  constructor(points, divisions = 3000) {
    this.points = points;
    this.table = [{ u: 0, len: 0 }];
    let prev = this._eval(0), len = 0;
    for (let i = 1; i <= divisions; i++) {
      const p = this._eval(i / divisions);
      len += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
      this.table.push({ u: i / divisions, len });
      prev = p;
    }
    this.length = len;
  }

  pointAtLength(target) {
    let lo = 0, hi = this.table.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (this.table[m].len <= target) lo = m; else hi = m;
    }
    const a = this.table[lo], b = this.table[hi];
    return this._eval(a.u + (b.u - a.u) * ((target - a.len) / (b.len - a.len || 1)));
  }

  _eval(u) {
    const n = this.points.length, f = (u % 1) * n, i = Math.floor(f), t = f - i;
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((k) => this.points[(i + k + n) % n]);
    const dt = (a, b) => Math.max(1e-4, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) ** 0.5);
    const d0 = dt(p0, p1), d1 = dt(p1, p2), d2 = dt(p2, p3);
    const axis = (k) => {
      const a = p1[k], b = p2[k];
      const m1 = ((a - p0[k]) / d0 - (b - p0[k]) / (d0 + d1) + (b - a) / d1) * d1;
      const m2 = ((b - a) / d1 - (p3[k] - a) / (d1 + d2) + (p3[k] - b) / d2) * d1;
      return a + m1 * t + (3 * (b - a) - 2 * m1 - m2) * t * t + (2 * (a - b) + m1 + m2) * t * t * t;
    };
    return { x: axis(0), y: axis(1), z: axis(2) };
  }
}
