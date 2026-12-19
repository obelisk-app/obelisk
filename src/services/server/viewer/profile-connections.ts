import { KIND_CONTACT_LIST } from '@/constants/nostr/nip-kinds';
import { profileContacts, profileEvents } from '@/services/server/viewer/profile-reads';
import { fetchProfilesForViewer } from '@/services/server/viewer/nostr-fetch';

// 21 results on each of three relays fits the shared reader's 64-event cap.
const size = 20;
let active = 0;

async function page(pubkey: string, list: string, cursor: number) {
  if (list === 'following') {
    const keys = await profileContacts(pubkey);
    if (!keys) return null;
    return { keys: keys.slice(cursor, cursor + size), next: cursor + size < keys.length ? cursor + size : null };
  }
  // COUNT supplies no names. Query the public contact events themselves,
  // matching the exact p tag before accepting a signed author as a follower.
  const events = await profileEvents({ kinds: [KIND_CONTACT_LIST], '#p': [pubkey], limit: size + 1,
    ...(cursor ? { until: cursor } : {}) });
  const latest = new Map<string, number>();
  for (const event of events) {
    latest.set(event.pubkey, Math.max(latest.get(event.pubkey) ?? 0, event.created_at));
  }
  const rows = [...latest].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  const boundary = rows[size - 1]?.[1] ?? 0;
  // Keep all returned siblings sharing the boundary second before stepping back.
  const keys = rows.filter(([, time]) => time >= boundary).map(([key]) => key);
  return { keys, next: boundary > 1 && (rows.length > keys.length || keys.length > size) ? boundary - 1 : null };
}

export async function profileConnections(pubkey: string, list: 'following' | 'followers', cursor: number) {
  if (active >= 6) return null;
  active++;
  try {
    const result = await page(pubkey, list, cursor);
    if (!result) return null;
    const profiles = await fetchProfilesForViewer(result.keys);
    const people = result.keys.map(key => {
      const meta = profiles.find(p => p.pubkey === key);
      const picture = meta?.picture;
      return { pubkey: key, name: (meta?.displayName?.trim() || meta?.name?.trim() || '').slice(0, 100),
        nip05: meta?.nip05?.trim().slice(0, 255), picture: picture && picture.length <= 2048 && picture.startsWith('https://') ? picture : null };
    });
    return { people, next: result.next };
  } finally { active--; }
}
