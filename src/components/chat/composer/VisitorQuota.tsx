'use client';

import { useTranslations } from 'next-intl';
import { useVisitor } from '@/services/nostr-bridge';
import Text from '@/components/ui/layout/Text';

export default function VisitorQuota() {
  const t = useTranslations();
  const v = useVisitor();
  if (!v) return null;
  return (
    <Text as="p" size="xs" className="mb-1 px-2 py-1 text-lc-green" role="status" data-testid="visitor-quota">
      {t('chat.visitor.quota', { left: v.left, messages: v.messages, hours: v.hours })}
    </Text>
  );
}
