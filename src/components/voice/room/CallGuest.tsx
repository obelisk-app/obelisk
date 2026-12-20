'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { LogOutIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import { useAuthor } from '@/hooks/social/profile/useAuthor';
import { shortNpubLabel } from '@/utils/identity/short-npub';
import VoiceAvatar from './VoiceAvatar';

export default function CallGuest({ pubkey, remove }: { pubkey: string; remove: (pk: string) => void }) {
  const t = useTranslations();
  const profile = useAuthor(pubkey);
  const [confirm, setConfirm] = useState(false);
  const id = shortNpubLabel(pubkey);
  const name = profile.displayName?.trim() || profile.name?.trim() || id;
  const action = t('voice.removeGuest', { name });
  return (
    <div className="border-b border-lc-border py-2 last:border-0">
      <div className="flex min-w-0 items-center gap-3">
        <div className="shrink-0"><VoiceAvatar size={10} pubkey={pubkey} name={name} picture={profile.picture} /></div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold" dir="auto" title={name}>{name}</div>
          {name !== id && <div className="truncate text-xs text-lc-muted">{id}</div>}
        </div>
        <Button variant="bare" aria-label={action} title={action} aria-expanded={confirm} data-testid={`remove-guest-${pubkey}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-red-500/10 text-red-300 hover:bg-red-500/20" onClick={() => setConfirm(!confirm)}><LogOutIcon size={18} /></Button>
      </div>
      {confirm && <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>
        <Button variant="bare" className="min-h-11 max-w-full rounded-2xl bg-red-500/15 px-3 py-2 text-sm text-red-300 [overflow-wrap:anywhere]" onClick={() => remove(pubkey)}>{action}</Button>
      </div>}
    </div>
  );
}
