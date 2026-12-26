// Pilotos/karts. `stats` vai de 1 a 5 e a soma é sempre 9: ninguém é estritamente melhor.
export const KARTS = [
  { id: 'brasa', name: 'Brasa', color: 0xe8391d, accent: 0xfff1d6, stats: { speed: 3, accel: 3, handling: 3 }, tag: 'Equilibrado em tudo' },
  { id: 'onda', name: 'Onda', color: 0x1467d8, accent: 0xffc21a, stats: { speed: 4, accel: 2, handling: 3 }, tag: 'Embala nas retas' },
  { id: 'broto', name: 'Broto', color: 0x2c9f45, accent: 0xfdf6e3, stats: { speed: 2, accel: 4, handling: 3 }, tag: 'Sai na frente das curvas' },
  { id: 'raio', name: 'Raio', color: 0xffbe0b, accent: 0x1c2540, stats: { speed: 5, accel: 2, handling: 2 }, tag: 'O mais rápido, difícil de domar' },
  { id: 'ameixa', name: 'Ameixa', color: 0x8a2f7d, accent: 0x7fe3c4, stats: { speed: 2, accel: 3, handling: 4 }, tag: 'Gruda no asfalto' },
  { id: 'cometa', name: 'Cometa', color: 0xe9edf2, accent: 0x12b5f5, stats: { speed: 3, accel: 4, handling: 2 }, tag: 'Arrancada explosiva', sponsor: 'leankar' },
];
export const getKart = (id) => KARTS.find((k) => k.id === id) ?? KARTS[0];
