'use client';

import Button from '@/components/ui/buttons/Button';
import { forwardRef } from 'react';
import { COMPOSER_MAX_ROWS, MESSAGE_TEXTAREA_PROPS } from '@/constants/chat/composer';
import MessageMediaPicker from '@/components/chat/picker/MessageMediaPicker';
import { AttachmentMenu } from '@/components/chat/composer/AttachmentMenu';
import { VoiceNoteButton } from '@/components/chat/composer/VoiceNoteButton';
import { VoiceNoteDraft } from '@/components/chat/composer/VoiceNoteDraft';
import MentionAutocomplete from '@/components/chat/mentions/MentionAutocomplete';
import SlashCommandAutocomplete from '@/components/chat/slash/SlashCommandAutocomplete';
import SlashCommandScaffold from '@/components/chat/slash/SlashCommandScaffold';
import type { ComposerHandle } from '@/hooks/chat/composer/useChannelComposer';
import { useChatComposer, type ChatComposerProps } from '@/hooks/shell/panes/channel/useChatComposer';
import { useTranslations } from 'next-intl';
import { useVisitor } from '@/services/nostr-bridge';
import VisitorQuota from '@/components/chat/composer/VisitorQuota';
import TextArea from '@/components/ui/forms/TextArea';
import { ComposerAttachments } from './ComposerAttachments';
import { ComposerReplyBar } from './ComposerReplyBar';
import { SendIcon, StickerIcon } from '@/assets/icons';
import Text from '@/components/ui/layout/Text';
import Form from '@/components/ui/forms/Form';

/**
 * The desktop composer skin over `useChannelComposer` (through
 * `useChatComposer`). Its own component so a keystroke re-renders the form,
 * not the message list above it.
 */
export const ChatComposer = forwardRef<ComposerHandle, ChatComposerProps>(function ChatComposer(props, ref) {
  const t = useTranslations();
  const vm = useChatComposer(props, ref);
  const { composer } = vm;
  const visitor = useVisitor();

  return (
    <Form onSubmit={(e) => void composer.send(e)} className="shrink-0 px-5 pt-3 pb-3">
      {visitor && <VisitorQuota />}
      {props.replyingTo && <ComposerReplyBar replyingTo={props.replyingTo} onCancel={() => props.setReplyingTo(null)} />}
      {composer.sendError && (
        <Text as="p" size="xs" tone="danger" className="mb-2 break-words" data-testid="composer-error">{composer.sendError}</Text>
      )}
      {composer.activeSlashCommand && (
        <SlashCommandScaffold command={composer.activeSlashCommand} content={composer.draft} caret={composer.caret} />
      )}
      {vm.showAttachments && (
        <ComposerAttachments urls={composer.pendingImageUrls} uploading={composer.uploading} onRemove={composer.removeAttachmentUrl} />
      )}
      <div className="flex min-h-[3.5rem] items-end gap-1 rounded-xl border border-lc-border bg-lc-card px-2 py-2.5 focus-within:border-lc-green">
        {!visitor && !composer.draftVoiceNote && (<>
        <AttachmentMenu
          disabled={composer.uploading}
          onFiles={(files) => void composer.onPickFiles(files)}
          onContact={composer.onContact}
          onNewSticker={() => composer.openPicker('sticker')}
        />
        <div ref={vm.emojiBtnRef} className="relative">
          <Button
            variant="bare"
            type="button"
            onClick={vm.toggleEmoji}
            className="flex h-9 w-9 items-center justify-center rounded-full text-lc-muted hover:bg-white/5 hover:text-lc-white"
            aria-label={t('chat.composer.mediaPicker')}
            title={t('chat.composer.mediaPicker')}
            data-testid="composer-picker-button"
            aria-haspopup="dialog"
            aria-expanded={composer.emojiOpen}
          >
            <StickerIcon size={null} className="h-5 w-5" />
          </Button>
          {composer.emojiOpen && (
            <MessageMediaPicker
              initialTab={composer.pickerTab}
              customEmojis={composer.pickerEmojis}
              onPick={vm.pickMedia}
              onClose={() => composer.setEmojiOpen(false)}
            />
          )}
        </div>
        </>)}
        <div className="relative flex-1">
          {vm.showSlash && (
            <SlashCommandAutocomplete
              sections={composer.slashSections}
              rail={composer.slashRail}
              filter={composer.slashFilter}
              onFilter={composer.setSlashFilter}
              botProfiles={composer.botProfiles}
              selectedIndex={composer.slashIndex}
              onSelect={composer.insertSlashCommand}
              onClose={composer.closeSlash}
            />
          )}
          {vm.showMentions && (
            <MentionAutocomplete
              members={composer.filteredMembers}
              selectedIndex={composer.mentionIndex}
              onSelect={composer.applyMention}
              onHover={composer.setMentionIndex}
              onClose={composer.closeMentions}
            />
          )}
          {composer.draftVoiceNote && (
            <VoiceNoteDraft note={composer.draftVoiceNote} onDiscard={composer.discardVoiceNote} />
          )}
          <TextArea
            variant="bare"
            {...MESSAGE_TEXTAREA_PROPS}
            rows={1}
            height="auto"
            maxRows={COMPOSER_MAX_ROWS}
            ref={vm.inputRef}
            value={composer.draft}
            onChange={vm.onChange}
            onKeyDown={(e) => composer.onKeyDown(e)}
            onSelect={vm.onSelect}
            onPaste={composer.onPaste}
            placeholder={t('shell.desktop.composer.placeholder', { name: vm.channelName })}
            aria-label={t('shell.desktop.composer.placeholder', { name: vm.channelName })}
            data-tour="composer"
            data-testid="composer-input"
            className={(composer.draftVoiceNote ? "hidden " : "") + "block w-full bg-transparent py-2 text-sm leading-5 text-lc-white outline-none placeholder:text-lc-muted disabled:opacity-50"}
          />
        </div>
        {vm.canSend ? (
          <Button
            variant="bare"
            type="submit"
            disabled={composer.uploading}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lc-green text-lc-black disabled:opacity-30"
            aria-label={t("common.send")}
          >
            <SendIcon size={null} strokeWidth={2} className="h-5 w-5" />
          </Button>
        ) : !visitor && (
          <VoiceNoteButton disabled={composer.uploading} onRecorded={(file, duration) => void composer.onVoiceRecorded(file, duration)} />
        )}
      </div>
    </Form>
  );
});
