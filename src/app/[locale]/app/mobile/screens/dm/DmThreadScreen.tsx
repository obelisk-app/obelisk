'use client';

import { avatarInitials } from '@/utils/identity/display-name';
import DmThreadMenu from '@/components/chat/dm/thread/DmThreadMenu';
import { DmThreadSearch } from '@/components/chat/dm/thread/DmThreadSearch';
import Button from '@/components/ui/buttons/Button';
import PqShield from '@/components/chat/pq/PqShield';
import { guidePath } from '@/utils/guides/guide-urls';
import { useTranslations } from 'next-intl';
import { DmComposer } from '@/components/chat/dm/composer/DmComposer';
import { DmCallButtons } from '@/components/call/DmCallButtons';
import { useDmThread, useDmThreadScroll } from '@/hooks/chat/dm/thread/useDmThread';
import { avatarStyle } from '@/utils/shell/mobile/avatar-style';
import { markAt } from '@/utils/shell/mobile/dm-list';
import { DmThreadEntry } from './DmThreadEntry';
import BackButton from '@/components/ui/buttons/BackButton';
import RemoteImage from '@/components/ui/media/RemoteImage';
import { DmProtocolSwitch } from '../../../dm/DmProtocolSwitch';
import { DmProtocolNotice } from '../../../dm/DmProtocolNotice';
import { useDmProtocolChoice } from '@/hooks/shell/dm/useDmProtocolChoice';
import { DmUnlock } from '@/components/chat/dm/unlock/DmUnlock';
import { LockIcon } from '@/assets/icons';

/**
 * Phone skin of a DM conversation. Order, dividers, post-quantum marks,
 * retry and the stick-to-bottom scroll are `useDmThread`, shared with the
 * desktop `DmPanel`; mobile is a first-class surface here, not a reduced
 * one. This file owns the mobile classes only.
 */
export function DmThreadScreen({
  peer,
  back,
  openProfile,
}: {
  peer: string;
  back: () => void;
  openProfile: (pubkey: string) => void;
}) {
  const t = useTranslations();
  const thread = useDmThread(peer);
  const scrollRef = useDmThreadScroll(peer, thread.messages.length, thread.search.currentId);
  const protocolChoice = useDmProtocolChoice(peer);

  return (
    <div className="screen active" data-screen="dm-thread">
      <div className="dm-header lc-header-surface">
        <BackButton onClick={thread.search.visible ? thread.search.close : back} />
        <Button variant="bare" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => openProfile(peer)}>
          <span className="dm-ava-list" style={avatarStyle(peer)} aria-hidden="true">
            {thread.meta?.picture ? <RemoteImage src={thread.meta.picture} alt="" /> : avatarInitials(thread.peerName, peer)}
          </span>
          <span className="dm-header-meta">
            <span className="dm-header-name block">{thread.peerName}</span>
            <span className="dm-header-protocol">
              <LockIcon size={null} strokeWidth={2} className="lock" />
              <span data-testid="dm-header-protocol">{protocolChoice.protocol === 'nip04' ? 'NIP-04' : 'NIP-17'}</span>
            </span>
          </span>
        </Button>
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          <DmCallButtons peer={peer} variant="mobile" />
          <DmThreadMenu peer={peer} onOpenProfile={openProfile} onSearch={thread.search.open} className="dm-header-action" />
        </div>
      </div>
      {/* Below the header, not in it: a phone header has no room left. */}
      <div className="dm-protocol-bar">
        <DmProtocolSwitch choice={protocolChoice} />
        <PqShield level={thread.protection} guideHref={guidePath('quantum-safe-dms')} />
      </div>
      <DmUnlock peer={peer} />
      <DmProtocolNotice choice={protocolChoice} className="px-3.5" />
      <DmThreadSearch search={thread.search} />

      <div className="dm-messages native-scroll-y" ref={scrollRef}>
        <div className="dm-encryption-pill">
          <LockIcon size={null} strokeWidth={2} className="lock" />
          {t('dm.encryptedPill')}
        </div>
        {thread.items.map((it) => (
          <DmThreadEntry
            key={it.key}
            item={it}
            selected={thread.search.currentId === it.key}
            mark={markAt(thread.marks, it)}
            onRetry={thread.retry}
            onDismiss={thread.dismiss}
          />
        ))}
      </div>

      <DmComposer key={peer} peer={peer} variant="mobile" />
    </div>
  );
}
