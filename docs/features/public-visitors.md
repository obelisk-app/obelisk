# Trying Obelisk Public

Sign in with a Nostr account and open Obelisk Public. If the server admits you as a visitor, the composer shows your remaining messages and how long they last. You can keep reading when you reach a limit. An invitation can grant full access on the same account. This setting only applies to `wss://public.obelisk.ar`.

Visitors can post short text without links or files in open public text channels and react to messages. The initial allowance is 10 messages and 20 reactions per rolling day, with 30 seconds between messages. Duplicate posts and high activity from one network can trigger a wait. If the server requests a browser check, open it from the dialog, complete it and retry your draft. The check never asks for a private key.

The visitor dialog shows your public address. Use **Copy npub** to paste it into a message to an admin, or **Share** to choose an app. Browsers without a share sheet copy the same address. You choose where to send it. Never share your private key.

When Public reports that it could not reserve a slot (`visitor:unavailable`), the draft stays in the composer and the allowance is unchanged. Try again later. A quota or cooldown notice gives the wait time separately.

## Client behavior

The page hub observes the private `obelisk-visitor` notice only after a successful NIP-42 exchange for the active identity on Public. It clears that state on promotion or disconnect. Visitors sign a NIP-40 expiration on each channel message and reaction, with one minute of clock tolerance. The relay enforces permissions and limits. The draft stays until a successful acknowledgment. Rejection of one post keeps the connection available for reading.

Temporary messages and reactions are excluded from the persistent channel cache. Their previews are omitted from desktop notifications. The timeline, reply drafts, mention cards and open searches retire expired entries. External copies may survive. The feature does not grant membership, change the selected relay or authorize a new signer operation for read synchronization.
