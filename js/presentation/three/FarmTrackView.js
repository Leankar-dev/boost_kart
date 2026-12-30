import * as THREE from 'three';
import { clamp, lerp, mod, smoothstep } from '../../domain/shared/math.js';
import { RAIL, TrackView } from './TrackView.js';
import { SCENERY } from './scenery.js';
import { groundMaterial } from './surfaces.js';

const BANK = [[0.9, 0.55], [1.9, 0.85], [3.6, 0.7], [6, 0.1], [12, -3.6]];
const CROPS = { milho: { model: 'milho', row: 1.7, step: 1.15, scale: [0.9, 1.25] }, cafe: { model: 'cafe', row: 3.2, step: 1.5, scale: [0.95, 1.25] } };

const REACH = { capim: 95, capim_seco: 95, samambaia: 100, cafe: 190, milho: 190, arbusto: 200, boi_a: 220, boi_b: 220, boi_c: 220 };
const FLAT = new Set(['capim', 'capim_seco', 'samambaia', 'milho', 'cafe']);

export class FarmTrackView extends TrackView {
  _instances(name, list) { super._instances(name, list, REACH[name] ? 40 : 90); }
  _placed(name, inst) {
    if (FLAT.has(name)) inst.castShadow = false;
    if (REACH[name]) (this.local ??= []).push([inst, REACH[name] * (0.6 + 0.4 * this.density)]);
  }
  update(t, camera) {
    super.update(t);
    if (camera) for (const [inst, reach] of this.local ?? []) { const b = inst.boundingSphere; inst.visible = b.center.distanceTo(camera.position) - b.radius < reach; }
  }
  _zone(t) { return this.cfg.zones.find(([a, b]) => t >= a && t < b)?.[2] ?? 'farm'; }
  _woods(t) {
    let k = 0;
    for (const [a, b, z] of this.cfg.zones) if (z === 'forest') k = Math.max(k, smoothstep(a - 0.008, a + 0.012, t) * (1 - smoothstep(b - 0.012, b + 0.008, t)));
    return k;
  }
  _plot(t, side, depth) { return SCENERY[this.cfg.id].plots.find((q) => q.side === side && t >= q.from && t <= q.to && depth >= 0 && depth <= q.depth); }
  _allows(c, side, zone) {
    if (!zone) return true;
    const t = this.path.samples.indexOf(c) / this.path.count, plot = this._plot(t, side, 1);
    return zone === 'pasto' ? plot?.kind === 'pasto' : !plot && this._zone(t) === zone;
  }

  get ground() { return (this._ground ??= groundMaterial(this.assets, this.path.half)); }
  _terrainMaterial(g) {
    const { path: p } = this, P = g.attributes.position, lat = new Float32Array(P.count).fill(999), cover = new Float32Array(P.count * 2);
    const S = p.samples.map((s, i) => [s, i]).filter(([, i]) => i % 4 === 0);
    for (let v = 0; v < P.count; v++) {
      const x = P.getX(v), z = P.getZ(v);
      let best = Infinity, near = null, at = 0;
      for (const [s, i] of S) { const q = (s.x - x) ** 2 + (s.z - z) ** 2; if (q < best) { best = q; near = s; at = i; } }
      const off = (x - near.x) * near.nx + (z - near.z) * near.nz, t = at / p.count, plot = this._plot(t, Math.sign(off), Math.abs(off) - p.wall - 2);
      cover[v * 2] = plot && plot.kind !== 'pasto' ? 1 : 0;
      cover[v * 2 + 1] = Math.max(this._woods(t), smoothstep(60, 100, Math.sqrt(best)) * 0.7);
    }
    g.setAttribute('lat', new THREE.BufferAttribute(lat, 1)); g.setAttribute('cover', new THREE.BufferAttribute(cover, 2));
    return this.ground;
  }

  _road() {
    const { path: p } = this, w = p.wall, half = [0, 1.05, 2.1, 3.2, 4.3, 5.3, 6.4, 7.5, p.half, p.half + 1.4, p.fence.lat, p.fence.lat + 1.6, w - 1.5, w];
    const right = [...half.map((l) => [l, l > p.half ? -0.02 : 0]), ...BANK.map(([o, h]) => [w + o, h])], profile = [...right.slice(1).reverse().map(([l, h]) => [-l, h]), ...right];
    const n = p.count, m = profile.length, pos = [], lat = [], cover = [], idx = [], c = {};
    for (let i = 0; i <= n; i++) {
      p.at(i * p.ds, c);
      const inner = 0.94 / Math.max(Math.abs(c.curv), 1e-4), woods = this._woods((i % n) / n), lump = 1 + 0.35 * Math.sin(i * 0.31) * Math.sin(i * 0.083);
      for (const [l0, h] of profile) {
        const l = l0 * c.curv < 0 ? clamp(l0, -inner, inner) : l0, side = Math.sign(l0), open = this.path.fence.gaps.some(([a, b, k]) => k === side && i / n >= a && i / n <= b);
        pos.push(c.x + c.nx * l, c.y + (h > 0 ? h * lump * (open ? 0.3 : 1) : h), c.z + c.nz * l);
        lat.push(l0); cover.push(0, woods * smoothstep(p.half - 1, p.half + 3, Math.abs(l0)));
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, d = a + m, e = d + 1; idx.push(a, b, d, b, e, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('lat', new THREE.Float32BufferAttribute(lat, 1)); g.setAttribute('cover', new THREE.Float32BufferAttribute(cover, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const N = g.attributes.normal;
    for (let j = 0; j < m; j++) for (const k of ['X', 'Y', 'Z']) { const v = N[`get${k}`](j) + N[`get${k}`](n * m + j); N[`set${k}`](j, v / 2); N[`set${k}`](n * m + j, v / 2); }
    const mesh = new THREE.Mesh(g, this.ground);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  _arch() {
    const { path: p, assets: A } = this, s0 = p.at(0), g = A.model('porteira');
    g.position.set(s0.x, s0.y, s0.z); g.rotation.y = s0.heading + Math.PI;
    const wood = new THREE.MeshLambertMaterial({ map: A.tex('farm_wood.jpg', { repeat: true }) });
    const board = new THREE.Mesh(new THREE.BoxGeometry(16.6, 1.9, 0.12), wood);
    board.position.set(0, 6.5, 0); board.castShadow = true;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(16, 1.375), new THREE.MeshLambertMaterial({ map: A.tex('banner.png') }));
    sign.position.set(0, 6.5, 0.07);
    const back = sign.clone(); back.rotation.y = Math.PI; back.position.z = -0.07;
    g.add(board, sign, back);
    this.group.add(g);
    for (const k of [-1, 1]) this.solids.push({ x: s0.x + s0.nx * k * 16, z: s0.z + s0.nz * k * 16, r: 5 });
  }

  _corners() {
    const { path: p } = this, signs = { l: [], r: [] };
    let last = -99;
    for (let s = 0; s < p.length; s += 4) {
      const c = p.curvAt(s + 30);
      if (Math.abs(c) < 0.02 || Math.abs(p.curvAt(s)) > 0.014 || s - last < 60) continue;
      last = s;
      const out = Math.sign(c), w = p.toWorld(s, out * (p.fence.lat + 1.3));
      signs[c > 0 ? 'l' : 'r'].push({ x: w.x, y: w.y - 0.05, z: w.z, ry: w.heading + Math.PI - out * 0.15, s: 1.15 });
    }
    this._instances('placa_l', signs.l); this._instances('placa_r', signs.r);
  }

  _scenery() {
    this._crops(); this._power();
    super._scenery();
    this._verge();
  }
  _height(x, z, lat, y) { return Math.max(this._sample(this.heights, x, z), Math.abs(lat) < this.path.wall + 5 ? y : -Infinity); }

  _crops() {
    const { path: p, rng } = this, list = { milho: [], cafe: [] };
    for (const q of SCENERY[this.cfg.id].plots) {
      const crop = CROPS[q.kind];
      if (!crop) continue;
      for (let o = 6; o < q.depth; o += crop.row) for (let s = q.from * p.length + 3; s < q.to * p.length - 3; s += crop.step) {
        const lat = q.side * (p.wall + o + (rng() - 0.5) * 0.3), curv = p.curvAt(s);
        if (lat * curv < 0 && Math.abs(lat * curv) > 0.55) continue;
        if (q.kind === 'milho' && o > 16 && rng() < 0.45) continue;
        const w = p.toWorld(s + (rng() - 0.5) * 0.4, lat);
        if (this._sample(this.dist, w.x, w.z) < p.wall + 4.5) continue;
        list[q.kind].push({ x: w.x, y: this._sample(this.heights, w.x, w.z) - 0.08, z: w.z, ry: rng() * 6.28, s: lerp(...crop.scale, rng()) });
      }
    }
    for (const k in list) this._instances(CROPS[k].model, list[k]);
  }

  _power() {
    const { path: p } = this, posts = [], wires = [], gap = 42, n = Math.floor(p.length / gap);
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const t = mod(i / n, 1), s = t * p.length, w = p.toWorld(s, -(p.wall + 3.4));
      if (this._woods(t) > 0.3 || this._sample(this.dist, w.x, w.z) < p.wall + 2) { prev = null; continue; }
      const y = w.y + 0.3, tops = [-1.05, 0, 1.05].map((o) => [w.x + w.nx * o, y + 8.55, w.z + w.nz * o]);
      if (i < n) { posts.push({ x: w.x, y, z: w.z, ry: Math.atan2(w.tx, w.tz), s: 1 }); this.solids.push({ x: w.x, z: w.z, r: 1.5 }); }
      if (prev) tops.forEach((b, k) => { const a = prev[k]; for (let j = 0; j < 10; j++) for (const u of [j / 10, (j + 1) / 10]) wires.push(lerp(a[0], b[0], u), lerp(a[1], b[1], u) - 4 * u * (1 - u) * 0.9, lerp(a[2], b[2], u)); });
      prev = tops;
    }
    this._instances('poste', posts);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    this.group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1c1d20, transparent: true, opacity: 0.75 })));
  }

  _verge() {
    const { path: p, rng } = this, green = [], dry = [], count = Math.round(p.length * 2.6 * this.density);
    for (let i = 0; i < count; i++) {
      const s = rng() * p.length, side = rng() < 0.5 ? -1 : 1, near = rng() < 0.45;
      const o = near ? p.fence.lat + (rng() - 0.35) * 1.8 : lerp(p.half + 0.5, p.wall + 4.5, rng());
      const lat = side * o, w = p.toWorld(s, lat);
      if (lat * p.curvAt(s) < 0 && Math.abs(lat * p.curvAt(s)) > 0.8) continue;
      const rise = o > p.wall ? 0.5 : -0.03, item = { x: w.x, y: w.y + rise, z: w.z, ry: rng() * 6.28, s: lerp(0.55, 1.15, rng()) * (o < p.fence.lat - 0.8 ? 0.6 : 1) };
      (rng() < 0.32 && this._woods(s / p.length) < 0.5 ? dry : green).push(item);
    }
    this._instances('capim', green); this._instances('capim_seco', dry);
  }
}
