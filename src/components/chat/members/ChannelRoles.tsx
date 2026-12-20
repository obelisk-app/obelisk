'use client';

import { useTranslations } from 'next-intl';
import type { ChannelRights } from '@/hooks/chat/channel/useChannelRights';
import { useChannelRoles } from '@/hooks/chat/members/useChannelRoles';
import Button from '@/components/ui/buttons/Button';
import Input from '@/components/ui/forms/Input';
import Text from '@/components/ui/layout/Text';
import { ChannelRoleRow } from './ChannelRoleRow';

export function ChannelRoles({ groupId, rights, admins, members }: {
  groupId: string; rights: ChannelRights; admins: ReadonlySet<string>; members: readonly string[];
}) {
  const t = useTranslations('chat.channelSettings.roles');
  const vm = useChannelRoles(rights, admins, members);
  if (!rights.relayKey) return null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {vm.groups.map(({ role, rows }) => (
          <Button key={role} variant="outline" size="sm" tone={vm.selected === role ? 'accent' : 'default'}
            aria-pressed={vm.selected === role} onClick={() => vm.toggle(role)}>
            {t(role)} · {rows.length}
          </Button>
        ))}
      </div>
      <Text as="p" size="xs" tone="muted">{t('help')}</Text>
      <Input aria-label={t('search')} placeholder={t('search')} value={vm.query} onChange={(e) => vm.setQuery(e.target.value)} size="sm" />
      <div className="max-h-[40vh] space-y-2 overflow-y-auto">
        {vm.rows.map(({ pk, role, inherited, protectedAdmin }) => (
          <ChannelRoleRow key={`${rights.relayKey}:${role}:${pk}`} groupId={groupId} pubkey={pk} relayKey={rights.relayKey!}
            search={vm.search} role={role} inherited={inherited} protectedAdmin={protectedAdmin} />
        ))}
        <Text as="p" size="xs" tone="muted" className="hidden only:block">{t('empty')}</Text>
      </div>
    </div>
  );
}
