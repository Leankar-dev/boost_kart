// Modela e exporta todos os GLB do jogo. Uso: node tools/gen-models.mjs
// Convenções: 1 unidade ~ 1 m, frente = +Z, base em y = 0, cores por vértice (sem texturas).
import { writeFile, mkdir } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { KARTS } from '../js/domain/catalog/karts.js';
import { makeRng } from '../js/domain/shared/math.js';

globalThis.FileReader = class { // o exportador espera a API do navegador
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend(); }); }
};
const OUT = new URL('../assets/models/', import.meta.url);
await mkdir(OUT, { recursive: true });
let rng = makeRng(1);
const R = (a, b) => a + rng() * (b - a);

// ------------------------------------------------------------- ferramentas
const MATS = {
  matte: new THREE.MeshStandardMaterial({ name: 'matte', vertexColors: true, roughness: 0.9, metalness: 0 }),
  paint: new THREE.MeshStandardMaterial({ name: 'paint', vertexColors: true, roughness: 0.32, metalness: 0.12 }),
  metal: new THREE.MeshStandardMaterial({ name: 'metal', vertexColors: true, roughness: 0.3, metalness: 0.75 }),
  glow: new THREE.MeshBasicMaterial({ name: 'glow', vertexColors: true }),
};
/** Peça = geometria + cor + transformação. `top` clareia o topo para dar volume. */
function part(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = 1, flat = false, top = 0 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  if (flat) g.computeVertexNormals();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, c = new THREE.Color(color), n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = 1 + top * ((g.attributes.position.getY(i) - min.y) / (max.y - min.y || 1) - 0.5) * 2;
    col.set([Math.min(1, c.r * k), Math.min(1, c.g * k), Math.min(1, c.b * k)], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const scale = Array.isArray(s) ? s : [s, s, s];
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...scale)));
  return g;
}
function mesh(parts, mat = 'matte', name = mat) {
  const m = new THREE.Mesh(mergeVertices(mergeGeometries(parts), 1e-4), MATS[mat]);
  m.name = name;
  return m;
}
function group(name, ...children) { const g = new THREE.Group(); g.name = name; g.add(...children); return g; }
async function save(name, ...meshes) {
  const scene = new THREE.Scene(); scene.name = name; scene.add(...meshes);
  const buf = await new GLTFExporter().parseAsync(scene, { binary: true });
  await writeFile(new URL(`${name}.glb`, OUT), Buffer.from(buf));
  console.log('ok', name, (buf.byteLength / 1024).toFixed(0) + ' KB');
}
const rbox = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 10, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
const cone = (r, h, n = 8) => new THREE.ConeGeometry(r, h, n);
const sph = (r, w = 14, h = 10, ...a) => new THREE.SphereGeometry(r, w, h, ...a);
const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
const torus = (r, t, a = 6, b = 16) => new THREE.TorusGeometry(r, t, a, b);
/** Afunila em Z: largura/altura multiplicadas por `k` na frente. */
function taper(geo, kx, ky = 1, lift = 0) {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox, a = geo.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const t = (a.getZ(i) - min.z) / (max.z - min.z);
    a.setX(i, a.getX(i) * (1 + (kx - 1) * t));
    a.setY(i, a.getY(i) * (1 + (ky - 1) * t) + lift * t);
  }
  geo.computeVertexNormals();
  return geo;
}
/** Desloca vértices coincidentes juntos, sem abrir frestas. */
function jitter(geo, amt, ySquash = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position, seen = new Map();
  for (let i = 0; i < a.count; i++) {
    const key = [a.getX(i), a.getY(i), a.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!seen.has(key)) seen.set(key, [R(-amt, amt), R(-amt, amt) * ySquash, R(-amt, amt)]);
    const [x, y, z] = seen.get(key);
    a.setXYZ(i, a.getX(i) + x, a.getY(i) + y, a.getZ(i) + z);
  }
  g.computeVertexNormals();
  return g;
}
const tube = (pts, r, seg = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 6);

// ------------------------------------------------------------------ karts
const INK = 0x1c2233, STEEL = 0xb9c0c9, RUBBER = 0x23252b, SKIN = 0xf2c199;
const STYLE = {
  brasa: { nose: 'round', wing: 'classic', helmet: 'fin' },
  onda: { nose: 'long', wing: 'low', helmet: 'wave' },
  broto: { nose: 'bug', wing: 'none', helmet: 'leaf' },
  raio: { nose: 'wedge', wing: 'tall', helmet: 'bolt' },
  ameixa: { nose: 'round', wing: 'twin', helmet: 'ears' },
  cometa: { nose: 'long', wing: 'sponsor', helmet: 'antenna' },
};

function wheel(x, z, r, w, rim, name) {
  const g = group(name,
    mesh([
      part(new THREE.LatheGeometry([[r * 0.55, -w / 2], [r * 0.88, -w / 2], [r, -w * 0.32], [r, w * 0.32], [r * 0.88, w / 2], [r * 0.55, w / 2]].map((v) => new THREE.Vector2(...v)), 22), RUBBER, { r: [0, 0, Math.PI / 2] }),
      part(cyl(r * 0.6, r * 0.6, w * 0.7, 18), 0x3a3f4a, { r: [0, 0, Math.PI / 2] }),
    ], 'matte', 'tyre'),
    mesh([
      ...[0, 1, 2, 3, 4].map((i) => part(rbox(w * 0.86, r * 0.98, r * 0.2, 0.02), rim, { p: [0, Math.cos(i * 1.2566) * r * 0.26, Math.sin(i * 1.2566) * r * 0.26], r: [i * 1.2566, 0, 0], s: [1, 0.55, 1] })),
      part(cyl(r * 0.18, r * 0.18, w * 0.96, 12), STEEL, { r: [0, 0, Math.PI / 2] }),
      part(torus(r * 0.57, 0.035, 6, 22), rim, { p: [w * 0.4, 0, 0], r: [0, Math.PI / 2, 0] }),
      part(torus(r * 0.57, 0.035, 6, 22), rim, { p: [-w * 0.4, 0, 0], r: [0, Math.PI / 2, 0] }),
    ], 'paint', 'rim'));
  g.position.set(x, r, z);
  return g;
}

for (const k of KARTS) {
  const C = k.color, A = k.accent, st = STYLE[k.id], P = [], M = [], S = [], G = [];
  // chassi
  M.push(part(rbox(1.25, 0.14, 2.5), INK, { p: [0, 0.3, 0] }));
  P.push(part(taper(rbox(1.16, 0.34, 1.5, 0.12), 0.78), C, { p: [0, 0.5, 0.5], top: 0.08 }));
  for (const x of [-1, 1]) {
    P.push(part(taper(rbox(0.4, 0.36, 1.24, 0.13), 0.7, 0.8), C, { p: [x * 0.72, 0.48, -0.05], top: 0.08 }));
    P.push(part(rbox(0.05, 0.1, 0.9, 0.02), A, { p: [x * 0.91, 0.5, -0.12] }));
  }
  // frente
  const nose = { round: [0.86, 0.36, 0.75, 0.62, 0.7], long: [0.7, 0.32, 1.05, 0.42, 0.55], bug: [1.0, 0.46, 0.7, 0.72, 0.62], wedge: [0.96, 0.34, 1.0, 0.7, 0.3] }[st.nose];
  P.push(part(taper(rbox(nose[0], nose[1], nose[2], 0.14), nose[3], nose[4], -0.06), C, { p: [0, 0.52, 1.15 + nose[2] * 0.22], top: 0.08 }));
  P.push(part(taper(rbox(0.22, 0.05, nose[2] * 0.9, 0.02), 0.7, 1, -0.13), A, { p: [0, 0.52 + nose[1] / 2, 1.15 + nose[2] * 0.2] }));
  const front = 1.15 + nose[2] * 0.72;
  P.push(part(rbox(1.5, 0.12, 0.3, 0.05), A, { p: [0, 0.27, front] }));
  for (const x of [-1, 1]) {
    P.push(part(rbox(0.08, 0.26, 0.42, 0.03), C, { p: [x * 0.74, 0.34, front - 0.02] }));
    G.push(part(sph(0.085, 10, 8), 0xfff3c4, { p: [x * nose[0] * 0.29, 0.52, 1.15 + nose[2] * 0.68], s: [1, 0.8, 0.6] }));
    G.push(part(rbox(0.24, 0.08, 0.05, 0.02), 0xff2a1f, { p: [x * 0.42, 0.62, -1.3] }));
  }
  // banco, motor e escapamentos
  M.push(part(rbox(0.72, 0.2, 0.6), INK, { p: [0, 0.66, -0.28] }), part(rbox(0.7, 0.66, 0.16), INK, { p: [0, 0.95, -0.6], r: [-0.16, 0, 0] }));
  S.push(part(rbox(0.72, 0.36, 0.46), 0x5b626e, { p: [0, 0.62, -0.98] }));
  for (let i = 0; i < 4; i++) S.push(part(box(0.6, 0.035, 0.4), STEEL, { p: [0, 0.83 + i * 0.05, -0.98] }));
  for (const x of [-1, 1]) {
    S.push(part(tube([[x * 0.3, 0.6, -1.05], [x * 0.46, 0.56, -1.25], [x * 0.46, 0.6, -1.5]], 0.085), STEEL));
    S.push(part(cyl(0.13, 0.1, 0.18, 14, false), 0x3a3f4a, { p: [x * 0.46, 0.6, -1.52], r: [Math.PI / 2, 0, 0] }));
  }
  M.push(part(rbox(1.3, 0.16, 0.14, 0.05), INK, { p: [0, 0.42, -1.3] }));
  // aerofólio
  const wing = (y, w, d, z = -1.22) => {
    P.push(part(rbox(w, 0.07, d, 0.03), A, { p: [0, y, z], r: [-0.14, 0, 0] }));
    for (const x of [-1, 1]) P.push(part(rbox(0.06, 0.3, d + 0.12, 0.02), C, { p: [x * w / 2, y, z] }), part(box(0.05, y - 0.55, 0.12), INK, { p: [x * 0.36, (y + 0.55) / 2, z + 0.05] }));
  };
  if (st.wing === 'classic') wing(1.16, 1.4, 0.36);
  if (st.wing === 'low') wing(0.98, 1.55, 0.42);
  if (st.wing === 'tall') wing(1.42, 1.5, 0.4);
  if (st.wing === 'twin') { wing(1.0, 1.3, 0.3); P.push(part(rbox(1.3, 0.06, 0.26, 0.03), A, { p: [0, 1.28, -1.28], r: [-0.14, 0, 0] })); for (const x of [-1, 1]) P.push(part(rbox(0.06, 0.34, 0.34, 0.02), C, { p: [x * 0.65, 1.2, -1.26] })); }
  if (st.wing === 'sponsor') { // painel traseiro e placas laterais lisas, onde vão os adesivos
    P.push(part(rbox(1.78, 0.4, 0.08, 0.03), A, { p: [0, 1.3, -1.42] }), part(rbox(1.78, 0.07, 0.42, 0.03), C, { p: [0, 1.5, -1.24] }));
    for (const x of [-1, 1]) P.push(part(box(0.07, 0.75, 0.14), INK, { p: [x * 0.4, 0.85, -1.36] }), part(rbox(0.05, 0.25, 1.12, 0.02), A, { p: [x * 0.955, 0.55, 0.1] }));
  }
  if (st.wing === 'fin') for (const x of [-1, 1]) P.push(part(taper(rbox(0.08, 0.62, 0.7, 0.03), 1, 0.35, -0.12), A, { p: [x * 0.6, 0.96, -1.0], r: [0, 0, -x * 0.22] }));
  if (st.wing === 'none') P.push(part(sph(0.52, 16, 10, 0, 6.29, 0, 1.5), C, { p: [0, 0.6, -1.02], s: [1.05, 0.85, 0.75], top: 0.08 }), part(rbox(0.1, 0.05, 0.6, 0.02), A, { p: [0, 1.03, -1.02] }));
  // volante
  M.push(part(torus(0.19, 0.035, 8, 18), INK, { p: [0, 0.96, 0.32], r: [-0.55, 0, 0] }), part(cyl(0.03, 0.03, 0.5, 6), STEEL, { p: [0, 0.82, 0.48], r: [-1.0, 0, 0] }));

  // piloto (nó separado: inclina nas curvas)
  const D = [], H = [];
  D.push(part(taper(rbox(0.52, 0.6, 0.38, 0.14), 0.9), A, { p: [0, 1.0, -0.26] }), part(rbox(0.54, 0.12, 0.4, 0.05), C, { p: [0, 0.98, -0.26] }));
  for (const x of [-1, 1]) {
    D.push(part(tube([[x * 0.27, 1.16, -0.24], [x * 0.4, 0.98, 0.0], [x * 0.17, 1.0, 0.27]], 0.085), A));
    D.push(part(sph(0.095, 10, 8), INK, { p: [x * 0.17, 1.0, 0.29] }));
    D.push(part(tube([[x * 0.16, 0.78, -0.1], [x * 0.22, 0.88, 0.3], [x * 0.2, 0.66, 0.7]], 0.1), C));
  }
  H.push(part(sph(0.36, 22, 16), C, { p: [0, 1.58, -0.24], s: [0.95, 1, 1.04] }));
  H.push(part(torus(0.3, 0.05, 8, 22), A, { p: [0, 1.33, -0.24], r: [Math.PI / 2, 0, 0] }));
  H.push(part(sph(0.365, 22, 10, Math.PI * 0.18, Math.PI * 0.64, 1.18, 0.72), 0x101725, { p: [0, 1.58, -0.23], s: [0.97, 1, 1.05] }));
  D.push(part(sph(0.2, 10, 8), SKIN, { p: [0, 1.36, -0.22] }));
  const hx = {
    fin: () => H.push(part(taper(rbox(0.07, 0.24, 0.62, 0.03), 1, 0.4), A, { p: [0, 1.92, -0.28] })),
    wave: () => H.push(...[-0.16, 0, 0.16].map((x) => part(rbox(0.07, 0.04, 0.6, 0.02), A, { p: [x, 1.94 - Math.abs(x) * 0.25, -0.26] }))),
    leaf: () => H.push(part(cyl(0.025, 0.03, 0.2, 6), 0x5a3a1e, { p: [0, 2.0, -0.24] }), ...[-1, 1].map((x) => part(sph(0.16, 10, 8), 0x7ed957, { p: [x * 0.15, 2.12, -0.24], s: [1.15, 0.35, 0.65], r: [0, 0, x * 0.45] }))),
    bolt: () => H.push(...[[0, 0.1, 0.35], [0.06, 0.02, 0.1], [0, 0.1, -0.12]].map(([x, , z], i) => part(rbox(0.1, 0.06, 0.32, 0.02), A, { p: [x, 1.93 - i * 0.015, -0.2 + z - 0.1], r: [0, i % 2 ? 0.8 : -0.3, 0] }))),
    ears: () => H.push(...[-1, 1].flatMap((x) => [part(cone(0.13, 0.3, 10), C, { p: [x * 0.22, 1.96, -0.24], r: [0, 0, -x * 0.35] }), part(cone(0.075, 0.2, 10), A, { p: [x * 0.22, 1.95, -0.18], r: [0, 0, -x * 0.35] })])),
    antenna: () => H.push(part(cyl(0.015, 0.02, 0.42, 6), INK, { p: [0, 2.1, -0.3], r: [-0.25, 0, 0] }), part(sph(0.075, 10, 8), A, { p: [0, 2.32, -0.36] }), part(rbox(0.2, 0.05, 0.66, 0.02), A, { p: [0, 1.93, -0.25] })),
  };
  hx[st.helmet]();

  await save(`kart_${k.id}`, group('kart',
    group('body', mesh(P, 'paint'), mesh(M, 'matte'), mesh(S, 'metal'), mesh(G, 'glow'),
      group('driver', mesh(D, 'matte'), mesh(H, 'paint', 'helmet'))),
    wheel(0.86, 1.02, 0.35, 0.36, A, 'wheel_fl'), wheel(-0.86, 1.02, 0.35, 0.36, A, 'wheel_fr'),
    wheel(0.88, -0.92, 0.44, 0.46, A, 'wheel_rl'), wheel(-0.88, -0.92, 0.44, 0.46, A, 'wheel_rr')));
}

// ------------------------------------------------------------ itens e perigos
const itemBox = [];
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) itemBox.push(part(rbox(0.42, 0.42, 0.42, 0.08), 0xff5a1f, { p: [x * 0.68, y * 0.68, z * 0.68] }));
const faces = [[0, 0, 0], [0, Math.PI, 0], [0, Math.PI / 2, 0], [0, -Math.PI / 2, 0]];
await save('item_box',
  mesh([part(rbox(1.5, 1.5, 1.5, 0.12), 0xffc21a), ...itemBox], 'paint'),
  mesh(faces.flatMap((r) => [0.24, -0.22].map((y) => { // divisa dupla: a marca do jogo
    const g = new THREE.Shape([[-0.42, 0], [0, 0.34], [0.42, 0], [0.42, -0.2], [0, 0.14], [-0.42, -0.2]].map((v) => new THREE.Vector2(...v)));
    const e = new THREE.ExtrudeGeometry(g, { depth: 0.05, bevelEnabled: false }); e.translate(0, y - 0.05, 0.74);
    return part(e, 0xffffff, { r });
  })), 'glow'));
await save('oil', mesh([part(cyl(1.5, 1.6, 0.05, 20), 0x15131f, { p: [0, 0.04, 0] }), part(cyl(0.7, 0.75, 0.05, 14), 0x15131f, { p: [1.3, 0.035, 0.6] }), part(cyl(0.45, 0.5, 0.05, 12), 0x15131f, { p: [-1.2, 0.035, -1.0] }), part(torus(0.8, 0.05, 6, 24), 0x7e5fd0, { p: [0.1, 0.06, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.3] }), part(torus(0.45, 0.05, 6, 20), 0x3fb6b0, { p: [0.1, 0.06, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.3] })], 'paint'));
await save('disc', mesh([part(cyl(0.75, 0.85, 0.22, 24), 0x12c4b8, { p: [0, 0.5, 0] }), part(cyl(0.4, 0.5, 0.16, 18), 0xfff8ea, { p: [0, 0.66, 0] }), ...[0, 1, 2, 3, 4, 5].map((i) => part(rbox(0.22, 0.14, 0.34, 0.04), 0x10182b, { p: [Math.sin(i * 1.047) * 0.8, 0.5, Math.cos(i * 1.047) * 0.8], r: [0, i * 1.047, 0] }))], 'paint'));
await save('seeker',
  mesh([part(cyl(0.3, 0.3, 1.1, 16), 0xfff8ea, { p: [0, 0.8, 0], r: [Math.PI / 2, 0, 0] }), part(cone(0.3, 0.55, 16), 0xe8391d, { p: [0, 0.8, 0.82], r: [Math.PI / 2, 0, 0] }), ...[0, 1, 2, 3].map((i) => part(rbox(0.06, 0.5, 0.4, 0.02), 0xe8391d, { p: [Math.sin(i * 1.571 + 0.785) * 0.4, 0.8 + Math.cos(i * 1.571 + 0.785) * 0.4, -0.45], r: [0, 0, -(i * 1.571 + 0.785)] }))], 'paint'),
  mesh([part(cone(0.22, 0.6, 12), 0xffb02e, { p: [0, 0.8, -0.85], r: [-Math.PI / 2, 0, 0] })], 'glow'));

const crab = [part(sph(0.9, 16, 10), 0xf0532d, { p: [0, 0.75, 0], s: [1.25, 0.6, 0.85], top: 0.1 })];
for (const x of [-1, 1]) {
  crab.push(part(cyl(0.05, 0.05, 0.45, 6), 0xf0532d, { p: [x * 0.3, 1.35, 0.45] }), part(sph(0.17, 10, 8), 0xffffff, { p: [x * 0.3, 1.62, 0.47] }), part(sph(0.09, 8, 6), 0x15131f, { p: [x * 0.3, 1.64, 0.6] }));
  crab.push(part(tube([[x * 0.95, 0.75, 0.3], [x * 1.45, 0.8, 0.7], [x * 1.3, 1.15, 1.05]], 0.13), 0xd63f1d), part(sph(0.36, 12, 8, 0.5, 5.3), 0xf0532d, { p: [x * 1.25, 1.25, 1.15], s: [0.8, 1.1, 1] }));
  for (const z of [-0.4, 0, 0.4]) crab.push(part(tube([[x * 0.9, 0.6, z], [x * 1.4, 0.75, z * 1.3], [x * 1.65, 0.02, z * 1.5]], 0.075), 0xd63f1d));
}
await save('hazard_costa', mesh(crab, 'paint'));
await save('hazard_canion', mesh([part(jitter(ico(1.35, 1), 0.16), 0xa9573a, { p: [0, 1.25, 0], flat: true, top: 0.15 })]));
await save('hazard_pico', mesh([part(jitter(ico(1.35, 2), 0.05), 0xf4f9ff, { p: [0, 1.25, 0], top: 0.08 }), part(sph(0.3, 8, 6), 0xcfe0f0, { p: [0.75, 1.9, 0.6] }), part(sph(0.35, 8, 6), 0xcfe0f0, { p: [-0.6, 0.8, 0.9] })]));
await save('hazard_neon',
  mesh([part(sph(0.8, 18, 12), 0x2b2f45, { p: [0, 1.3, 0], s: [1, 0.7, 1] }), ...[0, 1, 2, 3].flatMap((i) => [part(box(0.12, 0.08, 1.0), 0x565d78, { p: [Math.sin(i * 1.571 + 0.785) * 0.95, 1.55, Math.cos(i * 1.571 + 0.785) * 0.95], r: [0, i * 1.571 + 0.785, 0] }), part(cyl(0.5, 0.5, 0.06, 18), 0x565d78, { p: [Math.sin(i * 1.571 + 0.785) * 1.4, 1.65, Math.cos(i * 1.571 + 0.785) * 1.4] })])], 'paint'),
  mesh([part(torus(0.8, 0.07, 8, 28), 0xff3d7f, { p: [0, 1.3, 0], r: [Math.PI / 2, 0, 0] }), part(sph(0.22, 10, 8), 0xffb02e, { p: [0, 1.2, 0.68] }), part(cone(0.7, 0.9, 16), 0x5a1838, { p: [0, 0.5, 0] })], 'glow'));

// -------------------------------------------------------- cenário: genérico
await save('arch_leg', mesh([part(rbox(1.5, 9.4, 1.5, 0.2), 0x10182b, { p: [0, 4.7, 0] }), part(rbox(2.2, 0.8, 2.2, 0.2), 0xff5a1f, { p: [0, 0.4, 0] }), ...[2.2, 3.8, 5.4].map((y) => part(rbox(1.56, 0.5, 1.56, 0.05), 0xffc21a, { p: [0, y, 0] }))], 'paint'));
const stand = [];
const crowd = [0xe8391d, 0x1467d8, 0xffbe0b, 0x2c9f45, 0xfff1d6, 0x8a2f7d, 0x12c4b8, 0xff8a3c];
for (let i = 0; i < 5; i++) {
  stand.push(part(box(16, 0.9 + i * 0.95, 1.3), i % 2 ? 0xd4d0c4 : 0xe9e4d6, { p: [0, (0.9 + i * 0.95) / 2, i * 1.3] }));
  for (let j = 0; j < 15; j++) if (rng() > 0.18) {
    const x = -7.2 + j * 1.03 + R(-0.15, 0.15), y = 0.9 + i * 0.95, c = crowd[Math.floor(rng() * 8)];
    stand.push(part(box(0.5, 0.8, 0.36), c, { p: [x, y + 0.4, i * 1.3] }), part(ico(0.25, 0), [SKIN, 0xa86c45, 0x6e452c][Math.floor(rng() * 3)], { p: [x, y + 1.0, i * 1.3] }));
  }
}
for (const x of [-7.8, 0, 7.8]) stand.push(part(cyl(0.12, 0.12, 9.4, 8), 0x10182b, { p: [x, 4.7, 6.2] }));
stand.push(part(box(16.8, 0.25, 7.6), 0xff5a1f, { p: [0, 9.3, 3], r: [-0.12, 0, 0] }), part(box(16.8, 0.5, 0.2), 0xffc21a, { p: [0, 9.75, -0.75] }));
await save('grandstand', mesh(stand));
await save('tyres', mesh([0, 1, 2].flatMap((x) => [0, 1, 2].map((y) => part(torus(0.36, 0.18, 5, 9), (x + y) % 2 ? 0xf4efe2 : 0xd83a2a, { p: [(x - 1) * 1.08, 0.2 + y * 0.36, 0], r: [Math.PI / 2, 0, 0] })))));
for (const [side, k] of [['r', 1], ['l', -1]]) await save(`corner_sign_${side}`, mesh([
  part(rbox(4.6, 1.5, 0.16, 0.06), 0x10182b, { p: [0, 1.7, 0] }),
  ...[-1.35, 0, 1.35].flatMap((x) => [0.28, -0.28].map((y) => part(box(0.95, 0.3, 0.06), 0xffc21a, { p: [x, 1.7 + y, 0.1], r: [0, 0, (y > 0 ? -0.7 : 0.7) * k] }))),
  part(cyl(0.09, 0.09, 1.2, 6), 0x8b919c, { p: [-1.8, 0.6, 0] }), part(cyl(0.09, 0.09, 1.2, 6), 0x8b919c, { p: [1.8, 0.6, 0] }),
]));
await save('billboard', mesh([ // painel 10 x 5; a arte é aplicada pela TrackView em z = 0.2
  part(box(10.5, 5.5, 0.3), 0x10182b, { p: [0, 6.4, 0] }),
  ...[-3.2, 3.2].flatMap((x) => [part(box(0.45, 9, 0.45), 0x565d78, { p: [x, 4.4, -0.35] }), part(box(0.25, 5.6, 0.25), 0x565d78, { p: [x, 2.4, -1.6], r: [0.5, 0, 0] })]),
  part(box(10.9, 0.18, 1), 0x8b919c, { p: [0, 3.55, 0.4] }),
]));
const balloon = [];
for (let i = 0; i < 10; i++) balloon.push(part(sph(4, 4, 14, i * 0.6283, 0.6283), i % 2 ? 0xfff1d6 : 0xff5a1f, { p: [0, 9, 0], s: [1, 1.15, 1] }));
balloon.push(part(cyl(1.7, 0.8, 2.2, 14), 0xffc21a, { p: [0, 4.6, 0] }), part(rbox(1.5, 1.1, 1.5, 0.15), 0x9a6a3c, { p: [0, 1.0, 0] }), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => part(cyl(0.03, 0.03, 2.2, 4), 0x5a3a1e, { p: [x * 0.65, 2.5, z * 0.65] }))));
await save('balloon', mesh(balloon));

// ------------------------------------------------------------ Vale Verde
function blobTree(name, seed, h, greens) {
  rng = makeRng(seed);
  const g = [part(cyl(0.22, 0.4, h * 0.55, 8), 0x80573a, { p: [0, h * 0.27, 0] })];
  const blobs = [[0, h * 0.78, 0, 1.5], [0.95, h * 0.6, 0.3, 1.05], [-0.85, h * 0.62, -0.35, 1.1], [0.1, h * 0.58, -0.95, 0.95], [-0.2, h * 0.56, 0.95, 0.9]];
  blobs.forEach(([x, y, z, r], i) => g.push(part(jitter(ico(r, i ? 0 : 1), 0.1), greens[i % greens.length], { p: [x, y, z], flat: true, top: 0.22 })));
  return save(name, mesh(g));
}
await blobTree('tree_a', 3, 4.6, [0x4f9a3a, 0x438a33, 0x5fae45]);
await blobTree('tree_b', 4, 5.8, [0x6fae3e, 0x5c9b36, 0x86c04e]);
rng = makeRng(5);
await save('bush', mesh([[0, 0.5, 0, 0.8], [0.75, 0.4, 0.2, 0.58], [-0.7, 0.38, -0.1, 0.6]].map(([x, y, z, r]) => part(jitter(ico(r, 1), 0.08), 0x4c9238, { p: [x, y, z], flat: true, top: 0.25 }))));
const flowers = [];
for (let i = 0; i < 9; i++) { const x = R(-1.3, 1.3), z = R(-1.3, 1.3), h = R(0.35, 0.65); flowers.push(part(cyl(0.025, 0.03, h, 4), 0x4c9238, { p: [x, h / 2, z] }), part(ico(0.15, 0), [0xfff1d6, 0xffbe0b, 0xe8391d, 0xf58fb6][i % 4], { p: [x, h, z], s: [1, 0.6, 1] })); }
await save('flowers', mesh(flowers));
await save('hay', mesh([part(cyl(1.1, 1.1, 1.5, 18), 0xe3b94f, { p: [0, 1.1, 0], r: [0, 0, Math.PI / 2] }), ...[0.45, 0.8].flatMap((r) => [-0.76, 0.76].map((x) => part(torus(r, 0.05, 5, 18), 0xbd9032, { p: [x, 1.1, 0], r: [0, Math.PI / 2, 0] }))), part(torus(1.1, 0.04, 5, 22), 0xfff1d6, { p: [0.4, 1.1, 0], r: [0, Math.PI / 2, 0] }), part(torus(1.1, 0.04, 5, 22), 0xfff1d6, { p: [-0.4, 1.1, 0], r: [0, Math.PI / 2, 0] })]));
const blades = [];
for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; blades.push(part(box(0.22, 5.4, 0.12), 0x6b4a30, { p: [-Math.sin(a) * 2.8, Math.cos(a) * 2.8, 0], r: [0, 0, a] }), part(box(1.15, 4.2, 0.06), 0xfff1d6, { p: [-Math.sin(a) * 3.3 + Math.cos(a) * 0.5, Math.cos(a) * 3.3 + Math.sin(a) * 0.5, 0], r: [0, 0, a] })); }
blades.push(part(cyl(0.35, 0.35, 0.7, 12), 0xe8391d, { r: [Math.PI / 2, 0, 0] }));
const rotor = group('rotor', mesh(blades)); rotor.position.set(0, 9, 2.1);
await save('windmill', mesh([part(cyl(1.7, 2.7, 9, 10), 0xf4e8cf, { p: [0, 4.5, 0], flat: true }), part(cone(2.2, 2.4, 10), 0xc8402b, { p: [0, 10.2, 0], flat: true }), part(rbox(1.2, 2.2, 0.3), 0x6b4a30, { p: [0, 1.1, 2.5] }), part(rbox(0.8, 0.9, 0.3), 0x4a86b8, { p: [0, 5, 2.05] }), part(cyl(2.85, 2.95, 0.6, 10), 0xa99e8a, { p: [0, 0.3, 0] })]), rotor);
function house(wall, roof, w = 5, d = 6, h = 3.2) {
  const s = new THREE.Shape([[-w / 2 - 0.4, 0], [w / 2 + 0.4, 0], [0, 2.4]].map((v) => new THREE.Vector2(...v)));
  const rg = new THREE.ExtrudeGeometry(s, { depth: d + 0.8, bevelEnabled: false }); rg.translate(0, 0, -(d + 0.8) / 2);
  return [part(box(w, h, d), wall, { p: [0, h / 2, 0] }), part(rg, roof, { p: [0, h, 0] }), part(box(1.1, 2, 0.12), 0x6b4a30, { p: [0, 1, d / 2 + 0.03] }),
    ...[-1, 1].flatMap((x) => [part(box(0.9, 0.9, 0.12), 0xffffff, { p: [x * w * 0.32, 1.8, d / 2 + 0.03] }), part(box(0.7, 0.7, 0.14), 0x6fa9cc, { p: [x * w * 0.32, 1.8, d / 2 + 0.04] }), part(box(0.12, 0.9, 1.2), 0x6fa9cc, { p: [x * w / 2, 1.8, 0] })]),
    part(box(0.7, 1.8, 0.7), 0xa99e8a, { p: [w * 0.28, h + 1.7, -d * 0.2] })];
}
await save('barn', mesh([...house(0xc8402b, 0x6b4a30, 6.5, 8, 4.2), part(box(6.6, 0.25, 0.1), 0xfff1d6, { p: [0, 4.1, 4.03] })]));

// ----------------------------------------------------------- Costa Coral
const palm = [part(tube([[0, 0, 0], [0.25, 2.4, 0], [0.9, 4.8, 0], [1.9, 6.8, 0]], 0.24, 14), 0xb08a5a, { top: 0.1 })];
for (let i = 0; i < 8; i++) {
  const a = i * 0.785 + 0.2, leaf = new THREE.PlaneGeometry(1.0, 3.8, 2, 6), pos = leaf.attributes.position;
  for (let j = 0; j < pos.count; j++) { const t = (pos.getY(j) + 1.9) / 3.8, x = pos.getX(j) * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.1)); pos.setXYZ(j, x, 0.75 * Math.sin(t * 2.2) - t * t * 2.1 - Math.abs(x) * 0.5, t * 3.7); }
  leaf.computeVertexNormals();
  const back = leaf.clone().toNonIndexed(), bp = back.attributes.position; // frente e verso
  for (let j = 0; j < bp.count; j += 3) { const t = [bp.getX(j), bp.getY(j), bp.getZ(j)]; bp.setXYZ(j, bp.getX(j + 1), bp.getY(j + 1), bp.getZ(j + 1)); bp.setXYZ(j + 1, ...t); }
  back.computeVertexNormals();
  palm.push(...[leaf, back].map((l) => part(l, i % 2 ? 0x3f9c4a : 0x55b356, { p: [1.9, 6.8, 0], r: [0, a, 0] })));
}
palm.push(...[0, 2, 4].map((a) => part(ico(0.24, 1), 0x7a5230, { p: [1.9 + Math.sin(a) * 0.3, 6.5, Math.cos(a) * 0.3] })));
await save('palm', mesh(palm));
const umb = [part(cyl(0.06, 0.06, 2.8, 6), 0xf4efe2, { p: [0, 1.4, 0] })];
for (let i = 0; i < 8; i++) umb.push(part(new THREE.ConeGeometry(1.7, 0.75, 2, 1, false, i * 0.785, 0.785), i % 2 ? 0xfff8ea : 0xff6b4a, { p: [0, 2.75, 0] }));
umb.push(part(rbox(0.8, 0.12, 2, 0.05), 0x12a99c, { p: [1.3, 0.35, 0.3] }), part(rbox(0.8, 0.12, 0.9, 0.05), 0x12a99c, { p: [1.3, 0.62, -0.95], r: [0.7, 0, 0] }), ...[-0.5, 1].map((z) => part(box(0.7, 0.3, 0.08), 0xf4efe2, { p: [1.3, 0.15, z] })));
await save('umbrella', mesh(umb));
await save('beach_hut', mesh([...[[0x12a99c, -3], [0xff8a5c, 0], [0xffcf4a, 3]].flatMap(([c, x]) => house(c, 0xfff8ea, 2.5, 3, 2.5).map((g) => g.translate(x, 0, 0)))]));
const light = [0, 1, 2, 3, 4].map((i) => part(cyl(1.9 - i * 0.2, 2.1 - i * 0.2, 2.8, 16), i % 2 ? 0xe2392b : 0xfff8ea, { p: [0, 1.4 + i * 2.8, 0] }));
light.push(part(cyl(1.7, 1.7, 0.3, 16), 0x10182b, { p: [0, 14.2, 0] }), part(cone(1.35, 1.4, 16), 0xe2392b, { p: [0, 17, 0] }), part(cyl(3.2, 4, 1.4, 9), 0x8d8578, { p: [0, 0.2, 0], flat: true }));
await save('lighthouse', mesh(light), mesh([part(cyl(0.95, 0.95, 2, 14), 0xffe9a3, { p: [0, 15.3, 0] })], 'glow'));
const sail = (pts, c, z) => part(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((v) => new THREE.Vector2(...v))), { depth: 0.06, bevelEnabled: false }), c, { p: [0, 0, z], r: [0, Math.PI / 2, 0] });
await save('sailboat', mesh([part(taper(rbox(2, 1, 6, 0.3), 0.25, 1, 0.3), 0xfff8ea, { p: [0, 0.4, 0] }), part(taper(rbox(2.05, 0.25, 6.05, 0.1), 0.25, 1, 0.3), 0xe2392b, { p: [0, 0.7, 0] }), part(cyl(0.08, 0.1, 7.5, 6), 0x9a6a3c, { p: [0, 4.3, 0.3] }), sail([[0.2, 1.6], [2.9, 1.7], [0.2, 7.8]], 0xffffff, 0.3), sail([[-0.2, 1.6], [-2.5, 1.5], [-0.2, 7.2]], 0xffc21a, 0.3)]));

// --------------------------------------------------------- Cânion Rachado
const cactusG = (h, arms) => [part(new THREE.CapsuleGeometry(0.42, h, 4, 9), 0x4f8f4a, { p: [0, h / 2 + 0.3, 0], flat: true, top: 0.12 }), ...arms.flatMap(([x, y, l]) => [part(tube([[0, y, 0], [x * 0.7, y, 0], [x, y + 0.35, 0], [x, y + l, 0]], 0.26), 0x4f8f4a), part(ico(0.27, 1), 0x4f8f4a, { p: [x, y + l, 0] })]), part(ico(0.2, 0), 0xf58fb6, { p: [0, h + 0.75, 0] })];
await save('cactus', mesh(cactusG(3.6, [[1.1, 1.7, 1.6], [-1.0, 2.2, 1.2]])));
await save('cactus_small', mesh([part(ico(0.7, 1), 0x5b9b4e, { p: [0, 0.55, 0], s: [1, 0.95, 1], flat: true, top: 0.15 }), part(ico(0.45, 1), 0x4f8f4a, { p: [0.75, 0.35, 0.3], flat: true }), part(ico(0.16, 0), 0xffbe0b, { p: [0, 1.25, 0] })]));
rng = makeRng(8);
await save('rock_red', mesh([part(jitter(ico(1.3, 1), 0.28), 0xb0603f, { p: [0, 0.7, 0], s: [1.2, 0.85, 1], flat: true, top: 0.2 }), part(jitter(ico(0.7, 1), 0.15), 0x9c5236, { p: [1.4, 0.35, 0.5], flat: true, top: 0.2 })]));
function strata(widths, colors, seed, squash = 1) {
  rng = makeRng(seed);
  let y = 0; const g = [];
  widths.forEach(([a, b, h], i) => { g.push(part(jitter(new THREE.CylinderGeometry(b, a, h, 11, 1), a * 0.07, 0.15), colors[i % colors.length], { p: [0, y + h / 2, 0], s: [1, 1, squash], flat: true })); y += h * 0.97; });
  return g;
}
const RED = [0xb35f3d, 0xcb7a50, 0xa65334, 0xdb9465];
await save('mesa', mesh(strata([[15, 12, 6], [11.5, 10.6, 5], [10.8, 10, 3], [9.6, 9.2, 6], [9.8, 8.8, 2]], RED, 11, 0.75)));
await save('butte', mesh(strata([[6.5, 4.6, 5], [4.2, 3.6, 6], [3.9, 3.3, 2.5], [3, 2.6, 6], [3.2, 2, 1.6]], RED, 12)));

// ------------------------------------------------------------ Pico Gelado
rng = makeRng(14);
const pineG = (snow) => [part(cyl(0.22, 0.34, 1.4, 7), 0x6e4c33, { p: [0, 0.7, 0] }), ...[[2.0, 2.4, 2.0], [1.6, 2.2, 3.4], [1.1, 2.0, 4.8]].flatMap(([r, h, y], i) => [part(jitter(cone(r, h, 9), 0.08), 0x2f6b52, { p: [0, y, 0], flat: true, top: 0.15 }), ...(snow ? [part(cone(r * 0.72, h * 0.68, 9), 0xf6fbff, { p: [0, y + h * 0.2, 0], r: [0, i, 0], flat: true })] : [])])];
await save('pine_snow', mesh(pineG(true)));
await save('snowman', mesh([part(sph(0.95), 0xf9fcff, { p: [0, 0.8, 0] }), part(sph(0.68), 0xf9fcff, { p: [0, 2.0, 0] }), part(sph(0.48), 0xf9fcff, { p: [0, 2.95, 0] }), part(cone(0.1, 0.55, 8), 0xff8a3c, { p: [0, 2.95, 0.68], r: [Math.PI / 2, 0, 0] }), part(torus(0.46, 0.13, 8, 18), 0xe2392b, { p: [0, 2.55, 0], r: [Math.PI / 2, 0, 0] }), part(cyl(0.4, 0.4, 0.55, 14), 0x10182b, { p: [0, 3.6, 0] }), part(cyl(0.65, 0.65, 0.08, 16), 0x10182b, { p: [0, 3.35, 0] }), ...[-1, 1].flatMap((x) => [part(sph(0.07, 6, 5), 0x10182b, { p: [x * 0.17, 3.08, 0.44] }), part(cyl(0.04, 0.05, 1.3, 5), 0x6e4c33, { p: [x * 1.05, 2.25, 0], r: [0, 0, -x * 1.05] })])]));
await save('cabin', mesh([...house(0x8a5c3a, 0xf6fbff, 5.5, 6, 3), ...[0.5, 1.2, 1.9, 2.6].map((y) => part(box(5.62, 0.12, 6.1), 0x6e4628, { p: [0, y, 0] }))]), mesh([-1, 1].map((x) => part(box(0.66, 0.66, 0.16), 0xffcf7a, { p: [x * 5.5 * 0.32, 1.8, 3.06] })), 'glow'));
rng = makeRng(15);
await save('ice_crystal', mesh([[0, 0, 3.4, 0], [0.7, 0.3, 2.2, -0.35], [-0.7, 0.1, 2.5, 0.3], [0.1, -0.7, 1.7, 0.1]].map(([x, z, h, t]) => part(cyl(0.12, 0.45, h, 6), 0x9fdcf5, { p: [x, h / 2 - 0.1, z], r: [z * 0.4, 0, t], flat: true, top: 0.25 })), 'paint'));
await save('rock_snow', mesh([part(jitter(ico(1.3, 1), 0.25), 0x7c8794, { p: [0, 0.7, 0], s: [1.2, 0.9, 1], flat: true }), part(jitter(ico(1.05, 1), 0.12), 0xf6fbff, { p: [0, 1.25, 0], s: [1.15, 0.6, 1], flat: true })]));

// ----------------------------------------------------------- Neon Central
function building(w, d, h, seed, wall, lights, accent, steps = 1) {
  rng = makeRng(seed);
  const B = [], L = [];
  let y = 0, cw = w, cd = d;
  for (let s = 0; s < steps; s++) {
    const sh = h / steps;
    B.push(part(box(cw, sh, cd), wall, { p: [0, y + sh / 2, 0] }), part(box(cw + 0.5, 0.5, cd + 0.5), 0x3b3f5c, { p: [0, y + sh, 0] }));
    for (const [face, fw] of [[0, cw], [1, cd], [2, cw], [3, cd]]) {
      const cols = Math.floor(fw / 1.7), off = (face % 2 ? cw : cd) / 2 + 0.02;
      for (let c = 0; c < cols; c++) for (let r = 0; r < Math.floor(sh / 2.1) - 1; r++) if (rng() > 0.48) {
        const g = new THREE.PlaneGeometry(0.95, 1.05); g.translate((c - (cols - 1) / 2) * 1.7, y + 2 + r * 2.1, off);
        L.push(part(g, new THREE.Color(lights[Math.floor(rng() * lights.length)]).multiplyScalar(R(0.35, 0.85)), { r: [0, face * Math.PI / 2, 0] }));
      }
      const strip = new THREE.PlaneGeometry(fw, 0.28); strip.translate(0, y + sh - 0.5, off + 0.03);
      L.push(part(strip, accent, { r: [0, face * Math.PI / 2, 0] }));
    }
    y += sh; cw *= 0.72; cd *= 0.72;
  }
  B.push(part(box(cw * 0.7, 1.4, cd * 0.5), 0x3b3f5c, { p: [0, y + 0.7, 0] }), part(cyl(0.06, 0.1, 5, 5), 0x3b3f5c, { p: [cw * 0.25, y + 2.5, 0] }));
  L.push(part(ico(0.22, 1), 0xff3040, { p: [cw * 0.25, y + 5.1, 0] }));
  return [mesh(B), mesh(L, 'glow')];
}
await save('building_a', ...building(11, 11, 24, 21, 0x2e3150, [0xffd08a, 0xffe6b8], 0xff3d7f));
await save('building_b', ...building(13, 11, 44, 22, 0x292c4a, [0x9fe8ff, 0xffe6b8, 0x6fc4ff], 0x2ff0df, 3));
await save('building_c', ...building(15, 10, 16, 23, 0x3a3050, [0xffd08a, 0xff9fc0], 0xffb02e));
await save('street_lamp', mesh([part(cyl(0.1, 0.16, 7, 8), 0x565d78, { p: [0, 3.5, 0] }), part(rbox(0.2, 0.16, 2.4, 0.05), 0x565d78, { p: [0, 7, 1.1] })]), mesh([part(rbox(0.36, 0.1, 1.1, 0.04), 0xffe0a8, { p: [0, 6.88, 1.8] })], 'glow'));
const sign = [];
for (const [x, c] of [[-1.5, 0x2ff0df], [0, 0xff3d7f], [1.5, 0xffb02e]]) for (const y of [0.42, -0.42]) sign.push(part(box(1.4, 0.24, 0.12), c, { p: [x, 5.6 + y, 0.16], r: [0, 0, y > 0 ? -0.72 : 0.72] }));
sign.push(...[7.15, 4.05].map((y) => part(box(6, 0.12, 0.14), 0xfff1d6, { p: [0, y, 0.12] })));
await save('neon_sign', mesh([part(rbox(6.4, 3.5, 0.3, 0.08), 0x191b30, { p: [0, 5.6, 0] }), part(cyl(0.16, 0.2, 4, 8), 0x565d78, { p: [-2, 2, 0] }), part(cyl(0.16, 0.2, 4, 8), 0x565d78, { p: [2, 2, 0] })]), mesh(sign, 'glow'));
