import * as THREE from 'three';

const DECALS = [
  [1.66, [0, 1.3, -1.47], Math.PI],
  [1.04, [0.985, 0.55, 0.1], Math.PI / 2],
  [1.04, [-0.985, 0.55, 0.1], -Math.PI / 2],
];
const RIGS = {
  fusca: { scale: 1.12, wheel: 0.33, flames: [[0.19, 0.275, -2.03], [-0.19, 0.275, -2.03]], flame: 0.55, sparks: [0.72, 0.12, -1.3], shadow: [2.7, 5.6], trail: [1.75, 0.9], exhaust: 2.9 },
};
const DEFAULT_RIG = { scale: 1, wheel: 0.4, flames: [[-0.46, 0.6, -1.6], [0.46, 0.6, -1.6]], flame: 1, sparks: [0.95, 0.2, -1.2], shadow: [3.4, 4.6], trail: [1.3, 1.05], exhaust: 2.6 };
export const rigOf = (def) => RIGS[def.id] ?? DEFAULT_RIG;
const materials = new Map();

export function kartModel(def, assets) {
  const model = assets.model(`kart_${def.id}`);
  if (def.sponsor) {
    if (!materials.has(def.sponsor)) materials.set(def.sponsor, new THREE.MeshBasicMaterial({ map: assets.tex(`decal_${def.sponsor}.png`), toneMapped: false }));
    if (RIGS[def.id]) {
      const art = assets.tex(`decal_${def.sponsor}.png`);
      model.traverse((o) => { if (o.isMesh && o.material.name === `decal_${def.sponsor}` && o.material.map !== art) { o.material.map = art; o.material.needsUpdate = true; } });
    } else for (const [w, pos, ry] of DECALS) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 3) / 16), materials.get(def.sponsor));
      d.position.set(...pos); d.rotation.y = ry; d.userData.shared = true;
      model.getObjectByName('body').add(d);
    }
  }
  return model;
}
