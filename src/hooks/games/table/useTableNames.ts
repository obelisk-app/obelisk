'use client';

import { useCallback } from 'react';
import { useGroupById } from '@/services/nostr-bridge';
import { useHiddenAuthors } from '@/hooks/social/profile/useHiddenAuthors';
import { useCachedNames } from '@/hooks/social/profile/useCachedNames';
import type { GameSession } from '@/lib/games/session/session';
import { seatDisplayLabel } from '@/lib/games/core/seat-label';

/** Names and pictures for the people and seats at one table. */
export function useTableNames(session: GameSession | null | undefined) {
  const group = useGroupById(session?.channelId ?? null);
  const muted = useHiddenAuthors();
  const publicRoom = !!group?.isPublic && !group.isHidden && !group.isRestricted;

  // A public table can include accounts outside the channel member list. The
  // portraits trigger the lookups. Observe just those controllers here so the
  // names can update too, without warming every member of a large community.
  const key = session?.joined.filter(pk => /^[a-f0-9]{64}$/.test(pk) && !muted.includes(pk) &&
    (session.status === 'waiting' || session.seats.some(seat => seat.by === pk))).join(',') ?? '';

  /**
   * A person's name: the same string for everybody looking.
   *
   * Deliberately NOT "you" for the current user: this feeds the seat labels
   * that get published in the `start` event, and a viewer-relative word there
   * is written into shared state. It was, and every other player at the table
   * saw a player called "Vos".
   *
   * Marking which seat is yours is a rendering job, done per viewer.
   */
  const nameOf = useCachedNames(key, publicRoom);

  // A seat can carry its own name: that is how two people sharing one
  // account show up as two players rather than twice as the same person.
  const seatLabelFor = useCallback((seatId: string) => {
    const seat = session?.seats.find((s2) => s2.id === seatId);
    // Tables created before this was fixed carry a literal "Vos" as somebody's
    // name. `seatDisplayLabel` treats those as absent and falls back to the
    // profile, so nobody is shown a name that means "you" about someone else.
    return seatDisplayLabel(seat?.label, nameOf(seat?.by ?? seatId));
  }, [session, nameOf]);

  return { nameOf, seatLabelFor, publicRoom, muted };
}
