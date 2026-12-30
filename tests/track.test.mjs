import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../js/domain/catalog/tracks.js';
import { TrackPath } from '../js/domain/race/TrackPath.js';

test('são 6 pistas com dificuldade crescente', () => {
  assert.deepEqual(TRACKS.map((t) => t.difficulty), [1, 2, 3, 3, 4, 5]);
  for (let i = 1; i < TRACKS.length; i++) {
    assert.ok(TRACKS[i].width < TRACKS[i - 1].width);
    assert.ok(TRACKS[i].aiSkill > TRACKS[i - 1].aiSkill);
  }
});

for (const cfg of TRACKS) {
  test(`${cfg.id}: traçado válido`, (t) => {
    const p = new TrackPath(cfg), n = p.count;
    const minR = 1 / Math.max(...p.samples.map((s) => Math.abs(s.curv)));
    let sep = Infinity;
    for (let i = 0; i < n; i += 2) for (let j = i + 1; j < n; j += 2) {
      const arc = Math.min(j - i, n - j + i) * p.ds;
      if (arc < 90) continue;
      sep = Math.min(sep, Math.hypot(p.samples[i].x - p.samples[j].x, p.samples[i].z - p.samples[j].z));
    }
    const slope = Math.max(...p.samples.map((s, i) => Math.abs(p.samples[(i + 1) % n].y - s.y) / p.ds));
    t.diagnostic(`comprimento ${p.length.toFixed(0)} raio mín ${minR.toFixed(1)} separação ${sep.toFixed(1)} rampa ${slope.toFixed(2)}`);
    assert.ok(minR > p.wall + 1, `raio mínimo ${minR} deve superar a mureta interna ${p.wall}`);
    assert.ok(sep > 2 * p.wall + 4, `trechos vizinhos muito próximos: ${sep}`);
    assert.ok(slope < 0.2);
    for (const s of [-24, -12, 0, 12]) assert.ok(Math.abs(p.curvAt(s)) < 0.012, `largada deve ser reta (s=${s}: ${p.curvAt(s)})`);
    for (const r of p.ramps) for (let d = 0; d < 55; d += 5) assert.ok(Math.abs(p.curvAt(r.s0 + d)) < 0.02, `pouso da rampa em curva t=${r.s0 / p.length} d=${d} c=${p.curvAt(r.s0 + d)}`);
    const w = p.toWorld(100, 3), l = p.locate(w.x, w.z);
    assert.ok(Math.abs(l.s - 100) < 0.3 && Math.abs(l.lat - 3) < 0.3);
  });
}
