import * as THREE from 'three';
import { clamp, lerp, makeRng, mod, smoothstep } from '../../domain/shared/math.js';
import { SCENERY } from './scenery.js';

const RAIL = 1.1;      // folga entre o limite do kart (centro) e a mureta
const TERRAIN = 1100, CELLS = 210;
const BLOCK = 150;     // lado dos blocos de instâncias

/** Constrói a malha da pista, o relevo e o cenário a partir do TrackPath. */
export class TrackView {
  constructor(path, assets, { density = 1 } = {}) {
    this.path = path; this.cfg = path.cfg; this.env = path.cfg.env; this.assets = assets; this.density = density;
    this.group = new THREE.Group();
    this.rng = makeRng(this.cfg.id);
    this.animated = [];
    this.solids = []; // áreas ocupadas, que o cenário aleatório deve evitar
    this._terrain();
    this._road();
    this._features();
    this._start();
    this._corners();
    this._billboards();
    this._scenery();
  }

  // --------------------------------------------------------------- extrusão
  /**
   * Varre um perfil [[lat, altura], ...] ao longo da pista. `profile` pode ser função de s.
   * Cada segmento do perfil tem vértices próprios, o que mantém as arestas vivas.
   */
  _sweep(profile, material, { from = 0, len = this.path.length, tile = 10, skip = null, shadow = true, cap = false } = {}) {
    const p = this.path, n = Math.max(2, Math.ceil(len / p.ds)), at = typeof profile === 'function' ? profile : () => profile;
    const m = at(from).length, pos = [], uv = [], idx = [], c = {};
    for (let i = 0; i <= n; i++) {
      const s = from + (len * i) / n, prof = at(s);
      p.at(s, c);
      const inner = 0.94 / Math.max(Math.abs(c.curv), 1e-4); // não deixa a fita dobrar por dentro da curva
      for (let j = 0; j < m - 1; j++) for (const [k, u] of [[j, 0], [j + 1, 1]]) {
        let [lat, h] = prof[k];
        if (lat * c.curv < 0) lat = clamp(lat, -inner, inner);
        pos.push(c.x + c.nx * lat, c.y + h, c.z + c.nz * lat);
        uv.push(u, (len * i) / n / tile);
      }
    }
    const w = (m - 1) * 2;
    for (let i = 0; i < n; i++) {
      if (skip?.(from + (len * (i + 0.5)) / n)) continue;
      for (let j = 0; j < m - 1; j++) {
        const a = i * w + j * 2, b = a + 1, d = a + w, e = d + 1;
        idx.push(a, b, d, b, e, d);
      }
    }
    if (cap) { // fecha a traseira (rampas)
      const o = pos.length / 3, end = at(from + len);
      p.at(from + len, c);
      end.forEach(([lat, h]) => { pos.push(c.x + c.nx * lat, c.y + h, c.z + c.nz * lat); uv.push(0, 0); });
      for (let j = 1; j < end.length - 1; j++) idx.push(o, o + j, o + j + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = shadow;
    this.group.add(mesh);
    return mesh;
  }

  _road() {
    const { path: p, assets: A, cfg, env } = this, h = p.half, w = p.wall + RAIL;
    const tiles = Math.round(p.length / cfg.width), tile = p.length / tiles;
    const roadMap = A.tex(`road_${cfg.id}.jpg`, { repeat: true });
    const road = env.night ? new THREE.MeshStandardMaterial({ map: roadMap, roughness: 0.42 }) : new THREE.MeshLambertMaterial({ map: roadMap });
    if (env.night) { road.emissiveMap = A.tex(`road_${cfg.id}_glow.jpg`, { repeat: true }); road.emissive.setScalar(1.1); }
    this._sweep([[-h, 0], [h, 0]], road, { tile });

    const soil = A.tex(`${env.ground}.jpg`, { repeat: true });
    const shoulder = new THREE.MeshLambertMaterial({ map: soil, color: env.shoulder, side: THREE.DoubleSide });
    const curb = new THREE.MeshLambertMaterial({ map: A.tex(`curb_${cfg.id}.png`, { repeat: true }), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    if (env.night) { curb.emissiveMap = curb.map; curb.emissive.setScalar(0.35); }
    const rail = new THREE.MeshLambertMaterial({ map: curb.map, side: THREE.DoubleSide });
    if (env.night) { rail.emissiveMap = rail.map; rail.emissive.setScalar(0.25); }
    const straight = (s) => Math.abs(p.curvAt(s)) < 0.009;
    for (const k of [-1, 1]) {
      this._sweep([[k * h, -0.02], [k * (w + 0.5), -0.02], [k * (w + 9), -3.4]], shoulder, { tile: 7 });
      this._sweep([[k * (h - 0.75), 0.02], [k * (h - 0.2), 0.11], [k * (h + 0.5), 0]], curb, { tile: 4, skip: straight });
      this._sweep([[k * w, -0.1], [k * w, 0.95], [k * (w + 0.4), 0.95], [k * (w + 0.4), -0.6]], rail, { tile: 8 }).castShadow = true;
    }
  }

  _features() {
    const { path: p, assets: A } = this;
    const decal = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...extra });

    const boostTex = A.tex('boost.png', { repeat: true }).clone();
    this.boostTex = boostTex;
    const boost = new THREE.MeshBasicMaterial({ map: boostTex, color: new THREE.Color(1.5, 1.5, 1.5), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    for (const b of p.boosts) this._sweep([[b.lat - b.hw, 0.05], [b.lat + b.hw, 0.05]], boost, { from: b.s0, len: b.len, tile: 4.6, shadow: false });

    const ice = decal(A.tex('ice.png'), { transparent: true, roughness: 0.08, metalness: 0.1, depthWrite: false });
    for (const r of p.ice) this._sweep([[r.lat - r.hw, 0.03], [r.lat + r.hw, 0.03]], ice, { from: r.s0, len: r.len, tile: r.len });

    const ramp = new THREE.MeshStandardMaterial({ map: A.tex('ramp.png', { repeat: true }), roughness: 0.6, side: THREE.DoubleSide });
    for (const r of p.ramps) {
      const y = (s) => Math.max(0.02, (r.h * (s - r.s0)) / r.len);
      this._sweep((s) => [[r.lat - r.hw, 0], [r.lat - r.hw, y(s)], [r.lat + r.hw, y(s)], [r.lat + r.hw, 0]], ramp, { from: r.s0, len: r.len, tile: 4.5, cap: true }).castShadow = true;
    }
  }

  _start() {
    const { path: p, assets: A } = this, h = p.half;
    const line = A.tex('checker.png', { repeat: true }).clone();
    line.repeat.set(Math.round(p.cfg.width / 4), 1);
    this._sweep([[-h, 0.03], [h, 0.03]], new THREE.MeshStandardMaterial({ map: line, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { from: -1.6, len: 3.2, tile: 3.2 });
    const s0 = p.at(0), g = new THREE.Group();
    g.position.set(s0.x, s0.y, s0.z); g.rotation.y = s0.heading + Math.PI; // a faixa encara quem chega
    const x = p.wall + RAIL + 1.4;
    for (const k of [-1, 1]) { const leg = A.model('arch_leg'); leg.position.x = k * x; g.add(leg); }
    const banner = new THREE.MeshStandardMaterial({ map: A.tex('banner.png'), roughness: 0.6 });
    if (this.env.night) { banner.emissiveMap = banner.map; banner.emissive.setScalar(0.7); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(x * 2 + 1.5, 3, 1.1), [0, 0, 0, 0, 1, 1].map((f) => (f ? banner : new THREE.MeshStandardMaterial({ color: 0x10182b, roughness: 0.6 }))));
    beam.position.y = 9.4; beam.castShadow = true;
    g.add(beam);
    this.group.add(g);
    // Vagas do grid
    const slot = new THREE.MeshBasicMaterial({ color: this.env.night ? 0xcfd6ff : 0xffffff, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    for (let i = 0; i < 6; i++) { const q = p.gridSlot(i); this._sweep([[q.lat - 1.3, 0.03], [q.lat + 1.3, 0.03]], slot, { from: q.s + 1.8, len: 0.25, shadow: false }); }
  }

  // ----------------------------------------------------------------- relevo
  _terrain() {
    const { path: p, env, rng } = this, n = CELLS + 1, cell = TERRAIN / CELLS;
    const S = p.samples.filter((_, i) => i % 3 === 0);
    const [a, b, c, d] = [rng() * 6, rng() * 6, rng() * 6, rng() * 6];
    this.heights = new Float32Array(n * n); this.dist = new Float32Array(n * n);
    const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), col = new Float32Array(n * n * 3);
    for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++, i++) {
      const x = -TERRAIN / 2 + k * cell, z = -TERRAIN / 2 + j * cell;
      // Altura = média das amostras da pista ponderada por 1/d^6 (o trecho mais próximo domina).
      let best = Infinity, sw = 0, sy = 0;
      for (const s of S) {
        const q = (s.x - x) ** 2 + (s.z - z) ** 2;
        if (q < best) best = q;
        const w = 1 / (q * q * q + 1);
        sw += w; sy += w * s.y;
      }
      const dist = Math.sqrt(best), base = sy / sw;
      let hill = 0.5 + 0.32 * Math.sin(x * 0.014 + a) * Math.cos(z * 0.012 + b) + 0.18 * Math.sin(x * 0.033 + c) * Math.cos(z * 0.029 + d);
      hill = hill ** 1.4 * smoothstep(p.wall + 14, p.wall + 110, dist);
      let y = base - (env.hills ? 1.1 : 0.7) + hill * env.hills;
      if (env.sea) y -= smoothstep(186, 236, x) * 12 + hill * env.hills * smoothstep(150, 200, x);
      this.heights[i] = y; this.dist[i] = dist;
      pos.set([x, y, z], i * 3); uv.set([x / 16, z / 16], i * 2);
      const v = 0.86 + hill * 0.22 + 0.06 * Math.sin(x * 0.05 + d) * Math.sin(z * 0.043 + c);
      col.set([v, v, v], i * 3);
    }
    const idx = [];
    for (let j = 0; j < CELLS; j++) for (let k = 0; k < CELLS; k++) { const q = j * n + k; idx.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: this.assets.tex(`${env.ground}.jpg`, { repeat: true }), vertexColors: true }));
    mesh.receiveShadow = true;
    this.group.add(mesh);

    if (env.sea) {
      const nm = this.assets.tex('water_normal.png', { repeat: true, linear: true }).clone();
      nm.repeat.set(90, 90);
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x139fb8, roughness: 0.16, metalness: 0.05, normalMap: nm, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.9 }));
      sea.position.set(1300, -1.4, 0);
      this.group.add(sea);
      this.animated.push((t) => nm.offset.set(t * 0.03, t * 0.02));
    }
  }
  _sample(field, x, z) {
    const n = CELLS + 1, f = (v) => clamp(((v + TERRAIN / 2) / TERRAIN) * CELLS, 0, CELLS - 0.001);
    const fx = f(x), fz = f(z), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, q = j * n + i;
    return lerp(lerp(field[q], field[q + 1], u), lerp(field[q + n], field[q + n + 1], u), v);
  }

  // ---------------------------------------------------------------- cenário
  /**
   * Instancia em blocos do terreno. Um InstancedMesh único seria desenhado inteiro sempre que
   * qualquer cópia aparecesse; em blocos, a câmera e a luz descartam o que está fora de vista.
   */
  _instances(name, list) {
    const blocks = new Map();
    for (const o of list) {
      const key = `${Math.floor(o.x / BLOCK)},${Math.floor(o.z / BLOCK)}`;
      blocks.has(key) ? blocks.get(key).push(o) : blocks.set(key, [o]);
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
    for (const src of this.assets.parts(name)) for (const part of blocks.values()) {
      const inst = new THREE.InstancedMesh(src.geometry, src.material, part.length);
      inst.userData.shared = true; inst.castShadow = src.castShadow; inst.receiveShadow = src.receiveShadow;
      part.forEach((o, i) => inst.setMatrixAt(i, m.compose(v.set(o.x, o.y, o.z), q.setFromAxisAngle(up, o.ry), s.setScalar(o.s)).multiply(src.matrixWorld)));
      inst.computeBoundingSphere();
      this.group.add(inst);
    }
  }
  _spots(count, { near, far, r, s, face, lift, land, solid }) {
    const { path: p, rng } = this, out = [];
    for (let tries = count * 14; tries > 0 && out.length < count; tries--) {
      const c = p.samples[Math.floor(rng() * p.count)], side = rng() < 0.5 ? -1 : 1;
      const scale = lerp(s[0], s[1], rng()), room = p.wall + RAIL + r * scale;
      const d = room + near + (far - near) * rng() ** 2;
      const x = c.x + c.nx * d * side, z = c.z + c.nz * d * side;
      if (Math.max(Math.abs(x), Math.abs(z)) > TERRAIN / 2 - 12) continue;
      if (!lift && this._sample(this.dist, x, z) < room + near * 0.6) continue;
      if (land && x > 190) continue;
      if (r > 4 && !lift) {
        if (this.solids.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r * scale)) continue;
        this.solids.push({ x, z, r: r * scale });
      } else if (!lift && this.solids.some((o) => Math.hypot(o.x - x, o.z - z) < o.r)) continue;
      const y = this._sample(this.heights, x, z) - (lift ? 0 : 0.15) + (lift ? lerp(lift[0], lift[1], rng()) : 0);
      const ry = face ? Math.atan2(-c.nx * side, -c.nz * side) : rng() * Math.PI * 2;
      out.push({ x, y, z, ry, s: scale });
    }
    return out;
  }
  _scenery() {
    const S = SCENERY[this.cfg.id], { path: p } = this;
    for (const [i, side] of [[0, 1], [1, -1]]) { // arquibancadas na reta de largada
      const s = i ? 30 : -14, off = p.wall + 7, w = p.toWorld(s, side * off);
      const y = this._sample(this.heights, w.x, w.z) - 0.1;
      this.solids.push({ x: w.x + w.nx * side * 4, z: w.z + w.nz * side * 4, r: 12 });
      this._instances('grandstand', [{ x: w.x, y, z: w.z, ry: Math.atan2(w.nx * side, w.nz * side), s: 1.1 }]);
    }
    for (const [name, xz, s] of S.fixed ?? []) {
      const o = this.assets.model(name), boat = name === 'sailboat';
      o.position.set(xz[0], boat ? -1.4 : this._sample(this.heights, ...xz) - 0.3, xz[1]); o.scale.setScalar(s); o.rotation.y = this.rng() * 6;
      this.group.add(o);
      if (boat) { const ph = this.rng() * 6; this.animated.push((t) => { o.rotation.z = Math.sin(t * 0.8 + ph) * 0.05; o.position.y = -1.4 + Math.sin(t + ph) * 0.15; }); }
    }
    for (const [name, count, opts] of S.single ?? []) for (const q of this._spots(count, opts)) {
      const o = this.assets.model(name), rotor = o.getObjectByName('rotor'), ph = this.rng() * 6;
      o.position.set(q.x, q.y, q.z); o.rotation.y = q.ry; o.scale.setScalar(q.s);
      this.group.add(o);
      if (rotor) this.animated.push((t) => { rotor.rotation.z = t * 0.7 + ph; });
      if (opts.lift) this.animated.push((t) => { o.position.y = q.y + Math.sin(t * 0.4 + ph) * 1.4; });
    }
    for (const [name, count, opts] of S.scatter) this._instances(name, this._spots(Math.round(count * (opts.r > 4 ? 1 : this.density)), opts));
    if (S.lamps) {
      const list = [], n = Math.floor(p.length / S.lamps);
      for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1, w = p.toWorld((i * p.length) / n, side * (p.wall + RAIL + 1)); list.push({ x: w.x, y: w.y - 0.3, z: w.z, ry: Math.atan2(-w.nx * side, -w.nz * side), s: 1 }); }
      this._instances('street_lamp', list);
    }
  }
  /** Placas e pneus por fora das curvas fechadas: avisam o jogador antes de precisar frear. */
  _corners() {
    const { path: p } = this, tyres = [], signs = { l: [], r: [] };
    for (let s = 0; s < p.length; s += 6) {
      const c = p.curvAt(s);
      if (Math.abs(c) < 0.02) continue;
      const out = Math.sign(c), w = p.toWorld(s, out * (p.wall + RAIL + 1.5));
      tyres.push({ x: w.x, y: w.y - 0.35, z: w.z, ry: w.heading + Math.PI / 2, s: 1.15 });
      if (Math.floor(s / 6) % 2 === 0) { const q = p.toWorld(s, out * (p.wall + RAIL + 2.8)); signs[c > 0 ? 'l' : 'r'].push({ x: q.x, y: q.y - 0.4, z: q.z, ry: q.heading + Math.PI - out * 0.7, s: 1.15 }); }
    }
    this._instances('tyres', tyres);
    this._instances('corner_sign_l', signs.l); this._instances('corner_sign_r', signs.r);
  }

  /** Outdoors por fora das curvas mais fortes, virados para quem se aproxima. */
  _billboards(max = 6) {
    const { path: p } = this, spots = [];
    const peaks = p.samples.map((q, i) => ({ s: i * p.ds, c: q.curv })).sort((a, b) => Math.abs(b.c) - Math.abs(a.c));
    for (const { s, c } of peaks) {
      if (spots.length >= max || Math.abs(c) < 0.008) break;
      const gap = (o) => { const d = Math.abs(o.s - s); return Math.min(d, p.length - d); };
      if (spots.some((o) => gap(o) < p.length / 9)) continue;
      const q = p.toWorld(s, Math.sign(c) * (p.wall + RAIL + 10)), y = this._sample(this.heights, q.x, q.z);
      if (this._sample(this.dist, q.x, q.z) < p.wall + RAIL + 6 || (this.env.sea && y < -1)) continue;
      const from = p.at(s - 32);
      spots.push({ s, x: q.x, y: y - 0.2, z: q.z, ry: Math.atan2(from.x - q.x, from.z - q.z), size: 1.45 });
    }
    const art = new THREE.MeshBasicMaterial({ map: this.assets.tex('ad_leankar.png'), toneMapped: false });
    const face = new THREE.PlaneGeometry(10, 5).translate(0, 6.4, 0.2);
    for (const o of spots) {
      const panel = new THREE.Mesh(face, art);
      panel.position.set(o.x, o.y, o.z); panel.rotation.y = o.ry; panel.scale.setScalar(o.size);
      this.group.add(panel);
      this.solids.push({ x: o.x, z: o.z, r: 9 });
      // Mantém limpo o corredor entre o outdoor e a pista
      this.solids.push({ x: o.x + Math.sin(o.ry) * 9, z: o.z + Math.cos(o.ry) * 9, r: 6 });
    }
    this._instances('billboard', spots.map((o) => ({ x: o.x, y: o.y, z: o.z, ry: o.ry, s: o.size })));
    this.billboards = spots;
  }

  update(t) {
    this.boostTex.offset.y = mod(-t * 1.6, 1);
    for (const fn of this.animated) fn(t);
  }
}
