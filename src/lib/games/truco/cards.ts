// Spanish deck: espada, basto, oro, copa. The two black aces and the
// espada/oro sevens outrank the other cards regardless of suit.
export const suits = ['espada', 'basto', 'oro', 'copa'] as const;
export const suit = (card: number) => suits[Math.floor(card / 10)];
export const face = (card: number) => [1, 2, 3, 4, 5, 6, 7, 10, 11, 12][card % 10];

export function strength(card: number) {
  const special = [26, 6, 10, 0].indexOf(card);
  return special >= 0 ? 10 + special : [4, 5, 6, 7, 10, 11, 12, 1, 2, 3].indexOf(face(card));
}

export function envido(hand: number[]) {
  const pip = (c: number) => face(c) < 10 ? face(c) : 0;
  let best = Math.max(...hand.map(pip));
  for (const a of hand) for (const b of hand) {
    if (a !== b && suit(a) === suit(b)) best = Math.max(best, 20 + pip(a) + pip(b));
  }
  return best;
}

/** Public, reproducible casual deal. Hiding a hand in the UI is not secrecy. */
export function deal(seed: string): number[][] {
  let x = 2166136261;
  for (let i = 0; i < seed.length; i++) x = Math.imul(x ^ seed.charCodeAt(i), 16777619);
  const deck = Array.from({ length: 40 }, (_, i) => i);
  for (let i = 0; i < 6; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const j = i + Math.floor(x / 4294967296 * (40 - i));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return [deck.slice(0, 3), deck.slice(3, 6)];
}
