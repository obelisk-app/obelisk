'use client';

import { useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import type { Event as NostrEvent } from 'nostr-tools';
import { nip19 } from 'nostr-tools';
import { initSocial, querySocial } from '@/services/social/pool';
import { renderModeFor } from '@/services/social/kinds';
import { getPreferences } from '@/services/preferences/preferences';
import { safeRelayHints, type ViewerTarget } from '@/services/social/identifier';
import { localizedPath } from '@/utils/seo/alternates';
import { useIsLoggedIn } from '@/hooks/session/useSession';
import { isPublicOriginal } from '@/services/social/note-preview';
import { NOTE_VIEWER_PATH } from '@/constants/social/note-links';

export type NoteViewerState = 'loading' | 'ready' | 'missing';

/**
 * Look for a note the server's bounded query missed: on the link's relays
 * and the feed relays (the defaults for a visitor who never opened the app).
 * Resolves to the note, or null when the relays do not have it (or the
 * target is a profile, which is not a note).
 */
async function loadNote(target: ViewerTarget): Promise<NostrEvent | null> {
  const configured = getPreferences().socialRelays;
  // Hints belong to this read only. They cannot become publish destinations.
  initSocial(configured);
  const relays = [...new Set([...safeRelayHints(target.relays), ...configured])];

  if (target.kind === 'address') {
    const events = await querySocial([{
      kinds: [target.eventKind],
      authors: [target.pubkey],
      '#d': [target.identifier],
      limit: 1,
    }], { relays });
    return events.filter(event => event.pubkey === target.pubkey && event.kind === target.eventKind
      && event.tags.find(tag => tag[0] === 'd')?.[1] === target.identifier)
      .sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1))[0] ?? null;
  }

  if (target.kind === 'profile') return null;

  // Keep the hub-verified event, including its kind and signature. A like
  // can then use this exact original without a second read of the link.
  const events = await querySocial([{ ids: [target.id], limit: 1 }], { relays });
  return events.find(event => event.id === target.id) ?? null;
}

/**
 * The public note viewer's client island (`src/app/[locale]/(site)/notes/[id]/NoteViewerClient.tsx`):
 * the note the server found, or the one fetched here when the server came
 * up empty (slow relays rather than a missing note), whether it reads as an
 * article, and the author link.
 */
export function useNoteViewer({ target, initialNote }: { target: ViewerTarget | null; initialNote: NostrEvent | null }) {
  const locale = useLocale();
  const signedIn = useIsLoggedIn();
  const [note, setNote] = useState<NostrEvent | null>(initialNote);
  const [state, setState] = useState<NoteViewerState>(
    initialNote ? 'ready' : target ? 'loading' : 'missing',
  );

  useEffect(() => {
    // Server already found it, or there was nothing to look for.
    if (initialNote || !target) return;
    let cancelled = false;
    loadNote(target)
      .then((found) => {
        if (cancelled) return;
        setNote(found);
        setState(found ? 'ready' : 'missing');
      })
      .catch(() => {
        if (!cancelled) setState('missing');
      });
    return () => { cancelled = true; };
  }, [target, initialNote]);

  // A server-rendered viewer has no AppGate. Set the same publish defaults
  // as the app before exposing a composer. Link hints stay read-only.
  useEffect(() => {
    if (signedIn && initialNote) initSocial(getPreferences().socialRelays);
  }, [signedIn, initialNote]);

  return {
    state,
    note,
    showThread: signedIn && !!note && isPublicOriginal(note),
    openNote: (id: string) => window.location.assign(localizedPath(locale, `${NOTE_VIEWER_PATH}/${encodeURIComponent(id)}`)),
    isArticle: note ? renderModeFor(note.kind) === 'article' : false,
    /**
     * The reader's author button: this page has no in-app profile pane, so
     * it goes to the public profile viewer. A full page load between two
     * public viewers on purpose: `router.push` would make it client-side,
     * and the profile viewer is server-rendered for its link preview.
     */
    openProfile: (pubkey: string) => {
      try {
        window.location.assign(localizedPath(locale, `/p/${nip19.npubEncode(pubkey)}`));
      } catch {
        window.location.assign(localizedPath(locale, `/p/${pubkey}`));
      }
    },
  };
}
