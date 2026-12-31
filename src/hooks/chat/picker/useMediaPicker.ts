'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { uniqueName } from '@/utils/media/library/pack-utils';
import { captureActiveSession } from '@/services/session/connection';
import { pushRecentEmoji } from '@/services/chat/picker/recent-emojis';
import type { SelectedMedia } from '@/types/media/library';
import { useFavoriteUpload } from '@/hooks/media/library/useFavoriteUpload';
import { loadPersonalStickers } from '@/services/chat/picker/personal-stickers';
import { normalizeCustomEmojiName, type CustomEmojiMap } from '@/utils/media/tags/custom-emoji-tags';
import { nostrActions, useMediaPacks, useMyMediaFavorites, type JsMediaItem, type JsMediaKind } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';
import { useChatStore } from '@/store/chat';
import { inferMediaKind } from '@/utils/media/tags/media-kind';
import { detectGifPresentation } from '@/services/media/gif-presentation';
import type { PickedCustomEmoji } from '@/types/chat/picker';
import type { MediaCategory, MediaEntry, MediaPickerTab, RecentMediaEntry } from '@/utils/chat/picker/media-catalog';
import { loadRecentMedia, saveRecentMedia } from '@/services/chat/picker/recent-media';
import { useGiphyResults } from './useGiphyResults';
import { emojiTabMaps, personalMediaEntries, serverMediaEntries, visibleMediaSections } from '@/utils/chat/picker/media-entries';
import { useTranslations } from 'next-intl';
import { errorReason } from '@/utils/errors/error-text';
import { useToastStore } from '@/store/feedback/toast';
import { CodedError } from '@/utils/errors/codes';

/**
 * State and actions of the media picker: tab, category and query; the
 * merged entry lists; uploads of new media into the reader's favourites;
 * favouriting; picking (which records a recent); and the two corrections
 * learned from loading a tile (an animated GIF that is really a sticker,
 * and a built-in tile whose media is gone).
 */
export function useMediaPicker({
  initialTab,
  customEmojis,
  onPick,
}: {
  initialTab: MediaPickerTab;
  customEmojis: CustomEmojiMap;
  onPick: (emoji: string, custom?: PickedCustomEmoji, kind?: MediaPickerTab) => void;
}) {
  const t = useTranslations();
  const [tab, setTab] = useState<MediaPickerTab>(initialTab);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<MediaCategory>('Trending');
  const [recentMedia, setRecentMedia] = useState<RecentMediaEntry[]>(loadRecentMedia);
  const [personal] = useState<CustomEmojiMap>(() => loadPersonalStickers());
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const [libraryOpen, setLibraryOpen] = useState<'mine' | 'favorites' | null>(null);
  const [kindOverrides, setKindOverrides] = useState<Record<string, JsMediaKind>>({});
  const [brokenUrls, setBrokenUrls] = useState<ReadonlySet<string>>(() => new Set());
  const mediaPacks = useMediaPacks();
  const mediaFavorites = useMyMediaFavorites();
  const myPubkey = useMyPubkey();
  useLayoutEffect(() => () => { pending.current?.abort(); }, [myPubkey]);
  const uploadFavorite = useFavoriteUpload(myPubkey, mediaFavorites);
  const serverMediaKinds = useChatStore((state) => state.serverMediaKinds);
  const remote = useGiphyResults(tab, category, query);

  const personalEntries = useMemo(
    () => personalMediaEntries(personal, mediaFavorites, mediaPacks, kindOverrides),
    [kindOverrides, mediaFavorites, mediaPacks, personal],
  );
  const serverEntries = useMemo(
    () => serverMediaEntries(customEmojis, personalEntries, kindOverrides, serverMediaKinds),
    [customEmojis, kindOverrides, personalEntries, serverMediaKinds],
  );
  const emojiMaps = useMemo(() => emojiTabMaps(serverEntries, personalEntries), [serverEntries, personalEntries]);
  const personalUrls = useMemo(() => new Set(personalEntries.map(e => e.url)), [personalEntries]);
  const emojiPacks = useMemo(() => new Map(personalEntries.filter(e => e.kind === 'emoji' && e.packAddress)
    .map(e => [e.url, e.packAddress!])), [personalEntries]);
  const sections = visibleMediaSections({
    tab, query, category, recentMedia, serverEntries, personalEntries, remote, kindOverrides, brokenUrls,
  });
  const favoriteUrls = new Set(mediaFavorites.items.map((item) => item.url));

  const createMedia = async (file: File | undefined, kind: JsMediaKind) => {
    if (!file || uploading || saving) return;
    setUploading(true);
    try {
      if (!myPubkey) throw new CodedError('not-logged-in', 'Log in to create media.');
      const saved = await uploadFavorite(file, url => {
        const keep = mediaFavorites.items.filter(item => item.url !== url);
        const name = uniqueName(normalizeCustomEmojiName(file.name) || kind, new Set(keep.map(item => item.name)));
        return [...keep, { name, url, kind }];
      });
      if (saved) { setTab(kind); setLibraryOpen('favorites'); }
    } catch (err) {
      console.warn('[media] creating media from a file failed', err);
      useToastStore.getState().pushToast({ title: t('media.error.upload'), body: errorReason(t, err) });
    } finally {
      setUploading(false);
    }
  };

  const markBroken = (entry: MediaEntry) => {
    setBrokenUrls((current) => current.has(entry.url) ? current : new Set(current).add(entry.url));
  };

  const classifyEntry = (entry: MediaEntry) => {
    if ((entry.kind ?? inferMediaKind(entry.url)) !== 'gif') return;
    void detectGifPresentation(entry.url).then((kind) => {
      if (kind === 'sticker') setKindOverrides((current) => current[entry.url] === kind ? current : { ...current, [entry.url]: kind });
    });
  };

  const entryKind = (entry: MediaEntry): JsMediaKind =>
    kindOverrides[entry.url] ?? entry.kind ?? (tab === 'gif' ? 'gif' : 'sticker');

  const toggleFavorite = async (entry: MediaEntry) => {
    if (pending.current || uploading) return;
    const session = captureActiveSession(myPubkey);
    if (!session) throw new CodedError('not-logged-in', 'not-logged-in');
    const request = new AbortController();
    pending.current = request;
    setSaving(true);
    const item: JsMediaItem = {
      name: uniqueName(entry.name, new Set(mediaFavorites.items.map(item => item.name))),
      url: entry.url,
      kind: entryKind(entry),
      ...(entry.packAddress ? { packAddress: entry.packAddress } : {}),
    };
    const selected = favoriteUrls.has(entry.url);
    try {
      await nostrActions.saveMediaFavorites({
        items: selected ? mediaFavorites.items.filter(favorite => favorite.url !== entry.url) : [...mediaFavorites.items, item],
        packAddresses: mediaFavorites.packAddresses,
      }, bridge => {
        if (request.signal.aborted || !session.isCurrent() || bridge.myMediaFavorites.get().createdAt !== mediaFavorites.createdAt) {
          throw new CodedError('media-stale', 'media-stale');
        }
      });
    } catch (error) {
      if (!request.signal.aborted && session.isCurrent()) throw error;
    } finally {
      pending.current = null;
      setSaving(false);
    }
  };
  const favoriteMedia = (entry: MediaEntry) => {
    void toggleFavorite(entry).catch(error => useToastStore.getState().pushToast({ title: t('media.error.saveFavorites'), body: errorReason(t, error) }));
  };

  const pickMedia = (entry: MediaEntry) => {
    const kind = entryKind(entry);
    const presentation = kind === 'gif' ? 'gif' : 'sticker';
    const recent = { ...entry, kind, tab: presentation } as RecentMediaEntry;
    setRecentMedia(saveRecentMedia(recent));
    if (presentation === 'gif') onPick(entry.url, undefined, presentation);
    else onPick(':' + entry.name + ':', { name: entry.name, url: entry.url, ...(entry.packAddress ? { packAddress: entry.packAddress } : {}) }, presentation);
  };

  const chooseCategory = (value: MediaCategory) => {
    setCategory(value);
    setQuery('');
  };

  const insert = ({ item, pack }: SelectedMedia) => {
    const packAddress = item.packAddress ?? pack?.address;
    const custom = { name: item.name, url: item.url, ...(packAddress ? { packAddress } : {}) };
    setLibraryOpen(null);
    if (item.kind !== 'emoji') return pickMedia({ ...custom, kind: item.kind });
    const code = `:${item.name}:`;
    pushRecentEmoji(code, custom);
    onPick(code, custom);
  };

  return {
    tab,
    setTab: (next: MediaPickerTab) => { if (next !== tab) { setTab(next); chooseCategory('Trending'); } },
    insert, personalUrls, emojiPacks, saving,
    query,
    setQuery,
    category,
    chooseCategory,
    uploading,
    libraryOpen,
    setLibraryOpen,
    emojiMaps,
    sections,
    favoriteUrls,
    createMedia,
    markBroken,
    classifyEntry,
    favoriteMedia,
    pickMedia,
  };
}
