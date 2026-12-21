# Channel permissions

Open the channel gear or hold a channel in the phone list. The phone menu includes **Copy link** and, for authorized accounts, **Channel settings**. This works for voice rooms without joining a call. The controls reflect your active account on the current relay. Browsing the channel or role list does not sign a role change. If a creator was demoted, a current admin must promote them again. Display badges in relay appearance settings do not grant access.

| Role | What it means here |
|---|---|
| Channel admin | Manage access, membership, roles and settings. Keep at least one admin. |
| Channel moderator | Change the name, description and picture of this channel only. |
| Member | Participate under channel rules. Announcement posting may be limited to admins. |
| Banned account | Cannot join or post here. Public history is still public. |

On a relay advertising channel moderation v1, the **Members** section shows counts and a searchable roster. Select a role to filter people; select it again to clear. Search by name or npub. Find a person, choose **Make moderator**, review the scope, then confirm. Choose **Remove moderator** to revoke. Promotion to admin replaces the limited grant. A relay-wide moderator or relay admin also has editing access to visible public channels, even without membership. The list marks inherited editing for known members, but cannot list nonmembers from the relay's fingerprints. Revoking a channel grant does not remove independent relay access. Private channel editing requires a channel grant. Relay admins can read private channels.

**Kick** removes membership. On an open channel the person can come right back. **Ban** prevents joining and posting until an admin selects **Lift ban**. Unbanning does not restore roles or private membership. A private channel stops serving history to removed members, even their own posts. Already downloaded copies may remain. These actions concern channel access; live-call controls are separate.

## When a change does not appear

- Check the account and relay. The relay decides each write. If access changed while editing, reopen settings to see current permissions. The limited form sends only three presentation fields and never republishes an SFU pin.
- A channel join acknowledgment can mean the request is pending. The bridge reads the latest membership list directly from the active relay before sending a first message. If membership is unconfirmed, keep the draft and check with an admin. An invalid, expired or spent code needs a new invitation. Community invitations use a separate protocol.
- If you switch relays while approving a channel signature, the bridge cancels the publish. Return to the intended community before trying again. This keeps invitation codes and moderation decisions on their original relay.
- A channel denial is local to that action. Do not repeatedly approve sign-in requests or change the whole relay's admission policy. A last-admin error means someone else must first be promoted.
- On older relays, channel-specific moderator and ban controls are hidden. See the [relay contract](https://github.com/obelisk-app/obelisk-relay/blob/batch/2026-12-17-staging/docs/channel-moderation.md) for event formats, debugging and rollout order.
