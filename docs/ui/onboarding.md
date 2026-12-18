# Onboarding: discovery hints

Tips are off by default. After login the server screen (or desktop channel)
offers **Show tips** and **Skip** inline. Relay access problems suppress the
offer. Until a choice is made there are no dots, callouts or learning listeners.
Store version 2 remembers `pending`, `on` or `off` per account on this device.
A historical mute stays off; the former automatic default is not consent.

Following with no contacts offers the reviewed La Crypta snapshot first, even
before social relay discovery. Its 73 members include León. Obelisk adds Fabri
to the displayed selection only, leaving the signed event intact. Following is
an explicit action that merges contacts into one kind-3 publication.

They are **not** a tour. There is no forced sequence, nothing dims, nothing
stops taking clicks, and no step demands attention before you can use the
app. A control you haven't met carries a dot; arriving on its screen shows
one small card beside it; dismissing it (or just using the control) ends
it for good.

## The pieces

| File | Role |
|---|---|
| `src/constants/hints/registry.ts` | Every hint (`HINTS`): id, surface, anchor, copy keys, order |
| `src/utils/hints/registry.ts` | The hints for a surface and shell, the hint at an anchor |
| `src/store/hints/index.ts` | What this account has seen (`obelisk:hints:{pubkey}`) |
| `src/components/hints/HintDot.tsx` | The "something here" marker on a control |
| `src/components/hints/HintCallout.tsx` | The card, pinned to the control |
| `src/components/hints/HintHost.tsx` | Picks which hint is showing, one at a time |

## Adding a hint

1. Put `data-tour="<anchor>"` on the **real control**, not a wrapper: the
   callout is measured from its rect, and a full-width wrapper points the
   card at the middle of the screen.
2. Add an entry to `HINTS` with a `surface` (the screen that reveals it) and
   an `order` within that surface.
3. Add `hints.<id>.title` and `hints.<id>.body` to the `shell` module in
   **all three** languages (`src/i18n/messages/{en,es,pt}/shell.json`).
   `tests/i18n/locales.test.ts` fails the build if one is missing.
4. Optionally render `<HintDot hintId="<id>" />` inside a `relative` parent
   on the control, so it advertises itself before the screen is reached.

## Rules that keep it honest

- **A hint can never point at nothing.** `HintHost` only shows one whose
  anchor is in the DOM and laid out (`offsetParent !== null`). That is also
  why one registry serves both shells, and why conditional UI (voice off,
  no relays yet, DMs not opted into) drops its own steps with no condition
  field to maintain.
- **Using a control teaches it.** A delegated `pointerdown` marks the hint
  for whatever `[data-tour]` was clicked. Someone who already found the feed
  button is never told what the feed button is.
- **Ignoring is not dismissing.** Clicking elsewhere leaves the hint for
  next time; only "Got it", Escape, or using the control end it.
- **Muting is not seeing.** "Don't show tips" sets `mode: 'off'`, leaving `seen`
  alone, so "Show tips again" restores the whole set rather than the
  remainder.
- **Per account.** Switching accounts clears the in-memory set before
  rehydrating: zustand's `rehydrate()` merges, so without the clear a fresh
  key would inherit the previous account's "already seen" and be told
  nothing.
- **Not cache.** `clearAllClientCacheExceptSession` deliberately leaves
  `obelisk:hints:*` alone: it isn't relay-derived and can't be rebuilt, and
  clearing the cache shouldn't restart the tour.

## Replay

- Desktop: `?` → "Show tips again" (`help-popover-replay-hints`).
- Mobile: Settings → Preferences → "Show tips again" (`mobile-replay-hints`).
