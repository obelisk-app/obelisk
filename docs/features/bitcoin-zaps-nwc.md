# Bitcoin zaps and invoices

Obelisk Web supports **zaps** on channel messages, people and [public posts](#public-posts).
The **Pay** button handles BOLT11 invoices posted in a channel. These actions
share the same wallet path.

## Zap presets and commands

Emoji reactions are free, including ⚡, 🔥 and 💎. Tap your own reaction again
to withdraw it with a NIP-09 deletion. Recent reactions use [encrypted channel
sync](../architecture/read-state.md) independently of composer history.

On desktop and mobile, choose **Zap** to see the recipient, Lightning address,
amount, comment and wallet. Settings > Wallet configures the amount shortcuts
in this dialog (⚡ 21, 🔥 210 and 💎 420 sats by default). Selecting a shortcut
only fills the amount. The final **Zap N sats** button confirms payment.

`/zap <npub|nprofile|hex|@mention>` opens the same dialog. `/zap @person 21
thanks for the help` prefills the amount and optional message. `/zap` and
`/zap 21` infer the recipient from the reply or last eligible channel message.

The separate sats button opens read-only details. Markers and receipts for
the same invoice count once, with the receipt taking precedence. The active
relay supplies these events. Both must reference the message and its author.
A receipt must include a matching signed request and invoice amount. The
details distinguish amounts announced without receipts. Neither a client
announcement nor an untrusted provider's receipt proves settlement; check
the receiving wallet.

All entry points share an account-and-target payment guard. Concurrent payments
are rejected; an uncertain wallet outcome locks that target until the session
ends. A paid invoice whose channel marker failed is reported as paid, with a
visibility warning, and is never automatically retried.

The login UI and wallet share `nostr-wot-sdk@3.0.2`. The login widget uses the
[reviewed Obelisk fork](../operations/nostr-wot-sdk.md) for the guided backup,
signing progress and NIP-46 pairing. Signing in does not authorize payments.

## The wallet path

`src/services/wallet/wallet.ts` is the one module that talks to a wallet.
It picks one, by one rule:

1. the account's **Nostr Wallet Connect** (NIP-47) wallet, when one is
   connected in Settings > Wallet;
2. otherwise, only for an active **NIP-07 extension session**, a **WebLN** browser extension (Alby and similar), which puts a provider on `window.webln`;
3. otherwise no wallet.

The connected wallet wins because connecting one is a choice made in this
app, while an extension is merely installed. Settings ("Payments now use:
..."), the zap modal and the invoice confirm all say which wallet will pay
(`PayingWalletNote`, `usePayingWallet`).

- `walletKindFor(account)` / `isWalletAvailable(account)`: which wallet
  would pay, without asking it anything. A sealed NWC record this page has
  not opened yet counts.
- `connectWallet(account)`: the connected NWC wallet (opening its sealed
  record first if needed), else WebLN for a NIP-07 session after `enable()`, else `null`. It
  returns `{ kind, pay(invoice) }`.

Both backends take only the invoice, so an invoice that sets no amount
cannot be paid here; the card says so instead of offering Pay.

Nostr identity and Lightning wallet are separate capabilities. A bunker/Nostr Connect or local-key identity never implicitly opens a browser wallet: connect an NWC wallet for that account. Wallet selection reads the shared session owner, refuses stale/different accounts, and checks it again after wallet loading or extension permission and immediately before payment. A completed payment remains paid even if the account changes afterward; its chat marker is then skipped. Retained NWC payment handles are also retired when the wallet is disconnected or replaced.

## Nostr Wallet Connect

### Connecting

Settings > Wallet (desktop sidebar; on the phone, the preferences screen).
The person pastes the `nostr+walletconnect://` link their wallet gives them.

- While typing, the link is checked locally (`parseNwcUri`, no network):
  a 64-hex wallet key, a 64-hex secret, one to three `wss://` relays
  (`ws://` only for localhost), an optional `lud16`. The card shows which
  wallet and which relay it points to.
- **Connect** reads the wallet's info event (kind 13194). The connection is
  refused when the wallet cannot be reached (`nwc-unreachable`) or the
  connection may not call `pay_invoice` (`nwc-cannot-pay`). When the
  connection may call them, `get_info` gives the wallet's name and
  `get_budget` its spending limit for this app; both are optional.
- A short warning sits above the field: connecting lets Obelisk spend from
  that wallet up to the limits set in the wallet, and anyone with the link
  can do the same.
- Connected, the card shows the wallet, the relay, the budget when the
  wallet reports one, whether the connection is stored, and Disconnect.

### The protocol (`@nostr-wot/wallet/nwc`)

The published SDK owns URI validation, protocol encryption, requests, response validation, and payment outcomes. Its client never opens a socket: Obelisk supplies the account-bound RelayHub transport. One call:

1. read the info event once; use NIP-44 (`nip44_v2`) when its `encryption`
   tag offers it, else NIP-04 (a wallet with no tag speaks only NIP-04);
2. open a live REQ for the answer (kind 23195, from the wallet, `#p` the
   client key, `#e` the request) and wait for EOSE: the answer is
   ephemeral, so a REQ opened late would miss it;
3. publish the request (kind 23194), signed by the connection's client
   key, with an `expiration` tag, so a wallet that receives it after the
   app stopped waiting does not act on it;
4. resolve with `result`, or reject with an `NwcError`.

Timeouts: 8 s for the info event, 60 s for `pay_invoice`, 12 s for the
other calls. NIP-47 error codes become the app's error codes
(`codeForWalletError`), translated in `errors.codes`:

| Wallet says | Code | Reader sees |
|---|---|---|
| `INSUFFICIENT_BALANCE` | `wallet-insufficient-balance` | Your wallet does not have enough funds. |
| `QUOTA_EXCEEDED` | `wallet-quota-exceeded` | This would go over the spending limit your wallet set for Obelisk. |
| `RATE_LIMITED` | `wallet-rate-limited` | Your wallet is getting too many requests. ... |
| `UNAUTHORIZED` | `wallet-unauthorized` | Your wallet no longer accepts this connection. Connect it again in Settings. |
| `RESTRICTED` | `wallet-restricted` | Your wallet does not allow this connection to make that payment. |
| `PAYMENT_FAILED` | `wallet-payment-failed` | Your wallet tried the payment and it failed. Nothing was paid. |
| `NOT_IMPLEMENTED`, `UNSUPPORTED_ENCRYPTION` | `wallet-not-supported` | Your wallet does not support this request. |
| anything else | `wallet-failed` | Your wallet reported an error. |
| (no answer in time) | `wallet-timeout` | ... The payment may still go through: check your wallet before trying again. |
| (no relay took the request) | `wallet-relay-failed` | Could not reach your wallet's relay. Nothing was paid. |

Every `NwcError` also says whether money may have moved (`outcome`):
`not-paid` when the request never reached the wallet or the wallet
answered with an error, `unknown` when it was sent and no usable answer
came back (`mayHavePaid(err)`).

Why not the SDK's `NwcClient` (`@nostr-wot/wallet`): it opens its own
`SimplePool` unless handed one, speaks only NIP-04 whatever the wallet
advertises, waits a fixed 30 s, sends no `expiration`, and reports a wallet
error only as English text.

### Relays: through the hub, as the client key

`src/services/wallet/nwc-transport.ts` runs the connection on the page's
RelayHub (`pageRelayHub()` from the bridge's front door) as its own
identity, `nwc:<client pubkey>`, like a DM call's `ephemeral:<callId>`:

- its REQs and EVENTs never share a socket with the session, even when the
  wallet relay is one the user also browses;
- the only signer that socket can ever use for NIP-42 is the NWC client
  key, never the user's;
- it holds no AUTH lease until the wallet relay asks (a CLOSED or an OK
  with `auth-required:`); then it takes a `'wallet'` lease and
  authenticates as the client key, which the relay already sees as the
  author of every request. A relay that only sends a challenge gets no
  answer.

Disconnecting, logging out or switching account removes the identity from
the hub, with its socket and leases.

### Storage: sealed, per account

The link is a spending credential (`src/services/wallet/nwc-storage.ts`):

- sealed with the session vault (`src/lib/crypto/session-vault.ts`,
  AES-GCM under a non-extractable key in IndexedDB) and written as
  `obelisk-dex/nwc:<pubkey>` in localStorage, holding only the sealed box;
- under its own vault key, `wallet-key`, not the session's (which every
  login rotates and every logout destroys); each new connection rotates
  the wallet key;
- bound to `nwc:<pubkey>` as the AAD, so a box copied under another account
  does not open (and is erased);
- never written in the clear, never logged, sent nowhere but the wallet
  relay (inside signed, encrypted requests; the secret itself never leaves
  the page);
- deleted on Disconnect (record and wallet key) and on logout, including a
  login as another account over this one (`src/services/common/reset.ts` erases
  every record even on a page that never loaded the wallet module);
- only one account is logged in per browser, so when an account loads, any
  other account's record is erased as left over.

`useNwcWalletStore` (`src/store/wallet/nwc-wallet.ts`) holds what the UI may know:
wallet key, relays, name, budget, whether it is stored. The secret stays in
`nwc-wallet.ts`'s memory. Every entry point takes the account, and a wallet
pays only for the account that connected it (`nwcPayerFor`).

Without IndexedDB (some private modes, storage disabled) the wallet still
connects, for this visit only, and Settings says it will be forgotten on
close or reload: the same rule as an nsec login.

## Zaps

`src/services/wallet/send-zap.ts`, driven by `useSendZap`
(`src/hooks/chat/zaps/useSendZap.ts`) from `MessageZapModal` (its form,
`MessageZapDialog`, reads `useMessageZapForm`):

1. `checkZap` refuses before anything leaves the browser: no Lightning
   address, no wallet, no amount, no signer.
2. The dialog closes on a session or server change. `sendZap` refreshes the
   profile and requires the same Lightning address shown at confirmation. It
   connects the wallet and requests a NIP-57 invoice (`requestZapInvoice`)
   naming only the active relay for a channel zap. Public posts have their
   own destination check below. The callback must use HTTPS without credentials.
   Before paying, Obelisk checks the invoice format, checksum, payment hash
   length and exact confirmed millisats. The kind 7 ⚡ marker stays on the
   original relay. A session or server change skips it, even if the person
   has returned to the original server.
3. Once the payment has gone through the result is always a success. A
   marker that could not be posted comes back as `markerError`, so the modal
   never offers a retry that would pay twice.
4. `useSendZap` holds the send from the first click (a second press in the
   same tick is ignored) and, once the zap is paid, never shows an error or
   re-enables Zap, even if the confirmation toast fails.
5. When NWC reports an uncertain payment (`mayHavePaid`), or WebLN times out
   or returns an empty response, the modal asks the person to check the wallet.
   The same target stays locked for the session, even after reopening the
   dialog. A definite rejection (`not-paid`) allows a new attempt.

The LNURL callback carries the signed zap request as JSON in the `nostr` query parameter, URL-encoded exactly once by the SDK. Obelisk requires `@nostr-wot/wallet` 0.4.2 or later: older versions double-encoded it, causing providers such as LaWallet to reject the invoice request with HTTP 400 even when direct Lightning payments worked. The SDK integration test exercises the installed package with fake HTTP and wallet boundaries, so no funds move during verification.

Receipts (kind 9735) are checked with the SDK's `validateZapReceipt` in
`useMessageZaps`.

### Public posts

The bolt on a post, article or comment opens the same amount and Lightning
address review as a channel zap. A guest must sign in and tap again. Review
lists the feed relays and explains that the sender, amount, comment and target
may be public. Opening or dismissing this form requests no invoice or signature.

`ZapRecipient` separates a channel target from a public post. The public path
requires the open review, its account and session, the exact signed revision
and author, an eligible public event and the same selected feed destinations.
`verifiedActionTarget` can recover a missing signature from the reader's feed
relays. `watchPostZap` checks for changed relays, expiration, moderation and
review replacement through the last step before payment. Closing the review
cannot cancel a request already handed to the wallet.

The signed NIP-57 request identifies the exact event with `e`. Only the
reviewed feed relays are supplied for the recipient service's receipt. No
channel marker, `h` tag, group relay hint or author outbox is added. The
existing wallet and uncertain-payment locks apply across cards. A social
counter alone cannot establish settlement. `post-zap.test.ts` exercises the
installed SDK with synthetic keys, mocked HTTP, a fake bridge and a fake wallet.

## Invoices in chat

`InvoiceCard` (`src/components/chat/`) renders a posted invoice; its state is
`useInvoiceCard` (`src/hooks/chat/`), and the payment is
`src/services/wallet/pay-invoice.ts`.

- **Pay** checks what it can without the wallet (already paid, being paid,
  no amount, expired, no wallet). A refusal is shown in words; otherwise the
  card asks for one **Confirm** click showing the amount, the description
  and which wallet will pay.
- **Confirm** calls `payInvoice`, which claims the invoice in
  `src/store/wallet/invoice-payments.ts` (keyed by payment hash) before the first
  `await`. A second click, a re-render, or a second card for the same
  invoice finds it claimed. Over NWC this means one `pay_invoice` request.
- If the wallet fails, the claim is given back and the card shows the
  error through `errorText` with the fallback `chat.invoice.payFailed`.
  That includes an NWC timeout, whose message says to check the wallet
  first: a Lightning invoice settles once, so paying it again fails at the
  wallet rather than paying twice.
- Once the wallet reports the payment done, the invoice is marked paid
  before any other code runs. Nothing that fails later (the confirmation
  toast, say) can make it payable again.

The record is this tab's memory only, and it forgets who paid on logout. A
payment still in flight keeps its claim. After a reload a paid invoice shows
Pay again; a Lightning invoice settles once, so the wallet then fails rather
than paying twice. Other members do not see that it was paid: that needs an
"invoice paid" event published to the channel, which nothing sends yet.

## Tests

A fake wallet service on fake relays (`tests/support/fake-nwc-wallet.ts`,
on the hub's `FakeRelayFactory`; the test setup bans real sockets and
fetches): the SDK wallet package tests (URI and client), the app contract in `tests/services/wallet/nwc-contract.test.ts`, and under
`tests/services/wallet/`: `nwc-wallet` (connect, sealed storage scan,
reload, disconnect, logout, account isolation, no IndexedDB), `nwc-relay`
(the hub owns the socket under `nwc:<key>`, no AUTH unless demanded, AUTH
only as the client key), `nwc-payments` (NWC over WebLN, invoices and zaps
over NWC, translated wallet errors, timeouts, one `pay_invoice` for two
Confirms). UI: `WalletSettings`, `PayingWalletNote`, `InvoiceCard`,
`useSendZap`.

## Troubleshooting

| What the user sees | Why |
|---|---|
| "No Lightning wallet to pay with ..." | No connected wallet and no WebLN extension (or it was installed after the page loaded: reload). |
| "That is not a Nostr Wallet Connect link." | The pasted text is not a `nostr+walletconnect://` link with a relay and a secret. |
| "Could not reach that wallet on its relay." | The wallet's info event is not on its relay: the wallet is offline, or the link is old. |
| "That connection is not allowed to pay invoices." | The wallet created a read-only connection. Create one with payment permission. |
| "Your wallet did not answer in time ..." | The request was sent and no answer came: check the wallet before paying again. |
| No zap button on a message | The author has no Lightning address (`lud16`). |
| "No amount set" on an invoice | The invoice leaves the amount to the payer; this path cannot pay those. |
| "The payment did not go through." | The wallet refused or failed for a reason it did not name. Nothing was recorded as paid; Pay works again. |

## Roadmap

Paying invoices with no amount over NWC, balance and history, emoji zaps,
per-server zap emojis, sat leaderboards and zap splits are tracked in
[ROADMAP.md](../../ROADMAP.md#lightning).

### Diagnosing a failed zap

Unknown wallet/extension errors are shown as the provider supplied them instead of being replaced by the generic zap error; known error codes remain translated. Local development logs one `[zap]` attempt ID with connect, invoice, zap-signature, payment-provider and channel-marker stages. Logs contain only stage/status and recognized error codes, never invoices, signed events, account keys, comments or raw provider errors. Signing a zap request and approving a payment are separate operations; two of each for one attempt are not expected. No payment is automatically retried.

## Recipient freshness and provider errors

Every zap attempt revalidates the recipient kind 0 through the hub, bypassing
the display cache and sharing concurrent lookups. Incomplete lookups stop the
payment with a retryable error. The latest profile address is authoritative;
a removed address never falls back to the address captured by a dialog.
Opened profiles also revalidate on opening and window focus, at most once a
minute per author, while keeping cached data visible.

Invoice acquisition lives in `src/services/wallet/lnurl-zap.ts`. It checks
provider amount limits before signing, respects callback comment limits, and
preserves provider error reasons, including HTTP 200 error responses. The full
comment stays in the signed request. Payment and uncertain-payment guards
remain in `send-zap.ts`.
