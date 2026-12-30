import { useMemo, useState, type KeyboardEvent } from 'react';
import type { JsDirectMessage } from '@/services/nostr-bridge';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { useModerationStore } from '@/store/moderation';
import { useDmOptInEnabled } from '../unlock/useDmOptInEnabled';

type Search = { owner: string; query: string; selected?: string };

/** Only search text that is already available in this thread. Preserve the
 * selected message by id when newer messages land or history arrives late. */
export function useDmThreadSearch(peer: string | null, messages: readonly JsDirectMessage[]) {
  const owner = `${useMyPubkey()}:${useSessionGeneration()}:${peer}`;
  const blocked = useModerationStore(s => !!peer && s.isBlocked(peer));
  const enabled = useDmOptInEnabled() && !!peer && !blocked;
  const [search, setSearch] = useState<Search>();
  const visible = enabled && search?.owner === owner;
  if (search && !visible) setSearch(undefined);
  const query = visible ? search.query : '';
  const term = query.trim().toLowerCase();
  const matches = useMemo(() => term ? messages.filter(message =>
    !message.file && message.counterparty === peer && message.content.toLowerCase().includes(term)) : [], [term, messages, peer]);
  const count = matches.length;
  const index = search?.selected ? matches.findIndex(m => m.id === search.selected) : -1;
  const position = index < 0 ? count : index + 1;
  const currentId = matches[position - 1]?.id;
  if (visible && currentId !== search.selected) setSearch({ owner, query, selected: currentId });
  const step = (delta: number) => {
    if (count > 1) setSearch({ owner, query, selected: matches[(position - 1 + delta + count) % count].id });
  };
  const close = () => setSearch(undefined);
  return {
    visible, query, currentId, position, count, hasTerm: !!term,
    open: enabled ? () => setSearch({ owner, query: '' }) : undefined,
    close, change: (text: string) => setSearch({ owner, query: text }),
    older: () => step(-1), newer: () => step(1),
    onKey: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.nativeEvent.isComposing || (event.key !== 'Escape' && event.key !== 'Enter')) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') close();
      else step(event.shiftKey ? 1 : -1);
    },
  };
}
