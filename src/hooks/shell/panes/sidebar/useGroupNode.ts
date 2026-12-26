'use client';

import { useState, type MouseEvent } from 'react';
import { useCurrentRelayUrl, type JsGroup } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';
import { wotColorClass } from '@/services/wot/colors';
import { useCachedChannelHighlights } from '@/hooks/read-state/useChannelHighlights';
import { isChannelMuted, useChannelPref } from '@/store/chat/channel-prefs';
import type { View } from '@/utils/shell/desktop/view';
import { descendantRows, knownGroups } from '@/utils/shell/panes/sidebar/channel-tree';
import { groupBadges, groupLabel, groupNodeIndent, wotDistanceTitle } from '@/utils/shell/panes/sidebar/group-node';
import { readForumCollapsed, writeForumCollapsed } from '@/services/shell/panes/sidebar/forum-collapsed';

/**
 * One desktop channel row's view model: whether it is the open channel, its
 * badges and markers, its right-click menu, and for a publication the fold
 * of its thread list.
 */
export function useGroupNode({ group, view, depth, childrenByParent, groupsById, distanceById, recentSubchannelIds }: {
  group: JsGroup;
  view: View;
  depth: number;
  childrenByParent: Readonly<Record<string, ReadonlyArray<string>>>;
  groupsById: Readonly<Record<string, JsGroup>>;
  recentSubchannelIds?: ReadonlySet<string>;
  distanceById?: Readonly<Record<string, number | null>>;
}) {
  const childIds = childrenByParent[group.id] ?? [];
  const active = view.kind === 'group' && view.groupId === group.id;
  const myPubkey = useMyPubkey();
  const highlights = useCachedChannelHighlights(group.id, myPubkey);
  const relay = useCurrentRelayUrl();
  const pref = useChannelPref(relay, group.id);
  const muted = isChannelMuted(pref);
  const badges = groupBadges({ muted, unfollowed: pref.unfollowed, ...highlights });
  // Right-click: the channel menu (mark read, follow, mute, notify, copy link).
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  // The sidebar starts with recent subchannels. Standalone trees keep their publication fold.
  const isCollapsible = childIds.length > 0 && (group.kind === 'forum' || (depth === 0 && !!recentSubchannelIds));
  const [collapsed, setCollapsed] = useState(() => recentSubchannelIds ? true : readForumCollapsed(group.id));
  const isVisible = (id: string) => !collapsed || !recentSubchannelIds || recentSubchannelIds.has(id);

  return {
    active,
    relay,
    muted,
    /** Unfollowed or muted: drawn faded unless it is the open channel. */
    dimmed: (!!pref.unfollowed || muted) && !active,
    ...badges,
    pendingCount: highlights.pendingCount,
    label: groupLabel(group),
    indent: groupNodeIndent(depth),
    wotClass: distanceById ? wotColorClass(distanceById[group.id] ?? null) : '',
    wotTitle: wotDistanceTitle(distanceById?.[group.id]),
    isCollapsible,
    collapsed: isCollapsible && collapsed,
    toggleCollapsed: () => {
      setCollapsed(!collapsed);
      if (!recentSubchannelIds) writeForumCollapsed(group.id, !collapsed);
    },
    /** The child channels this client knows (a publication's threads). */
    children: group.kind === 'forum'
      ? knownGroups(childIds.filter(isVisible), groupsById)
      : [],
    descendants: depth === 0 && group.kind !== 'forum'
      ? descendantRows(childIds, childrenByParent, groupsById).filter(({ group }) => isVisible(group.id))
      : [],
    menuAt,
    menuTarget: relay ? {
      relay,
      channelId: group.id,
      name: groupLabel(group),
      canFollow: !recentSubchannelIds || depth > 0 || !!pref.unfollowed,
      hasUnread: highlights.unread > 0 || highlights.mentionsOrReplies > 0,
    } : null,
    openMenu: (e: MouseEvent) => {
      if (!relay) return;
      e.preventDefault();
      setMenuAt({ x: e.clientX, y: e.clientY });
    },
    closeMenu: () => setMenuAt(null),
  };
}
