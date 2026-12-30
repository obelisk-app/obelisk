'use client';

import { useId, useLayoutEffect } from 'react';
import { useMessageZapStore, type ZapTarget } from '@/store/chat/message-zap';
import { useCurrentRelayUrl, useUserMetadata } from '@/services/nostr-bridge';
import { useMyPubkey, useSessionGeneration } from '@/hooks/session/useSession';
import { useProfileRefresh } from '@/hooks/chat/profile/useProfileRefresh';
import { usePreferences } from '@/hooks/preferences/usePreferences';
import { subscribePreferences, getPreferences } from '@/services/preferences/preferences';
import { useForm } from '@/hooks/common/useForm';
import { useSendZap } from './useSendZap';

/** Both shells own one modal. Discard pending forms on logout, replacement
 * or relay change, and keep late completions from closing a newer request. */
export function useMessageZapTarget() {
  const { target, requestId, close } = useMessageZapStore();
  const owner = useMyPubkey();
  const generation = useSessionGeneration();
  const relay = useCurrentRelayUrl();
  useLayoutEffect(() => () => { close(); }, [owner, generation, relay, close]);
  useLayoutEffect(() => {
    if (!target?.post) return;
    const { scope } = target.post;
    const check = () => {
      const selected = getPreferences().socialRelays;
      if (scope.session !== generation || scope.account !== owner || selected.length !== scope.relays.length
          || scope.relays.some((url, i) => selected[i] !== url)) close(requestId);
    };
    check();
    return subscribePreferences(check);
  }, [owner, generation, target, requestId, close]);
  return { target, requestId, close: () => close(requestId) };
}

/**
 * The zap dialog's form: the amount (the target's default to start, 0 for
 * anything that is not a number) and the comment are the common form's
 * values; who it goes to and their lightning address come from their kind 0
 * first, then what the target carried. It stays a hook because sending is
 * money: `useSendZap` keeps its own busy flag, error and "the wallet may
 * have paid" lock, which outlast a submit, so the dialog reads those rather
 * than the form's. A sent zap closes the dialog.
 */
export function useMessageZapForm(target: ZapTarget, close: () => void) {
  const { zapPresets } = usePreferences();
  const amountId = useId();
  const commentId = useId();
  useProfileRefresh(target.recipientPubkey);
  const meta = useUserMetadata(target.recipientPubkey);
  const lud16 = meta ? meta.lud16 : target.recipientLud16 ?? null;
  const displayName = meta?.displayName || meta?.name || target.displayName;
  const form = useForm({
    initial: () => ({ amount: target.defaultAmountSats ?? zapPresets[0].amountSats, comment: target.defaultComment ?? '' }),
    submit: () => zap.send(),
  });
  const zap = useSendZap({ recipient: target, amountSats: form.values.amount, comment: form.values.comment, lud16, displayName, onSent: close });
  return {
    zapPresets,
    amountId,
    commentId,
    amount: form.values.amount,
    comment: form.field('comment'),
    lud16,
    displayName,
    send: () => void form.submit(),
    busy: zap.busy,
    error: zap.error,
    canSend: !!lud16 && !zap.busy && !zap.unconfirmed && Number.isSafeInteger(form.values.amount) && form.values.amount > 0
      && form.values.amount <= Number.MAX_SAFE_INTEGER / 1000 && form.values.comment.length <= 200,
    setAmount: (value: number) => form.set('amount', value),
    setAmountText: (value: string) => form.set('amount', Number(value) || 0),
  };
}
