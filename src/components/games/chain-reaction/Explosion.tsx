import type { CSSVars } from '@/types/games/chain-reaction/css-vars';

/** The burst a critical cell leaves behind as it splits into its neighbours. */
export default function Explosion({ hex }: { hex: string }) {
  return (
    <span className="cr-burst" style={{ color: hex }} aria-hidden>
      <span className="cr-burst-core" />
      <span className="cr-burst-ring" />
      <span className="cr-burst-ring" />
      {[0, 90, 180, 270].map(angle => <span key={angle} className="cr-shard" style={{ '--angle': `${angle}deg` } as CSSVars} />)}
    </span>
  );
}
