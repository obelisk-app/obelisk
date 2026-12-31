'use client';

import { useTranslations } from 'next-intl';
import Card from '@/components/ui/layout/Card';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';
import { useRelayInviteLinkActions } from '@/hooks/settings/invite/useRelayInviteLinkActions';
import { CopyIcon, ShareIcon } from '@/assets/icons';

/**
 * The link just made, on its own above the list, with Copy and Share. Nothing
 * is copied behind the person's back: the clipboard only answers a click.
 */
export default function RelayInviteNewLink({ link, relayName }: { link: string; relayName: string }) {
  const t = useTranslations();
  const vm = useRelayInviteLinkActions(link, relayName);
  return (
    <Card className="settings-panel space-y-3 ring-1 ring-lc-green" data-testid="relay-invite-new-link">
      <Text as="p" size="sm" weight="semibold" tone="accent">{t('settings.invites.newLinkTitle')}</Text>
      <Text as="p" size="xs" tone="muted">{t('settings.invites.newLinkHint')}</Text>
      <Text as="p" size="13" tone="default" className="select-all break-all rounded-xl border border-white/15 bg-lc-black p-3 font-mono" data-testid="relay-invite-new-link-url">{link}</Text>
      <div className="settings-actions">
        <Button size="sm" onClick={vm.copy} aria-live="polite" data-testid="relay-invite-new-copy">
          <CopyIcon size={14} />
          {vm.copied ? t('settings.invites.copiedShort') : t('settings.invites.copy')}
        </Button>
        {vm.canShare && (
          <Button size="sm" variant="outline" onClick={vm.share} data-testid="relay-invite-new-share">
            <ShareIcon size={14} />
            {t('settings.invites.share')}
          </Button>
        )}
      </div>
    </Card>
  );
}
