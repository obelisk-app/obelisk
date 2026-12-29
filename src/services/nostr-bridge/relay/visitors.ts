import { VisitorRefusal } from '@/utils/errors/visitor-refusal';
import { StateStore } from '../common/state-store';

type Reason = 'messages' | 'reactions' | 'busy' | 'slow' | 'duplicate' | 'verify' | 'channel' | 'text' | 'clock' | 'access' | 'unavailable' | 'unknown';
export interface Visitor {
  pubkey: string;
  messages: number;
  left: number;
  characters: number;
  hours: number;
  interval: number;
  until: number;
  issue?: { reason: Reason; seconds: number; nonce?: string };
}

// The page hub owns a separate authenticated socket for each identity. Keep
// only live Public sessions here, without persisting challenges or key data.
const store = new StateStore<Record<string, Visitor>>({});
const owners = new Map<string, VisitorSocket>();
export function visitorStore() { return store; }
export function isPublicRelay(url: string) {
  return url === 'wss://public.obelisk.ar' || url === 'wss://public.obelisk.ar/';
}
export function visitorFor(relay: string, key?: string | null): Visitor | undefined {
  return key && isPublicRelay(relay) ? store.get()[key] : undefined;
}

function parseFrame(text: unknown, verb: RegExp, max: number): unknown[] {
  if (typeof text !== 'string' || text.length > max || !verb.test(text)) return [];
  try { const row = JSON.parse(text); return Array.isArray(row) ? row : []; } catch { return []; }
}

export class VisitorSocket {
  private auth?: { id: string; pubkey: string };
  private key?: string;
  sent(data: unknown) {
    const [verb, event] = parseFrame(data, /^\s*\[\s*"AUTH"/, 8192);
    if (verb !== 'AUTH' || !event || typeof event !== 'object' || !('pubkey' in event) || !('id' in event)) return;
    const { id, pubkey } = event;
    if (typeof id === 'string' && typeof pubkey === 'string' && /^[0-9a-f]{64}$/.test(pubkey)) this.auth = { id, pubkey };
  }
  received(data: unknown) {
    const [verb, body, ok] = parseFrame(data, /^\s*\[\s*"(?:OK|NOTICE)"/, 2048);
    if (verb === 'OK' && this.auth && body === this.auth.id) {
      const { pubkey } = this.auth;
      this.auth = undefined;
      if (ok === true) {
        this.close();
        owners.get(pubkey)?.close();
        this.key = pubkey;
        owners.set(pubkey, this);
      }
      return;
    }
    const key = this.key;
    if (!key || verb !== 'NOTICE' || typeof body !== 'string' || !body.startsWith('obelisk-visitor ')) return;
    let row: Visitor;
    try { row = JSON.parse(body.slice('obelisk-visitor '.length)); } catch { return; }
    if (row?.pubkey !== key) return;
    const { messages, left, hours, characters, interval, until } = row;
    if (messages === 0) return this.clear(key);
    if (![messages, left, hours, characters, interval, until].every(Number.isSafeInteger)
      || messages < 1 || messages > 100 || left < 0 || left > messages || hours < 1 || hours > 48
      || characters < 1 || characters > 2000 || interval < 5 || interval > 3600 || until < 0 || until > 1e11) return;
    store.set({ ...store.get(), [key]: { pubkey: key, messages, left, hours, characters, interval, until } });
  }
  private clear(key: string) {
    if (!store.get()[key]) return;
    const next = { ...store.get() };
    delete next[key];
    store.set(next);
  }
  close() {
    if (this.key && owners.get(this.key) === this) {
      owners.delete(this.key);
      this.clear(this.key);
    }
    this.key = undefined;
    this.auth = undefined;
  }
}

export function visitorFailure(relay: string, pubkey: string, reason: string): Error {
  const match = /^(?:rate-limited|invalid): visitor:(\w+)(?: (\d{1,5}))?(?: ([0-9a-f]{32}))?$/.exec(reason);
  // Never send a verification token to the debug panel or console.
  const safe = reason.replace(/ [0-9a-f]{32}$/, '');
  const visitor = visitorFor(relay, pubkey);
  if (!match || !visitor) return new Error(safe);
  const code = match[1];
  const normalized: Reason = code === 'expiration' ? 'clock'
    : /^(messages|reactions|busy|slow|duplicate|verify|channel|text|clock|access|unavailable)$/.test(code) ? code as Reason : 'unknown';
  const issue = { reason: normalized, seconds: Number(match[2] ?? 0), nonce: normalized === 'verify' ? match[3] : undefined };
  store.set({ ...store.get(), [pubkey]: { ...visitor, issue } });
  return new VisitorRefusal(safe);
}

export function visitorTags(relay: string, key: string | undefined, created: number): string[][] {
  const visitor = visitorFor(relay, key);
  // Leave one minute of clock tolerance without exceeding the server deadline.
  return visitor ? [['expiration', String(created + visitor.hours * 3600 - 60)]] : [];
}
