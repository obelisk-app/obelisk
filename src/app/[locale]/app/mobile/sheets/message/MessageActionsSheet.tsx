'use client';

import Button from '@/components/ui/buttons/Button';
import { MentionText } from '@/components/chat/mentions/MentionText';
import EmojiPicker from '@/components/chat/picker/EmojiPicker';
import RemoteImage from '@/components/ui/media/RemoteImage';
import UserName from '@/components/identity/UserName';
import { MORE_REACTIONS } from '@/constants/shell/mobile';
import { useTranslations } from 'next-intl';
import { useMessageActionsSheet, type MobileActionMessage } from '@/hooks/shell/mobile/sheets/message/useMessageActionsSheet';
import EmojiSheet from './EmojiSheet';
import { ZapIcon, CopyIcon, PlusIcon, ReplyIcon, TrashIcon } from '@/assets/icons';

export function MessageActionsSheet({
  msg,
  close,
  onZap,
}: {
  msg: MobileActionMessage;
  close: () => void;
  onZap: () => void;
}) {
  const t = useTranslations();
  const vm = useMessageActionsSheet(msg, close);

  return (
    <div className="sheet-host" data-screen="msg-actions">
      <div className="sheet-backdrop" onClick={close} />
      <div className="sheet native-scroll-y" role="dialog" aria-modal aria-label={t('mobile.message.actions')}>
        <div className="sheet-handle" />
        <div className="ma-context-msg">
          <div className="ma-context-msg-name">{vm.name}</div>
          <div className="ma-context-msg-text"><MentionText content={msg.content} /></div>
        </div>
        <div className="text-xs font-semibold text-lc-white">{t('mobile.reactions.free')}</div>
        <div className="ma-quick-reactions">
          {vm.quickReactions.map((e) => (
            <Button variant="bare" key={e.char} title={vm.reactionTitle(e.char)} aria-label={vm.reactionTitle(e.char)}
              aria-pressed={vm.myReactedEmojis.has(e.char)} className="ma-quick-react" onClick={() => vm.quickReact(e.char)}>
              {e.url ? <RemoteImage src={e.url} alt={e.char} className="h-6 w-6 object-contain" /> : e.char}
            </Button>
          ))}
          <Button variant="bare" aria-label={t('shell.desktop.reactions.openEmojiPicker')} className="ma-quick-react"
            onClick={() => vm.quickReact(MORE_REACTIONS)}><PlusIcon size={20} /></Button>
        </div>
        {vm.pickerOpen && (
          <EmojiSheet onClose={vm.closePicker}>
            <EmojiPicker
              variant="sheet"
              reactionHistory={vm.recent}
              disabledEmojis={vm.myReactedEmojis}
              onPick={vm.pickReaction}
              onClose={vm.closePicker}
            />
          </EmojiSheet>
        )}
        <div className="ma-action-list native-scroll-y">
          <Button
            variant="bare"
            className="ma-action"
            data-testid="mobile-msg-actions-reply"
            onClick={vm.reply}
          >
            <ReplyIcon size={null} />
            {t('social.reply')}
          </Button>
          <Button variant="bare" className="ma-action" onClick={vm.copyText}>
            <CopyIcon size={null} />
            {t('social.copyText')}
          </Button>
          {vm.canZap && <Button variant="bare" className="ma-action zap" onClick={onZap}>
            <ZapIcon size={null} />
            {t('mobile.message.zap')}
          </Button>}
          <Button variant="bare" className="ma-action" onClick={vm.copyId}>
            <CopyIcon size={null} />
            {t('social.copyEventId')}
          </Button>
          {vm.canDelete && (
            <Button
              variant="bare"
              className="ma-action danger"
              data-testid="mobile-msg-actions-delete"
              onClick={() => void vm.deleteMessage()}
            >
              <TrashIcon size={null} />
              {msg.canModerate ? t('mobile.message.deleteEveryone') : t('mobile.message.deleteMessage')}
            </Button>
          )}
          {vm.reactors.map(row => (
            <div className="flex flex-wrap items-center gap-2 border-t border-lc-border px-4 py-2 text-xs" key={row.emoji}>
              <span>{row.emoji}</span>
              {row.shown.map(pk => <UserName key={pk} pubkey={pk} />)}
              {row.extra > 0 && t('shell.desktop.reactions.andMore', { count: String(row.extra) })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

