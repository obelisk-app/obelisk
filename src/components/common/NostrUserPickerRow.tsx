'use client';

import type { UserHit } from '@/constants/identity/user-search';
import { useIdentitySearchResult } from '@/hooks/identity/useIdentitySearchResult';
import UserRow from '@/components/ui/data/UserRow';

export default function NostrUserPickerRow({ hit, selected, onPick }: {
  hit: UserHit;
  selected: boolean;
  onPick: (pubkey: string) => void;
}) {
  const row = useIdentitySearchResult(hit, onPick);
  return (
    <UserRow
      pubkey={hit.pubkey}
      name={row.name}
      picture={row.picture}
      meta={row.sub ?? undefined}
      size="sm"
      state={selected ? 'selected' : 'idle'}
      onClick={row.pick}
    />
  );
}
