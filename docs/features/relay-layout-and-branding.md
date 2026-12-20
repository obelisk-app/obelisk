# Relay layout and branding

Two NIP-78 (kind 30078) replaceable parameterized events let admins control
what every user sees for a given relay:

- **Layout**: categories + channel ordering. `src/services/relay/channel-layout.ts`
- **Branding**: relay icon, banner, display name, description.
  `src/services/relay/relay-branding.ts`

Branding accepts the NIP-11 operator identity. Layout also supports a relay-signed snapshot when the server advertises delegated editing.

Server media favorites use the same operator-author model, but they are stored as
NIP-51 `kind:30030` emoji-set events instead of NIP-78. See
[media-packs.md](media-packs.md).

## Relay picker

On mobile, the active relay name above the channel titles opens a vertical
rotating card deck. There is no lateral relay list. Desktop keeps its relay
rail and does not show this picker.

The deck follows the Nostr WoT wallet connection wheel: its continuous position
is animated frame by frame through a circular path, with bounded dragging,
velocity-aware snapping and cubic easing. Swipe vertically, use the mouse
wheel, arrow keys, or the previous/next buttons to browse. Tapping a rear card
brings it forward; tapping the settled front card switches relay and closes
the picker. With two relays the rear card has an extra vertical offset so it
remains visibly available at rest. Add relay is available inside the picker.

Cards display operator banners, names, descriptions and background mention
counts. Only the active relay subscribes to branding; other cards use cached
branding from previous visits, with a colored fallback until a banner is known.
The picker does not open group subscriptions on other relays.

## Storage

| What | Kind | d-tag |
|---|---|---|
| Layout | 30078 | `obelisk:layout:<relayUrl>` |
| Branding | 30078 | `obelisk:branding:<relayUrl>` |

Layout tags:

```
["category", catId, name, position]
["channel",  channelId, catId|"", position]
```

Branding tags: `["icon", url]`, `["banner", url]`, `["name", text]`,
`["description", text]`.

## Who can edit (the "authors" set)

The operator is the validated NIP-11 `contact` npub, falling back to `pubkey`.
On older relays this identity controls the layout. With NIP-11 `channel_moderation`
version 1 and `signed_layouts: true`, the relay checks the authenticated signer
against its current administrators and configured moderators. Public editor
fingerprints let the PWA show the category editor directly from the desktop gear
or the phone server menu. Channel grants and badges confer no server permissions.

The relay signs the accepted layout. Clients read that service signature and
legacy operator layouts, never arbitrary moderator events. Latest timestamp wins,
then lowest event ID. Editors should reload before overwriting concurrent changes.
Branding, roles and media stay operator-only. The new protocol is pending relay QA.

## Security boundary

The client gate prevents accidental access and rejects untrusted display
settings, but it is not a substitute for relay authorization. NIP-29 member
and role commands are signed by the client and must be authorized by the
relay; a modified client can always attempt to publish them.

## Code map

```
src/services/relay/channel-layout.ts         subscribeLayout(relay, authors[], cb)
                                  publishLayout, applyLayout, relayOperatorAuthors
src/services/relay/relay-branding.ts         subscribeBranding(relay, authors[], cb)
                                  publishBranding
src/hooks/relay/channel-layout/   useChannelLayout(relay, authors[]), the editor
src/hooks/relay/branding/         useRelayBranding(relay, authors[]), the form
src/hooks/relay/operator/         useRelayRoles, useRelayEmojiSet,
                                  useRelayOperatorPubkey(relay), useRelayOperatorData
src/app/[locale]/app/desktop/DesktopShell.tsx      Sidebar - gates the server settings gear
                                  and relay-wide modals
```

## Operator UX

1. Log in with the validated operator identity advertised by NIP-11.
2. Open `/app`, select the relay.
3. In the sidebar header, click the gear next to the connection dot.
4. Edit and **Publish**. The replaceable event lands on the relay; every
   client subscribed via `useChannelLayout` / `useRelayBranding` updates
   immediately.

If the gear does not appear, set NIP-11 `contact` to the operator npub (or
`pubkey` to the operator hex key) and reconnect.
