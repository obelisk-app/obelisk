'use client';

/**
 * Shared avatar primitive: picture-with-initial-fallback circle. The picture
 * is someone else's URL, so it goes through `RemoteImage` (no referrer, lazy).
 *
 * Three places used to hand-roll the same picture/initials pair:
 * `DmList`'s `Avatar`, `UserPanel`'s settings header + profile-card variant,
 * and `NostrProfile`'s banner-overlapping avatar. They all share the
 * "render `picture` if present, otherwise a circle with the first character
 * of name (or pubkey)" pattern.
 *
 * `size` is a Tailwind scale (e.g. `8` → 32px, `20` → 80px); the component
 * maps it to inline width/height so callers can pass any value without
 * needing a Tailwind class for it.
 */
import type { CSSProperties } from 'react';
import { useAvatarImage } from '@/hooks/identity/useAvatarImage';
import { avatarInitials } from '@/utils/identity/display-name';
import RemoteImage from './RemoteImage';

/**
 * How many letters the fallback circle shows. Both come from
 * `avatarInitials`, the one fallback recipe: the name's initials, or the
 * public key when there is no profile name.
 */
export type AvatarInitials = 'one' | 'two';

export interface UserAvatarProps {
  /** Hex pubkey: only used to derive the fallback initial when `name` is empty. */
  pubkey: string;
  /** Profile picture URL. `null` / `undefined` → initial circle. */
  picture: string | null | undefined;
  /** Tailwind size scale: `8` ⇒ 32px, `20` ⇒ 80px. */
  size: number;
  /**
   * Display name used to derive the initial. When empty, the initial comes
   * from the public key (`avatarInitials`).
   */
  name?: string;
  /** `one` (default) is the single letter every desktop avatar shows. */
  initials?: AvatarInitials;
  /** Extra classes (e.g. ring color, border). Merged onto the root element. */
  className?: string;
  /** Optional alt text on the `<img>` variant. */
  alt?: string;
  /** Optional Tailwind text-size override for the initial fallback. */
  initialClassName?: string;
}

export default function UserAvatar({
  pubkey,
  picture,
  size,
  name,
  className = '',
  alt = '',
  initialClassName = 'text-xs',
  initials = 'one',
}: UserAvatarProps) {
  const px = `${size * 4}px`;
  const style: CSSProperties = { width: px, height: px };
  const image = useAvatarImage(picture);
  if (image.src) {
    return (
      <RemoteImage
        src={image.src}
        alt={alt}
        style={style}
        className={`shrink-0 rounded-full bg-lc-olive object-cover ${className}`}
        key={picture}
        onError={image.onError}
      />
    );
  }
  const letters = avatarInitials(name, pubkey);
  const initial = initials === 'two' ? letters : letters.slice(0, 1);
  return (
    <div
      style={style}
      className={`flex shrink-0 items-center justify-center rounded-full bg-lc-olive font-semibold text-lc-green ${initialClassName} ${className}`}
    >
      {initial}
    </div>
  );
}
