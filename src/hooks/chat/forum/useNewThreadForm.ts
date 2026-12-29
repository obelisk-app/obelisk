'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useBridge, useCurrentRelayUrl } from '@/services/nostr-bridge';
import { newThreadForm, type NewThreadTarget } from '@/services/chat/forum/new-thread-form';
import { useMyPubkey, useSessionGeneration, useSignerReady } from '@/hooks/session/useSession';
import { useForm } from '@/hooks/common/useForm';

/** Keep the first channel message with the form and identity that created the discussion. */
export function useNewThreadForm(target: Omit<NewThreadTarget, 'signerReady' | 'myPubkey' | 'captureOwner'>) {
  const bridge = useBridge();
  // The subscription replays in an effect. Its initial empty value must
  // not turn that replay into a relay switch and erase the search title.
  const relay = useCurrentRelayUrl() || bridge?.currentRelayUrl.get() || '';
  const myPubkey = useMyPubkey();
  const generation = useSessionGeneration();
  const signerReady = useSignerReady();
  const owner = useMemo(() => ({ bridge, relay, myPubkey, generation, group: target.forumGroupId }),
    [bridge, relay, myPubkey, generation, target.forumGroupId]);
  const [draftOwner, setDraftOwner] = useState(owner);
  const current = useRef<typeof owner | null>(owner);
  useLayoutEffect(() => {
    current.current = owner;
    return () => { current.current = null; };
  }, [owner]);
  const form = useForm(newThreadForm({
    ...target, signerReady, myPubkey,
    captureOwner() {
      if (!bridge) throw new DOMException('Bridge is unavailable', 'AbortError');
      const assertSession = bridge.captureSessionGuard();
      return (active) => {
        assertSession();
        if (current.current !== owner || (active && active !== bridge) || !bridge.isLoggedIn.get()
          || bridge.getSessionGeneration() !== generation || bridge.currentRelayUrl.get() !== relay || bridge.getPublicKey() !== myPubkey) {
          throw new DOMException('Discussion was superseded', 'AbortError');
        }
      };
    },
  }));
  if (draftOwner !== owner) {
    setDraftOwner(owner);
    form.reset({ title: '', body: '', tagIds: [] });
  }
  return form;
}
