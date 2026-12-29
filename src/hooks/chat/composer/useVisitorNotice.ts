import { useState } from 'react';
import { useNow, useTranslations } from 'next-intl';
import { useVisitor } from '@/services/nostr-bridge';

export function useVisitorNotice() {
  const t = useTranslations();
  const visitor = useVisitor();
  const issue = visitor?.issue;
  const [dismissed, dismiss] = useState<typeof issue | string>();
  const now = useNow({ updateInterval: visitor?.until ? 30000 : undefined }).getTime() / 1000;
  if (!visitor) return null;
  const exhausted = !visitor.left && visitor.until > now;
  const key = issue ?? (exhausted ? `${visitor.pubkey}:${visitor.until}` : undefined);
  if (!key || key === dismissed) return null;
  const reason = issue?.reason ?? 'messages';
  const seconds = issue?.seconds || Math.max(1, Math.ceil(visitor.until - now));
  const wait = seconds < 60 ? t('chat.visitor.seconds', { seconds }) : t('chat.visitor.minutes', { minutes: Math.ceil(seconds / 60) });
  const message = () => {
    switch (reason) {
      case 'messages': return t('chat.visitor.messages', { wait });
      case 'reactions': return t('chat.visitor.reactions', { wait });
      case 'busy': case 'slow': return t('chat.visitor.wait', { wait });
      case 'duplicate': return t('chat.visitor.duplicate', { wait });
      case 'text': return t('chat.visitor.text', { characters: visitor.characters });
      case 'clock': return t('chat.visitor.clock');
      case 'verify': return t('chat.visitor.verify');
      case 'channel': case 'access': return t('chat.visitor.access');
      case 'unavailable': return t('chat.visitor.unavailable');
      case 'unknown': return t('chat.visitor.unknown');
    }
  };
  const close = () => dismiss(key);
  const verify = issue?.nonce ? () => {
    window.open(`https://public.obelisk.ar/api/obelisk/v1/verify#${issue.nonce}`, '_blank', 'noopener,noreferrer');
    close();
  } : undefined;
  return { message: message(), close, verify };
}
