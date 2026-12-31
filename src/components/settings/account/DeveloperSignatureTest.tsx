'use client';

import Button from '@/components/ui/buttons/Button';
import { useTranslations } from 'next-intl';
import { useDeveloperSignatureTest } from '@/hooks/settings/account/useDeveloperSignatureTest';

export default function DeveloperSignatureTest({ mobile = false }: { mobile?: boolean }) {
  const t = useTranslations();
  const vm = useDeveloperSignatureTest();

  const controls = (
    <>
      {mobile && (
        <Button
          variant="mobileRow"
          type="button"
          role="switch"
          aria-checked={vm.relayDebug}
          data-testid="mobile-developer-relay-debug-toggle"
          onClick={vm.toggleRelayDebug}
        >
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: 'block' }}>{t('settings.developer.relayLogs')}</span>
            <span className="settings-row-meta muted" style={{ display: 'block', maxWidth: '100%', marginTop: 3 }}>{t('settings.developer.console')}</span>
          </span>
          <span aria-hidden="true" className={`toggle ${vm.relayDebug ? 'on' : ''}`} />
        </Button>
      )}
      <div className={mobile ? 'space-y-3 p-4' : 'mt-3 space-y-3'}>
        <div className="settings-hint">
          {t('settings.developer.signatureHelp')}
        </div>
        <Button
          variant="outline"
          type="button"
          disabled={!vm.signerReady || vm.running}
          onClick={vm.run}
          className={mobile ? 'w-full' : undefined}
          data-testid="request-mock-signatures"
        >
          {vm.running
            ? t('settings.developer.waiting', { done: vm.accepted + vm.rejected, total: vm.total })
            : t('settings.developer.requestAll', { count: vm.total })}
        </Button>
        {vm.requested > 0 && !vm.running && (
          <div className="settings-hint" role="status">
            {t('settings.developer.results', { accepted: vm.accepted, rejected: vm.rejected })}
          </div>
        )}
      </div>
    </>
  );
  if (mobile) return <div className="preference-group divide-y divide-white/15" data-testid="developer-signature-test">{controls}</div>;
  return (
    <details className="settings-disclosure" data-testid="developer-signature-test">
      <summary>
        {t('settings.developer.title')}
      </summary>
      {controls}
    </details>
  );
}
