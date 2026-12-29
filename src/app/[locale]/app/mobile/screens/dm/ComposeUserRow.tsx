'use client';

import Button from '@/components/ui/buttons/Button';
import { avatarInitials } from '@/utils/identity/display-name';
import { useIdentitySearchResult } from '@/hooks/identity/useIdentitySearchResult';
import { type UserHit } from '@/constants/identity/user-search';
import { avatarStyle } from '@/utils/shell/mobile/avatar-style';
import RemoteImage from '@/components/ui/media/RemoteImage';
import { useAvatarImage } from '@/hooks/identity/useAvatarImage';

/** A person found by the new-message search: avatar, name, NIP-05 or npub. */
export function ComposeUserRow({ hit, onClick }: { hit: UserHit; onClick: () => void }) {
  const row = useIdentitySearchResult(hit, onClick);
  const image = useAvatarImage(row.picture);
  return (
    <Button variant="bare" className="dm-row" onClick={row.pick} data-testid="mobile-user-search-result">
      <div className="dm-ava-list relative" style={avatarStyle(hit.pubkey)} aria-hidden="true">
        {avatarInitials(row.name, hit.pubkey)}
        {image.src && <RemoteImage key={image.src} src={image.src} alt="" className="absolute inset-0" onError={image.onError} />}
      </div>
      <div className="dm-meta">
        <div className="dm-row-top"><span className="dm-name">{row.name}</span></div>
        {row.sub && <div className="dm-preview" data-nip05-state={row.nip05State}>{row.sub}</div>}
      </div>
    </Button>
  );
}
