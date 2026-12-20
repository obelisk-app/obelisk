'use client';

import { useMemo, useState } from 'react';
import type { ChannelRights } from '@/hooks/chat/channel/useChannelRights';
import { isPublicEditor } from '@/services/relay/relay-info';

const order = ['admin', 'editor', 'member', 'banned'] as const;
type Role = typeof order[number];

/** Group by channel grants. Inherited editing is independent of the local role. */
export function useChannelRoles(rights: ChannelRights, admins: ReadonlySet<string>, members: readonly string[]) {
  const [selected, setSelected] = useState<Role | null>(null);
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const editors = new Set(rights.editors);
    const banned = new Set(rights.banned);
    const byRole: Record<Role, string[]> = { admin: [], editor: [], member: [], banned: [...banned] };
    for (const pk of members) {
      if (!banned.has(pk)) byRole[admins.has(pk) ? 'admin' : editors.has(pk) ? 'editor' : 'member'].push(pk);
    }
    return order.map((role) => ({ role, rows: byRole[role].map((pk) => ({
      pk, role, inherited: role !== 'banned' && isPublicEditor(rights.publicPolicy, pk),
      protectedAdmin: role === 'admin' && admins.size === 1,
    })) }));
  }, [admins, members, rights.editors, rights.banned, rights.publicPolicy]);
  return {
    query, setQuery, search: query.trim().toLowerCase(), groups, selected,
    toggle: (role: Role) => setSelected(selected === role ? null : role),
    rows: groups.flatMap((g) => !selected || selected === g.role ? g.rows : []),
  };
}
