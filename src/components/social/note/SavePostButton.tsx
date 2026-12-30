'use client';

import type { Event as NostrEvent } from 'nostr-tools';
import { BookmarkIcon } from '@/assets/icons';
import IconButton from '@/components/ui/buttons/IconButton';
import { useSavePost } from '@/hooks/social/note/useSavePost';

export default function SavePostButton({ note }: { note: NostrEvent }) {
  const vm = useSavePost(note);
  if (!vm.visible) return null;
  return (
    <IconButton size="11" className="-my-1 -mr-1 text-lc-white" onClick={vm.toggle} title={vm.label}
      aria-label={vm.label} aria-pressed={vm.saved} data-testid="note-save">
      <BookmarkIcon size={19} fill={vm.saved ? 'currentColor' : 'none'} />
    </IconButton>
  );
}
