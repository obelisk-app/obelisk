import type { Event, Filter } from 'nostr-tools';
import type { BridgeImpl } from '@/services/nostr-bridge';
import { KIND_EVENT_DELETION, KIND_GROUP_CHAT_MESSAGE, KIND_REACTION } from '@/constants/nostr/nip-kinds';

export type CommunityInteraction = { reaction: Event; message: Event; channel: string };

function channelOf(event: Event) {
  const tags = event.tags.filter(t => t[0] === 'h');
  return tags.length === 1 ? tags[0][1] : undefined;
}

/** Read through the active community's authenticated connection. Never pass a
 * group ID, message ID or reaction target to the social query pool. */
export async function communityHistory(bridge: BridgeImpl, relay: string, owner: string, channels: string[], signal: AbortSignal) {
  const guard = bridge.captureSessionGuard();
  function check() {
    signal.throwIfAborted();
    guard();
    if (!relay || bridge.currentRelayUrl.get() !== relay || !bridge.isLoggedIn.get() || bridge.getPublicKey() !== owner) {
      throw new DOMException('Session changed', 'AbortError');
    }
  }
  const allowed = new Set(channels.slice(0, 200));
  const query = (filter: Filter, limit: number) => new Promise<Event[]>((resolve, reject) => {
    check();
    const events = new Map<string, Event>();
    let stop: (() => void) | undefined;
    let finished = false;
    const end = (ok: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      stop?.();
      if (ok) resolve([...events.values()]);
      else reject(new Error('Community history unavailable'));
    };
    const abort = () => end(false);
    const timer = setTimeout(abort, 6000);
    signal.addEventListener('abort', abort, { once: true });
    try {
      stop = bridge.subscribeFilterWatched({ ...filter, '#h': [...allowed], limit }, event => {
        if (finished || events.size >= limit || event.tags.length > 128 || event.content.length > 65536) return;
        const channel = channelOf(event);
        if (channel && allowed.has(channel)) events.set(event.id, event);
      }, { relays: [relay], relayMode: 'replace', maxAttempts: 1, onEose: () => end(true) });
      if (finished) stop();
    } catch { abort(); }
  });
  if (!allowed.size) return [];
  const records = (await query({ kinds: [KIND_REACTION, KIND_EVENT_DELETION], authors: [owner] }, 200))
    .filter(e => e.pubkey === owner).sort((a,b) => b.created_at - a.created_at || a.id.localeCompare(b.id));
  check();
  const deleted = new Set(records.filter(e => e.kind === KIND_EVENT_DELETION)
    .flatMap(e => e.tags.filter(t => t[0] === 'e').map(t => `${channelOf(e)}:${t[1]}`)));
  const targets = new Map<string, { id: string; reaction: Event; channel: string }>();
  for (const reaction of records) {
    const channel = channelOf(reaction);
    const id = reaction.tags.filter(t => t[0] === 'e').at(-1)?.[1];
    if (reaction.kind !== KIND_REACTION || !channel || !id || !/^[0-9a-f]{64}$/.test(id) || reaction.content.length > 40 || deleted.has(`${channel}:${reaction.id}`)) continue;
    const key = JSON.stringify([id, channel, reaction.content]);
    if (!targets.has(key)) targets.set(key, { id, reaction, channel });
    if (targets.size === 100) break;
  }
  const ids = [...new Set([...targets.values()].map(t => t.id))];
  if (!ids.length) return [];
  const originals = await query({ kinds: [KIND_GROUP_CHAT_MESSAGE], ids }, ids.length);
  check();
  const byId = new Map(originals.filter(m => m.kind === KIND_GROUP_CHAT_MESSAGE).map(m => [m.id, m]));
  const result: CommunityInteraction[] = [];
  for (const { id, reaction, channel } of targets.values()) {
    const message = byId.get(id);
    if (message && channelOf(message) === channel && reaction.tags.find(t => t[0] === 'p')?.[1] === message.pubkey) {
      result.push({ message, reaction, channel });
    }
  }
  return result;
}
