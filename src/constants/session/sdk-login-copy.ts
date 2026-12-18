import type { MessageKey } from '@/i18n/keys';

/**
 * Source strings passed to the fork's translation and error callbacks.
 * Never paint an unrecognized signer error (it could contain pairing data).
 */
export const SDK_LOGIN_COPY: Readonly<Record<string, MessageKey>> = {
  'Signing in': 'shell.login.sdk.signingIn',
  'Signing in…': 'shell.login.sdk.signingIn',
  'Connecting': 'shell.login.connecting',

  'Remote signer connection method': 'shell.login.signer.connectionMethod',
  'Paste private key': 'shell.login.sdk.methods.import',
  'No NIP-07 extension detected. Install the Nostr WoT extension (nostr-wot.com/download), Alby, nos2x or another Nostr signer and reload.':
    'shell.login.sdk.noExtension.error',

  '⚠️ Pasting your private key into a web page is risky. Prefer a browser extension (NIP-07) or a remote signer (NIP-46) when possible.':
    'shell.login.sdk.import.warning',
  'nsec1… or 64-char hex': 'shell.login.sdk.import.placeholder',
  'Sign in': 'shell.login.sdk.import.signIn',
  'Paste an nsec1… or a 64-char hex private key.': 'shell.login.sdk.import.invalidKey',
  'Invalid nsec': 'shell.login.sdk.import.invalidNsec',
  or: 'shell.login.sdk.import.or',
  'Upload key file': 'shell.login.sdk.import.uploadFile',
  'The .txt you saved when you created the account': 'shell.login.sdk.import.uploadFileHint',
  'No private key (nsec) found in that file.': 'shell.login.sdk.import.fileNoKey',
  'That file is too big to be a key file.': 'shell.login.sdk.import.fileTooBig',
  "Couldn't read that file.": 'shell.login.sdk.import.fileUnreadable',

  'Scan QR': 'shell.login.sdk.bunker.scanQr',
  'Action required': 'shell.login.sdk.bunker.authTitle',
  'Approve the request in your signer app, then this will continue automatically. Click to open ↗':
    'shell.login.sdk.bunker.authBody',
  'Still waiting? Some signer apps default to "scan once" \u2014 try re-opening the scanner.': 'shell.login.sdk.bunker.slowHint',
  'Generating QR…': 'shell.login.sdk.bunker.generatingQr',
  'Paste a bunker:// URI from your remote signer': 'shell.login.sdk.bunker.pasteLabel',
  'Paste a bunker:// URI from your remote signer.': 'shell.login.sdk.bunker.pasteLabel',
  'Connect': 'shell.login.sdk.bunker.connect',
};
