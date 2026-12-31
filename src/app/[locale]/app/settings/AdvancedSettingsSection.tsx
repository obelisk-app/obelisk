'use client';

import { setPreference } from '@/services/preferences/preferences';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import AccountBackupExport from '@/components/settings/account/AccountBackupExport';
import DeveloperSignatureTest from '@/components/settings/account/DeveloperSignatureTest';
import Card from '@/components/ui/layout/Card';
import { useTranslations } from 'next-intl';
import { ToggleRow } from './ToggleRow';
import Heading from '@/components/ui/layout/Heading';

export function AdvancedSettingsSection() {
  const prefs = usePreferences();
  const t = useTranslations();
  return (
    <div className="space-y-4">
      <AccountBackupExport />
      <Card as="section" className="settings-panel space-y-4" data-testid="desktop-developer-settings">
        <Heading as="h3" variant="panel">{t('settings.developer.section')}</Heading>
        <ToggleRow
          label={t('settings.developer.relayLogs')}
          description={t('settings.developer.relayLogsHelp')}
          checked={prefs.developerRelayDebug}
          onChange={(v) => setPreference('developerRelayDebug', v)}
        />
        <DeveloperSignatureTest />
      </Card>
    </div>
  );
}
