/**
 * The landing page's fixed content: the feature cards, the roadmap phases,
 * the stack, the demo video, the guide cards and the FAQ ids. The copy is in
 * `marketing.json`; `FeatureGlyph` selects the feature illustrations.
 */

/** The feature grid, in order; `id` picks the card's icon. */
export const FEATURE_KEYS = [
  { id: 'realtimeChat', href: '/features#groups' },
  { id: 'encryptedDMs', href: '/guides/quantum-safe-dms#from-features' },
  { id: 'voice', href: '/features#p2p' },
  { id: 'selfHosted', href: '/guides/run-your-own-relay#from-features' },
  { id: 'zaps', href: '/guides/bitcoin-zaps#from-features' },
  { id: 'games', href: '/features#games' },
] as const;

export type LandingFeatureId = (typeof FEATURE_KEYS)[number]['id'];

export const ROADMAP_PHASES = [
  { key: 'phase0', num: '0', status: 'done' as const },
  { key: 'phase1', num: '1', status: 'done' as const },
  { key: 'phase1_5', num: '1.5', status: 'done' as const },
  { key: 'phase2', num: '2', status: 'done' as const },
  { key: 'phase3', num: '3', status: 'done' as const },
  { key: 'phase6', num: '6', status: 'done' as const },
  { key: 'phase4', num: '4', status: 'done' as const },
  { key: 'phase5', num: '5', status: 'done' as const },
  { key: 'phase7', num: '7', status: 'upcoming' as const },
] as const;

/** Protocols first, then the SDK, signing tools and web interface. */
export const TECH_STACK = [
  { id: 'nip29', name: 'NIP-29', href: 'https://github.com/nostr-protocol/nips/blob/master/29.md' },
  { id: 'nip17', name: 'NIP-17', href: 'https://github.com/nostr-protocol/nips/blob/master/17.md' },
  { id: 'zaps', name: 'NIP-57 + NIP-47', href: 'https://github.com/nostr-protocol/nips/blob/master/47.md' }, // i18n-exempt: protocol names
  { id: 'nostrWot', name: 'Nostr WoT SDK', href: 'https://github.com/nostr-wot/nostr-wot-sdk' }, // i18n-exempt: SDK name
  { id: 'nostrTools', name: 'nostr-tools', href: 'https://github.com/nbd-wtf/nostr-tools' },
  { id: 'nextjs', name: 'Next.js 16', href: 'https://nextjs.org' }, // i18n-exempt: product version
  { id: 'zustand', name: 'Zustand', href: 'https://github.com/pmndrs/zustand' },
  { id: 'tailwind', name: 'Tailwind v4', href: 'https://tailwindcss.com' }, // i18n-exempt: product version
] as const;

/**
 * The hero's two looping product clips (muted, no captions), recorded from the
 * staging app with signed demo identities by obelisk-media/recording/studio.py.
 * The poster is the clip's first frame, so the picture paints
 * first and the video fades in over it without a jump.
 */
export const HERO_CLIPS = {
  desktop: {
    webm: '/landing/plaza.webm',
    mp4: '/landing/plaza.mp4',
    poster: '/landing/plaza.webp',
    width: 1360,
    height: 850,
  },
  mobile: {
    webm: '/landing/relay-switcher.webm',
    mp4: '/landing/relay-switcher.mp4',
    poster: '/landing/relay-switcher.webp',
    width: 412,
    height: 916,
  },
} as const;

/** The guides that lead the Learn carousel, in order; every other guide follows, newest first. */
export const LEARN_GUIDES = [
  'what-is-obelisk',
  'how-obelisk-works',
  'web-of-trust',
  'bitcoin-zaps',
  'admin-cli',
  'future-nostr-relays',
] as const;

/** FAQ entries, in order; copy lives under `faq.<id>.question` / `.answer`. */
export const FAQ_IDS = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10', 'q12', 'q11'] as const;
