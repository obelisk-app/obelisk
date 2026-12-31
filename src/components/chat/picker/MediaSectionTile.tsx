'use client';

import Button from '@/components/ui/buttons/Button';
import { useTranslations } from 'next-intl';
import MediaThumb from '@/components/media/library/MediaThumb';
import { StarIcon } from '@/assets/icons';
import type { MediaEntry } from '@/utils/chat/picker/media-catalog';

/** One media tile with its favourite star. */
export function MediaSectionTile({ entry, favorite, onPick, onFavorite, onMediaLoad, onMediaError, busy }: {
  busy?: boolean;
  entry: MediaEntry;
  favorite: boolean;
  onPick: (entry: MediaEntry) => void;
  onFavorite: (entry: MediaEntry) => void;
  onMediaLoad: (entry: MediaEntry) => void;
  onMediaError: (entry: MediaEntry) => void;
}) {
  const t = useTranslations();
  return (
    <div className="relative h-full min-h-0 min-w-0">
      <Button
        variant="bare"
        type="button"
        onClick={() => onPick(entry)}
        className="flex h-full w-full min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-xl border border-lc-border bg-lc-black/60 p-2 transition-colors hover:border-lc-green/50 hover:bg-lc-black"
      >
        <MediaThumb
          src={entry.url}
          alt={':' + entry.name + ':'}
          onLoad={() => onMediaLoad(entry)}
          onError={() => onMediaError(entry)}
          className="block max-h-full max-w-full object-contain"
        />
      </Button>
      <Button
        variant="bare"
        type="button"
        onClick={() => onFavorite(entry)}
        disabled={busy}
        aria-label={t(favorite ? 'chat.mediaPicker.removeFavorite' : 'chat.mediaPicker.addFavorite', { name: entry.name })}
        aria-pressed={favorite}
        className={"absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full border bg-lc-black/90 transition-colors disabled:opacity-60 " + (favorite ? "border-lc-green text-lc-green" : "border-lc-control text-lc-white hover:border-lc-green")}
      >
        <StarIcon size={14} filled={favorite} />
      </Button>
    </div>
  );
}
