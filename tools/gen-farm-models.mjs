import { writeFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeRng } from '../js/domain/shared/math.js';

globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend(); }); }
};
let rng = makeRng(1);
const R = (a, b) => a + rng() * (b - a), V = (...v) => new THREE.Vector3(...v), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function part(geo, color = 0xffffff, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], uv = null, box = 0, shade = null } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, off = [rng(), rng()];
  for (let i = 0; i < n; i++) {
    const k = shade ? shade(P.getX(i), P.getY(i), P.getZ(i)) : 1;
    col.set([c.r * k, c.g * k, c.b * k], i * 3);
    if (box) {
      const a = [Math.abs(N.getX(i)), Math.abs(N.getY(i)), Math.abs(N.getZ(i))], m = a.indexOf(Math.max(...a)), q = [P.getX(i), P.getY(i), P.getZ(i)];
      U.setXY(i, (m === 0 ? q[2] : q[0]) / box, (m === 1 ? q[2] : q[1]) / box);
    }
    if (uv) U.setXY(i, U.getX(i) * uv[0] + off[0], U.getY(i) * uv[1] + off[1]);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g.applyMatrix4(new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), V(...s)));
}
const materials = new Map();
const mat = (name) => { if (!materials.has(name)) materials.set(name, new THREE.MeshStandardMaterial({ name, vertexColors: true })); return materials.get(name); };
async function save(name, parts, extra = []) {
  const scene = new THREE.Scene(); scene.name = name;
  const meshes = (bins) => Object.entries(bins).map(([m, list]) => {
    const g = mergeVertices(mergeGeometries(list), 1e-4), c = g.attributes.color;
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(c.array, (v) => Math.round(clamp(v, 0, 1) * 255)), 3, true));
    const o = new THREE.Mesh(g, mat(m)); o.name = m; return o;
  });
  scene.add(...meshes(parts));
  for (const [n, pos, bins] of extra) { const g = new THREE.Group(); g.name = n; g.position.set(...pos); g.add(...meshes(bins)); scene.add(g); }
  const buf = await new GLTFExporter().parseAsync(scene, { binary: true });
  await writeFile(new URL(`../assets/models/${name}.glb`, import.meta.url), Buffer.from(buf));
  let t = 0; scene.traverse((o) => { if (o.isMesh) t += o.geometry.index.count / 3; });
  console.log('ok', name, (buf.byteLength / 1024).toFixed(0) + ' KB', t, 'tri');
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 8, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);

function limb(points, r0, r1, seg = 6, rad = 6) {
  const curve = new THREE.CatmullRomCurve3(points), g = new THREE.TubeGeometry(curve, seg, 1, rad), P = g.attributes.position, U = g.attributes.uv, len = curve.getLength();
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg), r = r0 + (r1 - r0) * (i / seg);
    for (let j = 0; j <= rad; j++) {
      const k = i * (rad + 1) + j;
      P.setXYZ(k, c.x + (P.getX(k) - c.x) * r, c.y + (P.getY(k) - c.y) * r, c.z + (P.getZ(k) - c.z) * r);
      U.setXY(k, (j / rad) * Math.max(1, Math.round(r0 * 5)), (i / seg) * len * 0.35);
    }
  }
  return part(g, 0xffffff);
}
function card(w, h, pos, dir, spin, center, radius, tint, bend = 0.12) {
  const g = new THREE.PlaneGeometry(w, h, 2, 1), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) P.setZ(i, -bend * w * (P.getX(i) / (w / 2)) ** 2 + bend * w * 0.5);
  g.translate(0, h * 0.42, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), spin));
  const m = g.toNonIndexed().applyQuaternion(q).translate(pos.x, pos.y, pos.z), N = m.attributes.normal, M = m.attributes.position, col = new Float32Array(M.count * 3), v = V(0, 0, 0);
  for (let i = 0; i < M.count; i++) {
    v.fromBufferAttribute(M, i).sub(center);
    const depth = clamp(v.length() / radius, 0, 1), up = clamp(v.y / radius * 0.5 + 0.5, 0, 1), ao = 0.42 + 0.38 * depth ** 1.6 + 0.28 * up;
    v.normalize().addScaledVector(V(0, 1, 0), 0.35).normalize(); N.setXYZ(i, v.x, v.y, v.z);
    col.set([tint[0] * ao, tint[1] * ao, tint[2] * ao], i * 3);
  }
  m.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return m;
}

function tree(name, { seed, leaf, height, trunk, clearance, spread, cards, size, tint, lean = 0.4, boughs = 7, flat = 1 }) {
  rng = makeRng(seed);
  const bark = [], leaves = [], top = V(R(-lean, lean), height * 0.72, R(-lean, lean)), center = V(top.x * 0.7, height * (clearance + 1) / 2, top.z * 0.7), radius = Math.max(spread, height * (1 - clearance) / 2);
  const bole = new THREE.CatmullRomCurve3([V(0, -0.5, 0), V(R(-0.1, 0.1), height * 0.2, R(-0.1, 0.1)), V(top.x * 0.5 + R(-lean, lean) * 0.4, height * 0.45, top.z * 0.5), top]);
  bark.push(limb(bole.points, trunk, trunk * 0.3, 8, 8), limb([V(0, -0.4, 0), V(0, 0.15, 0), V(0, 0.7, 0)], trunk * 1.65, trunk * 0.92, 3, 8));
  const tips = [];
  for (let i = 0; i < boughs; i++) {
    const a = i * 2.4 + R(-0.4, 0.4), k = clearance * 0.75 + (0.97 - clearance * 0.75) * (i / (boughs - 1)), from = bole.getPoint(clamp(k * 0.98, 0.2, 0.96));
    const reach = spread * (0.92 - 0.5 * Math.max(0, k - 0.5)) * R(0.75, 1.05), end = V(from.x + Math.cos(a) * reach, from.y + height * R(0.08, 0.2) * flat, from.z + Math.sin(a) * reach);
    const midp = from.clone().lerp(end, 0.5).add(V(0, -height * 0.02, 0));
    bark.push(limb([from, midp, end], trunk * 0.42, trunk * 0.1, 4, 5));
    tips.push(end, midp.clone().lerp(end, 0.5));
  }
  tips.push(top.clone().add(V(0, height * 0.1, 0)));
  for (let i = 0; i < cards; i++) {
    const t = tips[i % tips.length], u = V(R(-1, 1), R(-0.6, 1) * flat, R(-1, 1)).normalize(), s = size * R(0.8, 1.2), pos = t.clone().addScaledVector(u, spread * 0.3 * rng() ** 0.5);
    const dir = pos.clone().sub(center).normalize().multiplyScalar(0.75).add(V(0, 0.55, 0)).add(V(R(-0.35, 0.35), R(-0.2, 0.2), R(-0.35, 0.35)));
    leaves.push(card(s, s, pos, dir, R(0, Math.PI), center, radius, tint.map((c) => c * R(0.88, 1.12))));
  }
  return save(name, { farm_bark: bark, [leaf]: leaves });
}
await tree('mata_a', { seed: 11, leaf: 'leaf_broad', height: 11, trunk: 0.36, clearance: 0.34, spread: 3.9, cards: 120, size: 2.7, tint: [1, 1, 1] });
await tree('mata_b', { seed: 23, leaf: 'leaf_fine', height: 14, trunk: 0.42, clearance: 0.45, spread: 4.6, cards: 120, size: 3.1, tint: [0.94, 0.98, 0.9], flat: 0.7 });
await tree('mata_c', { seed: 37, leaf: 'leaf_broad', height: 16.5, trunk: 0.38, clearance: 0.52, spread: 3.3, cards: 105, size: 2.7, tint: [0.8, 0.92, 0.85], lean: 0.7 });
await tree('arvore_pasto', { seed: 41, leaf: 'leaf_fine', height: 9, trunk: 0.5, clearance: 0.36, spread: 6.2, cards: 170, size: 3.1, tint: [1.02, 1.0, 0.86], boughs: 9, flat: 0.45 });

function clump(name, seed, leaf, n, w, h, spread, tint, lift = 0) {
  rng = makeRng(seed);
  const c = V(0, 0.1, 0), L = [];
  for (let i = 0; i < n; i++) { const a = i * 2.4, d = spread * Math.sqrt(i / n); L.push(card(w * R(0.8, 1.2), h * R(0.8, 1.2), V(Math.cos(a) * d, lift * R(0.3, 1) - 0.06 * h, Math.sin(a) * d), V(Math.cos(a) * d * 0.42, 1, Math.sin(a) * d * 0.42), R(0, 6), c, h * 1.1, tint.map((q) => q * R(0.88, 1.12)))); }
  return save(name, { [leaf]: L });
}
await clump('arbusto', 51, 'leaf_broad', 15, 1.6, 1.6, 0.8, [1, 1, 1], 0.5);
await clump('cafe', 52, 'leaf_broad', 13, 1.35, 1.35, 0.55, [0.74, 0.86, 0.72], 0.8);
await clump('samambaia', 53, 'leaf_fern', 5, 1.7, 1.25, 0.25, [1, 1.05, 0.95]);
await clump('capim', 54, 'grass_tuft', 5, 1.15, 0.8, 0.5, [1.05, 1.05, 0.95]);
await clump('capim_seco', 55, 'grass_dry', 5, 1.2, 1.05, 0.5, [1, 1, 1]);
rng = makeRng(56);
await save('milho', { corn: [0, 1.05, 2.1].map((a) => card(1.25, 2.5, V(R(-0.1, 0.1), 0.0, R(-0.1, 0.1)), V(R(-0.05, 0.05), 1, R(-0.05, 0.05)), a, V(0, 0.2, 0), 2.6, [1, 1, 1], 0.05)) });

function plank(w, h, d, opts = {}) {
  const g = box(w, h, d), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i), P.getY(i) + R(-0.012, 0.012), P.getZ(i) + R(-0.006, 0.006));
  const U = g.attributes.uv, row = Math.floor(rng() * 11) / 11;
  for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * Math.max(w, h) / 2.6, row + U.getY(i) * 0.082);
  return part(g, new THREE.Color(1, 1, 1).multiplyScalar(R(0.8, 1.12)), opts);
}
function log(r, h, opts = {}) {
  const g = cyl(r * 0.9, r, h, 9), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getZ(i), P.getX(i)), k = 1 + 0.07 * Math.sin(a * 3 + r * 90); P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k); }
  return part(g, new THREE.Color(1, 1, 1).multiplyScalar(R(0.85, 1.1)), { uv: [1, h * 0.4], ...opts });
}
for (const v of ['a', 'b', 'c']) {
  rng = makeRng(`cerca_${v}`);
  const post = [log(0.105, 1.95, { p: [-1.5, 0.52, 0], r: [R(-0.05, 0.05), R(0, 3), R(-0.05, 0.05)] })];
  const rails = [0.42, 0.83, 1.24].map((y) => plank(3.1, 0.15, 0.045, { p: [0, y + R(-0.02, 0.02), 0.09], r: [R(-0.05, 0.05), 0, R(-0.018, 0.018)] }));
  await save(`cerca_${v}`, { farm_bark: post, farm_wood: rails });
}
rng = makeRng(61);
await save('toco', { farm_bark: [log(0.105, 0.75, { p: [0, 0.02, 0] })], farm_wood: [plank(0.05, 0.4, 0.05, { p: [0.03, 0.5, 0.02], r: [0.2, 0, 0.25] }), plank(0.04, 0.3, 0.05, { p: [-0.04, 0.46, -0.03], r: [-0.15, 0, -0.2] })] });
await save('ripa', { farm_wood: [plank(1, 0.15, 0.045)] });

function gable(w, h, d, rise, eave, wall, wallColor, base = 0) {
  const W = [], roof = [];
  for (const [x, z, ww, ry] of [[0, d / 2, w, 0], [0, -d / 2, w, Math.PI]]) {
    const s = new THREE.Shape([[-ww / 2, 0], [ww / 2, 0], [ww / 2, h], [0, h + rise], [-ww / 2, h]].map((v) => new THREE.Vector2(...v)));
    W.push(part(new THREE.ShapeGeometry(s), wallColor, { box: wall === 'farm_wood' ? 2.4 : 3, p: [x, base, z], r: [0, ry, 0] }));
  }
  for (const s of [-1, 1]) W.push(part(new THREE.PlaneGeometry(d, h), wallColor, { box: wall === 'farm_wood' ? 2.4 : 3, p: [s * w / 2, base + h / 2, 0], r: [0, s * Math.PI / 2, 0] }));
  const run = w / 2 + eave, len = Math.hypot(run, (rise * run) / (w / 2)), a = Math.atan2(rise, w / 2);
  for (const s of [-1, 1]) {
    const g = box(len, 0.13, d + eave * 2), U = g.attributes.uv, N = g.attributes.normal, P = g.attributes.position;
    for (let i = 0; i < U.count; i++) if (Math.abs(N.getY(i)) > 0.5) U.setXY(i, P.getZ(i) / 2.6, P.getX(i) / 2.6);
    roof.push(part(g, 0xffffff, { p: [s * Math.cos(a) * len / 2, base + h + rise + 0.07 - Math.sin(a) * len / 2, 0], r: [0, 0, -s * a] }));
  }
  return { W, roof };
}
rng = makeRng(71);
{
  const { W, roof } = gable(10, 3.1, 7, 2, 0.7, 'plaster', 0xf1ece0, 0.5), flat = [], wood = [], porch = [];
  flat.push(part(box(10.4, 0.6, 7.4), 0x8c7a6a, { p: [0, 0.25, 0] }), part(box(10.04, 0.55, 7.04), 0x2f5f92, { p: [0, 0.78, 0] }));
  const win = (x, y, z, ry) => { flat.push(part(box(1.25, 1.45, 0.1), 0x2f5f92, { p: [x, y, z], r: [0, ry, 0] }), part(box(0.98, 1.18, 0.14), 0x20303a, { p: [x, y, z], r: [0, ry, 0] })); for (const o of [-0.25, 0.25]) flat.push(part(box(0.05, 1.18, 0.17), 0xe9e6dc, { p: [x + Math.cos(ry) * o, y, z - Math.sin(ry) * o], r: [0, ry, 0] })); flat.push(part(box(0.98, 0.05, 0.17), 0xe9e6dc, { p: [x, y, z], r: [0, ry, 0] })); };
  for (const x of [-3.4, 3.4]) win(x, 2.2, 3.5, 0);
  for (const s of [-1, 1]) for (const z of [-1.7, 1.7]) win(s * 5, 2.2, z, Math.PI / 2);
  flat.push(part(box(1.35, 2.35, 0.1), 0x2f5f92, { p: [0, 1.7, 3.5] }), part(box(1.1, 2.15, 0.15), 0x3f74a8, { p: [0, 1.62, 3.5] }));
  const awn = box(10.6, 0.12, 2.9), U = awn.attributes.uv, P = awn.attributes.position, N = awn.attributes.normal;
  for (let i = 0; i < U.count; i++) if (Math.abs(N.getY(i)) > 0.5) U.setXY(i, P.getX(i) / 2.6, P.getZ(i) / 2.6);
  roof.push(part(awn, 0xffffff, { p: [0, 3.35, 4.8], r: [0.2, 0, 0] }));
  flat.push(part(box(10.4, 0.45, 2.7), 0x9a7f68, { p: [0, 0.22, 4.85] }));
  for (const x of [-4.9, -2.4, 2.4, 4.9]) wood.push(log(0.1, 2.8, { p: [x, 1.75, 6] }));
  flat.push(part(box(0.8, 2.2, 0.8), 0xd8cfc0, { p: [2.8, 5.7, -1.4] }));
  await save('casa_fazenda', { plaster: [...W, ...flat, ...porch], farm_roof: roof, farm_bark: wood });
}
rng = makeRng(72);
{
  const { W, roof } = gable(8, 4, 11, 2.6, 0.6, 'farm_wood', 0xd8c6b4), wood = [...W], dark = [];
  dark.push(part(box(3.2, 3.3, 0.06), 0x15110e, { p: [0, 1.65, 5.5] }));
  for (const s of [-1, 1]) wood.push(part(box(1.65, 3.3, 0.1), 0xb09a88, { box: 1.6, p: [s * 2.35, 1.65, 5.62], r: [0, s * 0.12, 0] }));
  for (const [x, y, w, h] of [[0, 3.38, 3.6, 0.2], [-1.7, 1.65, 0.2, 3.4], [1.7, 1.65, 0.2, 3.4]]) wood.push(part(box(w, h, 0.16), 0x8d7a6a, { box: 2, p: [x, y, 5.55] }));
  dark.push(part(box(1.1, 1.0, 0.05), 0x15110e, { p: [0, 4.9, 5.5] }));
  for (const x of [-4, 4]) for (const z of [-5.5, 0, 5.5]) wood.push(part(box(0.24, 4.1, 0.24), 0x8d7a6a, { box: 2, p: [x, 2, z] }));
  await save('paiol', { farm_wood: wood, plaster: dark, farm_roof: roof });
}
rng = makeRng(73);
{
  const steel = [], blades = [], base = 1.5, top = 0.35, H = 11;
  const at = (k, sx, sz) => { const w = base + (top - base) * k; return V(sx * w, H * k, sz * w); };
  const rod = (a, b, r, c = 0x9aa0a4) => { const d = b.clone().sub(a); const g = cyl(r, r, d.length(), 5); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); return part(g, c, { p: a.clone().lerp(b, 0.5).toArray() }); };
  const C = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  C.forEach(([x, z], i) => { const [x2, z2] = C[(i + 1) % 4]; steel.push(rod(at(0, x, z), at(1, x, z), 0.055)); for (let k = 0; k < 5; k++) { steel.push(rod(at(k / 5, x, z), at((k + 1) / 5, x2, z2), 0.022), rod(at((k + 1) / 5, x, z), at((k + 1) / 5, x2, z2), 0.028)); } });
  steel.push(rod(V(0, H, -0.5), V(0, H, 0.75), 0.13, 0x6a6e72), rod(V(0, H, -0.4), V(0, H, -2.6), 0.035), part(box(0.03, 1.1, 1.3), 0xa9452e, { p: [0, H, -2.9] }), rod(V(0, 0, 0), V(0, H, 0), 0.03));
  for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, g = box(0.34, 1.15, 0.02); g.rotateY(0.45); g.translate(0, 1.1, 0); blades.push(part(g, i % 6 ? 0xc3c7ca : 0xa9452e, { r: [0, 0, a] })); }
  blades.push(part(new THREE.TorusGeometry(1.42, 0.02, 5, 36), 0x9aa0a4), part(new THREE.TorusGeometry(0.62, 0.02, 5, 24), 0x9aa0a4), part(cyl(0.14, 0.14, 0.3, 12).rotateX(Math.PI / 2), 0x6a6e72));
  await save('catavento', { galv: steel }, [['rotor', [0, H, 0.85], { galv: blades }]]);
}
rng = makeRng(74);
await save('poste', { farm_bark: [log(0.16, 9.4, { p: [0, 4.2, 0] })], farm_wood: [plank(2.4, 0.14, 0.12, { p: [0, 8.3, 0.12] })], plaster: [-1.05, 0, 1.05].map((x) => part(cyl(0.045, 0.06, 0.2, 8), 0xe8e4da, { p: [x, 8.47, 0.12] })) });
rng = makeRng(75);
{
  const straw = part(new THREE.CylinderGeometry(1.1, 1.1, 1.5, 30, 6), 0xffffff, { p: [0, 1.25, 0], r: [Math.PI / 2, 0, 0], uv: [7, 2] });
  await save('fardo', { straw: [straw] }); await save('hazard_fazenda', { straw: [straw.clone()] });
}
rng = makeRng(76);
{
  const wood = [], bark = [];
  for (const x of [-1, 1]) bark.push(log(0.34, 8.4, { p: [x * 12.6, 3.9, 0] }), log(0.2, 3.4, { p: [x * 11.6, 6.4, 0], r: [0, 0, x * 0.75] }));
  bark.push(part(cyl(0.27, 0.27, 27.4, 10), 0xffffff, { uv: [2, 9], p: [0, 7.9, 0], r: [0, 0, Math.PI / 2] }));
  for (const x of [-1, 1]) for (let i = 0; i < 5; i++) wood.push(plank(4, 0.19, 0.06, { p: [x * 15, 0.35 + i * 0.32, 0.1] }));
  for (const x of [-1, 1]) wood.push(plank(4.1, 0.17, 0.06, { p: [x * 15, 0.98, 0.17], r: [0, 0, x * 0.32] }));
  await save('porteira', { farm_wood: wood, farm_bark: bark });
}
for (const [side, k] of [['l', -1], ['r', 1]]) {
  rng = makeRng(77);
  const arrow = new THREE.Shape([[-0.12, -0.42], [0.08, -0.42], [0.08, 0.02], [0.3, 0.02], [-0.02, 0.44], [-0.34, 0.02], [-0.12, 0.02]].map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ShapeGeometry(arrow); g.rotateZ(-k * 0.95);
  await save(`placa_${side}`, { plaster: [part(box(1.12, 1.12, 0.03), 0x17181a, { p: [0, 2.15, 0], r: [0, 0, Math.PI / 4] }), part(box(1.04, 1.04, 0.036), 0xe9a90c, { p: [0, 2.15, 0.004], r: [0, 0, Math.PI / 4] }), part(g, 0x111214, { p: [0, 2.15, 0.026] })], farm_bark: [log(0.07, 2.6, { p: [0, 1.0, -0.06] })] });
}

function blend(field, bounds, cell, color) {
  const [min, max] = bounds, n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / cell) + 1), id = (x, y, z) => x + n[0] * (y + n[1] * z), val = new Float32Array(n[0] * n[1] * n[2]);
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) val[id(x, y, z)] = field(min[0] + x * cell, min[1] + y * cell, min[2] + z * cell);
  const vert = new Map(), pos = [], idx = [];
  const cellVertex = (x, y, z) => {
    const key = id(x, y, z); if (vert.has(key)) return vert.get(key);
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, u = e & 1, v = (e >> 1) & 1, a = [0, 0, 0], b = [0, 0, 0]; a[(ax + 1) % 3] = b[(ax + 1) % 3] = u; a[(ax + 2) % 3] = b[(ax + 2) % 3] = v; b[ax] = 1;
      const f0 = val[id(x + a[0], y + a[1], z + a[2])], f1 = val[id(x + b[0], y + b[1], z + b[2])];
      if (f0 < 0 !== f1 < 0) { const t = f0 / (f0 - f1); sx += a[0] + (b[0] - a[0]) * t; sy += a[1] + (b[1] - a[1]) * t; sz += a[2] + (b[2] - a[2]) * t; c++; }
    }
    pos.push(min[0] + (x + sx / c) * cell, min[1] + (y + sy / c) * cell, min[2] + (z + sz / c) * cell); vert.set(key, pos.length / 3 - 1);
    return pos.length / 3 - 1;
  };
  for (let z = 1; z < n[2] - 1; z++) for (let y = 1; y < n[1] - 1; y++) for (let x = 1; x < n[0] - 1; x++) {
    const f = val[id(x, y, z)];
    for (const [g, q] of [[val[id(x + 1, y, z)], [[0, 0, 0], [0, -1, 0], [0, -1, -1], [0, 0, -1]]], [val[id(x, y + 1, z)], [[0, 0, 0], [0, 0, -1], [-1, 0, -1], [-1, 0, 0]]], [val[id(x, y, z + 1)], [[0, 0, 0], [-1, 0, 0], [-1, -1, 0], [0, -1, 0]]]]) {
      if (f < 0 === g < 0) continue;
      const [a, b, c, d] = q.map(([i, j, k]) => cellVertex(x + i, y + j, z + k));
      f < 0 ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const vol = idx.reduce((s, _, i) => { if (i % 3) return s; const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]].map((k) => V(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2])); return s + a.dot(b.cross(c)); }, 0);
  if (vol < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); g.computeVertexNormals(); }
  const col = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) col.set(new THREE.Color(color(pos[i], pos[i + 1], pos[i + 2])).toArray(), i);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  return g.toNonIndexed();
}
function cow(name, grazing, coat, dark) {
  const bones = [], bone = (a, b, r0, r1) => bones.push([V(...a), V(...b), r0, r1]);
  bone([0, 1.02, -0.62], [0, 1.05, 0.05], 0.33, 0.36); bone([0, 1.05, 0.05], [0, 1.07, 0.5], 0.36, 0.3); bone([0, 1.18, -0.75], [0, 1.24, 0.35], 0.16, 0.18);
  bone([0, 1.36, 0.36], [0, 1.52, 0.42], 0.17, 0.1);
  const head = grazing ? [0, 0.42, 1.42] : [0, 1.5, 1.22], muzzle = grazing ? [0, 0.14, 1.52] : [0, 1.32, 1.58];
  bone([0, 1.12, 0.6], head, 0.23, 0.13); bone([0, 0.92, 0.6], head.map((v, i) => v - (i === 1 ? 0.12 : 0)), 0.13, 0.05); bone(head, muzzle, 0.125, 0.075);
  for (const s of [-1, 1]) {
    bone([s * 0.17, 0.95, 0.46], [s * 0.18, 0.5, 0.48], 0.14, 0.075); bone([s * 0.18, 0.5, 0.48], [s * 0.18, 0.06, 0.46], 0.062, 0.055);
    bone([s * 0.19, 1.0, -0.62], [s * 0.2, 0.55, -0.72], 0.2, 0.085); bone([s * 0.2, 0.55, -0.72], [s * 0.2, 0.06, -0.66], 0.066, 0.056);
    bone([s * 0.1, head[1] + 0.05, head[2] - 0.05], [s * 0.3, head[1] - 0.04, head[2] - 0.1], 0.045, 0.03);
    bone([s * 0.07, head[1] + 0.09, head[2] - 0.03], [s * 0.16, head[1] + 0.27, head[2] - 0.08], 0.032, 0.012);
  }
  bone([0, 1.2, -0.92], [0, 0.55, -1.05], 0.035, 0.02); bone([0, 0.55, -1.05], [0, 0.4, -1.05], 0.045, 0.03);
  const p = V(0, 0, 0), ab = V(0, 0, 0), ap = V(0, 0, 0);
  const field = (x, y, z) => { let sum = 0; p.set(x, y, z); for (const [a, b, r0, r1] of bones) { ab.copy(b).sub(a); ap.copy(p).sub(a); const t = clamp(ap.dot(ab) / ab.lengthSq(), 0, 1), d = ap.addScaledVector(ab, -t).length() - (r0 + (r1 - r0) * t); sum += Math.exp(-d * 26); } return -Math.log(sum + 1e-30) / 26; };
  const color = (x, y, z) => { const c = new THREE.Color(coat); const k = clamp((0.42 - y) / 0.3, 0, 1) * (Math.abs(x) > 0.08 ? 0.35 : 0) + clamp((z - 0.35) / 0.6, 0, 1) * 0.12; c.lerp(new THREE.Color(dark), k); const m = V(...muzzle); if (p.set(x, y, z).distanceTo(m) < 0.13 || (y < 0.1 && Math.abs(z) < 0.9)) c.set(0x2a2522); if (y < 0.55 && z < -0.95) c.set(0x2a2522); return c; };
  const g = blend(field, [[-0.6, -0.12, -1.3], [0.6, 1.95, 1.85]], 0.085, color);
  return save(name, { plaster: [g] });
}
await cow('boi_a', false, 0xe6e0d6, 0x8d8579); await cow('boi_b', true, 0xddd4c6, 0x857a6c); await cow('boi_c', true, 0x8a4a2a, 0x3d2215);
