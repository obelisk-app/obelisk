import type { Event } from 'nostr-tools';

export function expiration(event: Pick<Event, 'tags'>): number | undefined {
  const value = event.tags.find(([name]) => name === 'expiration')?.[1];
  if (value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))) return Number(value);
}

export function expired(at: number | undefined) {
  return at !== undefined && at <= Date.now() / 1000;
}

/** One timer per store. On a late wake (e.g. suspended PWA) drain all due rows. */
export class ExpiryTimer {
  private timer?: ReturnType<typeof setTimeout>;
  private next = Infinity;
  constructor(private readonly drain: () => void) {}
  track(at: number | undefined) {
    if (at === undefined || at >= this.next) return;
    this.clear();
    this.next = at;
    this.timer = setTimeout(() => {
      this.next = Infinity;
      this.drain();
    }, Math.max(0, Math.min(2_147_483_647, at * 1000 - Date.now())));
  }
  keep<T extends { expiresAt?: number }>(rows: T[]): T[] {
    const kept = rows.filter(row => {
      if (expired(row.expiresAt)) return false;
      this.track(row.expiresAt);
      return true;
    });
    return kept.length === rows.length ? rows : kept;
  }
  clear() {
    clearTimeout(this.timer);
    this.next = Infinity;
  }
}
