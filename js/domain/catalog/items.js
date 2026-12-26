// `weight(f)`: f = 0 para o líder e 1 para o último. Quem está atrás recebe itens mais fortes.
export const ITEMS = {
  nitro: { name: 'Nitro', icon: 'assets/ui/items/nitro.svg', weight: (f) => 4 + f * 5 },
  oil: { name: 'Óleo', icon: 'assets/ui/items/oil.svg', weight: (f) => 5 - f * 3 },
  disc: { name: 'Disco', icon: 'assets/ui/items/disc.svg', weight: () => 4 },
  seeker: { name: 'Rastreador', icon: 'assets/ui/items/seeker.svg', weight: (f) => 0.5 + f * 4 },
  shield: { name: 'Escudo', icon: 'assets/ui/items/shield.svg', weight: (f) => 1.5 + f * 2 },
};
export function rollItem(rankFraction, random = Math.random) {
  const entries = Object.entries(ITEMS).map(([id, it]) => [id, it.weight(rankFraction)]);
  let r = random() * entries.reduce((s, e) => s + e[1], 0);
  for (const [id, w] of entries) if ((r -= w) <= 0) return id;
  return 'nitro';
}
