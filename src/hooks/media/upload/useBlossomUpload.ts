'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useUploadBatch } from './useUploadBatch';

/**
 * One Blossom upload at a time, tagged with which slot it is for (a
 * profile picture or a banner, say), and the last error to show inline.
 *
 * The Blossom client is imported on first use so the forms that carry an
 * image field do not pay for it until someone actually picks a file.
 */
export function useBlossomUpload<Slot extends string>() {
  const t = useTranslations();
  const [uploading, setUploading] = useState<Slot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const start = useUploadBatch();

  const upload = async (file: File, slot: Slot, onUploaded: (url: string) => void) => {
    if (uploading) return;
    const selection = start();
    setUploading(slot);
    setError(null);
    try {
      const url = await selection.upload(file);
      if (selection.isCurrent()) onUploaded(url);
    } catch (err) {
      if (!selection.isCurrent()) return;
      console.warn('[media] Blossom upload failed', err);
      setError(t('media.error.uploadFailed'));
    } finally {
      if (selection.finish()) setUploading(null);
    }
  };

  return { uploading, error, upload };
}
