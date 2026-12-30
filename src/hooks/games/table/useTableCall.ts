import { useCallback, useEffect, useRef, useState } from 'react';
import { useConnectionState, useCurrentRelayUrl, useGroupById, useRelayAccess, useVisitor } from '@/services/nostr-bridge';
import { useHiddenAuthors } from '@/hooks/social/profile/useHiddenAuthors';
import { useMyLoginMethod, useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { useVoiceStore } from '@/store/voice';
import { useDmCallStore } from '@/store/call/dm-call-store';
import type { GameSession } from '@/lib/games/session/session';
import type { CallState, TableCall } from '@/services/games/table-call';
import { tablePlayers } from '@/utils/games/table/table-voice';
import { MAX_PARTICIPANTS } from '@/constants/voice/client';
import { currentRelayVisit } from '@/services/common/reset';
import { useChannelRights } from '@/hooks/chat/channel/useChannelRights';

const idle: CallState = { phase: 'idle', mic: false, connected: 0 };

export function useTableCall(session: GameSession) {
  const me = useMyPubkey();
  const relay = useCurrentRelayUrl();
  const method = useMyLoginMethod();
  const generation = useSessionGeneration();
  const access = useRelayAccess(relay);
  const connected = useConnectionState() === 'Connected';
  const group = useGroupById(session.channelId);
  const visitor = useVisitor();
  const muted = useHiddenAuthors();
  const inVoice = useVoiceStore(s => !!s.currentVoiceChannelId || s.isConnecting);
  const inDm = useDmCallStore(s => !['idle', 'ended', 'incoming'].includes(s.status));
  const players = tablePlayers(session, me);
  const { banned } = useChannelRights(group, players.length ? relay : '', me);
  const allowed = players.length > 1 && !players.some(pk => muted.includes(pk) || banned.includes(pk)) && !visitor &&
    group?.kind === 'text' && group.isPublic && !group.isHidden && !group.isRestricted;
  const ready = allowed && connected && !!relay && !!method && (access === 'ok' || access === 'unknown');
  const scope = [generation, session.id, session.startId, session.channelId, me, relay, method, ...players].join(':');
  const [state, setState] = useState<CallState>(idle);
  const [reviewing, setReview] = useState('');
  const active = useRef<{ call?: TableCall } | null>(null);
  const leave = useCallback(() => {
    const visit = active.current;
    active.current = null;
    visit?.call?.close();
    setReview('');
    setState(idle);
  }, []);

  useEffect(() => {
    const hide = () => { if (document.hidden) leave(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    window.addEventListener('offline', leave);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('offline', leave);
      leave();
    };
  }, [scope, allowed, ready, inVoice, inDm, leave]);

  const join = async () => {
    setReview('');
    if (active.current || !ready || !me || !method || !session.startId || document.hidden || inVoice || inDm || players.length > MAX_PARTICIPANTS) return;
    const relayVisit = currentRelayVisit();
    const visit: { call?: TableCall } = {};
    active.current = visit;
    setState({ ...idle, phase: 'joining' });
    try {
      const { TableCall } = await import('@/services/games/table-call');
      if (active.current !== visit) return;
      if (relayVisit.aborted) return leave();
      visit.call = new TableCall(next => {
        if (active.current !== visit) return;
        if (next.phase === 'idle') active.current = null;
        setState(next);
      });
      await visit.call.join(me, session.startId, players, relay, method, session.id, session.channelId);
    } catch {
      if (active.current !== visit) return;
      leave();
      setState({ ...idle, error: 'failed' });
    }
  };
  const unavailable: CallState['error'] = !ready ? 'network' : inVoice || inDm ? 'otherCall' : players.length > MAX_PARTICIPANTS ? 'limit' : undefined;
  return { allowed, state, join, leave, unavailable, review: reviewing === scope, open: () => setReview(scope),
    dismiss: () => setReview(''), toggle: () => active.current?.call?.toggle(), resume: () => active.current?.call?.resume() };
}
