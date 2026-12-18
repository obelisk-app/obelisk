'use client';

import { useRelayInfo } from '@/hooks/relay/info/useRelayInfo';
import { useChannelModeration, type JsGroup } from '@/services/nostr-bridge';
import { isPublicEditor } from '@/services/relay/relay-info';

/** Presentation only. The relay checks the signing key and the full patch at write time. */
export function useChannelRights(group: JsGroup | null | undefined, relay: string, me: string | null) {
  const { info } = useRelayInfo(relay, 60_000);
  const roster = useChannelModeration(group?.id ?? '');
  const relayKey = info?.publicEditors && info.pubkey;
  const trusted = relayKey && roster?.author === relayKey ? roster : null;
  const editors = trusted?.editors ?? [];
  const banned = trusted?.banned ?? [];
  const publicPolicy = group?.isPublic && !group.isHidden ? info : null;
  const canEdit = !!me && !!group && !banned.includes(me) && (editors.includes(me) || isPublicEditor(publicPolicy, me));
  return { relayKey, editors, banned, canEdit, publicPolicy };
}

export type ChannelRights = ReturnType<typeof useChannelRights>;
