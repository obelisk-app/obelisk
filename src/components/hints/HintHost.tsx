'use client';

/**
 * Decides which hint, if any, is showing right now.
 *
 * Mounted once per shell with the surface the user is currently on. It picks
 * the first unseen hint for that surface whose anchor is actually mounted
 * and laid out, shows it, and moves to the next one when that is dismissed,
 * so a screen with three things to say walks through them at the reader's
 * pace and then goes quiet forever.
 *
 * The "anchor must be visible" rule is what keeps this honest. A hint can
 * never point at nothing, which is also how one registry serves both shells
 * and how conditional UI (voice off, no relays yet, DMs not opted into)
 * drops its own steps without anyone maintaining a condition for it.
 *
 * Using a control counts as learning it: a delegated `pointerdown` marks the
 * hint for whatever `[data-tour]` was clicked, so someone who has already
 * found the feed button is never told what the feed button is.
 */

import { useRelayAccess } from '@/services/nostr-bridge';
import { useTranslations } from 'next-intl';
import type { Shell, SurfaceId } from '@/utils/hints/registry';
import { useHintHost } from '@/hooks/hints/useHintHost';
import HintCallout from './HintCallout';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import { HelpCircleIcon } from '@/assets/icons';

export default function HintHost({
  surface,
  shell,
}: {
  surface: SurfaceId | null;
  shell: Shell;
}) {
  const t = useTranslations();
  const access = useRelayAccess();
  const blocked = access === 'restricted' || access === 'auth-required' || access === 'unreachable' || access === 'error' || access === 'authenticating';
  const vm = useHintHost(blocked ? null : surface, shell);
  if (vm.offer) return (
    <section className="relative z-10 flex shrink-0 flex-wrap items-center justify-center gap-x-5 gap-y-2 border-y border-lc-border bg-lc-dark px-3 py-2"
      aria-labelledby="hint-offer-title" data-testid="hint-offer">
      <div className="flex items-center gap-2">
        <HelpCircleIcon size={20} className="shrink-0 text-lc-green" />
        <Text id="hint-offer-title" size="sm" weight="medium">{t('shell.hints.offer')}</Text>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outlinePill" className="min-h-11" onClick={vm.muteAll} data-testid="hint-skip">{t('shell.hints.skip')}</Button>
        <Button variant="pill" className="min-h-11" onClick={vm.start} data-testid="hint-start">{t('shell.hints.start')}</Button>
      </div>
    </section>
  );
  if (!vm.hint || !vm.anchorEl) return null;

  return (
    <HintCallout
      anchor={vm.anchorEl}
      title={t(vm.hint.titleKey)}
      body={t(vm.hint.bodyKey)}
      onDismiss={vm.dismiss}
      onMuteAll={vm.muteAll}
    />
  );
}
