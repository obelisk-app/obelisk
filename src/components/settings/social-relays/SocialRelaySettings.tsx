'use client';

/**
 * Social (feed) relay configuration.
 *
 * Replaces `ProfileFeedRelaySettings`, which offered exactly three fixed text
 * boxes: `parseProfileFeedRelays` returned `null` for any other count, so
 * there was no way to add a fourth relay or drop to two, no way to see
 * whether a relay was reachable, and no way to reuse the relay list the user
 * had already published as NIP-65.
 *
 * The draft and its actions live in `useSocialRelayDraft`; the rows and the
 * suggestion chips are in `./social-relays/`.
 */

import Row from '@/components/ui/layout/Row';
import Section from '@/components/ui/layout/Section';
import Card from '@/components/ui/layout/Card';
import { PlusIcon } from '@/assets/icons';
import { RELAY_SETTINGS_ANCHOR } from '@/constants/settings/open-settings';
import { useTranslations } from 'next-intl';
import { useSocialRelayDraft, type SocialRelayDraftStatus } from '@/hooks/settings/social-relays/useSocialRelayDraft';
import SocialRelayPresets from './SocialRelayPresets';
import SocialRelayRows from './SocialRelayRows';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import type { MessageKey } from '@/i18n/keys';

const STATUS_KEY: Record<Exclude<SocialRelayDraftStatus, 'idle'>, MessageKey> = {
  invalid: 'settings.preferences.socialRelays.invalid',
  importing: 'settings.preferences.socialRelays.importing',
  'import-empty': 'settings.preferences.socialRelays.importEmpty',
  saved: 'settings.preferences.profileFeed.saved',
};

export default function SocialRelaySettings({ mobile = false }: { mobile?: boolean }) {
  const t = useTranslations();
  const relays = useSocialRelayDraft();
  const { status } = relays;

  const fields = (
    <>
      <Card className="settings-panel space-y-4">
        <Text as="p" variant="muted">{t('settings.preferences.socialRelays.description')}</Text>
        <SocialRelayRows
          draft={relays.draft}
          statuses={relays.statuses}
          invalid={relays.invalid}
          onUpdate={relays.update}
          onRemove={relays.remove}
          t={t}
        />
        <div className="settings-actions">
          <Button
            variant="outline"
            onClick={relays.addBlank}
            disabled={!relays.canAdd}
            data-testid="social-relay-add"
          >
            <PlusIcon /> {t('settings.preferences.socialRelays.add')}
          </Button>
          {relays.canImport && (
            <Button
              variant="outline"
              loading={status === 'importing'}
              onClick={() => void relays.importFromNip65()}
              data-testid="social-relay-import"
            >
              {t('settings.preferences.socialRelays.import')}
            </Button>
          )}
        </div>
      </Card>

      <SocialRelayPresets draft={relays.draft} canAdd={relays.canAdd} onAdd={relays.addPreset} t={t} />

      <Row className="settings-footer settings-relay-footer sticky bottom-0 z-10">
        {status !== 'idle' && (
          <span
            className={`mr-auto text-sm ${status === 'invalid' || status === 'import-empty' ? 'text-red-400' : 'text-lc-green'}`}
            role="status"
          >
            {t(STATUS_KEY[status])}
          </span>
        )}
        <Button variant="outline" onClick={relays.reset} data-testid="social-relay-reset">
          {t('settings.preferences.socialRelays.reset')}
        </Button>
        <Button onClick={relays.save} data-testid="social-relay-save">
          {t('common.save')}
        </Button>
      </Row>
    </>
  );

  return (
    <Section
      variant={mobile ? 'mobile' : 'settings'}
      headingAs="h3"
      title={t('settings.preferences.socialRelays.title')}
      className="settings-group"
      contentClassName="space-y-4"
      id={RELAY_SETTINGS_ANCHOR}
      data-testid="social-relay-settings"
    >
      {fields}
    </Section>
  );
}
