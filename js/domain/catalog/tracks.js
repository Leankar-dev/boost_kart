// Definição das 5 pistas. Pontos de controle: [x, z, altura].
// Posições ao longo da pista usam fração de volta (0..1); posições laterais usam
// fração da meia-largura (-1 = borda esquerda, 1 = borda direita).
export const TRACKS = [
  {
    id: 'vale', name: 'Vale Verde', difficulty: 1, difficultyLabel: 'Iniciante',
    description: 'Asfalto largo e curvas abertas entre moinhos e fardos de feno.',
    width: 24, laps: 3, aiSkill: 0.86,
    points: [
      [0, -140, 0], [80, -128, 1], [148, -80, 4], [165, 0, 6], [128, 66, 4], [58, 78, 2], [8, 104, 1],
      [-48, 152, 3], [-122, 138, 6], [-168, 70, 7], [-160, -10, 4], [-140, -80, 1], [-80, -130, 0],
    ],
    itemRows: [0.13, 0.4, 0.62, 0.85],
    boosts: [[0.06, 0.3], [0.3, -0.4], [0.53, 0.35], [0.73, 0]],
    ramps: [], ice: [], hazards: [],
    env: {
      sky: 'sky_vale', horizon: 0xcfe9f2, fog: [170, 620], sun: { az: 0.7, el: 0.85, color: 0xfff0d0, power: 2.6 },
      hemi: [0xd8f0ff, 0x6b9a4a, 1.0], ground: 'ground_vale', hills: 16, exposure: 1.0, shoulder: 0xdcecc4,
    },
  },
  {
    id: 'costa', name: 'Costa Coral', difficulty: 2, difficultyLabel: 'Fácil',
    description: 'Avenida à beira-mar. Cuidado com os caranguejos atravessando.',
    width: 21, laps: 3, aiSkill: 0.9,
    points: [
      [-50, -170, 2], [30, -172, 2], [112, -160, 2], [158, -108, 1.5], [148, -44, 1], [106, 0, 1], [104, 52, 1],
      [150, 96, 1.5], [152, 156, 2], [98, 190, 2.5], [28, 172, 3], [-6, 112, 4], [-52, 72, 5], [-118, 84, 5],
      [-172, 52, 4], [-182, -20, 4], [-150, -72, 3], [-146, -128, 2], [-112, -164, 2],
    ],
    itemRows: [0.1, 0.33, 0.56, 0.8],
    boosts: [[0.05, -0.3], [0.27, 0.3], [0.45, 0], [0.68, -0.4], [0.9, 0.3]],
    ramps: [], ice: [],
    hazards: [{ t: 0.24, amp: 0.7, speed: 0.8 }, { t: 0.6, amp: 0.7, speed: 0.9 }],
    env: {
      sky: 'sky_costa', horizon: 0xd6f1f0, fog: [190, 700], sun: { az: 0.5, el: 0.95, color: 0xfff2d8, power: 2.8 },
      hemi: [0xcff3ff, 0xd9c08a, 1.05], ground: 'ground_costa', hills: 9, exposure: 1.0, shoulder: 0xf0d9a4, sea: true,
    },
  },
  {
    id: 'canion', name: 'Cânion Rachado', difficulty: 3, difficultyLabel: 'Médio',
    description: 'Rampas, pedras rolando e um cotovelo que não perdoa.',
    width: 18, laps: 3, aiSkill: 0.94,
    points: [
      [0, -178, 0], [72, -180, 1], [142, -160, 3], [172, -104, 7], [142, -56, 10], [82, -56, 10], [48, -16, 8],
      [76, 30, 6], [142, 40, 6], [178, 88, 8], [152, 146, 9], [88, 154, 6], [28, 126, 3], [-32, 142, 2],
      [-92, 178, 4], [-154, 152, 8], [-168, 88, 11], [-122, 46, 12], [-74, 14, 10], [-88, -44, 7], [-148, -74, 4],
      [-160, -132, 1], [-114, -174, 0],
    ],
    itemRows: [0.09, 0.34, 0.57, 0.86],
    boosts: [[0.045, 0.35], [0.5, -0.3], [0.76, 0.3], [0.955, -0.3]],
    ramps: [{ t: 0.075, lat: 0, w: 0.55, len: 9, h: 1.9 }, { t: 0.545, lat: 0, w: 0.6, len: 9, h: 1.7 }],
    ice: [],
    hazards: [{ t: 0.3, amp: 0.75, speed: 1.0 }, { t: 0.68, amp: 0.75, speed: 1.15 }, { t: 0.82, amp: 0.7, speed: 1.0 }],
    env: {
      sky: 'sky_canion', horizon: 0xf6d3a4, fog: [160, 620], sun: { az: 2.4, el: 0.6, color: 0xffdca8, power: 2.9 },
      hemi: [0xffe6c4, 0xb8673a, 0.95], ground: 'ground_canion', hills: 30, exposure: 1.0, shoulder: 0xf2d6bf,
    },
  },
  {
    id: 'pico', name: 'Pico Gelado', difficulty: 4, difficultyLabel: 'Difícil',
    description: 'Serra estreita com placas de gelo que roubam a aderência.',
    width: 16, laps: 3, aiSkill: 0.97,
    points: [
      [-20, -180, 0], [54, -184, 1], [122, -168, 4], [164, -120, 8], [140, -72, 12], [84, -74, 15], [34, -96, 17],
      [-10, -66, 19], [4, -18, 21], [62, -8, 22], [124, -10, 22], [168, 32, 21], [156, 90, 18], [102, 98, 16],
      [54, 78, 15], [12, 108, 14], [22, 160, 12], [-24, 188, 10], [-84, 174, 9], [-92, 120, 9], [-56, 74, 10],
      [-74, 28, 10], [-134, 32, 8], [-176, -8, 6], [-158, -64, 4], [-108, -84, 3], [-102, -136, 1], [-70, -172, 0],
    ],
    itemRows: [0.08, 0.3, 0.52, 0.76],
    boosts: [[0.04, 0], [0.36, 0.35], [0.66, -0.3], [0.97, 0.3]],
    ramps: [{ t: 0.325, lat: 0, w: 0.6, len: 9, h: 1.7 }],
    ice: [{ t: 0.15, len: 34, lat: -0.35, w: 0.6 }, { t: 0.42, len: 30, lat: 0.3, w: 0.6 }, { t: 0.61, len: 30, lat: 0, w: 0.75 }, { t: 0.83, len: 34, lat: 0.25, w: 0.65 }],
    hazards: [{ t: 0.2, amp: 0.75, speed: 1.1 }, { t: 0.47, amp: 0.7, speed: 1.2 }, { t: 0.72, amp: 0.7, speed: 1.2 }],
    env: {
      sky: 'sky_pico', horizon: 0xdbe7f3, fog: [120, 520], sun: { az: 1.9, el: 0.5, color: 0xffeedd, power: 2.3 },
      hemi: [0xdcebff, 0x9fb4cc, 1.05], ground: 'ground_pico', hills: 42, exposure: 0.92, shoulder: 0xf2f7fc, weather: 'snow',
    },
  },
  {
    id: 'neon', name: 'Neon Central', difficulty: 5, difficultyLabel: 'Extremo',
    description: 'Ruas apertadas, esquinas em sequência e drones de patrulha.',
    width: 14, laps: 3, aiSkill: 1.0,
    points: [
      [-10, -180, 0], [60, -180, 0], [124, -176, 0], [152, -148, 0], [150, -100, 0], [124, -76, 0], [78, -76, 0], [52, -52, 0],
      [54, -8, 0], [82, 14, 0], [134, 14, 0], [162, 40, 0], [162, 88, 0], [134, 112, 0], [92, 110, 1], [66, 136, 2],
      [64, 170, 2], [36, 194, 2], [-10, 192, 2], [-36, 166, 2], [-34, 118, 1], [-10, 88, 0], [-6, 44, 0], [-34, 20, 0],
      [-82, 24, 0], [-108, 52, 0], [-110, 112, 0], [-138, 138, 0], [-172, 112, 0], [-174, 44, 0], [-172, -20, 0], [-144, -48, 0],
      [-96, -46, 0], [-66, -72, 0], [-74, -106, 0], [-112, -124, 0], [-118, -158, 0], [-84, -180, 0],
    ],
    itemRows: [0.07, 0.29, 0.51, 0.74],
    boosts: [[0.03, 0.35], [0.24, -0.3], [0.455, 0.3], [0.69, 0], [0.975, -0.3]],
    ramps: [{ t: 0.735, lat: 0, w: 0.6, len: 8, h: 1.5 }],
    ice: [],
    hazards: [{ t: 0.14, amp: 0.7, speed: 1.3 }, { t: 0.34, amp: 0.7, speed: 1.35 }, { t: 0.58, amp: 0.7, speed: 1.4 }, { t: 0.86, amp: 0.7, speed: 1.4 }],
    env: {
      sky: 'sky_neon', horizon: 0x2c2350, fog: [90, 460], sun: { az: 2.2, el: 0.9, color: 0x9fb4ff, power: 1.8 },
      hemi: [0xa9b2ff, 0x5c4690, 3.6], ground: 'ground_neon', hills: 0, exposure: 1.15, shoulder: 0xb4b0d8, night: true,
    },
  },
];
export const getTrack = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
