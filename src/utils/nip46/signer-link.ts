/**
 * Helpers for handing a NIP-46 `nostrconnect://` URI to a signer app on the
 * same device (Amber, Nsec.app, Keychat...), where scanning your own screen
 * is not an option.
 */

/** Keep the Android intent package-free so the OS can use the preferred NIP-46 signer. */
export function signerAppHref(uri: string, userAgent: string): string {
  if (!/Android/i.test(userAgent)) return uri;
  // Only wrap a generated NIP-46 URI. A fragment could inject Android intent fields.
  if (!uri.startsWith('nostrconnect://') || /[#\r\n]/.test(uri)) return '';
  return `intent://${uri.slice('nostrconnect://'.length)}#Intent;scheme=nostrconnect;end`;
}

/** The SDK's "closed before connected" error, which a fresh QR usually cures. */
export function isTransientNip46Error(message: string): boolean {
  return /subscription closed before (?:the )?connection was established/i.test(message);
}
