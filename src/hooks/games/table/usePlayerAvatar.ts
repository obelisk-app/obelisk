import { useContext } from 'react';
import { TableProfiles } from '@/contexts/games/table-profiles';
import { controllerOf } from '@/lib/games/session/session';

/** A seat id can be an alias or even resemble somebody else's public key.
 * Resolve it through the accepted start, never through the label or a suffix. */
export function usePlayerAvatar(seat: string) {
  const profiles = useContext(TableProfiles);
  if (!profiles) return null;
  const { session, Portrait, muted, publicRoom } = profiles;
  const pubkey = controllerOf(session, seat);
  if (!session.joined.includes(pubkey) || !/^[a-f0-9]{64}$/.test(pubkey)) return null;
  if (session.seats.length && !session.participants.includes(seat)) return null;
  return { Portrait, pubkey, hidden: !!muted?.includes(pubkey), publicRoom: !!publicRoom };
}
