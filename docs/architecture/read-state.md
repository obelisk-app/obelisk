# Read state & notifications

Per-channel and per-DM cursors, mention/reply detection, mention
navigation, and encrypted multi-device sync. Detailed channel reads sync
by default. DMs retain their separate NIP-59 transport.

This doc supersedes the legacy `notifications.md`. Read this together
with [`data-system.md`](data-system.md) which covers the parallel
data-loading tiers (P0 / P2).

## 1. Architecture in one paragraph

The bridge's `messagesByGroup` and `dmsByPeer` are the source of truth
for message data; `useNotificationsStore` holds the notification card
logs. Pure selectors derive unread counts and highlights from the
persisted cursors, per-message receipts and notification cards. Each active
channel observes its own rendered rows. The DM auto-mark hook stays at the
app root. `group-sync.ts` exchanges encrypted per-channel receipts with
other browsers and Android. The compatibility and DM engines keep their
one-minute batches. All three merge advances monotonically.

```
            ┌─────────────────────────────┐
            │ bridge: messagesByGroup,    │
            │ dmsByPeer                   │ (source of truth, in-memory)
            └────────────┬────────────────┘
                         │
            ┌────────────▼────────────────┐    ┌──────────────────────────┐
            │ pure derived selectors      │◀───│ useReadStateStore        │
            │ useChannelHighlights        │    │ groupCursors, dmCursors, │
            │ channelAttention            │    │ channelReads,            │
            │                             │    │ inboxLastReadAt          │
            │ useHasAnyHighlights         │    │ (persisted localStorage) │
            └────────────┬────────────────┘    └──────────▲──────────────┘
                         │                                │
       ┌─────────────────┴────────────────┐               │
       │                                  │               │
   ┌───▼────────────┐               ┌─────▼──────┐    ┌───┴──────────────┐
   │ ServerRail @   │               │ Channel row│    │ useAutoMarkRead  │
   │ overlay        │               │ badges     │    │ + useMentionSeen │
   │ MentionNav     │               │            │    │                  │
   └────────────────┘               └────────────┘    └──────────▲───────┘
                                                                 │
                                              ┌──────────────────┴───┐
                                              │ relay-sync engine    │
                                              │ NIP-59 gift wrap I/O │
                                              └──────────────────────┘
```

## 2. Cursor model

`src/store/read-state/index.ts`:

```ts
interface ReadStateStore {
  dmCursors: Record<peerHex, tsMs>;      // unix ms; only advances
  groupCursors: Record<relayAndGroupId, tsMs>;   // unix ms; only advances
  channelReads: Record<relayAndGroupId, Record<eventId, tsMs>>;
  channelMarkedAt: Record<relayAndGroupId, tsMs>; // explicit channel dismissals
  inboxLastReadAt: number;               // DM-notification cursor, unix ms
  // ...
  applyRemoteState(remote: RemoteReadState): void;
}
```

- **Channel reads (saved shape v3)**: `relayChannelKey` serializes the normalized
  relay URL and channel ID as a JSON pair. Older snapshots keep their cursors
  and sync checkpoints and start with empty receipt and dismissal maps.
  `readChannelRows` batches visible incoming IDs. Reaching the bottom can also
  advance the channel cursor to the latest witnessed incoming timestamp. A
  jump into history records just the rows in view. Outgoing rows never count.
- `channelReadTest` keeps the inclusive legacy cursor. At a cursor with exact
  local receipts, an unseen ID in the same second remains unread. Retain up to
  256 IDs per channel in 64 channels, prioritizing read mentions and replies even below the cursor:
  a late card needs to know whether its own row was actually visible.
  A manual channel dismissal also records `channelMarkedAt`, so older cards
  arriving later stay dismissed. V2 sync carries these maps as seconds. A
  timestamp of 1 ms represents an Android ID whose time was never recorded.
- **Monotonicity**: `setDmCursor` / `setGroupCursor` / `applyRemoteState`
  only ever advance forward. Cursors are a CRDT under `max()`: two
  devices (or two tabs) advance independently and converge by taking the
  larger value per key.
- **Bootstrap fallback**: first paint with no cursor for a key falls
  back to `Date.now() − 24h`. Matches the legacy heuristic; converges to
  a real cursor once the reader reaches the end or explicitly marks it read.
- **Multi-account isolation**: persist key `obelisk-read-state:{myPubkey}`
  via `ensureReadStateStoreForAccount`. Mounted from
  `ReadStateRoot` on every login change.

### 2b. Notification streams (`src/store/notifications/index.ts`)

Notifications are **two independent streams that never share a cursor**.
Conflating them was the original bug: one `inboxEvents` ring buffer and
one `inboxLastReadAt` meant reading your DMs silently marked every
channel mention read.

| Stream | Log | Cursor | Scope | Synced by |
|---|---|---|---|---|
| Mentions | `mentionsByRelay[relay]` (cap 50/relay) | `mentionCursorByRelay[relay]` | **Per relay** | V1 dismissals and exact V2 channel receipts |
| DMs | `dmNotifications` (cap 50) | `useReadStateStore.inboxLastReadAt` | Account-wide | DM-scope wrap (existing field) |

Rules:

- **`@you` and replies-to-you ping; ordinary traffic does not.**
  `classifyGroupPing` (`src/services/notifications/classify.ts`) returns
  `'reply'` when the NIP-10 `reply` parent is ours (resolved from the local
  message list, or from the `p` tag when the parent isn't loaded) and
  `'mention'` when we're in `mentions`. The card carries that `reason`;
  cards persisted before it existed read as `'mention'`.
- **Where pings are heard.**
  - Active relay: the per-channel kind-9 ingest, plus one live relay-wide
    `{kinds:[9], since: now - 30}` REQ (`subscribeLivePings`). Only the active
    channel and ≤8 others get a per-channel stream, so without the live REQ
    a mention in any other channel never arrived. `ingestPing` skips
    channels that have their own stream. Other active-relay mentions enter the
    normal deduplicated message ingest, so notification cards and channel-menu
    highlights agree. Missing channel metadata is fetched on the active relay;
    a ping alone never invents a visible private-channel entry.
  - The **background relay watch** (`src/services/nostr-bridge/relay/background-watch.ts`)
    uses RelayHub on up to 2 pinned relays plus 3 other recently used relays.
    Account-specific pins live in device preferences. Settings > Notifications
    can pin the current server or release an existing pin. Only configured
    servers qualify. Normalize and deduplicate URLs, exclude the active relay
    and never rotate through the rest. The active relay plus these watches
    total at most 6 community connections per account, independent of DM,
    social and call transports. Each watch holds a
    `#p:[me]` REQ from the relay's mention cursor (catch-up while the app
    was closed; needs the sender to p-tag, which Obelisk does per NIP-27)
    and a live relay-wide kind-9 REQ from now (catches un-tagged mentions).
    Both share the watch AUTH lease. Turning the watch off releases the
    subscriptions and leases. A background server can observe online presence.
    The catch-up request covers at most one day and 50 tagged messages. The
    browser may suspend the page when the screen is off; there is no Web Push
    receiver. The remaining servers are checked on return, without a delivery
    guarantee. A busy live stream still costs traffic even with alerts muted.
  - Each card is stamped with its relay; background relays' unread counts
    badge their rail tiles, and the bell only shows the active relay's.
- **Sound and OS popups.** A card that was actually added (the push
  actions return `true`) is handed to `announceIncoming`
  (`src/services/notifications/alert.ts`): a chime per kind (`sound.ts`) and,
  when the page is hidden/unfocused and `preferences.browserNotifications`
  is on, a `Notification`. Group alerts use a 30-second window and deduplicate
  by normalized relay and event ID. DM alerts use a two-minute window and
  deduplicate by ID across relays. The last 500 keys belong to the current
  page session. Changing accounts retires outstanding popups and late clicks.
  DM popups show a sender label and generic message, never plaintext.
- **Cards persist per relay.** Leaving a relay and coming back restores
  its mention cards with their unread state intact.
- **First connect starts at zero.** `registerRelay` runs before subscriptions
  open on login, restore and relay switch. A saved cursor survives reconnects.
  A fresh device can recover up to 200 tags from the preceding 72 hours.
  A bounded `#p` subscription starts alongside the live stream, up to the
  second before its window. Each hit can enter the channel before EOSE.
  Early hits wait in memory for their channel metadata on this connection.
  The channel list can show `@` immediately. It adds the number once the
  initial receipts have been applied. Allow 500 ms after yielding for the
  first request; if a valid receipt is already being opened at that point,
  allow up to one more second. A later receipt can correct a local count.
  A tag from another person does not establish participation.
  Automatic V2 sync also retrieves up to 500 recent messages from the last
  day. This recovery is silent. Live mention alerts require a message no
  older than 30 seconds, at most 12 `p` tags and three seconds between alerts.
- **Visible messages**: `useMentionSeen` runs in `ChannelTextBody` and
  `ChannelScreen`. An IntersectionObserver rooted at the timeline requires
  60% of a row or 40% of the viewport for **600 ms** in the active channel
  with the window focused and tab visible. A MutationObserver attaches new
  rows without restarting existing timers. Losing focus or scrolling away
  interrupts the dwell. Staying within 24 px of the end for 600 ms advances
  the cursor through the latest incoming row if it has been seen. A tall row
  can be read before its bottom comes into view. A card off screen stays
  pending even after reaching the bottom.
- `isMentionRead(m, relayCursor)` checks `m.seen || m.createdAt <= relayCursor`.
  `seen` is shared between tabs. A verified deletion retires the matching
  card in the same channel, with an author check for NIP-09. A gap in loaded
  history gives no evidence of deletion. A card received while watching a
  channel is still recorded; watching suppresses its chime.
- **DM notifications follow conversation reads.** DM notification cards and badge counts use the later of `inboxLastReadAt` and the sender’s `dmCursors` entry. Reading a conversation clears its existing notifications through that cursor without dismissing other conversations or newer messages. Both local reads and remotely merged cursors update the desktop and mobile inbox immediately; the existing batched DM-scope sync carries these cursors without an extra publish per notification. Unknown encrypted envelopes remain pending until discovery identifies their sender.
- **Per-channel preferences** (`src/store/chat/channel-prefs.ts`, set from the
  channel right-click / long-press menu, `ChannelContextMenu.tsx`), keyed
  `relay|channelId`, persisted per account. Applied in one place, the
  bridge's `deliverGroupPing`:
  - *Notification settings* `nothing` → no card, no sound; `all` → ordinary
    messages chime too (no card); `mentions` (default).
  - *Mute* (15 min … forever) → keep cards; suppress channel and server indicators, sounds and popups.
  - *Stop following* → no unread count, dimmed row, no `all` pings, but
    @mentions and replies still card and chime.
  - *Mark as read* → channel cursor to now + every card for the channel
    marked seen. The escape hatch for any card the seen-detection can't
    reach.
- **Channel rows read the cards too.** `channelAttention` unions loaded
  highlights and unread cards by event ID, including cards outside the
  loaded window. A seen card removes its event from both counts. A reply
  that also mentions the reader contributes exactly one `@` and zero ordinary
  unread messages. Clearing the bell also covers highlights still in the
  channel via the relay mention cursor. Only mounted history supplies
  navigator targets.

The DM cursor deliberately stays in the read-state store: it is already
the wire field in the DM-scope gift wrap, so multi-device convergence
works untouched. One source of truth per value, two stores.

## 3. Mention detection

`extractMentionPubkeysFromMessage(content, tags)` (`src/utils/message-text/mentions.ts`)
unions:

- Content tokens: legacy `nostr:npub1<hex>` and NIP-19 `npub` or `nprofile`
  references with or without `nostr:`. Previews resolve names before
  clipping. A display name never changes the signed message.
- `["p", <64 hex>]` event tags (NIP-29 messages routinely carry these).

Precomputed once at ingest (`client.ts:ingestMessage`) and stored on
`JsMessage.mentions`. UI selectors filter that list; no re-parsing per
render.

## 4. Reply detection

`isReplyToMe(msg, authorById, myPubkey)` (`src/services/read-state/replies.ts`),
strict NIP-10:

- Message must have an `e` tag with marker `"reply"` (parsed by the
  bridge into `JsMessage.replyToId`).
- The id resolved to a parent must exist in the local channel message
  list AND have `pubkey === myPubkey`.

Root-only e-tags (`marker === "root"` or unmarked positional) are NOT
replies; those denote thread membership.

Replies feed the **channel highlight** views (the `↑↓` MentionNavigator
and the green channel-row pill) and, since the notification-sounds work,
also produce a notification card with `reason: 'reply'`. See §2b.

## 5. Highlights selector

`useChannelHighlights(groupId, myPubkey)` returns the merged channel view:

```ts
interface ChannelHighlights {
  unread: number; // ordinary messages only
  mentionsOrReplies: number; // unique events including off-window cards
  mentions: number;
  replies: number;
  /** mention OR reply event ids, oldest→newest, for ↑↓ navigation. */
  eventIds: ReadonlyArray<string>;
}
```

`useHasAnyHighlights(myPubkey)` returns `true` when any
currently-loaded channel has unread mentions or replies, drives the
ServerRail relay-tile `@` overlay on the active relay.

## 6. UI surfaces

| Surface | File | Behaviour |
|---|---|---|
| Relay-tile `@` overlay | `useRelayTile` | Active relay: visible, unmuted highlights and cards. Other relays: unacknowledged pings from the existing background watch. |
| Channel row badges | desktop `GroupNode`, mobile `ChannelRowCounts` | Ordinary unread count and a separate green `@` count. Both use `groupBadges`. |
| MentionNavigator | `src/components/chat/mentions/MentionNavigator.tsx` | Floating bottom-right of the message viewport. `↑ N / total ↓` when there are highlights; `F7` / `Shift+F7` keyboard shortcuts. Plus a `⌄` jump-to-latest button when scrolled away from the bottom. |
| Inbox bell | desktop `RelayTopBar`, mobile `MobileServerBanner` | **Mentions** (active relay) and **DMs** have independent counts and mark-read actions. Desktop shows their sum. The mobile bell marks active-server mentions and replies. |
| Mobile bottom bar | `useMobileBadges` | Servers counts unread loaded channel events and mention cards once per event, plus unacknowledged background pings. DMs counts unread conversations' messages and unopened envelopes when enabled. See [mobile navigation](../ui/mobile-navigation.md#server-controls-and-attention). |
| Tab title + favicon | `src/hooks/notifications/useFaviconBadge.ts` | `useTotalDMUnread` + unread mentions on the active relay. Ordinary channel traffic does **not** badge the tab; a busy relay would otherwise pin it at `(99+)` forever. |

## 7. Encrypted multi-device sync

### Channel receipts V2 (web and Android 35)

Use the same account and selected relay on each device. Encrypted reads
sync automatically, including the first import. Open Settings > Notifications
on the web, or Settings > Sync channel reads in Communities, to check progress
or opt out for this server. An absent `groupSync` entry means on. An explicit
zero persists across sessions. These choices stay local to the account on
the device and propagate to its other tabs. Turning sync off leaves the
encrypted events on the relay. The active relay sees account, update times,
record sizes and the application tag. Anyone it lets query can see those
metadata. The protocol uses ordinary NIP-78 without relay changes.

NIP-07 and NIP-46 signers control their own prompts. A visible page queues
V1 import and V2 operations serially in the background lane. A failed signer
request pauses automatic external calls for this account and relay, including
on reload. Sync now explicitly resumes them. Network errors use backoff.
Android uses NIP-55 background providers with signer-controlled permissions.

- A device keeps one stable address per account, normalized relay and
  group with progress. The user signs `kind:30078` with exactly two tags:
  `['d','obelisk:reads:v2:<32 random lowercase hex>']` and
  `['t','obelisk-reads-v2']`. Distinct device addresses survive concurrent
  offline reads. No group name, `h` tag, message ID or device name is public.
- The NIP-44 v2 content encrypted to self is JSON
  `{v:2,relay,group,before,marked,seen,pings?,recent?}`. `before` is an exclusive Unix
  second for ordinary traffic; `marked <= before` is the explicit dismissal
  boundary for all messages. Each merges by maximum. `seen` maps exact
  event IDs to their Unix seconds. Merge by maximum per ID. Reserve up to
  200 positions for witnessed mentions and replies, then fill the rest of
  the 256 positions with the newest remaining IDs. Both steps use descending
  seconds, then ascending ID on ties. A zero is an Android 34 undated ID.
  Optional `recent` maps up to 24 free emoji or `:shortcode:` values to their
  last use in Unix milliseconds. Merge by maximum per emoji, newest first,
  then ascending UTF-16 order. Ignore invalid entries. The last 64 channels
  have a separate local budget so reaction changes cannot displace receipts.
  Only a positive relay acknowledgement for a local reaction records a pick.
  Exclude deletes, zaps, composer input and subscription echoes. The picker
  combines channels on the active relay and resolves custom images there.
  Image URLs never enter this field. Older clients can omit the field.
  Optional `pings` lists the protected IDs by strictly increasing zero-based
  index into the lexicographically sorted keys of `seen`. It grants no
  additional receipts. Older V2 events omit the field. Local store version 4
  and the account's IndexedDB record keep these IDs in `channelPings`.
  A same-second arrival needs its own receipt. A skipped mention stays
  pending even if the reader reaches the end.
- `group-sync.ts` subscribes by kind, author and `#t` on the active relay.
  It verifies the signature, tags, bounds and relay. A single subscription
  survives metadata discovery. It applies and publishes only for confirmed
  groups, retaining early snapshots in memory until discovery. Pages
  overlap at the oldest second. An ambiguous full boundary, 16 full pages
  or over 2,048 unique events leave sync pending. After EOSE and decryption,
  only advances beyond the merged remote state require a publication.
  Ordinary reads batch for about three seconds and drain one group per
  second. Newly seen mentions go first with a 400 ms batch window.
  When Web Locks are available, one tab at a time checks for advances and
  signs for an account and relay. Contenders retry. Cancellation releases the
  lock even if a signer is still waiting for input. A transaction in
  `obelisk-read-cursors` reserves the address, merged payload and increasing
  timestamp across tabs, including on browsers without Web Locks. Only a
  successful relay acknowledgement for the current reservation records
  `acknowledgedAt`. A concurrent subscription can reuse that acknowledgement
  if there is no further progress, even when the relay sends no echo. New
  subscriptions check the relay afresh. Failed publications retain local
  progress and retry with backoff up to five minutes. External approvals are
  serialized across reconnects. A refusal pauses the relay until an explicit
  retry; a superseded session cannot apply or publish a delayed signer result.
- Existing browser cursors, receipts, explicit marks and seen cards are
  folded in on first sync. A V1 whole-second message cursor
  without IDs can establish only earlier seconds. Android keeps its old
  server timestamp and channel IDs, and matches legacy activity IDs to
  groups as authorized events arrive. A previous first-login mention
  timestamp cannot be distinguished from an intentional dismissal. Evicted
  receipts and history unavailable from a relay cannot be reconstructed.

### V1 compatibility and DMs

`src/services/read-state/relay-sync.ts` keeps the following scopes. Native
web sessions retain V1 until explicitly disabled for that relay. Existing
follows and per-relay mention dismissals continue to use V1.

| Scope | Where it's published | Inner d-tag | Contents |
|---|---|---|---|
| **Groups state** | The **active** relay only (`useCurrentRelayUrl`) | `obelisk:readstate:v1` | `{ v:1, groups: { [groupId]: { lastReadAt } }, mentionsReadAt? }` |
| **DM state** | User's NIP-65 read+write union (`fetchRelayList`) | `obelisk:dm-readstate:v1` | `{ v:1, dms: { [peerHex]: { lastReadAt } }, inboxLastReadAt }` |

The groups-scope sub used to fan out across `useConfiguredRelays()`:
every relay in the rail got a kind 1059 REQ. That was the source of the
"send AUTH on a closed connection" loop: a whitelist-gated relay (e.g.
`lacrypta-relay.obelisk.ar`) the user had in their rail but wasn't
browsing would issue NIP-42 AUTH, the bridge would auto-sign and send,
the relay would close the socket, and nostr-tools would resend on
reconnect. Switching to active-relay-only also satisfies the
[architectural rule in AGENTS.md](../../AGENTS.md#single-relay-rule-for-groups):
**only DMs run cross-relay**.

Group IDs may repeat across servers. Local keys include the normalized
relay; V2 checks it inside the ciphertext. V1 uses the selected relay,
the account-specific cache key and the selected relay's group allowlist.

### Two transports, and why

| Scope | Transport | Target |
|---|---|---|
| Groups | replaceable `kind:30078`, `d`-tagged, NIP-44 to self | the single relay owning those groups |
| DMs | NIP-59 gift wrap | the user's NIP-65 read+write relays |

A gift wrap conceals that a user runs this app on a given relay: the relay
sees only `kind:1059 from a random pubkey #p=me`, the same shape as a NIP-17
DM. No plaintext `d` tag, no app fingerprint, no replaceable slot announcing
"this user has Obelisk read state here."

That is worth paying for on **third-party** relays, which is why DM scope
still uses it. It is worth almost nothing on the **groups** relay: that relay
already authenticates the user over NIP-42 and already publishes their
membership as `kind:39002`. It learns nothing from a `d` tag it did not
already know, while the cost is charged in full.

### What the cost turned out to be

Gift wraps are not replaceable: every cursor advance creates a permanent
event. The original design offset that with a 60-second debounce. That window
was later cut to **8 seconds** to fix a real convergence bug (users read for
under a minute, then navigate away, and cleanup cleared the pending timer
before it fired), which made the accumulation 7.5× worse without the trade-off
being revisited.

Groups scope is now a replaceable event, so that cost is gone: **one event per
user per relay**, replaced in place.

### Two traps

**A gift wrap must be published through `publishSignedEvent`.** `publishEvent`
re-signs whatever template it is given. Passing it an already-signed wrap
replaces the throwaway author with the user's own key and leaves the payload
undecryptable, because the reader derives the NIP-44 conversation key from the
wrap's pubkey. This was live for both scopes: read-state sync did not converge,
and the wraps carried the very identity the wrap exists to hide.

**A gift wrap can never be deleted by its author.** `wrapForSelf` generates the
signing key inside the function and discards it; NIP-09 requires a deletion be
signed by the same pubkey. Nobody (not the user, not the app) can issue a
kind-5 for one. Bound the lifetime with NIP-40, or use a replaceable event.

### Migration

Groups scope publishes `30078` only, and reads **both** `30078` and legacy
wraps for one release so cursors written by an older client are not stranded.
Precedence is by inner timestamp, and the store merge is monotonic, so an
out-of-order arrival cannot roll a cursor backwards. Drop the legacy read path
once the fleet has turned over.

Existing wraps cannot be cleaned up by the client (see above); they age out
under the relay's own retention policy.

### Read protocol

**Groups scope** subscribes `{kinds:[30078], authors:[myPubkey], "#d":[tag]}`:
one event back, one NIP-44 decrypt of `content`, then step 3 onward below.
During the migration window it also runs the wrap path below.

**DM scope** subscribes `{kinds:[1059], "#p":[myPubkey]}`. This filter cannot
be narrowed (the wrap author is a throwaway key and `created_at` is fuzzed),
so it delivers every wrap addressed to the user, overwhelmingly real NIP-17
DMs, each costing two signer round-trips to open and discard. `wrap-ledger.ts`
exists to remember those verdicts across reloads. Before opening anything:
a wrap the encrypted DM store holds is a DM and is skipped (and recorded),
and while DMs are on and locked no unclassified wrap is opened at all: it
waits for the DM unlock, so a page load never asks the signer on its own
(see [direct-messages.md, Storage](../features/direct-messages.md#storage-the-encrypted-dm-store)).
For each event:

1. `unwrapForSelf(wrap, signer)`: NIP-44 decrypt the wrap content to
   recover the seal (kind 13), verify `seal.pubkey === me`, NIP-44
   decrypt the seal to recover the rumor.
2. Filter by `rumor.kind === 30078` AND inner d-tag matches the scope's
   tag.
3. Parse `JSON.parse(rumor.content)`; reject when `v !== 1`.
4. Pick newest by inner `rumor.created_at`. The wrap's `created_at` is
   randomized ±2 days for privacy (NIP-59 §Privacy tags).
5. `useReadStateStore.applyRemoteState({...})`, atomic monotonic
   merge: each cursor takes `max(local, remote)`.

A `bridgeCache` snapshot is painted first for instant first-paint on
reload; the live REQ overwrites it as soon as the relay confirms.

### V1 and DM write protocol

The engine subscribes to `useReadStateStore` cursor changes filtered to
its scope. On any change:

1. Update and persist local cursors immediately, but only advance automatic cursors for incoming messages actually being viewed. Outgoing messages already do not count as unread and cannot advance the automatic cursor. Explicit “mark read” actions still work.
2. Start a fixed 60-second batching window for unsynced changes. New arrivals join that batch without resetting its deadline. Only one operation per account and scope may await signer approval, including across watcher remounts; subsequent writes wait at least 60 seconds after completion.
3. Publish the newest combined snapshot: groups use self-encrypted NIP-44 content in a signed, replaceable kind-30078 event on their relay; DMs use `wrapForSelf` and `publishSignedEvent` on the configured DM relays.
4. Persist monotonic acknowledged cursors, retry timing and failure count in `syncProgress` inside the account's existing read-state store (introduced in version 2, retained in version 3). Local cursors newer than those checkpoints are the pending payload. Startup checks for them even without a new message. Version-1 data keeps its cursors and starts with empty checkpoints; cached relay snapshots seed the checkpoints before scheduling.
5. A failed encryption, signing or publish attempt retains the pending cursors and backs off for 5, 10, 20, 40, then at most 60 minutes. New messages, refreshes and watcher remounts do not bypass that persisted backoff. Success resets it.

Hiding the page cancels the scheduled timer. Returning to the page schedules another batch. Page-hide and teardown never initiate signer requests; they rely on the already-persisted local cursors. An operation already awaiting approval may finish. Cross-device updates normally lag local reads by about a minute, plus signer and relay latency; a closed or hidden page waits until a later visible visit.

Remote snapshots acknowledge their cursors before merging them locally, so receiving remote state alone does not publish it back. Independent newer local cursors remain pending. Groups' own relay echoes use the existing account-cleared decryption memo seeded from the exact ciphertext just produced; known outgoing DM read-state wraps are recorded as inert for DM consumers and seen for read-state consumers before publication. Neither needs a second signer approval to discover the payload we just wrote.

These signer operations support cross-device unread synchronization. Local read tracking does not require encryption or signing. A remote signer can ask to encrypt an outgoing snapshot, decrypt an incoming snapshot from another device, and sign application data (kind 30078); these are separate from permission to decrypt DM contents.

### NIP-44 + signing

`wrapForSelf` and `unwrapForSelf` in `src/services/read-state/gift-wrap.ts` adapt the bridge's `NipSigner` (`src/types/nostr/nip-signer.ts`) to the SDK signer interface. `@nostr-wot/dm` owns self-addressed NIP-59 encryption, seal signature verification, rumor author/hash validation, and rejection of other authors in the mixed inbox. The bridge builds its signing capability for the active session via `getNipSigner()`:

- nsec → `finalizeEvent(template, sk)` + raw `nostr-tools/nip44`
- NIP-07 → `window.nostr.signEvent` + `window.nostr.nip44.{encrypt,decrypt}`
- bunker → `BunkerSigner.signEvent` + `BunkerSigner.nip44{Encrypt,Decrypt}`

The wrap layer uses a fresh ephemeral keypair, so the user's real
pubkey never appears on the kind 1059 envelope.

## 8. Priority tier alignment

The two scopes have different priorities now:

- **Groups scope** (active relay only): the runtime mounts as soon as
  the signer, account, active relay and at least one group are ready.
  Local state paints first. Relay access follows the permission rules above.
- **DM scope** (NIP-65 read+write union): still gated by
  `useReadyToSync()` because it depends on the asynchronous `fetchRelayList`
  resolution and is one of two acceptable cross-relay fanouts (DMs
  themselves being the other).

`useReadyToSync()` waits for either `groupMetadataEose === true` (channel
menu painted) OR 1000ms post-`Connected` (some relays filter kind 39000
silently). Local cursor updates are immediate; the one-minute relay batch runs independently of this mount delay.

See [`data-system.md` §4](data-system.md) for the full priority table.

## 9. Mount points

```
src/app/[locale]/app/AppGate.tsx
└── <ReadStateRoot/>  (gated on useIsLoggedIn)
    │  src/components/read-state/ReadStateRoot.tsx
    └── useReadStateRuntime()  (src/hooks/read-state/)
        ├── ensureReadStateAccount(myPubkey)  (services/read-state/account-stores.ts)
        ├── armNotificationPermissionPrompt()
        ├── [no gate] startGroupsRelaySync(activeRelay, groupIds)
        ├── [useReadyToSync] startAccountDmSync(myPubkey, relays, activeRelay)
        │   └── NIP-65 lookup + startDMRelaySync, cancelled together on account/relay change
        ├── useAutoMarkRead()  (DMs)
        ├── startLocalCursorSync(myPubkey)
        └── useFaviconBadge()
```

## 10. LocalStorage conventions

| Data type | Key pattern | Mechanism |
|---|---|---|
| Per-user cursors | `obelisk-read-state:{myPubkey}` | Zustand `persist` + `ensureReadStateStoreForAccount` |
| Notification cards + mention cursors | `obelisk-notifications:{myPubkey}` | Zustand `persist` + `ensureNotificationsStoreForAccount` |
| Relay-derived metadata + state-event cache | `obelisk-cache-v4/{relay}/{kind}/{dTag}:{pubkey}` | `bridgeCache` |
| UI-only flags | `obelisk-dex/{namespace}/{id}` | direct `localStorage` |

## 11. Cross-tab sync

The previous implementation persisted whole Zustand snapshots. It had no
storage listener and used bare group IDs, so another tab could keep a stale
cursor or overwrite a newer snapshot, and matching IDs on different relays
shared a cursor.

The account-scoped IndexedDB mirror transactionally merges cursor advances,
channel row IDs, manual channel dismissals, relay mention cursors and
per-card seen markers from the last 30 days. A BroadcastChannel
notification tells other tabs to re-read the committed values. Login and
restore hydrate the local cursors before opening the chat shell, and tabs
reconcile with disk when foregrounded. The localStorage snapshot remains
available for account hydration and existing sync checkpoints. Legacy group
cursor keys have no relay identity, so relay-scoped snapshots restore known
values without applying ambiguous cursor values to other relays.

Groups wait for the initial replaceable snapshot to finish loading before
publishing. If a newer replaceable event omits a known value, the local
cursor stays advanced and the merged snapshot is queued for another batch.

### Recent followed channels

Main channels stay in the operator's categories. Up to five followed
subchannels with activity in the last 72 hours appear under their parents.
When none qualify, the list shows the latest older followed subchannels. A
parent's triangle reveals its other subchannels, including ones whose
messages have yet to load. Posting or choosing Follow starts a follow.
Other people's mentions and replies cannot start one. Unfollow takes precedence until manually reversed.
Follow decisions ride in the encrypted group snapshot. Activity stays local
and is populated from the active relay's existing live message feed and
bounded history queries on relay entry and reconnect. The app checks each
known subchannel for the user's own older posts to recover existing follows.

## 12. Limitations

1. **Partial counts**: V2 synchronizes receipts. A device counts messages
   and cards available to it. Inactive relays outside the bounded background
   watch refresh when selected. Heavy traffic can exceed the recovery window.
2. **Reply-to-me requires the parent in local state**: backfill that
   arrives before the parent does won't count toward the channel's reply
   highlight. Acceptable because messages stream in chronologically.
   (Replies produce a `reason: 'reply'` card; see §2b.)
3. **Gift wrap accumulation**: DM snapshots remain non-replaceable. One-minute batches reduce their frequency but do not bound relay retention. Their ephemeral signing keys are discarded, so NIP-09 deletion is unavailable. Groups use replaceable snapshots and do not accumulate this way.

## 13. Browser notifications and sound

`src/services/notifications/alert.ts` and `sound.ts` handle browser notifications and throttled sounds after a notification card has passed the store’s deduplication and read-cursor checks. Freshness and event-id deduplication prevent backfilled messages from sounding new. Account preferences control browser notifications and sounds; browser permission and page visibility determine whether an OS notification is shown.

The active relay supplies group mentions; the background watcher supplies DMs. Alerts do not create a second global group scan. Notification clicks currently focus the existing page. Delivery through service-worker registrations and click-to-conversation navigation remain [roadmap work](../../ROADMAP.md#voice-and-notifications), including mobile browsers that reject the page-level `Notification` constructor. There is no backend Web Push service; relay subscriptions remain in the open page.

## 14. Testing

| File | Covers |
|---|---|
| `tests/store/read-state/read-state.test.ts` | cursor monotonicity, account-swap persist key, `applyRemoteState` merge semantics |
| `tests/store/notifications/notifications.test.ts` | stream independence, per-relay bucketing, first-connect floor, backfill drop, caps/dedup, remote cursor merge |
| `tests/services/nostr-bridge/bridge-mentions.test.ts` (`mention notifications`) | mentions-only ingest, relay stamping, self-mention and reply suppression, cursor-gated backfill |
| `tests/services/read-state/selectors.test.ts` | unread counts, own-message exclusion, `computeChannelHighlights` ordering, mention + reply union |
| `tests/services/read-state/replies.test.ts` | NIP-10 strict reply detection, parent lookup, edge cases |
| `tests/services/read-state/relay-sync.test.ts` | sub/ingest with merged cursors, batched publish, durable pending state and backoff, remote/own-echo suppression, d-tag filtering, cache-first paint |
| `tests/hooks/read-state/useReadyToSync.test.tsx` | `useReadyToSync` gate: false before connect, flips on EOSE, flips after 1000ms grace, no flip if connection drops mid-grace |
| `tests/services/read-state/gift-wrap.test.ts` | wrap/unwrap roundtrip, null-on-junk, recipient mismatch, ephemeral pubkey privacy |
| `tests/utils/message-text/mentions.test.ts` | content-only and `#p`-tag mention extraction |
| `tests/components/chat/mentions/MentionNavigator.test.tsx` | ↑↓ clamping, F7 / Shift+F7 keys, timeline-only scrolling, hidden when no highlights |
| `tests/hooks/read-state/useMentionSeen.test.tsx` | individual dwell, focus, partial history, other channels and the bottom cursor |
| `tests/services/read-state/local-cursors.test.ts` | account isolation and transactional cross-tab receipt merges |
| `tests/hooks/read-state/useAutoMarkRead.test.tsx` | cursor advances on watching, halts on hidden, monotonic on backfill |
| `tests/hooks/notifications/useFaviconBadge.test.tsx` | tab title + favicon count DMs + active-relay mentions only, ignore ordinary traffic and other relays' mentions |

End-to-end (Playwright):

| Spec | What it asserts |
|---|---|
| `scripts/e2e/read-state-convergence.spec.ts` | Two contexts seeded with the same nsec on `public.obelisk.ar`. Context A advances a cursor; after a one-minute batch plus relay grace context B's `obelisk-read-state:<pubkey>.groupCursors[relayAndGroupId]` reflects the advance. |

### Decryption consent

Legacy group read-state migration receives the same gift-wrap envelopes as real DMs. It must not unwrap them while DMs are disabled, after logout, or before the DM store is unlocked. Disabled envelopes are ignored; enabled but locked envelopes wait for the explicit unlock. The group replaceable snapshot uses a separate self-decryption request for group read positions and does not decrypt DM envelopes.
