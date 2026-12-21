import { useEffect, useState, useSyncExternalStore } from 'react';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { useBridge, useConnectionState, useCurrentRelayUrl, useGroupMetadataEose, useGroups, useRelayAccess } from '@/services/nostr-bridge';
import { communityHistory, type CommunityInteraction } from '@/services/social/community-history';
import { useModerationStore } from '@/store/moderation';
import { shortNpubLabel } from '@/utils/identity/short-npub';

export function useCommunityHistory(revision: number) {
  const owner = useMyPubkey();
  const bridge = useBridge();
  const relay = useCurrentRelayUrl();
  const access = useRelayAccess(relay);
  const connected = useConnectionState() === 'Connected' && access === 'ok';
  const directoryReady = useGroupMetadataEose();
  const muted = useModerationStore(s => s.mutedPubkeys);
  const blocked = useModerationStore(s => s.blockedPubkeys);
  const moderation = useSyncExternalStore(cb => bridge?.moderationByGroup.subscribe(cb) ?? (() => {}),
    () => bridge?.moderationByGroup.get(), () => undefined);
  const groups = useGroups().filter(group => group.kind === 'text' && group.isPublic && group.isOpen && !group.isHidden && !group.isRestricted
    && owner && !moderation?.[group.id]?.banned.includes(owner)).slice(0, 200);
  const names = new Map(groups.map(g => [g.id, g.name || g.id]));
  const ids = JSON.stringify([...names.keys()]);
  const scope = JSON.stringify([owner, useSessionGeneration(), relay, connected, directoryReady, ids, revision]);
  const [page, setPage] = useState<{ scope: string; rows: CommunityInteraction[]; failed?: boolean }>();
  useEffect(() => {
    if (!bridge || !owner || !connected || !relay || !directoryReady) return;
    const controller = new AbortController();
    void communityHistory(bridge, relay, owner, JSON.parse(ids), controller.signal).then(rows => {
      if (!controller.signal.aborted) setPage({ scope, rows });
    }).catch(() => {
      if (!controller.signal.aborted) setPage({ scope, rows: [], failed: true });
    });
    return () => controller.abort();
  }, [bridge, owner, relay, connected, directoryReady, scope, ids]);
  const current = page?.scope === scope ? page : undefined;
  const rows = (current?.rows ?? []).filter(({ message }) => !muted.includes(message.pubkey) && !blocked.includes(message.pubkey))
    .map(({ reaction, message, channel }) => ({ id: reaction.id, channel: names.get(channel), content: message.content,
      label: !reaction.content || reaction.content === '+' ? '👍' : reaction.content, author: shortNpubLabel(message.pubkey) }));
  const failed = !owner || !bridge || !connected || !relay || !!current?.failed;
  return { rows, relay, failed, loading: !failed && !current };
}
