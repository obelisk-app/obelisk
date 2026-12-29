'use client';

import { useEffect, useState, type RefObject } from 'react';
import { useDmRecipients } from './useDmRecipients';
import { clampActiveIndex, composeDmKeyAction } from '@/utils/shell/desktop/compose-dm';
import { rememberSelectedPerson } from '@/services/social/profiles';

/**
 * The desktop "New message" search: the query, the merged people results,
 * the highlighted row and the keyboard (up/down to move, Enter to open, Esc
 * to close). The search box is focused on open; its ref is the component's,
 * so the view model holds no ref the markup reads during render.
 */
export function useComposeDm({ onClose, onPicked, inputRef }: {
  onClose: () => void;
  onPicked: (pubkeyHex: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const { results, loading } = useDmRecipients(query);

  useEffect(() => { inputRef.current?.focus(); }, [inputRef]);

  const selected = clampActiveIndex(active, results.length);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const action = composeDmKeyAction(e.key, selected, results.length);
    if (!action) return;
    e.preventDefault();
    if (action.kind === 'close') onClose();
    else if (action.kind === 'highlight') setActive(action.index);
    else {
      rememberSelectedPerson(results[action.index]);
      onPicked(results[action.index].pubkey);
    }
  };

  return {
    query,
    /** A new query starts the highlight at the top again. */
    setQuery: (value: string) => {
      setQuery(value);
      setActive(0);
    },
    results,
    loading,
    selected,
    searching: query.trim().length >= 2 || results.length > 0,
    onKeyDown,
    highlight: setActive,
    pick: onPicked,
    close: onClose,
  };
}
