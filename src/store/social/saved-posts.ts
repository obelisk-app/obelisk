import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createEnsureForAccount } from '@/store/common/multi-account';
import { asRecord, versionedPersist } from '@/store/common/persist-version';
import { quotaSafeLocalStorage } from '@/services/common/quota-safe-storage';

/** A private reading list, never a source of publishable or trusted events. */
export type SavedPost = { id: string; author: string; time: number; excerpt: string };
type Saved = { entries: SavedPost[] };
type State = Saved & { owner: string | null };
const base = 'obelisk:saved-posts';
const prefix = `${base}:`;
const limit = 500;
const hex = /^[a-f0-9]{64}$/;
let active: string | null = null;

function sanitize(raw: Record<string, unknown>): State {
  const entries: SavedPost[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.entries)) {
    for (const value of raw.entries.slice(0, limit)) {
      const { id, author, time, excerpt } = asRecord(value);
      if (typeof id !== 'string' || !hex.test(id) || seen.has(id) || typeof author !== 'string' || !hex.test(author)
        || typeof time !== 'number' || !Number.isSafeInteger(time) || time < 0 || time > 253402300799 || typeof excerpt !== 'string') continue;
      entries.push({ id, author, time, excerpt: excerpt.slice(0, 320) });
      seen.add(id);
    }
  }
  return { entries, owner: active };
}

export const useSavedPostsStore = create<State>()(persist<State, [], [], Saved>(
  () => ({ owner: null, entries: [] }),
  {
    name: base, skipHydration: true,
    storage: createJSONStorage(() => quotaSafeLocalStorage),
    partialize: ({ entries }) => ({ entries }),
    ...versionedPersist<State, Saved>({ version: 1, sanitize }),
  },
));
const selectAccount = createEnsureForAccount('obelisk:saved-posts', useSavedPostsStore);

export function ensureSavedPostsForAccount(owner: string | null) {
  active = owner && hex.test(owner) ? owner : null;
  selectAccount(active);
  // The account helper replaces unreadable JSON with a fresh, empty value.
  // Attach that value to its owner so the next click can save immediately.
  if (active && !useSavedPostsStore.persist.hasHydrated()) void useSavedPostsStore.persist.rehydrate();
}

/** Re-read before editing, so a second tab's changes survive. A stale remove
 * can never add an item back. Check the write before claiming it was saved. */
export function updateSavedPost(owner: string, id: string, add?: SavedPost): 'ok' | 'full' | 'failed' {
  if (owner !== active || !hex.test(id) || (add && add.id !== id)) return 'failed';
  const store = useSavedPostsStore;
  void store.persist.rehydrate();
  const previous = store.getState();
  if (!store.persist.hasHydrated() || previous.owner !== owner) return 'failed';
  const exists = previous.entries.some(row => row.id === id);
  if (exists === !!add) return 'ok';
  if (add && previous.entries.length >= limit) return 'full';
  const row = add && sanitize({ entries: [add] }).entries[0];
  if (add && !row) return 'failed';
  const entries = row ? [row, ...previous.entries] : previous.entries.filter(item => item.id !== id);
  store.setState({ entries });
  const raw = quotaSafeLocalStorage.getItem(prefix + owner);
  if (raw === JSON.stringify({ state: { entries }, version: 1 })) return 'ok';
  void store.persist.rehydrate();
  return 'failed';
}

export function watchSavedPosts(owner: string) {
  const refresh = (event: StorageEvent) => {
    if (active === owner && (event.key === null || event.key === prefix + owner)) void useSavedPostsStore.persist.rehydrate();
  };
  window.addEventListener('storage', refresh);
  return () => window.removeEventListener('storage', refresh);
}
