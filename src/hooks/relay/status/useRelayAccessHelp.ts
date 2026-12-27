import { useTranslations } from 'next-intl';
import { useCopyToClipboard } from '@/hooks/common/useCopyToClipboard';
import { profileUrl } from '@/services/social/note-links';
import { shareOrCopyLink } from '@/services/social/share-link';
import { useMyPubkey } from '@/hooks/session/useSession';
import { npubOrNull } from '@/utils/identity/short-npub';

/**
 * The signed-in account's public address. Visitors share the npub directly;
 * the whitelist screen retains the same profile link used during signup.
 */
export function useRelayAccessHelp() {
  const t = useTranslations();
  const pubkey = useMyPubkey();
  const npub = pubkey ? npubOrNull(pubkey) : null;
  const { copy, copied, error } = useCopyToClipboard();
  const link = pubkey && npub ? profileUrl(pubkey) : null;
  return {
    npub,
    copied: !!npub && copied === npub,
    shared: !!link && copied === link,
    error,
    copyNpub: () => { if (npub) void copy(npub, npub); },
    shareNpub: async () => {
      if (!npub) return;
      try {
        if (typeof navigator.share === 'function') return await navigator.share({ text: npub });
      } catch (e) {
        if (e && typeof e === 'object' && 'name' in e && e.name === 'AbortError') return;
      }
      await copy(npub, npub);
    },
    shareProfile: () => {
      if (!link) return;
      if (typeof navigator.share === 'function') void shareOrCopyLink({ title: t('shell.login.shareTitle'), url: link });
      else void copy(link, link);
    },
  };
}
