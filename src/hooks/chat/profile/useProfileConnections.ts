import { useEffect, useRef, useState } from 'react';
import { shortNpubLabel } from '@/utils/identity/short-npub';

type Person = { pubkey: string; name: string; nip05?: string; picture: string | null };
type Page = { people: Person[]; next: number | null };

/** Mounted only while the list is open. Keep earlier rows while paging or retrying. */
export function useProfileConnections(pubkey: string, list: 'followers' | 'following') {
  const [page, setPage] = useState<Page>({ people: [], next: 0 });
  const [request, setRequest] = useState({ cursor: 0 });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const node = body.current;
    const dialog = node?.closest<HTMLElement>('[role="dialog"]');
    if (!dialog || !node) return;
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const cycle = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const buttons = dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    dialog.addEventListener('keydown', cycle);
    node.focus({ preventScroll: true });
    return () => {
      dialog.removeEventListener('keydown', cycle);
      document.documentElement.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const params = new URLSearchParams({ pubkey, list, cursor: String(request.cursor) });
    void fetch(`/api/profile-connections?${params}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(async response => {
        if (!response.ok) throw new Error('Connections unavailable');
        const data: Page = await response.json();
        if (signal.aborted) return;
        if (!Array.isArray(data.people)) throw new Error('Invalid connections page');
        setPage(previous => {
          const rows = new Map(previous.people.map(person => [person.pubkey, person]));
          for (const person of data.people) rows.set(person.pubkey, person);
          return { people: [...rows.values()], next: data.next };
        });
        setStatus('ready');
      }).catch(() => { if (!signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [pubkey, list, request]);
  const more = () => {
    body.current?.focus({ preventScroll: true });
    setStatus('loading');
    setRequest({ cursor: page.next ?? 0 });
  };
  const people = page.people.map(person => ({ ...person,
    label: person.name || shortNpubLabel(person.pubkey),
    detail: person.nip05 || (person.name ? shortNpubLabel(person.pubkey) : undefined),
  }));
  return { body, people, more, hasMore: page.next !== null, loading: status === 'loading', error: status === 'error' };
}
