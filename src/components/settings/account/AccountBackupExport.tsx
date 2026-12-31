'use client';

import Button from '@/components/ui/buttons/Button';
import { useTranslations } from 'next-intl';
import { useAccountBackupExport } from '@/hooks/settings/account/useAccountBackupExport';
import Text from '@/components/ui/layout/Text';
import { DownloadIcon } from '@/assets/icons';

export default function AccountBackupExport({ mobile = false }: { mobile?: boolean }) {
  const t = useTranslations();
  const { status, message, working, download } = useAccountBackupExport();

  return (
    <div>
      <Button
        variant="bare"
        type="button"
        className={mobile
          ? 'settings-row action'
          : 'settings-panel settings-backup flex w-full items-center gap-4 text-left disabled:opacity-60'}
        onClick={download}
        disabled={working}
        data-testid={mobile ? 'mobile-download-backup' : 'desktop-download-backup'}
      >
        {mobile ? <DownloadIcon size={20} /> : <span className="settings-shortcut-icon shrink-0"><DownloadIcon size={20} /></span>}
        <span style={{ minWidth: 0, flex: 1 }}>
          <span className={mobile ? '' : 'settings-label block'}>
            {working ? t('settings.preferences.backup.working') : t('settings.preferences.backup.action')}
          </span>
          <span className={mobile ? 'settings-row-meta muted' : 'settings-hint block'} style={mobile ? { display: 'block', maxWidth: '100%', marginTop: 3 } : undefined}>
            {t('settings.preferences.backup.description')}
          </span>
        </span>
      </Button>
      {message && (
        <Text as="p" className={mobile ? 'px-4 py-2 text-xs' : 'mt-2 px-1 text-xs'} role={status === 'error' ? 'alert' : 'status'}>
          {message}
        </Text>
      )}
    </div>
  );
}
