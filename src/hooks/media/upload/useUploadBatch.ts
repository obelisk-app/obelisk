'use client';

import { useLayoutEffect, useRef } from 'react';
import { captureActiveSession } from '@/services/session/connection';
import { CodedError } from '@/utils/errors/codes';

/** Bind every file in a selection before a lazy import, image measurement or earlier upload can yield. */
export function useUploadBatch(scope?: object | string, draftCurrent: () => boolean = () => true) {
  const pending = useRef<AbortController | null>(null);
  // Two picks can arrive before the first import resolves. Share only the
  // module, never the selection's controller, draft or session.
  const uploader = useRef<Promise<typeof import('@/services/media/blossom')> | null>(null);
  useLayoutEffect(() => () => { pending.current?.abort(); }, [scope]);

  return (account?: string | null) => {
    const session = captureActiveSession(account);
    const controller = new AbortController();
    pending.current?.abort();
    pending.current = controller;
    const { signal } = controller;
    const isCurrent = () => !signal.aborted && draftCurrent() && (!session || session.isCurrent());
    const assertCurrent = () => {
      if (!session) throw new CodedError('not-logged-in', 'No active session for upload');
      if (!isCurrent()) throw new DOMException('Upload was superseded', 'AbortError');
    };
    const upload = async (file: File) => {
      assertCurrent();
      uploader.current ??= import('@/services/media/blossom').catch((error) => {
        uploader.current = null;
        throw error;
      });
      const { uploadToBlossom } = await uploader.current;
      assertCurrent();
      const url = await uploadToBlossom(file, undefined, { account: session?.pubkey, assertCurrent, signal });
      assertCurrent();
      return url;
    };
    return {
      isCurrent, assertCurrent, upload,
      async uploadAll(files: File[]) {
        if (session?.loginMethod === 'nsec') return Promise.all(files.map(upload));
        // Never queue more external signature prompts after a refusal.
        const urls: string[] = [];
        for (const file of files) urls.push(await upload(file));
        return urls;
      },
      finish() {
        // Stop siblings still waiting on a signature or network after a batch failure.
        controller.abort();
        if (pending.current !== controller) return false;
        pending.current = null;
        return true;
      },
    };
  };
}
