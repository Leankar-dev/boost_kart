export const SCENERY = {
  vale: {
    scatter: [
      ['tree_a', 190, { near: 5, far: 120, r: 3, s: [0.9, 1.7] }], ['tree_b', 150, { near: 8, far: 140, r: 3, s: [0.9, 1.7] }],
      ['bush', 120, { near: 3, far: 60, r: 2, s: [0.8, 1.5] }], ['flowers', 170, { near: 2.5, far: 26, r: 1.5, s: [1, 1.7] }],
      ['hay', 18, { near: 3.5, far: 22, r: 2, s: [1, 1.3] }], ['barn', 4, { near: 14, far: 40, r: 9, s: [1.2, 1.5], face: true }],
    ],
    single: [['windmill', 5, { near: 14, far: 44, r: 7, s: [1.2, 1.6], face: true }], ['balloon', 5, { near: 30, far: 110, r: 5, s: [1.4, 2], lift: [24, 48] }]],
  },
  costa: {
    scatter: [
      ['palm', 210, { near: 3.5, far: 80, r: 2.5, s: [0.9, 1.4], land: true }], ['umbrella', 80, { near: 4, far: 46, r: 2.5, s: [1, 1.25], land: true }],
      ['beach_hut', 9, { near: 6, far: 24, r: 6, s: [1.1, 1.4], face: true, land: true }], ['bush', 40, { near: 3, far: 60, r: 2, s: [0.7, 1.2], land: true }],
    ],
    single: [['balloon', 3, { near: 40, far: 110, r: 5, s: [1.4, 2], lift: [26, 50] }]],
    fixed: [['lighthouse', [214, -20], 1.7], ['sailboat', [262, -120], 1.6], ['sailboat', [290, 10], 1.9], ['sailboat', [255, 96], 1.4], ['sailboat', [330, 170], 2.2], ['sailboat', [345, -60], 2]],
  },
  canion: {
    scatter: [
      ['cactus', 80, { near: 3.5, far: 90, r: 2, s: [0.9, 1.5] }], ['cactus_small', 80, { near: 2.5, far: 40, r: 1.5, s: [0.8, 1.6] }],
      ['rock_red', 90, { near: 3, far: 80, r: 2.5, s: [0.8, 2.2] }], ['butte', 18, { near: 12, far: 90, r: 9, s: [0.8, 1.6] }],
      ['mesa', 14, { near: 40, far: 150, r: 20, s: [0.9, 1.9] }],
    ],
    single: [['balloon', 3, { near: 40, far: 110, r: 5, s: [1.4, 2], lift: [30, 50] }]],
  },
  fazenda: {
    scatter: [
      ['casa_fazenda', 3, { near: 14, far: 40, r: 9, s: [1.1, 1.25], face: true, zone: 'farm' }], ['paiol', 4, { near: 10, far: 40, r: 8, s: [1.0, 1.2], face: true, zone: 'farm' }],
      ['mata_a', 260, { near: -4.5, far: 70, r: 2.6, s: [0.8, 1.35], zone: 'forest' }], ['mata_b', 210, { near: -4, far: 90, r: 2.8, s: [0.8, 1.3], zone: 'forest' }], ['mata_c', 180, { near: -4, far: 80, r: 2.4, s: [0.75, 1.3], zone: 'forest' }],
      ['arbusto', 300, { near: -3.5, far: 34, r: 1, s: [0.8, 1.6], zone: 'forest' }], ['samambaia', 340, { near: -4.5, far: 16, r: 0.5, s: [0.8, 1.5], zone: 'forest' }],
      ['arvore_pasto', 26, { near: 6, far: 110, r: 5, s: [0.8, 1.4], zone: 'farm' }], ['arbusto', 70, { near: -2, far: 60, r: 1.4, s: [0.7, 1.3], zone: 'farm' }],
      ['mata_a', 120, { near: 70, far: 170, r: 3, s: [1, 1.5] }], ['mata_b', 110, { near: 70, far: 180, r: 3, s: [1, 1.4] }],
      ['fardo', 26, { near: 1, far: 40, r: 2, s: [1, 1.15], zone: 'pasto' }],
      ['boi_a', 9, { near: 1, far: 34, r: 1.6, s: [1.05, 1.2], zone: 'pasto' }], ['boi_b', 11, { near: 1, far: 34, r: 1.6, s: [1.05, 1.2], zone: 'pasto' }], ['boi_c', 6, { near: 1, far: 34, r: 1.6, s: [1, 1.15], zone: 'pasto' }],
    ],
    single: [['catavento', 3, { near: 5, far: 26, r: 5, s: [1, 1.15], face: true, zone: 'farm' }]],
    plots: [
      { from: 0.015, to: 0.075, side: 1, kind: 'milho', depth: 34 }, { from: 0.03, to: 0.1, side: -1, kind: 'cafe', depth: 40 }, { from: 0.1, to: 0.185, side: 1, kind: 'pasto', depth: 60 },
      { from: 0.42, to: 0.49, side: -1, kind: 'milho', depth: 30 }, { from: 0.41, to: 0.5, side: 1, kind: 'pasto', depth: 50 }, { from: 0.53, to: 0.6, side: 1, kind: 'cafe', depth: 34 }, { from: 0.51, to: 0.63, side: -1, kind: 'pasto', depth: 44 },
      { from: 0.88, to: 0.94, side: 1, kind: 'solo', depth: 40 }, { from: 0.875, to: 0.955, side: -1, kind: 'milho', depth: 34 },
    ],
  },
  pico: {
    scatter: [
      ['pine_snow', 380, { near: 3.5, far: 130, r: 2.5, s: [0.9, 1.9] }], ['rock_snow', 60, { near: 3, far: 70, r: 2.5, s: [0.8, 2] }],
      ['ice_crystal', 50, { near: 2.8, far: 30, r: 1.5, s: [0.9, 1.7] }], ['snowman', 12, { near: 3.5, far: 14, r: 2, s: [1, 1.3], face: true }],
      ['cabin', 8, { near: 9, far: 34, r: 7, s: [1.1, 1.4], face: true }],
    ],
  },
  neon: {
    scatter: [
      ['building_b', 34, { near: 10, far: 110, r: 11, s: [0.9, 1.5], face: true, solid: true }], ['building_a', 44, { near: 9, far: 90, r: 9, s: [0.8, 1.3], face: true, solid: true }],
      ['building_c', 44, { near: 9, far: 70, r: 10, s: [0.8, 1.1], face: true, solid: true }], ['neon_sign', 14, { near: 2.6, far: 5, r: 2.5, s: [0.9, 1.1], face: true }],
    ],
    lamps: 26,
  },
};
export const COMMON_MODELS = ['item_box', 'oil', 'disc', 'seeker', 'billboard'];
export const CIRCUIT_MODELS = ['arch_leg', 'grandstand', 'tyres', 'corner_sign_l', 'corner_sign_r'];
export const FARM_MODELS = ['cerca_a', 'cerca_b', 'cerca_c', 'toco', 'ripa', 'porteira', 'placa_l', 'placa_r', 'poste', 'milho', 'cafe', 'capim', 'capim_seco'];
export const FARM_TEXTURES = ['farm_dirt.jpg', 'farm_dirt_n.jpg', 'farm_soil.jpg', 'farm_forest.jpg', 'farm_noise.jpg', 'farm_wood.jpg', 'farm_wood_n.jpg', 'farm_bark.jpg', 'farm_roof.jpg', 'farm_straw.jpg', 'leaf_broad.webp', 'leaf_fine.webp', 'leaf_fern.webp', 'grass_tuft.webp', 'grass_dry.webp', 'corn.webp'];
export const COMMON_TEXTURES = ['boost.png', 'checker.png', 'ramp.png', 'ice.png', 'particle.png', 'shadow.png', 'banner.png', 'ad_leankar.png', 'decal_leankar.png'];

export function trackAssets(cfg) {
  const s = SCENERY[cfg.id], names = [...s.scatter, ...(s.single ?? []), ...(s.fixed ?? [])].map((e) => e[0]);
  const models = new Set([...COMMON_MODELS, ...(cfg.env.rustic ? FARM_MODELS : CIRCUIT_MODELS), ...names]);
  if (s.lamps) models.add('street_lamp');
  if (cfg.hazards.length) models.add(`hazard_${cfg.id}`);
  const textures = [...COMMON_TEXTURES, `${cfg.env.ground}.jpg`, `${cfg.env.sky}.jpg`, ...(cfg.env.rustic ? FARM_TEXTURES : [`road_${cfg.id}.jpg`, `curb_${cfg.id}.png`])];
  if (cfg.env.night) textures.push(`road_${cfg.id}_glow.jpg`);
  if (cfg.env.sea) textures.push('water_normal.png');
  return { models: [...models], textures };
}
