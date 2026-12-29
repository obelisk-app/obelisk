import { useRef, useState } from 'react';
import { useDmRecipients } from '@/hooks/shell/dm/useDmRecipients';
import { rememberSelectedPerson } from '@/services/social/profiles';

/**
 * The phone new-message screen: recent conversations until two characters
 * are typed, then people search (the direct and NIP-05 hits first, each
 * person once), and Next once the field holds a key.
 */
export function useComposeDmScreen(selectPeer: (peer: string) => void) {
  const [query, setQuery] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const { recent, results, loading, decoded } = useDmRecipients(query);
  return {
    query,
    setQuery,
    field,
    clear: () => { setQuery(''); field.current?.focus(); },
    recent,
    results,
    loading,
    searching: query.trim().length >= 2,
    canNext: !!decoded,
    next: () => {
      if (!decoded) return;
      rememberSelectedPerson(decoded);
      selectPeer(decoded.pubkey);
    },
  };
}
