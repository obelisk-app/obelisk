import { useAuthor } from '@/hooks/social/profile/useAuthor';
import { useUserMetadata } from '@/services/nostr-bridge';
import type { PlayerPortraitProps } from '@/contexts/games/table-profiles';
import UserAvatar from '@/components/ui/media/UserAvatar';

/** Public tables can include players absent from the channel member list.
 * Restricted rooms keep their profile reads inside the bridge. */
export default function PlayerPortrait({ pubkey, name, publicRoom, hidden }: PlayerPortraitProps) {
  const author = useAuthor(publicRoom && !hidden ? pubkey : null);
  const member = useUserMetadata(!publicRoom && !hidden ? pubkey : null);
  return <UserAvatar pubkey={pubkey} name={name} size={8}
    picture={hidden ? null : publicRoom ? author.picture : member?.picture} />;
}
