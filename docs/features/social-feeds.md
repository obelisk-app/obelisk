# Social feeds (Nostr-proper)

Obelisk is a NIP-29 group-chat app, but it also reads and writes **ordinary
Nostr**: kind-1 notes, profiles, reposts, reactions, zaps. That is a
completely separate protocol surface from group chat, and this doc is the
contract for it.

Read together with [data-system.md](../architecture/data-system.md) (the bridge and its
relay tiers) and [uploads.md](uploads.md) (Blossom).

---

## 1. Social is a fourth relay tier

AGENTS.md's "Single-relay rule" lists three relay tiers. Social is a fourth,
and mixing it with the others is the failure mode to avoid:

| Tier | Relays | Carries |
|---|---|---|
| Group | `configuredRelays` / `currentRelayUrl` | NIP-29 kinds 9, 39000-39002, … |
| Profile lookup | `DEFAULT_PROFILE_LOOKUP_RELAYS` | bounded kind-0 / 3 queries |
| DM | NIP-65 read+write union | kinds 4, 1059 |
| **Social** | `preferences.socialRelays` | **kinds 1, 6, 7, 16, 20, 21, 22, 1111, 9735, 9802, 30023** |

Rules:

- Social reads **never** touch the active group relay and never go through
  `useConfiguredRelays()`. Fanning a kind-1 REQ across configured relays
  opens authenticated sockets to whitelist-gated NIP-29 relays and produces
  the documented `Tried to send AUTH on a closed connection` loop.
- Social writes go out as
  `bridge.publishEvent(tpl, { extraRelays: socialRelays(), mode: 'replace' })`.
  `'replace'` (not the default `'merge'`) is what keeps kind-1 traffic off
  the group relay.
- Group traffic is never published to social relays.

Relay config is `preferences.socialRelays`: 1–8 entries, validated with the
SDK's `isPublicWssUrl`, edited in `settings/SocialRelaySettings.tsx`.
It replaced `profileFeedRelays`, which was hard-locked to exactly three
(`parseProfileFeedRelays` returned `null` for any other count). The old key is
still read once on migration.

---

## 2. Module map (`src/services/social/`)

| File | Owns |
|---|---|
| `relays.ts` | normalize / validate / cap the relay list, `socialRelayKey` cache namespace |
| `pool.ts` | `initSocial`, the shared `@nostr-wot/data` pool + coalescer, NIP-65 import |
| `feed.ts` | `loadFollowingFeed` / `loadGlobalFeed` / `loadProfileFeed`, `mergeNotes`, `until` cursor |
| `following-outboxes.ts` | Signed write-relay lookups and bounded retries for oversized Following filters |
| `cache.ts` | bridgeCache write-through (seed → paint → debounced write) |
| `feed-query.ts` | abortable historical reads, early verified batches and per-relay completion |
| `../../hooks/social/feed/useFeed.ts` | the React lifecycle: seed, fetch, live tail, paginate |
| `engagement.ts` | batched counts and the reader's pending or confirmed likes |
| `publish.ts` | **every write, and the single source of truth for tag shapes** |
| `nip27.ts` | `nostr:` URI parse/encode |
| `imeta.ts` | NIP-92 parse |
| `repost.ts` | kind 6/16 resolution + dedupe |
| `note-preview.ts` | shared lookup, verification, retry and reuse of originals in cards and threads |
| `sensitive.ts` | NIP-36 detection |
| `kinds.ts` | which kinds a feed requests and how each renders |

**One browser pool.** Ordinary lookups use the SDK coalescer. The feed uses
RelayHub directly for 60 ms batches, cancellation and a live tail that
outlives the coalescer's 20-second limit. Following splits all authors into
filters of at most 300. Six seconds of silence with no rows or EOSE is a
read failure. A confirmed empty page can end paging. A duplicate boundary
first gets a same-second overlap, then a one-second step back. Only a
profile can try a wider relay set. A failed or partial page keeps the rows
and pauses automatic paging until retry. The window stops at 500 raw events.

---

## 3. Caching

`obelisk-cache-v4/<socialRelayKey>/1/<feedId>` where `feedId` is
`feed:v2:following`, `feed:v2:global`, or `profile:v2:<pubkey>` followed by
`:<account pubkey or guest>:<filter>`. The full follow list identifies a
visit in memory only. Until contacts arrive, Following may show this account's
saved page. That snapshot cannot grant follow status or initiate an author
query. A signed contact list filters it immediately, including an explicit
empty list. A relay ending its response without a list leaves saved rows intact.

- Seeded synchronously in a **layout** effect, so cached notes appear in the
  first frame rather than after a flash of skeletons.
- Written through with a 200 ms debounce and flushed on `pagehide` or when
  the app is hidden. Each page holds up to `FEED_CACHE_LIMIT` (50) public
  events in 192 KiB. Mixed feeds reserve up to 12 original posts, excluding
  replies and reposts. Profiles also exclude articles from the reserved slots.
  If the latest page contains only reposts or replies (also articles for
  profiles), the reader checks up to two earlier pages, keeping ties at
  the boundary second.
  A quick return sees queued writes before the storage flush. Repost wrappers
  survive ingestion; moderation precedes grouping and ranking on display.
- Display pages omit signatures. A display copy can reopen its own thread
  when its content still hashes to the ID. Only signed public originals
  and wrappers enter the separate `feed:references:v1:<account>` page.
  It has the same size limits. The reader verifies each saved reference
  before use. Guests share previews in memory for their visit only.
- Keyed by relay **set** (sorted, so member order doesn't split the cache).
  Notes read from one relay set are never painted for another.
- Part of the "Messages and channel cache" local-data category (the
  `obelisk-cache-v4/` prefix; see [data-system.md §11](../architecture/data-system.md)), so
  Settings > Data on this device and the error panel's Clear cache remove it.

A verified session can reopen offline from saved Following, Global or own
profile posts even without cached channels. The saved kind-3 contact list
is verified against the account key before it can classify conversations
or supply authors for Following. If Global is the only saved feed, it opens
first offline. Offline pages pause feed reads, counts and paging, show which
posts were saved or an explicit empty state, and refresh on reconnect. An
empty response leaves previous posts visible.

The installed PWA also needs a prior online visit to save the app and its
assets. On an offline launch at `/app` the service worker uses the most
recently visited app language and preserves the query string. Visiting the
home page leaves the localized app copy intact. Clearing site data removes
the offline copy. Remote portraits are outside the service worker cache;
rows show initials if a photo fails, then retry on reconnect.

### Opening a reference

Reposts, quotes (including `q` tags), reply parents and threads share
lookups by account, session and social relay set. The reader checks signed
embeds against the wrapper, accepts exact event IDs and long-form article
coordinates, and follows up to three levels. An untrusted relay hint never
extends the configured relay list for this lookup. The thread reuses the
original on the card and loads up to eight ancestors and the replies
independently. Their absence leaves the original readable.

The feed shows a short parent above each reply, with its author's portrait,
name and an excerpt. The reply's timestamp stays beside its own author. Tap
the parent name to see the profile or the excerpt to open that post. The
thread omits the excerpt when that parent is already visible. A quote has
its own bordered card with the original author's picture, name and text.
A content warning replaces sensitive excerpts. Repeated references to the
same event in reply tags, quote tags and inline links share a single preview.

Only unresolved references retry. Batches shrink from 40 IDs to 10 and
then 4, with six concurrent reads at most. Each has a 3.6 s deadline;
the two retries wait 450 ms and 1.4 s. A miss lasts 30 seconds. The
unavailable card offers **Retry** while online. The thread link becomes
available once the original has been verified and passes moderation.
Unmounting the last subscriber retires its lookup. Reconnecting retries
outstanding misses.

---

## 4. Wire format: what other clients expect

`publish.ts` is the only place tag shapes are constructed, and
`publish.test.ts` asserts them. A malformed tag is invisible locally; it shows
up as a thread that Amethyst, Damus and Primal each scatter differently.

| Action | Kind | Shape |
|---|---|---|
| Reply | 1 | Marked NIP-10 only. Top-level reply carries **root only**; nested carries root + reply. `p` = parent's whole `p` set ∪ parent author; dropping it is why a reply "doesn't notify". Never positional e-tags. |
| Repost | 6 | `content` = stringified original; `e` + `p`. The spec also allows empty content. Keep the `e` tag so readers can recover the signed original. |
| Quote | 1 | `q` tag + inline `nostr:nevent…`. **Not** an `e` tag with a `mention` marker; that gets pulled into the thread as a reply. |
| Reaction | 7 | content `"+"`. An emoji is explicitly *not* a like per NIP-25, so a heart undercounts the note elsewhere. `e` + `p` + `k`, plus `a` **alongside** `e` for addressable targets. |
| Delete | 5 | `e` + `k`, own notes only. |
| Mentions | - | `nostr:` URI inline **and** the `p` tag; tags are spec-optional but they're what delivers the notification. |
| Media | - | `imeta` (`url m dim x alt`) **and** the bare URL in content. |
| Hashtags | - | lowercase `t`. |
| Content warning | - | `content-warning` **and** `["t","nsfw"]`. |

### Client quirks worth knowing

These are why several of the rules above are not simply "follow the NIP":

- **Damus has no NIP-36 support at all.** The only sensitive-content signal
  that reaches a Damus user is the `#nsfw` hashtag, which is why
  `contentWarningTags` emits both.
- **Damus's imeta parser** splits each field on every space and discards the
  whole tag unless it gets exactly two tokens, so a multi-word `alt` costs
  Damus readers the `dim` and `blurhash` too. We still write `alt`
  (accessibility wins, and it's usually absent), but that's the tradeoff.
  Our parser uses `split(' ', limit 2)` over a multimap, because values
  contain spaces and keys repeat (`fallback`).
- **Damus copies every `e` and `p` tag** off the target into its reactions and
  appends the real target last. Read reaction targets **last-wins**.
- **Primal iOS emits `a` instead of `e`** on reactions to addressable events,
  and Damus only reads `e`, so those reactions are invisible there. Emit both.
- **Primal drops kind-6 reposts** whose embedded event isn't kind 1.
- **Amethyst** publishes the widest kind set; a feed that renders only kind 1
  is visibly shorter than Amethyst's for the same follow set.
- **Mute lists**: writing private (encrypted) NIP-51 entries makes them
  invisible to Damus and Primal, and Primal iOS wipes the encrypted `content`
  when it republishes. Obelisk keeps mutes local for now; see
  `settings/MutedAndBlocked.tsx`.

### Outbox (NIP-65)

`loadProfileFeed` starts the configured relays immediately while discovering
the author's NIP-65 **write** relays. Only additional public destinations
receive a second request. **Following** starts on every selected social relay
and streams results while slower relays answer. **Global** uses those same
destinations without author discovery.

If a relay explicitly rejects an oversized author filter, Following can retry
with fewer authors on that relay. Read signed kind 10002 lists for up to
2,000 authors in groups of 250 on at most two responsive sources. Keep the
newest per author (lower event ID breaks ties) and intersect write hints with
the selected destinations. Retry up to four rejecting relays with at most
100 authors each, 50 per request. Discovery and recovery each have a 1.8 s
budget. Cache lists for 15 minutes and misses for one minute, in memory for
this account and selection only. A quota, access denial or timeout does not
start discovery or request authentication.

Results stay marked partial after a rejection: some authors may have no
usable list or fall outside the budget. Manual retry uses the same cursor
and merges by ID, preserving displayed rows. Changing accounts or feed
sources cancels the previous work. An author available only outside the
selected set can still be missing from Following.

---

## 5. Surfaces

- **`FeedScreen`**: Following / Global tabs. Desktop: rail tile directly
  below the DM arrow (`View = { kind: 'feed' }`). Mobile: a real top-level
  tab after Servers and DMs, before You. Search and inline readers retain
  the original feed scroller; media uses the same pending and retry controls.
- **`NostrProfile`**: the same feed scoped to one author, plus
  posts/replies/media/articles tabs and follow. Public profile pages seed
  the same feed with server results and use manual paging for footer access.
- **`NoteCard`**: shared row. Reply, repost, quote, react, zap, ⋯; per-kind
  rendering (reposts resolve their target, long-form is a card, highlights are
  attributed quotations, picture notes size themselves from `imeta`).
- **`NoteThread`**: the selected post and parent chain use the shared
  [reference reader](#opening-a-reference). `fetchThread` loads replies.

Once rows are present, new notes are buffered behind a "N new notes" pill
until the reader reveals them or refreshes. The pending window is bounded to
50 events. There is deliberately no auto-merge at the top and no
refresh-on-scroll-to-top. Both existed, and both moved the list under
whoever was reading it: `showPending` runs the buffer through `mergeNotes`,
which re-sorts everything, so a note arriving while you were on row three
reshuffled the rows above it, and scrolling back up to re-read something
replaced the page it was on. `applySort`'s settling window is bounded
(`SETTLE_TICKS`) for the same reason: "Top" used to re-rank every four
seconds for as long as the feed stayed mounted.

### Liking a public post

For a signed-in reader, one tap on the heart requests one public NIP-25 `+`
reaction to the original post, including when viewed through a repost. The
bridge uses the current signer. Extensions and remote signers decide when to
ask for permission. `quiet` suppresses the activity bar for this action; the
signer request stays interactive. `mode: 'replace'` limits delivery to the
configured **Feed relays**. Anyone reading the reaction can identify the
account and post. A like is free. Zaps and channel reactions have separate
controls and routing. Guests still see the sign-in prompt.

A saved feed page omits signatures. Before asking the signer, Obelisk checks
the displayed post against its signed original, recovering it by ID from the
reader's feed relays if necessary. A public link can suggest additional relays
for opening that link only. Its hints never change where likes are sent.

`NoteActionRow` subscribes by original ID, account, session generation and
feed relay set. All copies share the immediate heart and one increment.
Repeated taps cannot start another request. A relay acknowledgement confirms
the like. Refusal or delivery failure restores the previous state and allows
a retry. Local feedback leaves ranking, scroll, playback and carousel position
alone. See **Learn > How Obelisk works** for the reader-facing explanation.

### Guarding what reaches a feed

Relays and coalesced queries can deliver unexpected events. Guarding by author
is not enough: `fetchInterests` (kind 10015) and the starter-pack query
(30000/39089) ride the same sockets, and a kind-10015 list reached the feed
and rendered as "this client can't display this note yet". Every page merge
goes through `filterForSource` (`feed.ts`), kind **and** author, not just
the live tail.

### Public profiles and counts

`profile-reads.ts` shares public relay connections and identical lookups.
It retains useful results after a 250 ms collection window or a 2.2 s
deadline, with a bounded 45 s cache. Connections close after 30 s idle.
The sidebar streams separately. No login, signature or group relay is needed.

The public `/p` page uses the site grid, lime lighting and shooting stars
behind the profile. Reduced motion keeps the static lighting without a
canvas loop. The foreground and feed stay independent of the effects.

`NostrProfile` mounts its count row only for `/p` and for in-app hosts
that opt in with `mainView`: a phone profile (including You) or an expanded
desktop profile. The compact desktop pane does not opt in. The row calls
`/api/profile-counts?pubkey=<hex>` only when it becomes visible.
Following counts distinct valid `p` tags on the newest returned kind 3.
Followers is an estimate: the larger valid NIP-45 COUNT from Primal and
Damus, never their sum. Relays have overlapping and incomplete indexes.
Unavailable figures show a dash, not zero. Complete results are reused for
two minutes server-side. User cards, search rows and OG images never ask
for these counters. See [profile preview cards](../architecture/i18n.md#seo).

Following and Followers are inline buttons below the profile links.
Opening one requests `/api/profile-connections`
with `pubkey`, `list` and a numeric `cursor`, without credentials or a signer.
Following pages through the deduplicated contacts in published order. Followers
reads matching signed kind 3 events (`#p`) from Primal, Damus and nos.lol.
It pages backwards by timestamp, keeping returned ties together. Pages target
20 people. Relay limits, stale lists and missing events can change which names
appear, so the dialog explains why the estimate can differ. The client merges
rows by key and keeps earlier pages during retries. Missing metadata falls back
to a shortened npub. Select a person to open their profile, or use Back to
dismiss just the list.

---

## 6. Adding to this surface

1. Decide the relay tier first. If it isn't DMs and isn't NIP-29, it's social
   and it uses `socialRelays()`, never `useConfiguredRelays()`.
2. Put any new tag construction in `publish.ts` and assert it in
   `publish.test.ts` against a named client behaviour.
3. If a new kind should appear in feeds, add it to `FEED_KINDS` **and** give
   it a `renderModeFor` case; otherwise it requests over the wire and then
   renders as "unsupported".
4. Cache anything that benefits from instant first paint via `cache.ts`, and
   confirm the key includes the relay set.


## Public viewer composition

The note and profile pages own their `viewer` translation scope and BridgeRoute directly; hashtag pages own the narrower `hashtag` scope. They remain dynamic documents with nonce-bearing framework scripts. Server-rendered content and metadata can be read before hydration, while signed-in interactions stay in client islands.

`ViewerSidebar` keeps the author cards below the fixed navbar while the reader scrolls a profile or note in the desktop grid. A tall sidebar scrolls within the available height. On narrower screens it follows the content in normal document flow. The viewer documents request `no-transform` so the CDN preserves NIP-05 addresses in posts and author lists during hydration.

`ViewerLogin` sits inside each page's bridge. For guests, Follow (people or hashtags), Reply, Repost, Like, Zap, Mute, Block and Pay on an embedded invoice open one lazily loaded `LoginModal`. Reading a note via its body or timestamp, viewing media and sharing or copying a public link stay available.

A tap during session restoration opens the dialog only if restoration ends without an account. Closing the dialog or signing in keeps the page in place. The viewer never replays the tap. After sign-in, follows still wait for the account's contacts or interests to load, moderation uses that account's own lists, and invoice payments still require explicit confirmation.

Shared author sections live in `src/components/social/viewer/AuthorDetails.tsx` and `AuthorDetailsSection.tsx`, with the reusable client `FollowButton.tsx` beside them. AuthorDetails is display content, not a React context or provider. The notes route retains its route-specific `NoteViewerClient.tsx`; it does not export author UI for other routes to import. See [route ownership](../architecture/README.md#documents-scopes-and-providers) and [UI conventions](../ui/conventions.md#component-files).
