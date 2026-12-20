'use client';

import { useTranslations } from 'next-intl';
import { useUserMetadata } from '@/services/nostr-bridge';
import { useManageMemberRow } from '@/hooks/chat/members/useManageMemberRow';
import { displayNameFor } from '@/utils/identity/display-name';
import { safeNpub, shortNpubLabel } from '@/utils/identity/short-npub';
import Button from '@/components/ui/buttons/Button';
import FormError from '@/components/ui/forms/FormError';
import Text from '@/components/ui/layout/Text';

export function ChannelRoleRow({ groupId, pubkey, relayKey, role, search, inherited, protectedAdmin }: {
  groupId: string; pubkey: string; relayKey: string; role: 'admin' | 'editor' | 'member' | 'banned'; search: string;
  inherited: boolean; protectedAdmin: boolean;
}) {
  const t = useTranslations('chat.channelSettings.roles');
  const meta = useUserMetadata(pubkey);
  const name = displayNameFor(pubkey, meta);
  const short = shortNpubLabel(pubkey);
  const editorAction = role === 'editor' ? 'revoke-editor' : 'grant-editor';
  const adminAction = role === 'admin' ? 'demote' : 'promote';
  const { confirming, busy, error, ask, cancel, confirmPending } = useManageMemberRow(groupId, pubkey, relayKey);
  if (search && !`${name} ${short} ${safeNpub(pubkey)} ${pubkey}`.toLowerCase().includes(search)) return null;
  return (
    <div className="space-y-2 rounded-lg border border-lc-border p-3" data-testid={`role-${pubkey}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <Text as="div" size="sm" weight="semibold" className="truncate">{name}</Text>
          {name !== short && <Text as="div" size="11" tone="muted">{short}</Text>}
        </div>
        <Text size="xs" className="shrink-0 rounded-full bg-lc-card px-2 py-1">{t(role)}</Text>
      </div>
      {inherited && <Text as="p" size="xs" tone="muted">{t('inherited')}</Text>}
      {protectedAdmin ? <Text as="p" size="xs" tone="muted">{t('lastAdmin')}</Text> : confirming ? (
        <div className="space-y-2">
          <Text as="p" size="xs">{t(`confirm.${confirming}`, { name })}</Text>
          <div className="flex justify-end gap-2">
            <Button variant="outlinePill" size="xs" onClick={cancel}>{t('cancel')}</Button>
            <Button variant={confirming === 'ban' || confirming === 'remove' ? 'danger' : 'pill'} size="xs" onClick={confirmPending}>{t(`actions.${confirming}`)}</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {role === 'banned' ? (
            <Button variant="outlinePill" size="xs" disabled={busy} onClick={() => ask('unban')}>{t('actions.unban')}</Button>
          ) : (
            <>
              {role !== 'admin' && <Button variant="outlinePill" size="xs" disabled={busy} onClick={() => ask(editorAction)}>{t(`actions.${editorAction}`)}</Button>}
              <Button variant="outlinePill" size="xs" disabled={busy} onClick={() => ask(adminAction)}>{t(`actions.${adminAction}`)}</Button>
              <Button variant="outlinePill" size="xs" disabled={busy} onClick={() => ask('remove')}>{t('actions.remove')}</Button>
              {role !== 'admin' && <Button variant="outlinePill" size="xs" tone="danger" disabled={busy} onClick={() => ask('ban')}>{t('actions.ban')}</Button>}
            </>
          )}
        </div>
      )}
      <FormError>{error}</FormError>
    </div>
  );
}
