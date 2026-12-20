'use client';

import List from '@/components/ui/layout/List';
import { useTranslations } from 'next-intl';
import { useDmOptInGate } from '@/hooks/shell/dm/useDmOptInGate';
import Button from '@/components/ui/buttons/Button';
import { ChatIcon, LockIcon } from '@/assets/icons';
import Heading from '@/components/ui/layout/Heading';
import Text from '@/components/ui/layout/Text';

type Surface = 'desktop' | 'sidebar' | 'mobile';

export interface DmOptInGateProps {
  surface?: Surface;
  secondaryLabel?: string;
  onEnable?: () => void;
  onSecondary?: () => void;
}

const COPY_KEYS = [
  'dm.optIn.point.events',
  'dm.optIn.point.subscriptions',
  'dm.optIn.point.device',
] as const;

export default function DmOptInGate({
  surface = 'desktop',
  secondaryLabel,
  onEnable,
  onSecondary,
}: DmOptInGateProps) {
  const t = useTranslations();
  const compact = surface === 'sidebar';
  const resolvedSecondaryLabel = secondaryLabel ?? t('dm.optIn.notNow');

  const { enable } = useDmOptInGate(onEnable);

  if (surface === 'mobile') return (
    <div className="dm-opt-in native-scroll-y" data-testid="dm-opt-in-gate-mobile">
      <section className="my-auto w-full max-w-sm text-center" aria-labelledby="dm-opt-in-title-mobile">
        <div className="dm-opt-in-art" aria-hidden="true">
          <ChatIcon size={78} strokeWidth={1.5} />
          <span><LockIcon size={22} strokeWidth={2} /></span>
        </div>
        <Heading as="h3" id="dm-opt-in-title-mobile" className="text-balance text-2xl font-bold leading-tight tracking-tight">
          {t('dm.optIn.mobileTitle')}
        </Heading>
        <Text as="p" className="mt-3 text-pretty leading-relaxed text-lc-white/75">{t('dm.optIn.mobileBody')}</Text>
        <Button variant="mobilePrimary" onClick={enable} className="mt-7 min-h-12" data-testid="enable-dms-button">
          {t('dm.optIn.enable')}
        </Button>
        {onSecondary && (
          <Button variant="bare" onClick={onSecondary} className="mt-2 min-h-12 w-full rounded-full font-semibold text-lc-white active:bg-white/10">
            {resolvedSecondaryLabel}
          </Button>
        )}
      </section>
    </div>
  );

  return (
    <div
      className={compact
        ? 'flex h-full w-full items-center justify-center bg-lc-dark p-3'
        : 'flex h-full w-full items-center justify-center bg-lc-black p-6'}
      data-testid={`dm-opt-in-gate-${surface}`}
    >
      <section
        className={
          compact
            ? 'w-full rounded-xl border border-lc-border bg-lc-card p-4'
            : 'w-full max-w-md rounded-xl border border-lc-border bg-lc-dark p-6 shadow-2xl'
        }
        aria-labelledby={`dm-opt-in-title-${surface}`}
      >
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-lc-green/40 bg-lc-green/10 text-lc-green">
            <LockIcon size={18} strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <Heading as="h2" id={`dm-opt-in-title-${surface}`} className={compact ? 'text-sm font-bold text-lc-white' : 'text-lg font-bold text-lc-white'}>
              {t('dm.optIn.title')}
            </Heading>
            <Text as="p" variant="caption" className="mt-1">{t('dm.optIn.subtitle')}</Text>
          </div>
        </div>

        <List marker="none" spacing="none" className={compact ? 'space-y-2 text-xs text-lc-muted' : 'space-y-2 text-sm text-lc-muted'}>
          {COPY_KEYS.map((key) => (
            <li key={key} className="flex gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-lc-green" aria-hidden="true" />
              <span>{t(key)}</span>
            </li>
          ))}
        </List>

        <div className={compact ? 'mt-5 space-y-2' : 'mt-6 flex flex-col gap-2 sm:flex-row'}>
          <Button variant="pill" size="sm" onClick={enable} className="min-h-11" data-testid="enable-dms-button">
            {t('dm.optIn.enable')}
          </Button>
          {onSecondary && (
            <Button variant="pillSecondary" size="sm" onClick={onSecondary} className="min-h-11">
              {resolvedSecondaryLabel}
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}
