# Mobile navigation

The mobile shell (`src/app/[locale]/app/mobile/PhoneShell.tsx`) is a state
machine driven by `window.history`. Every visible transition between
screens corresponds to one history entry; there is no React Router,
no NavController object, just `pushState` + `popstate`. This doc is the
canonical spec for which transitions exist, which animation each one
plays, and what the history stack should look like at every step.

Read this together with [`data-system.md`](../architecture/data-system.md) (relay
subs + connection lifecycle) and [`read-state.md`](../architecture/read-state.md)
(unread cursors that the inbox screen surfaces).

## 1. Three rendering layers

```
┌──────────────────────────────────────────────────────────┐
│  ┌────────────────────────────────────────────────────┐  │
│  │ 3. Modal sheet                                     │  │
│  │    msg-actions                                     │  │
│  │    Slides up from bottom (`obelisk-sheet-up`)      │  │
│  └────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────┐  │
│  │ 2. Sub-screen overlay (`.drag-overlay`)            │  │
│  │    channel · dm-thread · profile-view · forum ·    │  │
│  │    voice-room · member-list · search · compose-dm ·│  │
│  │    settings-prefs · profile-edit · inbox           │  │
│  │    Mounts/unmounts; uses `.screen-anim` slide      │  │
│  └────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────┐  │
│  │ 1. Top-level tab carousel (`.drag-layer`)          │  │
│  │    server | dms-list | feed |                      │  │
│  │    settings-profile                                │  │
│  │    Mount on first exposure, then retain state     │  │
│  │    Roles: drag-prev / drag-curr / drag-next         │  │
│  └────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────┐  │
│  │ Bottom-nav (4 buttons + active highlight)          │  │
│  └────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────┘
```

Layer 1 keeps four stable `.drag-slot` containers. A tab mounts when first active, behind a sub-screen, or revealed during a drag or adjacent-tab animation. `useCarouselSlots` then retains its drafts and scroll position, including after cancelled swipes. Covered and offscreen slots are inert. The shell can count unread messages without mounting the DM list or Feed.

Layer 2 remounts whenever the sub-screen changes (different `key` on `.drag-overlay`). Layer 3 is a separate React subtree that mounts/unmounts on `nav.screen === 'msg-actions'`. The Zap action in that sheet opens the shared `MessageZapModal` through `useMessageZapStore`. The sats total opens read-only details. An entry saved by an older build that still names a `zap-modal` screen restores the screen under it (`restoredNav` in `url-state.ts`).

Message links from Android and shared links use `?relay=<host>&c=<channel>&m=<event>`. After the relay is approved and selected, the phone jumps to that message using the same lookup as search. A link cannot open a payment form or send a zap.

## 2. Screen catalog

### Top-level tabs (carousel slots)

| Screen | Purpose | Bottom-nav label |
|---|---|---|
| `server` | Active-relay group list + channel browser | Servers |
| `dms-list` | DM thread list with follows + recents | DMs |
| `feed` | Nostr feed (Following + Global) over the social relays, NOT the active NIP-29 relay | Feed |
| `settings-profile` | Profile editor entry + settings home | You |

`NAV_ORDER` in `src/constants/shell/mobile.ts` defines the swipe order. Keep the two conversation destinations adjacent in an Android client. Servers is the default, and the active tab has both a filled icon background and an accessible current-page state. The bar clears the bottom system inset and hides for the keyboard.

### Server controls and attention

- Tap the server name or the green Change button, or hold Servers for half a second from any tab. The picker rises into view unless reduced motion is on. Drag vertically, tap a neighboring card, use the up/down buttons, or use ArrowUp/ArrowDown/Home/End. Only the settled front card opens a server. The current card returns to the channel list. Add is separate, removal requires confirmation and the last server cannot be removed. System Back dismisses the picker first.
- The server banner groups connection/signing details on the left and Inbox, search, create and menu on the right. The Inbox bell marks mentions and replies on the active server. The picker marks pings on other configured servers.
- Header actions share a round 44px target across server artwork, channels, DMs, Inbox and back navigation. The status dot opens Connections: current server and access first, signing status, then feed relays. Manage opens the feed relay editor directly.
- `useMobileBadges` counts incoming unread channel messages from visible, followed groups and unions unread mention/reply cards by event ID. It includes background pings since the last visit, using the existing notification cache. Visiting acknowledges a server's background indicator without clearing its unread cards. There are no extra background subscriptions.
- DMs counts unread incoming messages and unopened encrypted envelopes when opted in. The Feed's pending notes stay within Feed. Visible counts cap at `99+`; accessible descriptions include the actual number.
- The Inbox is a review screen with separate Mentions and DM streams. Mark read applies to the selected stream. Old `?s=inbox` links seed Servers behind the Inbox so Back returns to the channel list.

### Profile and preferences

- The profile picture straddles the banner edge, scaling from 88px to 112px (104px at 390px). Tap the Nostr address to copy it. Copy npub lives in the profile menu. The website and Lightning address each have a line below the bio.
- Settings, the current account and More sit in a row above your cover. Other people's profiles have Back and More in that row. Edit profile sits beside your avatar, just below the cover. To switch accounts, confirm sign-out and use the normal login flow. This clears drafts and disconnects the wallet. Cancel or Back leaves the current session in place.
- Tap You again or use the upper-right arrow after scrolling down to return to the top of your own profile. Switching tabs preserves your position. The floating pencil opens the same editor on You and Feed. Developer settings open as a Preferences detail screen.
- Open Add a community from the server menu or picker. The directory uses `NEXT_PUBLIC_RECOMMENDED_RELAYS` or the deployment's own default relays. Membership recovery preserves the local tile order set by desktop drag or the context menu.
- Preferences groups app controls, communication, account and privacy, and advanced actions. Language uses its own full row. Opening a detail mounts just its controls, and Back restores the list position. Opening invitation settings still requires a separate action to request a signature.
- With DMs off, the DMs tab offers device opt-in. Enabling message delivery and unlocking message contents are separate actions.

### Sub-screens (overlay layer)

| Screen | Default parent | Typical entry points | Notes |
|---|---|---|---|
| `channel` | `server` | server (channel list) | NIP-29 group chat |
| `inbox` | `server` | server banner bell | mentions, replies and direct message notifications |
| `voice-room` | `server` | channel header, server, jump-to-voice | mesh or SFU |
| `forum` | `server` | server (publications-kind group) | publications feed (the route id keeps the `forum` wire name) |
| `member-list` | dynamic | channel, voice-room | group members |
| `search` | dynamic | channel, server, inbox | message search (NIP-50) |
| `dm-thread` | `dms-list` | dms-list, compose-dm, inbox (reply) | 1:1 DM |
| `compose-dm` | `dms-list` | dms-list | new DM picker |
| `profile-view` | dynamic | inbox, channel, dm-thread | view user profile |
| `settings-prefs` | `settings-profile` | settings-profile | preferences |
| `profile-edit` | `settings-profile` | settings-profile | edit own profile |

"Dynamic" parents track the screen the user came from at navigation
time (stored in `nav.parentScreen`). Static parents fall back to
`SUB_TO_NAV` (`src/constants/shell/mobile.ts`) when the dynamic field is null (e.g.,
cold deep-link reload of `/app?u=<pubkey>`).

### Modal sheets (top layer)

| Screen | Default parent | Entry point | Notes |
|---|---|---|---|
| `msg-actions` | dynamic | long-press on message | floats over base screen, base never animates underneath |

The sheet keeps the underlying screen mounted (the sub-screen
overlay's `key` is derived from `nav.baseScreen`, so opening it
doesn't remount the screen below). It pushes a history entry but is
**not** encoded in the URL; opening it doesn't change the address bar.
Zapping is not a sheet: see §1.

### Guest screens

| Screen | When |
|---|---|
| `login` | Pre-login; renders `<LoginModal>` directly, no carousel |
| `profile-setup` | First-run after login; not part of nav state |

These exist in the `ScreenName` union but are not reachable through
the carousel; they're rendered by the logged-out branch of
`PhoneShell` (`PhoneShell.tsx:~5634`).

## 3. Hierarchy and parent resolution

The "parent" of any sub-screen is the screen the user came from. We
track it in two places:

1. **Dynamic**: `nav.parentScreen`, set at `pushNav` time by every
   opener (`selectGroup`, `selectPeer`, `openProfile`, `openMembers`,
   `openMsgActions`, `openZap`). This is the truthful answer for the
   current session.
2. **Static**: `SUB_TO_NAV` in `src/constants/shell/mobile.ts`, a fallback for
   the cold-deep-link case where the user lands on `/app?u=<pubkey>`
   directly. `urlFor` does encode the parent under `pr`, but a
   bookmark from an old build won't have it.

The resolved parent is what drives:

- The active bottom-nav highlight (`isActive(tab) ⇔ resolveParent(nav) === tab`)
- The swipe-neighbor calculation (`neighborsFor`)
- The horizontal-swipe target (`decideSwipeNav`)

`resolveParent` follows the recorded parent and then the static map until it reaches a top-level tab. For example, `profile-view` opened from `inbox` resolves to `server`. The header back arrow follows the immediate predecessor in history.

## 4. Navigation triggers and animations

| Trigger | From → To | Animation | History op |
|---|---|---|---|
| Open sub-screen (`selectGroup`, `selectPeer`, `openProfile`, ...) | tab → sub, or sub → sub | mount overlay | `pushState` |
| Header back arrow (`backFromChannel`, etc.) | sub → predecessor | restore previous screen | `history.back()` |
| Bottom-nav: different tab | tabA / subA → tabB | adjacent: 180ms in NAV_ORDER direction; distant: immediate | `pushState` (target root) |
| Bottom-nav: same tab while on sub-screen | subA → tabA (bare) | overlay slides right, 180ms | `replaceState` (sub entry becomes the bare tab) |
| Bottom-nav: same tab while bare | tabA → tabA | none | no-op |
| Swipe horizontal commit | tabA / subA → adjacent tab | drag-layer carousel translate 180ms, direction follows swipe | `pushState` |
| Swipe horizontal revert | unchanged | drag-layer translate back to 0 (180ms) | none |
| Profile gear | settings-profile → settings-prefs | mount overlay | `pushState` |
| Open `msg-actions` | sub → sheet | `obelisk-sheet-up` 280ms; underlying screen does not slide | `pushState` |
| Close sheet | sheet → base | sheet-down; underlying screen does not slide | `history.back()` |
| Browser back on guard sentinel | guard → guard | exit toast (`"Press back again to exit"`) | re-pushes current nav |
| Browser back, second within 2 s on guard | guard → landing | none | `router.push('/')` |

- **Sub-screen mounts** replace the overlay content without replaying a horizontal slide.
- **Carousel tab switches** translate `.drag-layer` imperatively via
  `dragLayerRef.current.style.transform`. This avoids re-mounting any
  of the four top-level screens; only their CSS role-class flips.
  Used for both swipe-commit *and* bottom-nav tap-switch so the two
  feel identical.
- **Sheets** use their own `.sheet-host` markup with a separate
  vertical keyframe. The base layer is forcibly suppressed
  (`suppressSlideRef.current = true`) so it doesn't double-animate.

## 5. History stack invariants

```
┌─────────────────┐
│ index 0: guard  │ ← sentinel, state.guard = true, URL matches parent or current
├─────────────────┤
│ index 1: parent │ ← (only if deep-link starts on a sub-screen)
├─────────────────┤
│ index 2: current│ ← user's actual screen
└─────────────────┘
```

- One entry per visually-distinct state change (a no-op nav must not
  push).
- The guard entry sits behind everything and is **never** popped past.
  First back-press lands on it, the listener re-pushes the user's
  current nav and arms a 2-second exit window.
- The relay-switch effect mutates the URL only
  (`replaceState(currentState, '', newUrl)`) and never adds entries.
- The seed-history function (`buildSeedHistory` in `swipe-nav.ts:99`)
  produces exactly `[guard, parentTab?, currentScreen]` based on the
  parsed URL.
- Same-tab-from-sub-screen taps replace the current entry rather
  than pushing a new one. This is what fixes the "press back twice"
  bug: the back stack from the bare tab leads where it would have
  led before the user entered the sub-screen.
- Sheets push entries but are not URL-encoded. Closing a sheet pops
  one entry and returns to the underlying screen without re-rendering
  it.

## 6. Tab state and conversation history

Taps and swipes land on a tab's root. From a channel, swipe to DMs and back to return to the channel list with its scroll position intact. System Back instead follows history and can restore the channel. A tab switch clears the active conversation so a hidden thread cannot mark new messages read.

For adjacent switches the overlay travels with the leaving tab. After 180ms the shell commits the target root and clears the transform. With reduced motion, tab taps and swipe releases skip the animated transition.

Rapid taps share a single `tabAnimTimerRef`; a new tap cancels any
pending cleanup timer from the previous animation so its
`setIsDragging(false)` doesn't interrupt the new in-flight motion.

## 7. Animation timing and cleanup

- `slideDir` is cleared by an `animationend` event listener on the
  active `.screen-anim` element, not a timer. This makes rapid
  re-navigation safe: each animation runs to completion or is
  replaced by a new one on a freshly-mounted overlay element.
- `suppressSlideRef.current = true` is the only legitimate way to
  skip a screen-anim slide. The flag is set by:
  - Settings sub-tab switch (lateral animation reads as broken).
  - Drag-layer commit (the carousel already animated the screen
    into place).
  - Sheet open (the underlying base must not laterally slide).
- After the drag-layer transition ends, a `useLayoutEffect` clears
  the inline transform on `.drag-layer` and resets `suppressSlideRef`
  + `slideDir` in a `requestAnimationFrame`, so the next render
  starts from a clean state.
- The server wheel also honors reduced motion and settles immediately.

## 8. Common pitfalls (failure modes seen in the wild)

- **Redundant `pushState` for the current screen.** Tapping the active
  bottom-nav tab used to push another identical entry, doubling
  back-presses. Fixed by the same-tab no-op + replaceState branch in
  `onTabPress`. **Don't reintroduce this** for new nav triggers.
- **Calling `pushNav` from inside the `popstate` handler.** The
  handler should only `setNav` to mirror what `e.state.nav` says.
  The single exception is the guard re-push.
- **Compounded animations.** Translating `.drag-layer` *and* applying
  `.slide-forward` to the new `.screen-anim` produces a stuttery
  double-slide. The drag-layer commit must set `suppressSlideRef`
  before the new sub-screen mounts.
- **Static parent for cross-context screens.** `profile-view` from
  Inbox belongs to Servers; from Feed it belongs to Feed.
  Always go through `resolveParent(nav)`; don't
  shortcut to `SUB_TO_NAV[nav.screen]`.
- **Forgetting to thread `parentScreen` through a new opener.** Any
  new sub-screen entry point must stamp `parentScreen:
  navRef.current.screen` at push time. Without this the new screen
  inherits whatever the static fallback decided, which is usually
  wrong for cross-tab entries.

## 9. Where the logic lives

```
src/app/[locale]/app/mobile/
├── PhoneShell.tsx       (the frame: login or the carousel, BottomNav,
│                         sheets; its view model is `usePhoneShell`)
├── mobile-shell.css     (.drag-layer, .drag-slot.*, .drag-overlay,
│                         .screen-anim slide keyframes, sheet keyframes)
├── carousel/            (MobileScreensHost: the slots; TopLevelScreen: the
│                         four retained tab slots; MobileScreenBody: the
│                         sub-screen for `nav.screen`)
├── chrome/              (BottomNav, the voice status slot)
├── common/              (NameAvatar, shared by screens and sheets)
├── rail/                (the relay rail and server banner)
├── screens/<screen>/    (one folder per screen: channel, dm, forum, inbox,
│                         login, profile, search, server, settings, status, voice)
└── sheets/<topic>/      (account, channel, forum, layout, message, relay)

src/utils/shell/mobile/  (the pure navigation rules, no React)
├── url-state.ts         (NavState shape, urlFor/parseUrl, initialNav)
├── swipe-nav.ts         (NAV_ORDER, SUB_TO_NAV, resolveParent,
│                         neighborsFor, decideSwipeNav, decideSnap,
│                         buildSeedHistory)
├── carousel-slots.ts    (slot roles, which nav has a body or an overlay,
│                         swipe axis, rubber band)
├── bottom-nav.ts        (active tab, badges, hint surfaces, when to hide)
├── swipe-target.ts      (which touch targets never start a swipe)
├── labels.ts            (channel header halves, time of day, reply quote)
└── ...                  (the screens' own shaping: avatar colours, channel
                          rows and lists, DM lists, member sections, ...)

src/services/shell/mobile/  (what the phone screens and sheets do to the
                             page: reply and react events, clipboard, the
                             relay menu, game cards, inbox read cursors)
```

SheetHeader and SheetActions live beside Sheet in `src/components/ui/overlays/`; their BackButton lives in `src/components/ui/buttons/`. The phone stylesheet still owns their visual recipes, while shared feature sheets no longer import UI primitives from the app route tree.

The shell's hooks live in the hooks layer, `src/hooks/shell/mobile/`, in the
same sub-folders: `nav/` (`usePhoneShell`, the shell's view model, over
`useMobileNavState`, `useMobileNavActions`, `useMobileHistorySync`,
`useMobileShellEvents`), `carousel/` (`useScreenCarousel`,
`useCarouselDrag`, ...), `chrome/` (`useKeyboardInset` for the
visualViewport keyboard inset), `rail/`, `screens/` and `sheets/` (one
view-model hook per screen or sheet, `use<Component>`). Their tests are
under `tests/hooks/shell/mobile/`; `tests/utils/shell/mobile/swipe-nav.test.ts` covers
the swipe decisions.

When you add a new screen or transition, the order of operations is:

1. Add the `ScreenName` to `src/utils/shell/mobile/url-state.ts`.
2. Decide its parent context: static (add to `SUB_TO_NAV`) or
   dynamic (thread `parentScreen` through the opener).
3. Add it to the screen catalog table in this doc.
4. Add its navigation row to the trigger table in Section 4.
5. Render it in the switch in `carousel/MobileScreenBody.tsx`.
6. Add a test case covering the new trigger (`tests/utils/shell/mobile/url-state.test.ts` for the URL
   state, a test under `tests/app/[locale]/app/mobile/` for the screen).


## Transient exit feedback

The back-to-exit prompt is produced by `useMobileHistorySync` and displayed by the root ToastStack rather than a phone-only overlay. Its two-second display lifetime is separate from the history guard's exit-arming state. The hook owns cleanup when navigation, account/relay state or mount lifetime changes. See [feedback ownership](README.md#feedback-ownership).

## Responsive destination handoff

The phone stack and desktop panes remain distinct layouts. Both use `url-state.ts` for channel, feed and DM destinations; `src/utils/shell/desktop/navigation.ts` maps those destinations into the desktop view. Desktop preserves an inherited phone-only screen in history while showing its available parent (the associated channel or DM, the feed, or the server view). Resizing back restores that screen until the user explicitly chooses another desktop destination, which replaces the inherited state and clears obsolete query parameters. Desktop skips the phone exit sentinel when navigating Back.

Phone history entries carry `phoneHistory` so a viewport remount reuses the existing stack rather than adding another guard and parent. The first phone visit still seeds that stack. Desktop retains custom history fields when updating its destination. Desktop reader stacks, article panes and profile panes remain local to that shell; their open state does not transfer across the breakpoint.
