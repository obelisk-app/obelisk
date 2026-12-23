'use client';

import { useMemo } from 'react';
import type { CustomEmojiMap } from '@/utils/media/tags/custom-emoji-tags';
import type { MessageSticker } from '@/utils/media/tags/sticker-tags';
import type { MessageVoiceNote } from '@/utils/media/tags/voice-note-tags';
import { youtubeEmbeds } from '@/utils/message-text/markdown';
import { useMessageBody } from './useMessageBody';
import { useMarkdownComponents, useMessageMediaGate } from './useMessageMedia';
import { useMarkdownBody } from './useMarkdownBody';

/**
 * One message body's view model: the remote-media gate, the pieces hoisted
 * out of the text (media, banner, invoices, game cards, YouTube embeds), the
 * markdown renderers and the on-demand markdown renderer itself (null until
 * it has loaded).
 */
export function useMessageContent({ content, customEmojis, sticker, voiceNote, authorPubkey }: {
  content: string;
  customEmojis?: CustomEmojiMap;
  sticker?: MessageSticker;
  voiceNote?: MessageVoiceNote;
  authorPubkey?: string | null;
}) {
  const { media, mergedEmojis, renderEmojis } = useMessageMediaGate(authorPubkey, customEmojis);
  const body = useMessageBody({ content, sticker, voiceNote, mergedEmojis });
  const components = useMarkdownComponents(body.mentions, renderEmojis, media.show, media.reveal);
  const plain = /^[\p{L}\p{N}\p{M}\p{Extended_Pictographic} ,!?¡¿'"…]+$/u.test(body.text);
  const renderMarkdown = useMarkdownBody(!plain && !!body.text);
  const youtube = useMemo(() => youtubeEmbeds(body.youtubeUrls), [body.youtubeUrls]);
  return { ...body, media, components, renderMarkdown, renderEmojis, plain, youtube };
}
