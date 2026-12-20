import { useRef, type KeyboardEvent } from 'react';
import { hexToNpub, npubToHex } from '@nostr-wot/data';
import { shortNpubLabel } from '@/utils/identity/short-npub';
import { type JsGroup, type JsSearchHit } from '@/services/nostr-bridge';
import { isEmptyQuery } from '@/utils/chat/search/search-query';
import { useRelaySearch } from '@/hooks/chat/search/useRelaySearch';

/**
 * The phone search screen over the shared `useRelaySearch`: chips that
 * insert grammar and hand the focus back, Escape that clears and then
 * leaves, and opening a message result in its channel.
 */
export function useSearchScreen({ back, selectGroup }: {
  back: () => void;
  selectGroup: (groupId: string, kind: JsGroup['kind']) => void;
}) {
  const search = useRelaySearch();
  const inputRef = useRef<HTMLInputElement>(null);
  const token = /(?:^|\s)(from|mentions):@?([^\s"]*)$/i.exec(search.raw);
  const query = token?.[2].toLowerCase() ?? '';
  const picking = !!token && !npubToHex(query);
  const suggestions = picking ? search.people.filter(person =>
    person.displayName.toLowerCase().includes(query) || person.nip05?.toLowerCase().includes(query)
    || person.pubkey.startsWith(query) || (query.startsWith('npub') && hexToNpub(person.pubkey).startsWith(query)),
  ).slice(0, 12).map(person => ({ ...person, label: shortNpubLabel(person.pubkey) })) : [];
  const showChannels = !/(?:^|\s)(from|mentions):/i.test(search.raw) && search.channelMatches.length > 0;
  const pickPerson = (pubkey: string) => {
    if (!token) return;
    search.setRaw(`${search.raw.slice(0, search.raw.lastIndexOf(':') + 1)}${hexToNpub(pubkey)} `);
    inputRef.current?.focus();
  };
  return {
    suggestions, pickPerson, picking,
    search,
    inputRef,
    empty: isEmptyQuery(search.parsed),
    showChannels,
    nothingAtAll: !search.hasStructuredTokens && !search.busy && !search.error && search.results.length === 0 && !showChannels,
    addToken: (token: string) => {
      search.applyFilter(token);
      requestAnimationFrame(() => inputRef.current?.focus());
    },
    openHit: (h: JsSearchHit) => {
      if (!h.groupId) return;
      search.jumpTo(h);
      selectGroup(h.groupId, search.groupById.get(h.groupId)?.kind ?? 'text');
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.nativeEvent.isComposing && suggestions.length === 1) {
        e.preventDefault();
        pickPerson(suggestions[0].pubkey);
        return;
      }
      if (e.key !== 'Escape') return;
      if (search.raw) search.setRaw('');
      else back();
    },
  };
}
