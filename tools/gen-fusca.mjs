import { writeFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { getKart } from '../js/domain/catalog/karts.js';

globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend(); }); }
};
const PAINT = new THREE.Color(getKart('fusca').color), DIRT = new THREE.Color(0x8a5a3a);
const std = (name, o) => new THREE.MeshStandardMaterial({ name, vertexColors: true, ...o });
const MATS = {
  carpaint: new THREE.MeshPhysicalMaterial({ name: 'carpaint', vertexColors: true, roughness: 0.38, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }),
  chrome: std('chrome', { roughness: 0.14, metalness: 1 }),
  rubber: std('rubber', { roughness: 0.85, metalness: 0 }),
  cabin: std('cabin', { roughness: 0.95, metalness: 0 }),
  plastic: std('plastic', { roughness: 0.25, metalness: 0 }),
  glass: std('glass', { roughness: 0.04, metalness: 0.6, transparent: true, opacity: 0.42, depthWrite: false }),
  lens: std('lens', { roughness: 0.12, metalness: 0.1, emissive: 0xffffff, emissiveIntensity: 0.12 }),
  decal_leankar: new THREE.MeshStandardMaterial({ name: 'decal_leankar', roughness: 0.35 }),
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;

function curve(keys) {
  const n = keys.length, d = keys.slice(1).map((k, i) => (k[1] - keys[i][1]) / (k[0] - keys[i][0]));
  const m = keys.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])));
  return (x) => {
    x = clamp(x, keys[0][0], keys[n - 1][0]);
    let i = 0;
    while (i < n - 2 && x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
const pow = (v, e) => Math.sign(v) * Math.abs(v) ** e;

const roof = curve([[-1.8, 0.36], [-1.76, 0.5], [-1.66, 0.69], [-1.48, 0.89], [-1.24, 1.09], [-0.95, 1.285], [-0.6, 1.435], [-0.15, 1.5], [0.16, 1.485], [0.34, 1.43], [0.56, 1.262], [0.8, 1.07], [0.9, 1.0]]);
const cabinW = curve([[-1.8, 0.33], [-1.62, 0.44], [-1.35, 0.545], [-1.05, 0.625], [-0.7, 0.672], [-0.2, 0.69], [0.35, 0.685], [0.7, 0.665], [0.9, 0.64]]);
const belt = curve([[-1.8, 0.31], [-1.5, 0.5], [-1.2, 0.74], [-0.9, 0.93], [-0.55, 1.0], [0.6, 1.0], [0.9, 0.97]]);
const round = curve([[-1.8, 0.8], [-1.2, 0.74], [-0.7, 0.6], [0, 0.52], [0.4, 0.5], [0.9, 0.42]]);
function cabin(z, v) {
  const T = roof(z), W = cabinW(z), B = Math.min(belt(z), T - 0.02), S = 0.27;
  if (v < 0.34) { const t = v / 0.34; return [W * (0.955 + 0.045 * Math.sin(Math.PI * 0.5 * Math.min(1, t * 1.25))), S + (B - S) * t]; }
  const a = ((v - 0.34) / 0.66) * Math.PI / 2, e = round(z);
  return [W * pow(Math.cos(a), e), B + (T - B) * pow(Math.sin(a), 0.86)];
}
const hoodT = curve([[0.5, 1.085], [0.75, 1.085], [1.0, 1.06], [1.25, 0.995], [1.48, 0.88], [1.66, 0.725], [1.78, 0.55], [1.84, 0.38], [1.85, 0.32]]);
const hoodW = curve([[0.5, 0.67], [0.85, 0.65], [1.1, 0.6], [1.35, 0.52], [1.6, 0.41], [1.78, 0.31], [1.85, 0.25]]);
function nose(z, v) {
  const a = v * Math.PI / 2, T = hoodT(z), W = hoodW(z), S = 0.27;
  return [W * pow(Math.cos(a), 0.5), S + (T - S) * pow(Math.sin(a), 0.62)];
}

function stations(top, z0, z1, n) {
  const N = 600, acc = [0];
  for (let i = 1; i <= N; i++) { const a = mix(z0, z1, (i - 1) / N), b = mix(z0, z1, i / N); acc.push(acc[i - 1] + Math.hypot(b - a, top(b) - top(a))); }
  return Array.from({ length: n + 1 }, (_, i) => { const d = (acc[N] * i) / n; let k = acc.findIndex((v) => v >= d - 1e-9); return mix(z0, z1, Math.max(0, k) / N); });
}
function skin(P, nu, nv, flip = false) {
  const pos = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) pos.push(...P(i, j));
  const w = nv + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function loft(section, top, z0, z1, nz, nv) {
  const zs = stations(top, z0, z1, nz);
  return skin((i, j) => { const k = j / nv * 2 - 1, [x, y] = section(zs[i], 1 - Math.abs(k)); return [k < 0 ? x : -x, y, zs[i]]; }, nz, nv * 1);
}
const soup = (g) => {
  const p = g.attributes.position, n = g.attributes.normal, I = g.index.array, T = [];
  for (let i = 0; i < I.length; i += 3) {
    const t = [0, 1, 2].map((k) => ({ p: new THREE.Vector3().fromBufferAttribute(p, I[i + k]), n: new THREE.Vector3().fromBufferAttribute(n, I[i + k]) }));
    if (new THREE.Triangle(t[0].p, t[1].p, t[2].p).getArea() > 1e-9) T.push(t);
  }
  return T;
};
function split(tris, f) {
  const inside = [], outside = [];
  const cut = (a, b, fa) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; (f(a.p.clone().lerp(b.p, m)) < 0) === (fa < 0) ? (lo = m) : (hi = m); }
    return { p: a.p.clone().lerp(b.p, lo), n: a.n.clone().lerp(b.n, lo).normalize() };
  };
  for (const t of tris) {
    const v = t.map((q) => f(q.p)), neg = v.filter((q) => q < 0).length;
    if (neg === 3) { inside.push(t); continue; }
    if (neg === 0) { outside.push(t); continue; }
    const k = v.findIndex((q) => (neg === 1 ? q < 0 : q >= 0)), [a, b, c] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]];
    const ab = cut(a, b, v[k]), ac = cut(a, c, v[k]), one = [[a, ab, ac]], two = [[ab, b, c], [ab, c, ac]];
    (neg === 1 ? inside : outside).push(...one); (neg === 1 ? outside : inside).push(...two);
  }
  return [inside, outside];
}
const bin = {};
const put = (mat, geo) => (bin[mat] ??= []).push(geo);
function emit(mat, tris, color, { lift = 0, flip = false, uv = null } = {}) {
  if (!tris.length) return;
  const pos = [], nor = [], col = [], uvs = [];
  for (const t of tris) for (const q of flip ? [t[0], t[2], t[1]] : t) {
    const p = q.p.clone().addScaledVector(q.n, lift), c = typeof color === 'function' ? color(q.p) : new THREE.Color(color);
    pos.push(p.x, p.y, p.z); nor.push(...(flip ? q.n.clone().negate() : q.n).toArray()); col.push(c.r, c.g, c.b);
    if (uv) uvs.push(...uv(q.p));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); else g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  put(mat, g);
}
const hash = (p) => { const s = Math.sin(p.x * 91.7 + p.y * 47.3 + p.z * 73.1) * 43758.5; return s - Math.floor(s); };
const paint = (p) => {
  const wave = 0.05 * Math.sin(p.z * 9 + p.x * 4) + 0.03 * Math.sin(p.z * 23 + p.y * 17);
  const k = clamp((0.5 + wave - p.y) / 0.26, 0, 1) ** 1.6 * 0.72 + hash(p) * 0.015;
  return PAINT.clone().lerp(DIRT, k);
};

function poly(points, r) {
  return (u, v) => {
    let d = Infinity, inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[j], [bx, by] = points[i], ex = bx - ax, ey = by - ay, t = clamp(((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey), 0, 1);
      d = Math.min(d, Math.hypot(u - ax - ex * t, v - ay - ey * t));
      if (ay > v !== by > v && u < ((bx - ax) * (v - ay)) / (by - ay) + ax) inside = !inside;
    }
    return (inside ? -d : d) - r;
  };
}
const doorGlass = poly([[-0.36, 1.095], [-0.36, 1.295], [-0.3, 1.325], [0.02, 1.325], [0.2, 1.285], [0.36, 1.15], [0.4, 1.095]], 0.045);
const quarterGlass = poly([[-0.92, 1.095], [-0.86, 1.19], [-0.72, 1.28], [-0.55, 1.31], [-0.55, 1.095]], 0.045);
const shield = poly([[-0.53, 1.175], [-0.46, 1.36], [-0.25, 1.385], [0.25, 1.385], [0.46, 1.36], [0.53, 1.175], [0.25, 1.15], [-0.25, 1.15]], 0.035);
const rearGlass = poly([[-0.33, 1.125], [-0.3, 1.285], [-0.15, 1.305], [0.15, 1.305], [0.3, 1.285], [0.33, 1.125], [0.15, 1.115], [-0.15, 1.115]], 0.06);
const door = poly([[-0.42, 0.37], [-0.42, 1.32], [-0.32, 1.38], [0.02, 1.385], [0.24, 1.335], [0.44, 1.16], [0.5, 1.02], [0.5, 0.37]], 0.04);
const engineLid = poly([[-0.2, 0.44], [-0.3, 0.62], [-0.37, 0.83], [-0.3, 0.93], [0, 0.96], [0.3, 0.93], [0.37, 0.83], [0.3, 0.62], [0.2, 0.44]], 0.04);
const hoodLine = (p) => { const w = hoodW(p.z) * 0.9 - 0.02, k = Math.abs(p.x) - w; return Math.max(k, 0.76 - p.z, 0.42 - p.y); };
const well = (zc) => (p) => Math.hypot(p.z - zc, p.y - 0.32) - 0.42;

const SHUT = 0.0035;
let body = soup(loft(cabin, roof, -1.8, 0.9, 74, 72));
const windows = [
  [(p) => (Math.abs(p.x) > 0.3 ? doorGlass(p.z, p.y) : 1), 'chrome'], [(p) => (Math.abs(p.x) > 0.3 ? quarterGlass(p.z, p.y) : 1), 'chrome'],
  [(p) => (p.z > 0.3 ? shield(p.x, p.y) : 1), 'rubber'], [(p) => (p.z < -0.6 ? rearGlass(p.x, p.y) : 1), 'chrome'],
];
function refine(tris, f, near) {
  const half = (a, b) => ({ p: a.p.clone().lerp(b.p, 0.5), n: a.n.clone().lerp(b.n, 0.5).normalize() });
  return tris.flatMap((t) => {
    if (Math.min(...t.map((q) => Math.abs(f(q.p)))) > near) return [t];
    const [a, b, c] = t, ab = half(a, b), bc = half(b, c), ca = half(c, a);
    return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
  });
}
for (const [f, trim] of windows) {
  body = refine(body, f, 0.022);
  let pane, frame;
  [pane, body] = split(body, f);
  emit('glass', pane, 0x1a2a30, { lift: -0.004 });
  [frame, body] = split(body, (p) => f(p) - 0.016);
  emit(trim, frame, trim === 'chrome' ? 0xe9ebee : 0x17181b, { lift: 0.005 });
}
function shut(tris, f, inset = SHUT) {
  const [inner, rest] = split(tris, (p) => f(p) + inset), [gap, outer] = split(rest, (p) => f(p) - inset);
  emit('rubber', gap, 0x07090d);
  return [...inner, ...outer];
}
body = shut(body, (p) => (Math.abs(p.x) > 0.4 ? door(p.z, p.y) : 1));
body = shut(body, (p) => (p.z < -0.9 ? engineLid(p.x, p.y) : 1));
let wells;
[wells, body] = split(body, well(-1.2)); emit('rubber', wells, 0x0b0b0d);
emit('carpaint', body, paint);
emit('cabin', body, 0x2a2724, { flip: true, lift: -0.012 });

let front = soup(loft(nose, hoodT, 0.62, 1.85, 40, 56));
[wells, front] = split(front, well(1.2)); emit('rubber', wells, 0x0b0b0d);
front = shut(front, hoodLine);
emit('carpaint', front, paint);
const cowl = skin((i, j) => {
  const t = i / 10, z = 0.895 + t * 0.2, k = j / 56 * 2 - 1, u = 1 - Math.abs(k), e = t * t * (3 - 2 * t), [x0, y0] = cabin(0.895, u), [x1, y1] = nose(z, u);
  const x = mix(x0, x1 - 0.006, e), y = mix(y0, y1 - 0.006, e);
  return [k < 0 ? x : -x, y, z];
}, 10, 56);
emit('carpaint', split(soup(cowl), well(1.2))[1], paint);

const target = new THREE.Mesh(mergeGeometries([body, front].map((tris) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flatMap((t) => t.flatMap((q) => q.p.toArray())), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(tris.flatMap((t) => t.flatMap((q) => q.n.toArray())), 3));
  return g;
})), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
target.updateMatrixWorld();
function hit(from, dir) {
  const h = new THREE.Raycaster(new THREE.Vector3(...from), new THREE.Vector3(...dir).normalize()).intersectObject(target)[0];
  if (!h) throw new Error(`sem superfície em ${from}`);
  const n = h.face.normal.clone(); if (n.dot(new THREE.Vector3(...dir)) > 0) n.negate();
  return { p: h.point, n };
}

function sticker(tris, frame, w, h, side) {
  const f = (p) => { const [u, v, ok] = frame(p); return ok ? Math.max(Math.abs(u) - w / 2, Math.abs(v) - h / 2) : 1; };
  const [art] = split(tris, f);
  emit('decal_leankar', art, 0, { lift: 0.004, uv: (p) => { const [u, v] = frame(p); return [clamp(u / w + 0.5, 0, 1), clamp(0.5 + v / h, 0, 1)]; } });
}
const A = 192 / 1024;
sticker(body, (p) => [-p.z + 0.04, p.y - 0.665, p.x > 0.4], 0.86, 0.86 * A);
sticker(body, (p) => [p.z - 0.04, p.y - 0.665, p.x < -0.4], 0.86, 0.86 * A);
sticker(body, (p) => [-p.x, p.y - 0.79, p.z < -1.2 && p.y < 1], 0.64, 0.64 * A * 0.8);
sticker(body, (p) => [-p.x, p.z + 0.44, p.y > 1.36], 0.84, 0.84 * A * 1.25);
sticker(front, (p) => [p.x, p.y - 0.875, p.z > 1.2], 0.5, 0.5 * A * 0.62);

const mid = (a, b, t) => mix(a, b, t);
function fender(zc, side, crown, a0, a1, xo, seat) {
  const nu = 48, nv = 17, ro = 0.378;
  const g = skin((i, j) => {
    const a = mid(a0, a1, i / nu), ang = (a * Math.PI) / 180, Rc = crown(a);
    let r, x;
    if (j < 2) { r = ro - 0.008 + j * 0.004; x = xo - 0.06 + j * 0.03; }
    else { const v = ((j - 2) / (nv - 2)) * Math.PI / 2; r = ro + (Rc - ro) * pow(Math.sin(v), 0.92); x = seat + (xo + 0.012 * Math.sin(v * 2) - seat) * pow(Math.cos(v), 0.62); }
    return [side * x, 0.32 + Math.sin(ang) * r, zc + Math.cos(ang) * r];
  }, nu, nv, side > 0);
  return soup(g);
}
const frontCrown = curve([[-22, 0.53], [0, 0.575], [22, 0.602], [42, 0.602], [62, 0.576], [90, 0.548], [115, 0.552], [145, 0.61], [175, 0.68], [188, 0.7]]);
const rearCrown = curve([[-6, 0.5], [15, 0.515], [45, 0.545], [90, 0.555], [125, 0.57], [155, 0.585], [180, 0.575], [204, 0.53]]);
const fenders = [];
for (const s of [1, -1]) {
  const f = fender(1.2, s, frontCrown, -22, 188, 0.765, 0.36), r = fender(-1.2, s, rearCrown, -6, 204, 0.775, 0.34);
  fenders.push(...f, ...r);
}
emit('carpaint', fenders, (p) => { const near = Math.min(Math.hypot(p.z - 1.2, p.y - 0.32), Math.hypot(p.z + 1.2, p.y - 0.32)); return paint(p).lerp(DIRT, clamp((0.44 - near) / 0.08, 0, 1) * 0.35); });

function part(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], q = null } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), c = new THREE.Color(color), n = g.attributes.position.count;
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), q ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)));
}
const rbox = (w, h, d, r = 0.01) => r < 0.0045 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, Math.max(w, h, d) > 0.3 ? 2 : 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const cyl = (a, b, h, n = 24, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
const sph = (r, w = 20, h = 14, ...a) => new THREE.SphereGeometry(r, w, h, ...a);
const torus = (r, t, a = 8, b = 32) => new THREE.TorusGeometry(r, t, a, b);
const tube = (pts, r, seg = 24, rad = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((v) => new THREE.Vector3(...v))), seg, r, rad);
const facing = (n, up = [0, 1, 0]) => { const z = new THREE.Vector3(...n).normalize(), x = new THREE.Vector3(...up).cross(z).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)); };

function blade(zc, bow, y, half, profile, color, mat) {
  const nu = 40, g = skin((i, j) => {
    const u = (i / nu) * 2 - 1, x = u * half, z = zc - Math.sign(zc) * bow * Math.abs(u) ** 2.6, [d, h] = profile[j];
    const slope = -bow * 2.6 * Math.abs(u) ** 1.6 * Math.sign(u) / half, l = Math.hypot(1, slope);
    return [x - Math.sign(zc) * 0 + (d * -slope) / l, y + h, z + (Math.sign(zc) * d) / l];
  }, nu, profile.length - 1, zc > 0);
  put(mat, part(g, color));
  const e = g.toNonIndexed(); return e;
}
const PROFILE = [[-0.035, -0.052], [0.004, -0.055], [0.022, -0.043], [0.027, -0.016], [0.027, 0.016], [0.022, 0.043], [0.004, 0.055], [-0.035, 0.052]];
for (const [z, y] of [[1.965, 0.455], [-1.985, 0.44]]) {
  blade(z, 0.17, y, 0.775, PROFILE, 0xe8eaed, 'chrome');
  blade(z, 0.17, y, 0.76, [[0.0285, -0.012], [0.032, 0], [0.0285, 0.012]], 0x121316, 'rubber');
  for (const s of [-1, 1]) put('chrome', part(rbox(0.05, 0.07, 0.24), 0x8d9196, { p: [s * 0.36, y, z - Math.sign(z) * 0.13] }));
}

for (const s of [1, -1]) {
  const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, s * 0.06, 0)), at = (d) => { const v = new THREE.Vector3(0, 0, d).applyQuaternion(tilt); return [s * 0.575 + v.x, 0.69 + v.y, 1.7 + v.z]; };
  const barrel = cyl(0.112, 0.13, 0.26, 32, true).rotateX(Math.PI / 2);
  put('carpaint', part(barrel, PAINT, { p: at(-0.07), q: tilt }));
  put('chrome', part(torus(0.104, 0.0155, 10, 40), 0xf0f1f3, { p: at(0.062), q: tilt }));
  put('chrome', part(cyl(0.1, 0.03, 0.06, 28).rotateX(Math.PI / 2), 0xffffff, { p: at(0.02), q: tilt }));
  put('lens', part(sph(0.17, 28, 8, 0, Math.PI * 2, 0, 0.62).rotateX(Math.PI / 2).translate(0, 0, -0.105), 0xf4f3ea, { p: at(0.018), q: tilt }));
  for (let i = -3; i <= 3; i++) put('chrome', part(rbox(0.0035, 0.17 * Math.sqrt(1 - (i / 4.4) ** 2), 0.004, 0.001), 0xb9bdc2, { p: at(0.063 - Math.abs(i) * 0.0035).map((v, k) => v + (k === 0 ? i * 0.022 : 0)), q: tilt }));

  put('chrome', part(rbox(0.082, 0.03, 0.15, 0.014), 0xe6e8ea, { p: [s * 0.56, 0.872, 1.36], r: [0.2, 0, 0] }));
  put('plastic', part(sph(0.036, 18, 12), 0xf07a12, { p: [s * 0.56, 0.888, 1.405], s: [1, 0.85, 1.35], r: [0.2, 0, 0] }));

  const tail = facing([s * 0.12, 0.16, -1]), tp = [s * 0.6, 0.665, -1.71];
  const shift = (d, u) => new THREE.Vector3(0, u, d).applyQuaternion(tail).add(new THREE.Vector3(...tp)).toArray();
  put('carpaint', part(cyl(0.098, 0.12, 0.16, 30, true).rotateX(Math.PI / 2), PAINT, { p: shift(-0.05, 0), q: tail, s: [0.95, 1.22, 1] }));
  put('chrome', part(torus(0.093, 0.009, 8, 36), 0xe9ebee, { p: shift(0.03, 0), q: tail, s: [0.95, 1.22, 1] }));
  for (const [t0, t1, c] of [[0, 1.12, 0xe8820f], [1.12, 2.2, 0xa80d10], [2.2, Math.PI, 0xe9e4dc]]) {
    const dome = sph(0.092, 20, 8, 0, Math.PI, t0, t1 - t0);
    put('plastic', part(dome, c, { p: shift(0.022, 0), q: tail, s: [0.95, 1.2, 0.36] }));
  }

  const h = hit([s * 2, 0.965, -0.33], [-s, 0, 0]);
  put('chrome', part(tube([[0, 0, -0.012], [0.004 * s, 0, 0.0], [0.034 * s, 0.002, 0.02], [0.036 * s, 0.002, 0.13], [0.026 * s, 0, 0.16]], 0.009, 18), 0xe9ebee, { p: [h.p.x, 0.965, -0.36] }));
  put('chrome', part(cyl(0.017, 0.017, 0.012, 16).rotateZ(Math.PI / 2), 0xd5d8db, { p: [h.p.x + s * 0.004, 0.965, -0.36] }));
  put('chrome', part(tube([[s * 0.655, 1.06, 0.45], [s * 0.76, 1.09, 0.5], [s * 0.79, 1.12, 0.5]], 0.008, 12), 0xd9dcdf));
  put('chrome', part(rbox(0.14, 0.095, 0.034, 0.016), 0xdfe2e5, { p: [s * 0.82, 1.15, 0.5], r: [0, s * 0.12, 0] }));
  put('glass', part(rbox(0.12, 0.075, 0.004, 0.002), 0x5c7480, { p: [s * 0.818, 1.15, 0.481], r: [0, s * 0.12, 0] }));

  const line = [];
  for (let z = -1.05; z <= 0.7; z += 0.0875) { const y = belt(z) - 0.012; line.push([hit([s * 2, y, z], [-s, 0, 0]).p.x + s * 0.004, y, z]); }
  put('chrome', part(tube(line, 0.0062, 70, 6), 0xe9ebee));
  const fore = [];
  for (let z = 0.74; z <= 1.42; z += 0.085) { const x = hoodW(z) * 0.985; const y = mix(0.985, 0.8, ((z - 0.74) / 0.68) ** 1.7); fore.push([s * (hit([s * 2, y, z], [-s, 0, 0]).p.x * s + 0.004), y, z]); }
  put('chrome', part(tube(fore, 0.0062, 40, 6), 0xe9ebee));

  put('rubber', part(rbox(0.16, 0.045, 1.28, 0.02), 0x191a1d, { p: [s * 0.7, 0.262, -0.09] }));
  for (let i = 0; i < 5; i++) put('rubber', part(rbox(0.008, 0.008, 1.24, 0.003), 0x2b2c30, { p: [s * (0.64 + i * 0.027), 0.286, -0.09] }));
  put('chrome', part(rbox(0.012, 0.022, 1.28, 0.005), 0xdfe2e5, { p: [s * 0.782, 0.268, -0.09] }));

  const wiperBase = [s * 0.2 + 0.09, 1.105, 0.79];
  put('rubber', part(tube([wiperBase, [wiperBase[0] - 0.12, 1.155, 0.715], [wiperBase[0] - 0.24, 1.172, 0.7]], 0.0055, 12, 6), 0x202226));
  put('rubber', part(tube([[wiperBase[0] - 0.38, 1.19, 0.668], [wiperBase[0] - 0.24, 1.178, 0.7], [wiperBase[0] - 0.08, 1.165, 0.708]], 0.007, 12, 6), 0x101114));

  put('chrome', part(cyl(0.034, 0.034, 0.2, 20, true).rotateX(Math.PI / 2), 0xeceef0, { p: [s * 0.19, 0.275, -1.92] }));
  put('rubber', part(cyl(0.029, 0.029, 0.16, 16).rotateX(Math.PI / 2), 0x0a0a0a, { p: [s * 0.19, 0.275, -1.915] }));
}

const spine = [];
for (let z = 0.88; z < 1.76; z += 0.05) spine.push([0, hoodT(z) + 0.004, z]);
put('chrome', part(tube(spine, 0.0085, 60, 8), 0xf0f1f3));
put('chrome', part(tube([[0, 0.7, 1.7], [0, 0.66, 1.755], [0, 0.6, 1.778]], 0.016, 14, 10), 0xf0f1f3));
const badge = hit([0, 3, 0.95], [0, -1, 0]);
put('chrome', part(cyl(0.05, 0.053, 0.012, 32), 0xf0f1f3, { p: [0, badge.p.y + 0.004, 0.86], r: [0.08, 0, 0] }));
put('plastic', part(cyl(0.04, 0.04, 0.014, 32), 0x0b1230, { p: [0, badge.p.y + 0.005, 0.86], r: [0.08, 0, 0] }));
put('plastic', part(cyl(0.017, 0.017, 0.016, 24), 0x27c4ff, { p: [0, badge.p.y + 0.0055, 0.86], r: [0.08, 0, 0] }));

const rearAt = (x, y) => hit([x, y, -4], [0, 0, 1]);
for (let i = -17; i <= 17; i++) { const x = i * 0.021, a = rearAt(x, 1.005 - (x * x) * 0.12); put('rubber', part(rbox(0.012, 0.05, 0.006, 0.002), 0x08090b, { p: [a.p.x, a.p.y, a.p.z - 0.002], q: facing(a.n.toArray()) })); }
for (const v of [-0.034, 0.034]) { const pts = []; for (let x = -0.38; x <= 0.381; x += 0.076) { const a = rearAt(x, 1.005 + v - x * x * 0.12); pts.push([a.p.x, a.p.y, a.p.z - 0.003]); } put('chrome', part(tube(pts, 0.005, 40, 6), 0xe9ebee)); }
for (const s of [-1, 1]) for (let r = 0; r < 4; r++) { const a = rearAt(s * 0.225, 0.935 - r * 0.019); put('rubber', part(rbox(0.15, 0.008, 0.008, 0.002), 0x07080a, { p: [a.p.x, a.p.y, a.p.z - 0.001], q: facing(a.n.toArray()) })); }
const lamp = rearAt(0, 0.7);
put('chrome', part(rbox(0.2, 0.034, 0.06, 0.016), 0xe9ebee, { p: [0, 0.705, lamp.p.z - 0.018], r: [0.2, 0, 0] }));
const plateBack = rearAt(0, 0.6), plateQ = facing([0, 0.24, -1]);
put('plastic', part(rbox(0.38, 0.125, 0.008, 0.004), 0xd9dadb, { p: [0, 0.6, plateBack.p.z - 0.018], q: plateQ }));
put('rubber', part(rbox(0.3, 0.05, 0.004, 0.001), 0x1a1c22, { p: [0, 0.592, plateBack.p.z - 0.026], q: plateQ }));
put('plastic', part(rbox(0.38, 0.115, 0.008, 0.004), 0xd9dadb, { p: [0, 0.45, 1.998] }));
put('rubber', part(rbox(0.3, 0.048, 0.004, 0.001), 0x1a1c22, { p: [0, 0.445, 2.001] }));
put('rubber', part(rbox(1.24, 0.09, 3.3, 0.03), 0x0c0c0e, { p: [0, 0.27, 0] }));
put('rubber', part(rbox(0.75, 0.2, 0.5, 0.05), 0x141416, { p: [0, 0.32, -1.55] }));

const SEAT = 0x35302b;
put('cabin', part(rbox(1.2, 0.05, 1.7, 0.02), 0x1b1917, { p: [0, 0.42, -0.1] }));
put('cabin', part(rbox(1.18, 0.13, 0.1, 0.04), 0x23201d, { p: [0, 1.0, 0.56] }));
for (const s of [-1, 1]) {
  put('cabin', part(rbox(0.46, 0.14, 0.5, 0.06), SEAT, { p: [s * 0.3, 0.56, -0.08] }), );
  put('cabin', part(rbox(0.46, 0.56, 0.13, 0.06), SEAT, { p: [s * 0.3, 0.84, -0.36], r: [-0.18, 0, 0] }));
  put('cabin', part(rbox(0.26, 0.15, 0.09, 0.04), SEAT, { p: [s * 0.3, 1.18, -0.42], r: [-0.18, 0, 0] }));
}
put('cabin', part(rbox(1.12, 0.45, 0.14, 0.06), SEAT, { p: [0, 0.8, -0.86], r: [-0.2, 0, 0] }));
const X = 0.3;
put('cabin', part(torus(0.185, 0.013, 8, 30), 0x0d0d0e, { p: [X, 0.98, 0.34], r: [-0.42, 0, 0] }));
put('cabin', part(cyl(0.018, 0.018, 0.34, 10), 0x0d0d0e, { p: [X, 0.93, 0.48], r: [1.15, 0, 0] }));

const driver = [];
driver.push(['cabin', part(rbox(0.4, 0.46, 0.24, 0.1), 0x0b1230, { p: [X, 0.84, -0.2], r: [-0.14, 0, 0] })]);
driver.push(['cabin', part(sph(0.075), 0xd9a27c, { p: [X, 1.1, -0.2] })]);
for (const s of [-1, 1]) driver.push(['cabin', part(tube([[X + s * 0.2, 1.0, -0.2], [X + s * 0.27, 0.86, 0.05], [X + s * 0.16, 1.0, 0.32]], 0.048, 16), 0x0b1230)], ['cabin', part(sph(0.046, 12, 8), 0x15161a, { p: [X + s * 0.165, 1.01, 0.33] })]);
driver.push(['plastic', part(sph(0.138, 26, 18), 0xf2f4f7, { p: [X, 1.225, -0.18], s: [0.95, 1, 1.08] })]);
driver.push(['plastic', part(sph(0.1405, 26, 10, Math.PI * 0.16, Math.PI * 0.68, 1.2, 0.66), 0x090c14, { p: [X, 1.225, -0.177], s: [0.96, 1, 1.09] })]);
driver.push(['plastic', part(rbox(0.05, 0.012, 0.25, 0.005), 0x27c4ff, { p: [X, 1.362, -0.185] })]);

function compact(g) {
  const n = g.attributes.normal, c = g.attributes.color, q = new Int8Array(n.count * 3);
  for (let i = 0; i < q.length; i++) q[i] = Math.round(clamp(n.array[i], -1, 1) * 127);
  g.setAttribute('normal', new THREE.BufferAttribute(q, 3, true));
  if (c) g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(c.array, (v) => Math.round(clamp(v, 0, 1) * 255)), 3, true));
  return g;
}
function pack(entries) {
  const by = {};
  for (const [m, g] of entries) (by[m] ??= []).push(g);
  return Object.entries(by).map(([m, list]) => { const mesh = new THREE.Mesh(compact(mergeVertices(mergeGeometries(list), 1e-4)), MATS[m]); mesh.name = m; return mesh; });
}
const group = (name, ...c) => { const g = new THREE.Group(); g.name = name; g.add(...c); return g; };
function wheel(name, x, z, r, w) {
  const s = Math.sign(x), E = [], prof = [[0.62, -0.5], [0.8, -0.52], [0.93, -0.46], [0.985, -0.36], [1, -0.2], [1, 0.2], [0.985, 0.36], [0.93, 0.46], [0.8, 0.52], [0.62, 0.5]].map(([a, b]) => new THREE.Vector2(a * r, b * w));
  E.push(['rubber', part(new THREE.LatheGeometry(prof, 44), 0x1b1b1d, { r: [0, 0, Math.PI / 2] })]);
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; for (const k of [-1, 1]) E.push(['rubber', part(new THREE.BoxGeometry(w * 0.4, 0.014, 0.02), 0x242427, { p: [k * w * 0.23, Math.cos(a + k * 0.035) * (r + 0.002), Math.sin(a + k * 0.035) * (r + 0.002)], r: [a, k * 0.35, 0] })]); }
  const rim = [[0.05, 0.16], [0.3, 0.2], [0.36, 0.14], [0.5, 0.12], [0.56, 0.24], [0.6, 0.4], [0.655, 0.47], [0.66, 0.4]].map(([a, b]) => new THREE.Vector2(a * r, b * w));
  E.push(['chrome', part(new THREE.LatheGeometry(rim, 44).rotateZ(-Math.PI / 2 * s).scale(1, 1, 1), 0xb8bcc1)]);
  E.push(['rubber', part(cyl(r * 0.63, r * 0.63, w * 0.55, 30).rotateZ(Math.PI / 2), 0x101012)]);
  E.push(['chrome', part(sph(r * 0.33, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ((-Math.PI / 2) * s), 0xf3f4f6, { p: [s * w * 0.17, 0, 0], s: [0.62, 1, 1] })]);
  E.push(['chrome', part(torus(r * 0.62, 0.009, 8, 44).rotateY(Math.PI / 2), 0xeceef0, { p: [s * w * 0.45, 0, 0] })]);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; E.push(['rubber', part(rbox(0.012, 0.022, 0.042, 0.004), 0x08080a, { p: [s * w * 0.155, Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45], r: [a, 0, 0] })]); }
  const g = group(name, ...pack(E)); g.position.set(x, r - 0.005, z); return g;
}

const scene = new THREE.Scene(); scene.name = 'kart_fusca';
scene.add(group('kart', group('body', ...pack(Object.entries(bin).flatMap(([m, l]) => l.map((g) => [m, g]))), group('driver', ...pack(driver))),
  wheel('wheel_fl', 0.655, 1.2, 0.322, 0.165), wheel('wheel_fr', -0.655, 1.2, 0.322, 0.165), wheel('wheel_rl', 0.665, -1.2, 0.332, 0.2), wheel('wheel_rr', -0.665, -1.2, 0.332, 0.2)));
const buf = await new GLTFExporter().parseAsync(scene, { binary: true });
await writeFile(new URL('../assets/models/kart_fusca.glb', import.meta.url), Buffer.from(buf));
let tris = 0; scene.traverse((o) => { if (o.isMesh) tris += o.geometry.index.count / 3; });
console.log('ok kart_fusca', (buf.byteLength / 1024).toFixed(0) + ' KB', tris, 'triângulos');
