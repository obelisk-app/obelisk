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
- `publish.ts` takes the reader's selected feed relays from the action context
  or preferences. `bridge.publishEvent` receives `extraRelays`, `mode: 'replace'`
  and `assertCurrent`. This keeps the active group relay out of feed writes.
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
| `thread-replies.ts` | per-relay pages for NIP-10 and NIP-22, signature and selector checks, inclusive cursors and partial results |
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
- Within a browser tab, returning to the feed restores its source, content
  filter, sort and highlights setting. Up to four scrolled feeds retain the
  loaded public events, pending posts and inclusive pagination cursor in
  memory. A position identifies the leading post or media tile and the offset
  inside it, separately per sort and highlights setting. Positions use the
  exact account, relay list, filter and Following membership of the visit.
  The same moderation rules apply on return. Account invalidation, clearing
  the channel cache and closing the tab release this memory. Reloading the
  page uses the smaller disk snapshot described below.
- On a phone, tapping Feed a second time scrolls the visible list to the top.
  It preserves pending posts behind their pill and never scrolls the list
  behind an article, search, composer or filter panel.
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

### Replies and article comments

`NoteThread` keeps the full selected post or article visible while the parent
chain and comments load independently. `useReaderStack` remembers the exact
article revision when moving into a comment from the feed, a profile or the
desktop reader. Back returns to that revision. A different account, session,
profile or feed relay set starts a fresh stack. Reply focuses the editor only
on request. The normal public reply writer still sends kind 1 with NIP-10 tags.

The inline field starts with two rows and grows with the draft up to eight.
Moving focus to the tools or review leaves the controls in place. After the
first word, **Public reply** shows the number of accounts tagged. Expand it
in either composer to inspect their known names, short public keys and the
selected feed relays. The review uses cached identities. It does not query
profiles. These are public notifications; anyone who can read the event can
see the text and tags. A rejected send leaves the draft in its open editor.

`readReplyPages` uses `querySocial` and the shared RelayHub. Each selected
relay has independent cursors for `#e` (kinds 1 and 1111) and, for an article
with one valid `d` tag, `#a` and `#A` (kind 1111). Without an article address,
`#E` finds additional NIP-22 descendants. The reader checks the filter,
signature, kind, parent and expiration before displaying a reply. It preserves
the original event. A relay hint in an incoming comment cannot add a reader.

Each request takes up to 120 events. A full page overlaps the last second
with inclusive `until`. A repeated boundary or nine full pages per selector
marks the result as limited. A failed or incomplete response retains accepted
events and offers a retry for that page. Completed selectors can page forward
independently. `useThreadReplies` keeps up to 1,000 unique IDs, reveals 24
rows at a time and cancels obsolete work. Going offline keeps available rows.
The reader distinguishes a complete empty result from a partial one.

`utils/social/thread-replies.ts` resolves one immediate parent. NIP-10 uses
the reply marker, then root, with a positional fallback for older posts.
NIP-22 uses the lowercase parent reference. A direct address comment can
apply across revisions, while an event ID names one revision. Reorder the
direct replies by newest or oldest, expand two levels inline, then open a
child to continue. Collapsed, muted, blocked, deleted and orphaned branches
never become direct replies. A timer removes expired rows. The conversation
header counts visible direct replies. Feed counts fetched by event ID credit
the immediate parent only; address-only comments can raise the thread total
without appearing in the feed count.

See `thread-replies.test.ts`, `useThreadReplies.test.ts`, `NoteThread.test.tsx`
and `engagement.test.ts` for signed examples and incomplete reads.

### Saved posts

The bookmark beside the author saves the public post shown on screen. Use
the bookmark in the feed toolbar to open **Saved**. Open a row to read the
thread, then go Back to the list and Back again to the feed. The list starts
with 24 rows, newest save first. A second tap on the bookmark removes it.
On public profile and note pages a guest tap opens sign-in. The reader taps
again after login to save. The viewer follows the current account's list and
observes changes from other tabs while the page is open.

`src/store/social/saved-posts.ts` keeps at most 500 references per account in
this browser (`obelisk:saved-posts:<pubkey>`, schema 1). A full list asks the
reader to remove an item. Each entry stores the exact event ID, author,
creation time and up to 320 characters of title or text. A later article
revision has its own ID. Sensitive posts omit the excerpt. Group events,
private messages, expiration tags and unresolved reposts are ineligible.
Muted and blocked authors are hidden. A confirmed deletion of your own post
also removes its bookmark. The list belongs to the personal data category.
It is unencrypted browser storage and survives closing the tab.

Opening the list uses cached names only. Saving never signs, publishes or
syncs a bookmark list to Nostr. A thread can use the usual signed reference
cache or request the public original from the chosen social relays. Recent
signature-free feed snapshots can reopen in memory when their content hashes
to the exact ID. `note-preview.ts` limits this to 24 snapshots, scoped by
session, account and relay set. They cannot supply signed embeds. Invalidation
clears the snapshots and an accepted signed original supersedes its copy.
Offline access to the full text depends on what remains in those caches.

Check `SavePostButton.test.tsx`, `note-preview.test.ts` and `delete-note.test.ts`
for account changes, late identities, concurrent tabs, failed writes, storage
recovery, moderation, exact article revisions and deletion results.

---

## 4. Wire format: what other clients expect

`publish.ts` is the only place tag shapes are constructed, and
`publish.test.ts` asserts them. A malformed tag is invisible locally; it shows
up as a thread that Amethyst, Damus and Primal each scatter differently.

| Action | Kind | Shape |
|---|---|---|
| Reply | 1 | Marked NIP-10. Carry the selected parent as `root`, or a valid text thread root plus the immediate `reply` ID. Include the author and up to 32 distinct, eligible inherited `p` keys. Skip hidden participants, malformed keys, aliases and inherited relay hints. Add explicit inline mentions once. |
| Repost of a text note | 6 | Embed the signed kind 1 event in `content`; `e` names the exact event and `p` the author. |
| Other public repost | 16 | Embed the signed event, keep `e` and `p`, and add the original kind in `k`. For an article with a single valid identifier, include its `a` coordinate as well. |
| Quote | 1 | `q` tag + inline `nostr:nevent…`. **Not** an `e` tag with a `mention` marker; that gets pulled into the thread as a reply. |
| Reaction | 7 | Content `"+"` for a like. NIP-25 counts a heart as an emoji reaction. Keep `e` + `p` + `k`. For an article, include `a` alongside the exact ID only when there is a single valid identifier, as for a repost. |
| Delete | 5 | `e` + `k`, own notes only. |
| Mentions | - | `nostr:` URI inline **and** the `p` tag; tags are spec-optional but they're what delivers the notification. |
| Media | - | `imeta` (`url m dim x alt`) **and** the bare URL in content. |
| Hashtags | - | lowercase `t`. |
| Content warning | - | `content-warning` **and** `["t","nsfw"]`. |

`verifiedActionTarget` checks the seven signed event fields for replies, quotes,
reposts and reactions. For a display snapshot it recovers a signature by exact
ID through the scoped reference reader. A different article revision cannot
stand in. Reposts exclude client-only metadata. The engagement query counts
both repost kinds against the referenced ID. Signing and dispatch recheck the
session, selected feed destinations, target expiration, author and inherited
reply participants. External signers receive a copy; their response must verify
against the original requested fields. A link hint cannot add a destination.
See `publish-target.test.ts`, `like-signing.test.ts`, `ReplyAudience.test.tsx`
and `engagement.test.ts` for round trips and rejected writes.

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
  when it republishes. Obelisk Web reads public mute tags, preserves existing
  ciphertext when updating them and keeps device moderation separate. See
  `nostr-bridge/lists/lists.ts` and `settings/MutedAndBlocked.tsx`.

### Outbox (NIP-65)

`loadProfileFeed` starts the configured relays immediately while discovering
the author's NIP-65 **write** relays. Only additional public destinations
receive a second request. **Following** starts on every selected social relay
and streams results while slower relays answer. **Global** uses those same
destinations without author discovery.

For Articles the Web profile applies the same author and kinds 30023 and
9802 to both requests. A failed or empty source leaves successful results
from the other intact. An author's extra public destinations are discovered
automatically for this profile read and never become write destinations.
Android Communities asks for review before a one-off visit to a different
author's published relay and limits that visit to the author and kind 30023.
See `profile-feed-outbox.test.ts`.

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
  [reference reader](#opening-a-reference). [Comments](#replies-and-article-comments)
  use the same paged reader for notes and long-form articles.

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

The lightning button opens a separate [public zap review](bitcoin-zaps-nwc.md#public-posts).
It displays the recipient, amount, optional public comment and feed relays.
Closing the review before submission leaves the wallet untouched.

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

`ViewerLogin` sits inside each page's bridge. For guests, Follow (people or hashtags), Save, Reply, Repost, Like, Zap, Mute, Block and Pay on an embedded invoice open one lazily loaded `LoginModal`. Reading a note via its body or timestamp, viewing media and sharing or copying a public link stay available.

On `/notes`, a signed-in reader can reply from the full thread seeded with the server's exact public event. Opening a child or an author uses its localized public URL. On `/p` and `/notes` the same `MessageZapModal` and runtime translator used in the app handle payment review. The smaller hashtag page links to posts without mounting that dialog.

A tap during session restoration opens the dialog only if restoration ends without an account. Closing the dialog or signing in keeps the page in place. The viewer never replays the tap. After sign-in, follows still wait for the account's contacts or interests to load, moderation uses that account's own lists, and invoice payments still require explicit confirmation.

Shared author sections live in `src/components/social/viewer/AuthorDetails.tsx` and `AuthorDetailsSection.tsx`, with the reusable client `FollowButton.tsx` beside them. AuthorDetails is display content, not a React context or provider. The notes route retains its route-specific `NoteViewerClient.tsx`; it does not export author UI for other routes to import. See [route ownership](../architecture/README.md#documents-scopes-and-providers) and [UI conventions](../ui/conventions.md#component-files).
