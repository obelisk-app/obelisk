/**
 * The bridge: relay. Values the code in
 * `services/nostr-bridge/relay/background-watch.ts`,
 * `services/nostr-bridge/relay/relay-list.ts` reads, kept here so every reader
 * imports the one copy.
 */

/** Recent servers and explicit pins have separate budgets. */
export const BACKGROUND_RELAY_LIMIT = 3;
export const PINNED_RELAY_LIMIT = 2;

/** MRU length: the active relay plus the watched ones. */
export const RECENT_RELAY_CAP = BACKGROUND_RELAY_LIMIT + PINNED_RELAY_LIMIT + 1;

/** How far back a (re)opened watch looks, at most. */
export const BACKGROUND_LOOKBACK_S = 7 * 24 * 3600;

/** Backoff before reopening a stream the hub gave up on. */
export const BACKGROUND_RETRY_MS = 30_000;

const staging = process.env.NEXT_PUBLIC_OBELISK_STAGING === '1';
export const DEFAULT_RELAY = staging ? 'wss://test-relay.obelisk.ar' : 'wss://public.obelisk.ar';

export const LACRYPTA_RELAY = 'wss://lacrypta-relay.obelisk.ar';

export const RETIRED_RELAY = 'wss://relay.obelisk.ar';

export const DEFAULT_RELAYS = staging ? [DEFAULT_RELAY] : [DEFAULT_RELAY, LACRYPTA_RELAY];
