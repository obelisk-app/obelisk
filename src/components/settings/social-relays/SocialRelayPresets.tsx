import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import Card from '@/components/ui/layout/Card';
import { CheckIcon, PlusIcon } from '@/assets/icons';
import { SOCIAL_RELAY_PRESETS } from '@/constants/social/relays';
import { socialRelayPresetChips } from '@/utils/settings/social-relays';
import type { Translate } from '@/i18n/keys';

/** The suggested relays: one chip each, marked once it is already in the draft. */
export default function SocialRelayPresets({
  draft,
  canAdd,
  onAdd,
  t,
}: {
  draft: ReadonlyArray<string>;
  canAdd: boolean;
  onAdd: (url: string) => void;
  t: Translate;
}) {
  return (
    <Card className="settings-panel space-y-3">
      <Text as="p" className="settings-label">
        {t('settings.preferences.socialRelays.suggested')}
      </Text>
      <div className="settings-columns" data-testid="social-relay-presets">
        {socialRelayPresetChips(SOCIAL_RELAY_PRESETS, draft, canAdd).map((chip) => (
          <Button
            variant="bare"
            key={chip.url}
            type="button"
            onClick={() => onAdd(chip.url)}
            disabled={chip.disabled}
            className="settings-choice flex items-center justify-between gap-2 text-left disabled:cursor-default"
            title={t(`settings.preferences.socialRelays.preset.${chip.note}`)}
            data-testid="social-relay-preset"
            data-added={chip.added || undefined}
          >
            <span className="min-w-0">
              <span className="block font-mono font-semibold">{chip.host}</span>
              <span className="settings-hint block">{t(`settings.preferences.socialRelays.preset.${chip.note}`)}</span>
            </span>
            {chip.added ? <CheckIcon title={t('settings.preferences.socialRelays.added')} /> : <PlusIcon />}
          </Button>
        ))}
      </div>
    </Card>
  );
}
