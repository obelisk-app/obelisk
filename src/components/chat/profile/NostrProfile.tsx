'use client';

/**
 * A profile with its feed.
 *
 * This used to own everything: its own `SimplePool`, its own subscription,
 * its own note renderer and composer, and a `key={pubkey:relays}` remount
 * that threw all of it away on any navigation. Now it composes the shared
 * social core: one pool, cached notes, real pagination: and the same
 * `NoteCard` the global feed uses, so a note renders identically wherever it
 * appears.
 */

import type { Event as NostrEvent } from 'nostr-tools';
import type { JsUserMetadata } from '@/services/nostr-bridge';
import { useTranslations } from 'next-intl';
import FeedList from '@/components/social/feed/FeedList';
import ComposeFab from '@/components/social/feed/ComposeFab';
import IconButton from '@/components/ui/buttons/IconButton';
import { ArrowUpIcon } from '@/assets/icons';
import { ComposeButton } from '@/components/social/feed/FeedControls';
import NoteComposer from '@/components/social/composer/NoteComposer';
import MobileComposer from '@/components/social/composer/MobileComposer';
import NoteThread from '@/components/social/note/NoteThread';
import InteractionHistory from '@/components/social/note/InteractionHistory';
import ArticleReader from '@/components/social/article/ArticleReader';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import InlineReader from '@/components/social/article/InlineReader';
import ProfileLinks from './ProfileLinks';
import ProfileCounts from './ProfileCounts';
import MediaGrid from '../gallery/MediaGrid';
import { ProfileHeader } from './ProfileHeader';
import { ProfileActions } from './ProfileActions';
import { ProfileFeedTabs } from './ProfileFeedTabs';
import { ProfileMediaLightbox } from './ProfileMediaLightbox';
import { useNostrProfile } from '@/hooks/chat/profile/useNostrProfile';

type NostrProfileProps = {
  pubkey: string;
  onClose: () => void;
  onMessage?: (pubkey: string) => void;
  settingsMode?: boolean;
  onEditProfile?: () => void;
  onOpenProfile?: (pubkey: string) => void;
  /** Opens app preferences: the gear below the banner in mobile settings. */
  onOpenSettings?: () => void;
  /** Phone presentation: full-screen composer instead of the inline card. */
  mobile?: boolean;
  /** Only a primary in-app screen or expanded reader may load social counts. */
  mainView?: boolean;
  /**
   * Server-fetched kind 0, for the public `/p` page.
   *
   * That page is server-rendered so a shared npub previews with a name and
   * a bio; the bridge has nothing until it connects in the browser, so
   * without this the first paint would be a nameless placeholder: worse
   * than what the static page showed before.
   */
  initialMeta?: Partial<JsUserMetadata> | null;
  /** A public document scrolls with the site and has a reachable footer. */
  publicProfile?: { address: string | null; notes: NostrEvent[]; openNote: (id: string) => void };
  /**
   * The host draws the close control. Desktop panes have a header with
   * back/expand now, and a second floating ✕ on top of the banner was one
   * too many ways out of the same pane.
   */
  hideClose?: boolean;
};

export default function NostrProfile({
  pubkey,
  onClose,
  onMessage,
  settingsMode = false,
  onEditProfile,
  onOpenProfile,
  onOpenSettings,
  mobile = false,
  mainView = false,
  initialMeta = null,
  publicProfile,
  hideClose = false,
}: NostrProfileProps) {
  const t = useTranslations();
  const vm = useNostrProfile(pubkey, initialMeta, publicProfile?.notes);

  // A thread or an article takes over the profile surface rather than
  // opening in a modal on top of it: same reasoning as the feed, a card
  // with a dimmed backdrop gives an article less room than the list it came
  // from.
  const reader = vm.historyOpen ? (
      <InlineReader title={t('mobile.inbox.mine')} onBack={vm.closeHistory} testId="profile-interactions">
        <InteractionHistory />
      </InlineReader>
    ) : vm.openArticle ? (
      <InlineReader
        title={t('social.article')}
        onBack={vm.closeArticle}
        testId="profile-article-reader"
      >
        <ArticleReader note={vm.openArticle} onOpenProfile={onOpenProfile} />
      </InlineReader>
    ) : vm.openNoteId ? (
      <InlineReader
        title={t('social.thread')}
        onBack={vm.closeNote}
        testId="profile-thread-reader"
      >
        <NoteThread noteId={vm.openNoteId} onOpenProfile={onOpenProfile} onOpenNote={vm.setOpenNoteId} />
      </InlineReader>
    ) : null;

  const profile = (
    <>
    {reader}
    <div
      style={reader ? { display: 'none' } : undefined}
      ref={publicProfile ? undefined : mobile && settingsMode && vm.isMe ? vm.ownProfileRef : vm.scrollRef}
      className={publicProfile ? 'profile-view-screen' : (settingsMode ? '' : 'screen active') + ' profile-view-screen flex h-full min-h-0 flex-col overflow-y-auto bg-lc-black'}
      data-testid="nostr-profile"
    >
      <ProfileHeader
        pubkey={pubkey}
        meta={vm.meta}
        displayName={vm.displayName}
        isMe={vm.isMe}
        mobile={mobile}
        settingsMode={settingsMode}
        hideClose={hideClose}
        publicPage={!!publicProfile}
        address={publicProfile?.address}
        onClose={onClose}
        onEditProfile={onEditProfile}
        onOpenSettings={onOpenSettings}
        onHistory={vm.isMe && !publicProfile ? vm.showHistory : undefined}
        onCopyNpub={vm.copyNpub}
        onExpandMedia={vm.setExpandedMedia}
      />

      <ProfileLinks about={vm.meta?.about} website={vm.meta?.website} lud16={vm.meta?.lud16} />
      {(publicProfile || mainView) && <ProfileCounts key={pubkey} pubkey={pubkey} onOpenProfile={onOpenProfile} />}

      {(!publicProfile || vm.follow.signedIn) && <ProfileActions
        pubkey={pubkey}
        isMe={vm.isMe}
        following={vm.follow.following}
        contactsReady={vm.follow.contactsReady}
        followBusy={vm.follow.followBusy}
        followError={vm.follow.followError}
        onToggleFollow={() => void vm.follow.toggleFollow()}
        onMessage={onMessage}
      />}

      {/*
        Desktop composes in place; a phone gets the full-screen sheet from
        the floating pencil instead, because an inline row plus a
        keyboard leaves about two lines to write in.
      */}
      {vm.isMe && !mobile && (vm.composer?.kind === 'note' ? (
        <div className="mx-5 mb-4">
          <NoteComposer
            autoFocus
            onPublished={vm.notePublished}
            onCancel={vm.closeComposer}
          />
        </div>
      ) : (
        <ComposeButton
          pubkey={pubkey}
          picture={vm.meta?.picture}
          name={vm.displayName}
          onClick={vm.composeNote}
          testId="profile-create-post"
        />
      ))}

      <ProfileFeedTabs mobile={mobile} tab={vm.tab} onTab={vm.setTab} />

      <div className="profile-feed-content min-h-40 flex-1" aria-live="polite" role="tabpanel">
          <FeedList
            state={{ ...vm.state, notes: vm.visibleNotes, refresh: vm.refresh }}
            scrollRef={publicProfile ? undefined : vm.scrollRef}
            grid={vm.tab === 'media' ? <MediaGrid items={vm.media} onOpen={vm.setExpandedMedia} /> : undefined}
            manualPagination={!!publicProfile}
            onOpenProfile={onOpenProfile}
            onOpenNote={publicProfile?.openNote ?? vm.setOpenNoteId}
            onReply={vm.startReply}
            onQuote={vm.startQuote}
            onOpenArticle={vm.handleOpenArticle}
          />
      </div>

      {!mobile && vm.composer && vm.composer.kind !== 'note' && (
        <Modal onClose={vm.closeComposer} testId="profile-composer-modal" panelClassName="w-full max-w-lg mx-4 flex max-h-[85vh] flex-col overflow-hidden rounded-xl border border-lc-border bg-lc-dark shadow-xl">
          <ModalHeader
            title={t(vm.composer.kind === 'reply' ? 'social.replyAction' : 'social.quote')}
            onClose={vm.closeComposer}
          />
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <NoteComposer
              autoFocus
              mode={vm.composer}
              onPublished={vm.replyPublished}
              onCancel={vm.closeComposer}
            />
          </div>
        </Modal>
      )}

      {vm.expandedMedia && (
        <ProfileMediaLightbox url={vm.expandedMedia} onClose={vm.closeMedia} />
      )}
    </div>
    </>
  );
  if (!mobile) return profile;
  return (
    <div className="relative h-full min-h-0 flex-1">
      {profile}
      {!reader && settingsMode && vm.isMe && vm.backToTop && !vm.composer && !vm.expandedMedia && (
        <IconButton tone="overlay" size="11" aria-label={t('social.profileFeed.backToTop')} onClick={vm.backToTop}
          data-testid="profile-back-to-top" className="absolute right-4 top-[calc(env(safe-area-inset-top)+78px)] z-20 border border-white/15 shadow-lg">
          <ArrowUpIcon size={21} />
        </IconButton>
      )}
      {!reader && vm.isMe && !vm.composer && !vm.expandedMedia && (
        <ComposeFab mobile onCompose={vm.composeNote} testId="profile-create-post" />
      )}
      {vm.composer && (
        <MobileComposer mode={vm.composer} onPublished={vm.notePublished} onClose={vm.closeComposer} />
      )}
    </div>
  );
}

export type { NostrEvent };
