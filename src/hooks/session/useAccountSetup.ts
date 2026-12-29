'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { nsecToBytes } from '@nostr-wot/data';
import { randomProfileName } from '@/utils/identity/display-name';
import { takePickedFile } from '@/utils/media/upload/picked-file';
import type { GeneratedProfileDraft } from '@/types/session/login';
import { errorText } from '@/utils/errors/error-text';
import { useForm } from '@/hooks/common/useForm';

export function useAccountSetup(nsec: string, onDraftChange: (draft: GeneratedProfileDraft) => void, finish: () => Promise<void>) {
  const t = useTranslations();
  const [profile, setProfile] = useState(false);
  const [suggestion, setSuggestion] = useState(randomProfileName);
  const [uploading, setUploading] = useState<'picture' | 'banner' | null>(null);
  const pending = useRef<AbortController | null>(null);
  const form = useForm({
    initial: { name: '', about: '', picture: '', banner: '' },
    ready: () => !uploading,
    submit: draft => {
      onDraftChange({ ...draft, name: draft.name.trim() || suggestion });
      return finish();
    },
    failure: 'shell.login.finishFailed',
  });
  // Never use the secret itself as a React key. Discard the draft before
  // rendering the backup step for a replacement generated identity.
  const owner = useMemo(() => nsec ? Symbol('signup') : null, [nsec]);
  const [draftOwner, setDraftOwner] = useState(owner);
  if (owner !== draftOwner) {
    setDraftOwner(owner);
    form.reset();
    setProfile(false);
    setUploading(null);
    setSuggestion(() => randomProfileName());
  }
  useLayoutEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, [owner]);
  const busy = form.submitting || !!uploading;

  const upload = async (kind: 'picture' | 'banner', input: HTMLInputElement) => {
    const file = takePickedFile(input);
    if (!file || busy || pending.current) return;
    if (!file.type.startsWith('image/')) return form.setError(t('shell.login.profile.chooseImage'));
    const key = nsecToBytes(nsec);
    if (!key) return form.setError(t('shell.login.profile.uploadFailed'));
    const controller = new AbortController();
    pending.current = controller;
    form.setError(null);
    setUploading(kind);
    try {
      const { uploadToBlossom } = await import('@/services/media/blossom');
      const url = await uploadToBlossom(file, key, { signal: controller.signal });
      if (!controller.signal.aborted) form.set(kind, url);
    } catch (err) {
      if (!controller.signal.aborted) form.setError(errorText(t, err, 'shell.login.profile.uploadFailed'));
    } finally {
      key.fill(0);
      if (pending.current === controller) {
        pending.current = null;
        setUploading(null);
      }
    }
  };
  return {
    form, draft: form.values, profile, setProfile, suggestion, suggest: () => setSuggestion(randomProfileName()),
    upload, uploading, busy,
  };
}
