import * as THREE from 'three';

// Adesivos do patrocinador: [largura, posição, rotação Y], em coordenadas do modelo. Proporção 16:3.
const DECALS = [
  [1.66, [0, 1.3, -1.47], Math.PI],        // aerofólio, visível para quem vem atrás
  [1.04, [0.985, 0.55, 0.1], Math.PI / 2],
  [1.04, [-0.985, 0.55, 0.1], -Math.PI / 2],
];
const materials = new Map();

/** Modelo do kart já com os adesivos do patrocinador, se houver. */
export function kartModel(def, assets) {
  const model = assets.model(`kart_${def.id}`);
  if (def.sponsor) {
    if (!materials.has(def.sponsor)) materials.set(def.sponsor, new THREE.MeshBasicMaterial({ map: assets.tex(`decal_${def.sponsor}.png`), toneMapped: false }));
    for (const [w, pos, ry] of DECALS) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 3) / 16), materials.get(def.sponsor));
      d.position.set(...pos); d.rotation.y = ry; d.userData.shared = true;
      model.getObjectByName('body').add(d); // acompanha a inclinação da carroceria
    }
  }
  return model;
}
