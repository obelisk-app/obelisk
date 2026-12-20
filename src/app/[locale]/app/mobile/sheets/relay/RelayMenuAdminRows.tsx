'use client';

import { useTranslations } from 'next-intl';
import type { RelayMenuPanel } from '@/hooks/shell/mobile/sheets/relay/useRelayMenuSheet';
import { RelayMenuRow } from './RelayMenuRow';
import { HashIcon, ImageIcon, SmileIcon, StarIcon, UsersIcon } from '@/assets/icons';

/** The relay operator's part of the relay menu: one row per admin panel. */
export function RelayMenuAdminRows({ onOpen, canManageLayout = true }: { onOpen: (panel: RelayMenuPanel) => void; canManageLayout?: boolean }) {
  const t = useTranslations();
  return (
    <section>
      <div data-testid="mobile-relay-admin-section" className="mb-2 px-1 text-sm font-semibold text-lc-green">
        {t('mobile.members.admin')}
      </div>
      <div className="preference-group">
      <RelayMenuRow
        icon={<ImageIcon size={20} strokeWidth={1.5} />}
        rowLabel={t('mobile.branding.edit')}
        hint={t('mobile.branding.hint')}
        onClick={() => onOpen('branding')}
      />
      <RelayMenuRow
        icon={<SmileIcon size={20} strokeWidth={1.5} />}
        rowLabel={t('mobile.settings.packs')}
        hint="NIP-51"
        onClick={() => onOpen('emojis')}
      />
      {canManageLayout && <RelayMenuRow
        icon={<HashIcon size={20} strokeWidth={1.5} />}
        rowLabel={t('mobile.layout.title')}
        hint={t('mobile.space.layoutHint')}
        onClick={() => onOpen('categories')}
      />}
      <RelayMenuRow
        icon={<StarIcon size={20} strokeWidth={1.5} />}
        rowLabel={t('mobile.space.roles')}
        hint={t('mobile.space.rolesHint')}
        onClick={() => onOpen('roles')}
      />
      <RelayMenuRow
        icon={<UsersIcon size={20} strokeWidth={1.5} />}
        rowLabel={t('mobile.space.people')}
        hint={t('mobile.space.peopleHint')}
        onClick={() => onOpen('members')}
      />
      </div>
    </section>
  );
}
