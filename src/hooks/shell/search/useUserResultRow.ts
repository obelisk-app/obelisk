'use client';

import type { UserHit } from '@/constants/identity/user-search';
import { useIdentitySearchResult } from '@/hooks/identity/useIdentitySearchResult';
import { nameInitial } from '@/utils/shell/desktop/search-results';

/**
 * One person in the search dropdown. `peek`: a result list must not make the
 * reader's browser call a domain each profile author chose. The handle stays
 * a muted claim unless a lookup the reader initiated (the NIP-05 row, an
 * opened popover) already confirmed it.
 */
export function useUserResultRow(hit: UserHit, onPick?: () => void) {
  const row = useIdentitySearchResult(hit, onPick);
  return { ...row, initial: nameInitial(row.name) };
}
