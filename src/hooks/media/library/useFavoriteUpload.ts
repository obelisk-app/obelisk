'use client';

import { useUploadBatch } from '@/hooks/media/upload/useUploadBatch';
import { nostrActions, type JsMediaFavorites, type JsMediaItem } from '@/services/nostr-bridge';
import { CodedError } from '@/utils/errors/codes';

/** Picker and library publish the whole favorites list after a single-file upload. */
export function useFavoriteUpload(account: string | null, favorites: JsMediaFavorites) {
  const start = useUploadBatch(account ?? undefined);
  return async (file: File, itemsForUrl: (url: string) => readonly JsMediaItem[]) => {
    const selection = start(account);
    try {
      const url = await selection.upload(file);
      selection.assertCurrent();
      await nostrActions.saveMediaFavorites({ items: itemsForUrl(url), packAddresses: favorites.packAddresses }, bridge => {
        selection.assertCurrent();
        if (bridge.myMediaFavorites.get().createdAt !== favorites.createdAt) throw new CodedError('media-stale', 'media-stale');
      });
      return selection.isCurrent();
    } catch (error) {
      if (!selection.isCurrent()) return false;
      throw error;
    } finally {
      selection.finish();
    }
  };
}
