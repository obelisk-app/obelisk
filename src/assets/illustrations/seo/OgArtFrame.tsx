import type { ReactElement } from 'react';

/** The same night sky behind the text-free artwork on every illustrated card. */
export default function OgArtFrame({ children }: { children: ReactElement }) {
  return (
    <svg width="330" height="330" viewBox="0 0 320 320">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#315036" /><stop offset="100%" stopColor="#081b1b" />
        </linearGradient>
      </defs>
      <circle cx="160" cy="160" r="160" fill="url(#sky)" />
      <path d="M83 30 L86 40 L96 43 L86 46 L83 56 L80 46 L70 43 L80 40Z M257 247 L260 256 L269 259 L260 262 L257 271 L254 262 L245 259 L254 256Z" fill="#efffda" />
      <path d="M217 32 H218 M99 283 H100 M300 165 H301 M20 146 H21" fill="none" stroke="#b4f953" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      {children}
    </svg>
  );
}
