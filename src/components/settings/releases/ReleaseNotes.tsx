'use client';

import { useTranslations } from 'next-intl';
import { WEB_RELEASES } from '@/constants/settings/releases';
import Heading from '@/components/ui/layout/Heading';
import Card from '@/components/ui/layout/Card';
import List from '@/components/ui/layout/List';
import Text from '@/components/ui/layout/Text';
import { ChevronDownIcon } from '@/assets/icons';

/** Both shells render the same release history, available offline. */
export default function ReleaseNotes() {
  const t = useTranslations();
  return (
    <div data-testid="release-notes" className="space-y-4">
      {WEB_RELEASES.map((release, index) => (
        <Card as="article" key={release.version} className="settings-panel settings-release">
          <details open={index === 0}>
            <summary>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <Text variant="caption" className="font-mono">{t('settings.releases.version', {
                  version: release.version === 'next' ? t('settings.releases.next') : release.version,
                })}</Text>
                <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + (release.status === 'available'
                  ? 'bg-lc-green/10 text-lc-green' : 'bg-lc-border text-lc-muted')}>
                  {t(`settings.releases.${release.status}`)}
                </span>
              </div>
              <Heading as="h3" className="text-base font-semibold text-lc-white">{t(`settings.releases.${release.title}`)}</Heading>
              <ChevronDownIcon size={18} />
            </summary>
            <List spacing="relaxed" className="text-sm leading-relaxed text-lc-white/85 marker:text-lc-green">
              {release.changes.map(key => <li key={key}>{t(`settings.releases.${key}`)}</li>)}
            </List>
          </details>
        </Card>
      ))}
    </div>
  );
}
