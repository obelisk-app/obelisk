import { usePlayerAvatar } from '@/hooks/games/table/usePlayerAvatar';

/** The adjacent name is the accessible label, even when the picture fails. */
export default function PlayerAvatar({ seat, name }: { seat: string; name: string }) {
  const player = usePlayerAvatar(seat);
  if (!player) return null;
  const { Portrait, ...identity } = player;
  return (
    <span className="game-portrait" aria-hidden="true" data-testid="player-avatar">
      <Portrait key={player.pubkey} {...identity} name={name} />
    </span>
  );
}
