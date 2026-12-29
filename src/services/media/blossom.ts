'use client';

import {
  BlossomUploadError,
  uploadToBlossom as uploadBlob,
  uploadEncryptedBlob as uploadCiphertext,
} from '@nostr-wot/blossom';
import { PrivateKeySigner } from '@nostr-wot/signers';
import type { EventTemplate } from 'nostr-tools';
import type { BlossomUploadOptions } from '@/types/media/blossom';
import { nostrActions } from '@/services/nostr-bridge';
import { captureActiveSession } from '@/services/session/connection';
import { CodedError } from '@/utils/errors/codes';
import { BLOSSOM_IMAGE_SERVERS, BLOSSOM_IMAGE_TIMEOUT_MS, BLOSSOM_SERVERS, ENCRYPTED_BLOSSOM_SERVERS } from '@/constants/media/blossom';

export { BlossomUploadError };

class ImageUploadError extends BlossomUploadError {
  readonly code = 'blossom-image-failed';
}

/** Select the application's signer and servers; the SDK owns the upload protocol. */
export async function uploadToBlossom(file: File, secretKey?: Uint8Array, options: BlossomUploadOptions = {}): Promise<string> {
  const sessionSigner = !secretKey && !options.signEventTemplate;
  const session = sessionSigner ? captureActiveSession(options.account) : null;
  if (sessionSigner && !session) throw new CodedError('not-logged-in', 'No active session for upload');
  const assertActive = () => {
    options.signal?.throwIfAborted();
    session?.assertCurrent();
    options.assertCurrent?.();
  };
  assertActive();
  const signer = secretKey
    ? new PrivateKeySigner(secretKey)
    : { signEvent: options.signEventTemplate ?? ((template: EventTemplate) => nostrActions.signEventTemplate(template, assertActive)) };
  if (file.type.startsWith('image/')) {
    const bytes = await file.arrayBuffer();
    assertActive();
    const reasons: string[] = [];
    for (const server of BLOSSOM_IMAGE_SERVERS) {
      assertActive();
      const attempt = new AbortController();
      const cancel = () => attempt.abort();
      options.signal?.addEventListener('abort', cancel, { once: true });
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const blob = await uploadBlob(bytes, {
          servers: [server], contentType: file.type, assertActive, signal: attempt.signal,
          bindAuthToServer: true, authExpirySec: 300,
          signer: { async signEvent(template) {
            assertActive();
            const event = await signer.signEvent(template);
            assertActive();
            if (session && event.pubkey !== session.pubkey) throw new DOMException('Signing account was replaced', 'AbortError');
            if (event.created_at + 300 <= Date.now() / 1000) throw new DOMException('Upload authorization expired', 'AbortError');
            // Never start the network timeout while a person is reviewing a signature.
            timer = setTimeout(cancel, BLOSSOM_IMAGE_TIMEOUT_MS);
            return event;
          } },
        });
        assertActive();
        // The SDK checks the hash, size, filename and BUD-02 fields. Restrict the origin too.
        if (new URL(blob.url).origin === server && blob.type.split(';')[0].trim().toLowerCase() === file.type) return blob.url;
        reasons.push(`${server}: unexpected image origin or type`);
      } catch (error) {
        assertActive();
        if (timer === undefined) throw error;
        if (attempt.signal.aborted) reasons.push(`${server}: timed out`);
        else if (error instanceof BlossomUploadError) reasons.push(...error.reasons);
        else throw error;
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', cancel);
      }
    }
    throw new ImageUploadError(reasons);
  }
  const blob = await uploadBlob(file, {
    signer,
    servers: BLOSSOM_SERVERS,
    contentType: file.type || 'application/octet-stream',
    assertActive, signal: options.signal,
  });
  return blob.url;
}

/** Opaque DM attachments use separate servers and the SDK's per-upload ephemeral identity. */
export async function uploadEncryptedBlob(
  ciphertext: Uint8Array,
  servers: readonly string[] = ENCRYPTED_BLOSSOM_SERVERS,
): Promise<string> {
  const blob = await uploadCiphertext(ciphertext, { servers });
  return blob.url;
}
