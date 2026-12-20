import { useTranslations } from 'next-intl';
import { useCopyToClipboard } from '@/hooks/common/useCopyToClipboard';
import { profileUrl } from '@/services/social/note-links';
import { shareOrCopyLink } from '@/services/social/share-link';
import { useCurrentRelayUrl } from '@/services/nostr-bridge';
import { useMyPubkey } from '@/hooks/session/useSession';
import { npubOrNull } from '@/utils/identity/short-npub';
import { shortHost } from '@/utils/relay-url/url-host';

/**
 * The "this relay refused you" help's view model: the relay's host, the
 * signed-in public key and the same profile link used during signup.
 */
export function useRelayAccessHelp() {
  const t = useTranslations();
  const relay = useCurrentRelayUrl();
  const pubkey = useMyPubkey();
  const npub = pubkey ? npubOrNull(pubkey) : null;
  const { copy, copied, error } = useCopyToClipboard();
  const link = pubkey && npub ? profileUrl(pubkey) : null;
  return {
    host: relay ? shortHost(relay) : '',
    npub,
    copied: !!npub && copied === npub,
    shared: !!link && copied === link,
    error,
    copyNpub: () => { if (npub) void copy(npub, npub); },
    shareProfile: () => {
      if (!link) return;
      if (typeof navigator.share === 'function') void shareOrCopyLink({ title: t('shell.login.shareTitle'), url: link });
      else void copy(link, link);
    },
  };
}
