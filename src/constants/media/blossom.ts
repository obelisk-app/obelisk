/**
 * Media: blossom. Values the code in `services/media/blossom.ts` reads, kept
 * here so every reader imports the one copy.
 */

/**
 * Public media, tried in order. Keep public signup independent of the
 * storage allowlist on blossom.obelisk.ar and of relay membership.
 * Measured 2026-10-26: blossom.band and blossom.primal.net both answer a
 * signed BUD-02 `PUT /upload` with 200 and `Access-Control-Allow-Origin: *`.
 * nostr.build is not here: its `OPTIONS /upload` preflight carries no
 * `Access-Control-Allow-Origin`, so a browser can never upload to it (and
 * it answers a BUD-02 `PUT` with an HTML page).
 */
export const BLOSSOM_SERVERS = [
  'https://blossom.band',
  'https://blossom.primal.net',
] as const;

/** The third destination is for public images only. Keep the UI in sync with this exact order. */
export const BLOSSOM_IMAGE_SERVERS = [...BLOSSOM_SERVERS, 'https://blossom.yakihonne.com'] as const;
export const BLOSSOM_IMAGE_HOSTS = BLOSSOM_IMAGE_SERVERS.join(' → ').replaceAll('https://', '');
export const BLOSSOM_IMAGE_TIMEOUT_MS = 40_000;

/**
 * Servers for encrypted DM attachments, a separate list on purpose.
 *
 * The two general media servers sniff the upload and only store recognisable media:
 * measured 2026-09-26, primal and blossom.band answer 415 to
 * `application/octet-stream` (and 400 "does not match the file content" if
 * the ciphertext is labelled as an image). AES-GCM ciphertext is
 * indistinguishable from random bytes, so it can never pass that check.
 * These two store arbitrary blobs from a key they have never seen, serve them back byte-for-byte with `Access-Control-Allow-Origin:
 * *`, and were verified with 4 KB and 3 MB round trips the same day.
 */
export const ENCRYPTED_BLOSSOM_SERVERS = [
  'https://nostr.download',
  'https://blossom.yakihonne.com',
];
