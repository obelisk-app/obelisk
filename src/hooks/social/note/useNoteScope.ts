import { useMemo } from 'react';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import { noteScope } from '@/services/social/note-preview';

/** The feed, its preview cards and the thread reader share this namespace. */
export function useNoteScope() {
  const account = useMyPubkey();
  const session = useSessionGeneration();
  const { socialRelays } = usePreferences();
  return useMemo(() => noteScope(account, socialRelays, session), [account, socialRelays, session]);
}
