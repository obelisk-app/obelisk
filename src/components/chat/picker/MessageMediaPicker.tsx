'use client';

/**
 * The composer's emoji / GIF / sticker picker. The emoji tab hosts
 * EmojiPicker; the other two show the reader's media, the relay's, the
 * built-in catalog (plus GIPHY when a key is set) and recents. The pieces
 * sit in `./picker/`; this file keeps the public names other folders import.
 */
import type { CustomEmojiMap } from '@/utils/media/tags/custom-emoji-tags';
import LazyMediaLibraryModal from '@/components/media/library/LazyMediaLibraryModal';
import { useTranslations } from 'next-intl';
import EmptyState from '@/components/ui/feedback/EmptyState';
import EmojiPicker from './EmojiPicker';
import { MediaPickerSearch } from './MediaPickerSearch';
import { type PickedCustomEmoji } from '@/types/chat/picker';
import type { MediaPickerTab } from '@/utils/chat/picker/media-catalog';
import { useMediaPicker } from '@/hooks/chat/picker/useMediaPicker';
import { CreateMediaControl } from './CreateMediaControl';
import { MediaCategoryNav } from './MediaCategoryNav';
import { MediaSection } from './MediaSection';
import { PickerTabs } from './PickerTabs';
import Button from '@/components/ui/buttons/Button';
import { GridIcon } from '@/assets/icons';
import { useDismiss } from '@/hooks/common/useDismiss';
import './media-picker.css';

const NO_CUSTOM_EMOJIS: CustomEmojiMap = {};

export default function MessageMediaPicker({
  onPick,
  onClose,
  variant = 'popover',
  placement = 'above',
  customEmojis = NO_CUSTOM_EMOJIS,
  initialTab = 'emoji',
}: {
  onPick: (emoji: string, custom?: PickedCustomEmoji, kind?: MediaPickerTab) => void;
  onClose: () => void;
  variant?: 'popover' | 'sheet';
  placement?: 'above' | 'below';
  customEmojis?: CustomEmojiMap;
  initialTab?: MediaPickerTab;
}) {
  const t = useTranslations();
  const picker = useMediaPicker({ initialTab, customEmojis, onPick });
  const { tab, setTab, category, sections, favoriteUrls, libraryOpen, setLibraryOpen } = picker;
  const isSheet = variant === 'sheet';
  useDismiss({ enabled: !libraryOpen, outside: 'none', onDismiss: onClose });
  const placementClass = placement === 'below' ? 'top-full mt-1' : 'bottom-full mb-1';
  // Same surfaces as every other panel: raised `lc-dark` on desktop, the
  // `lc-card` sheet surface on mobile. `--picker-surface` carries the colour
  // down to the sticky section headers and to the nested EmojiPicker.
  const shellClass = isSheet
    ? 'flex h-full w-full flex-col overflow-hidden [--picker-surface:var(--color-lc-card)] bg-[var(--picker-surface)] text-lc-white'
    : `absolute left-0 ${placementClass} z-40 flex h-[520px] max-h-[calc(100vh-1rem)] w-[600px] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-lc-border [--picker-surface:var(--color-lc-dark)] bg-[var(--picker-surface)] text-lc-white shadow-2xl`;

  const create = <CreateMediaControl kind={tab} disabled={picker.saving} uploading={picker.uploading} onFile={picker.createMedia} />;
  const tileHandlers = {
    busy: picker.saving || picker.uploading,
    onPick: picker.pickMedia,
    favoriteUrls,
    onFavorite: picker.favoriteMedia,
    onMediaLoad: picker.classifyEntry,
    onMediaError: picker.markBroken,
  };
  // Section ids for tests; the titles change with the language.
  const plural = tab === 'gif' ? 'gifs' : 'stickers';

  return (
    <div className={`media-picker ${shellClass}`} data-testid="media-picker-shell" data-variant={variant}
      onMouseDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <PickerTabs tab={tab} onTab={setTab} />
      {tab === 'emoji' ? (
        <div className="min-h-0 flex-1">
          <EmojiPicker variant="sheet" showClose={false} customEmojis={picker.emojiMaps.customEmojis}
            customMediaKinds={picker.emojiMaps.customMediaKinds} personalUrls={picker.personalUrls} emojiPacks={picker.emojiPacks}
            columns={isSheet ? 7 : 12} customEmojiAction={create} onPick={onPick} onClose={onClose} />
        </div>
      ) : (
      <div role="dialog" aria-label={t('chat.mediaPicker.title')} className="flex min-h-0 w-full flex-1 flex-col overflow-hidden p-2 text-lc-white">
      <div className="my-2 flex items-center gap-2">
        <MediaPickerSearch
          value={picker.query}
          onChange={picker.setQuery}
          placeholder={t(tab === 'gif' ? 'chat.mediaPicker.searchGifs' : 'chat.mediaPicker.searchStickers')}
        />
        {create}
      </div>
      <MediaCategoryNav category={category} onCategory={picker.chooseCategory} />
      <div className="min-h-0 flex-1 overflow-y-auto pr-1" data-testid="media-grid" key={`${tab}:${category}:${picker.query}`}>
        {category === 'Recent' ? (
          <MediaSection id={`recent_${plural}`} title={t(tab === 'gif' ? 'chat.mediaPicker.recentGifs' : 'chat.mediaPicker.recentStickers')} entries={sections.recentVisible} {...tileHandlers} />
        ) : (
          <>
            <MediaSection id={`my_${plural}`} title={t(tab === 'gif' ? 'chat.mediaPicker.myGifs' : 'chat.mediaPicker.myStickers')} entries={sections.personalVisible} {...tileHandlers} />
            <MediaSection id={`server_${plural}`} title={t(tab === 'gif' ? 'chat.mediaPicker.serverGifs' : 'chat.mediaPicker.serverStickers')} entries={sections.serverVisible} {...tileHandlers} />
            <MediaSection id={`default_${plural}`} title={t(tab === 'gif' ? 'chat.mediaPicker.defaultGifs' : 'chat.mediaPicker.defaultStickers')} entries={sections.defaultVisible} {...tileHandlers} />
            {!sections.personalVisible.length && !sections.serverVisible.length && !sections.defaultVisible.length && (
              <EmptyState padding="none" className="py-8">{t('chat.emoji.noMatches')}</EmptyState>
            )}
          </>
        )}
        {category === 'Recent' && sections.recentVisible.length === 0 && (
          <EmptyState padding="none" className="py-12">
            {t(tab === 'gif' ? 'chat.mediaPicker.noRecentGifs' : 'chat.mediaPicker.noRecentStickers')}
          </EmptyState>
        )}
      </div>
      </div>
      )}
      <div className="picker-footer">
        <Button variant="outline" tone="accent" size="sm" className="min-h-11" onClick={() => setLibraryOpen('favorites')} disabled={tileHandlers.busy} data-testid="manage-media-packs">
          <GridIcon size={16} />{t('media.collection')}
        </Button>
        <div className="text-right text-xs text-lc-white/90">{t('media.draftHint')}
          {tab !== 'emoji' && <div className="text-[11px] text-lc-muted">{t(tab === 'gif' ? 'chat.mediaPicker.poweredByGiphy' : 'chat.mediaPicker.stickersByTwemoji')}</div>}
        </div>
      </div>
      {libraryOpen && <LazyMediaLibraryModal onClose={() => setLibraryOpen(null)} initialTab={libraryOpen} initialKind={tab} onInsert={picker.insert} />}
    </div>
  );
}
