'use client';

import { useTranslations } from 'next-intl';
import { useCachedNames } from '@/hooks/social/profile/useCachedNames';
import { shortNpubLabel } from '@/utils/identity/short-npub';
import Text from '@/components/ui/layout/Text';

/** A local preview of the public tags and destinations before posting. */
export default function ReplyAudience({ people, relays }: { people: readonly string[]; relays: readonly string[] }) {
  const t = useTranslations();
  const name = useCachedNames(people.join(','), true);
  return (
    <details className="mt-1 min-w-0 shrink-0 text-xs" data-testid="reply-audience">
      <summary className="min-h-11 cursor-pointer rounded-md py-3 font-medium text-lc-white hover:text-lc-green focus-visible:outline-lc-green">
        {t('social.replyAudience', { count: people.length })}
      </summary>
      <div className="space-y-1.5 pb-2 leading-relaxed [overflow-wrap:anywhere]">
        {people.map(key => <Text as="p" key={key} size="xs">
          <bdi>{name(key)}</bdi>{name(key) !== shortNpubLabel(key) && <span className="ml-2 text-lc-muted">{shortNpubLabel(key)}</span>}
        </Text>)}
        <Text as="p" size="xs" className="pt-1 font-medium">{t('social.relaySettings')}</Text>
        {relays.map(url => <Text as="p" key={url} variant="caption">{url}</Text>)}
      </div>
    </details>
  );
}
