import type { ReactNode } from 'react';
import type { LandingFeatureId } from '@/constants/marketing/landing';
import './feature-art.css';

/** Each illustration has a complete resting pose, including with reduced motion. */
export default function FeatureGlyph({ feature }: { feature: LandingFeatureId }) {
  return (
    <svg className="feature-art" width="104" height="78" viewBox="0 0 96 72" aria-hidden="true" focusable="false">
      {SCENES[feature]}
    </svg>
  );
}

const SCENES: Record<LandingFeatureId, ReactNode> = {
  realtimeChat: (
    <>
      <g className="art-far">
        <path className="art-glass" d="M43 7h32a10 10 0 0 1 10 10v16a10 10 0 0 1-10 10v9L63 43H43a10 10 0 0 1-10-10V17A10 10 0 0 1 43 7Z" />
        <g className="art-solid">
          <circle className="art-bounce" cx="49" cy="20" r="2.5" />
          <circle className="art-bounce art-second" cx="59" cy="20" r="2.5" />
          <circle className="art-bounce art-third" cx="69" cy="20" r="2.5" />
        </g>
      </g>
      <g className="art-near">
        <path className="art-solid" d="M17 26h32a10 10 0 0 1 10 10v15a10 10 0 0 1-10 10H29L16 69v-8a10 10 0 0 1-9-10V36a10 10 0 0 1 10-10Z" />
        <path className="art-ink" d="m30 34-4 19m14-19-4 19M24 40h20m-22 7h20" />
      </g>
    </>
  ),
  encryptedDMs: (
    <>
      <g className="art-far">
        <rect className="art-glass" x="7" y="13" width="64" height="44" rx="9" />
        <path d="m10 17 24 18q5 4 10 0l24-18M11 53l18-15" />
      </g>
      <g className="art-near">
        <g className="art-shackle">
          <path className="art-gap" d="M55 39v-7a11 11 0 1 1 22 0v7" />
          <path d="M55 39v-7a11 11 0 1 1 22 0v7" />
        </g>
        <rect className="art-solid" x="46" y="36" width="40" height="29" rx="7" />
        <circle className="art-cutout" cx="66" cy="48" r="4" />
        <path className="art-ink" d="M66 50v6" />
      </g>
      <path className="art-spark art-solid" d="m83 4 1.8 5.2L90 11l-5.2 1.8L83 18l-1.8-5.2L76 11l5.2-1.8Z" />
    </>
  ),
  voice: (
    <>
      <path className="art-far art-glass" d="m62 29 20-11q5-3 5 3v31q0 6-5 3L62 44Z" />
      <g className="art-near">
        <rect className="art-solid" x="6" y="13" width="57" height="47" rx="12" />
        <g className="art-ink art-wave">
          <path d="M18 33v7" /><path className="art-second" d="M26 27v19" />
          <path className="art-third" d="M34 22v29" /><path d="M42 29v15" /><path className="art-second" d="M50 33v7" />
        </g>
      </g>
    </>
  ),
  selfHosted: (
    <>
      <g className="art-far">
        <rect className="art-glass" x="10" y="10" width="69" height="22" rx="7" />
        <circle className="art-solid art-light" cx="22" cy="21" r="3" />
        <path d="M55 21h12" />
      </g>
      <g className="art-near">
        <rect className="art-solid" x="10" y="38" width="69" height="22" rx="7" />
        <circle className="art-cutout art-light art-second" cx="22" cy="49" r="3" />
        <path className="art-ink" d="M32 49h6" />
        <path className="art-glass" d="M72 31q8 6 17 7v7q0 15-17 22-17-7-17-22v-7q9-1 17-7Z" />
        <path className="art-check" pathLength="1" d="m65 48 5 5 9-10" />
      </g>
    </>
  ),
  zaps: (
    <>
      <g className="art-far">
        <circle className="art-glass" cx="36" cy="36" r="27" />
        <g className="art-bitcoin">
          <path d="M25 22h13a7 7 0 0 1 0 14H29m0 0h11a7 7 0 0 1 0 14H25m4-28v28m4-33v5m7-5v5m-7 28v5m7-5v5" />
        </g>
      </g>
      <g className="art-near">
        <path className="art-solid art-bolt" d="M73 4 47 40h16l-5 27 29-38H70Z" />
      </g>
      <path className="art-spark" d="m79 20 7-6M82 47l6 3m-9 4 3 6" />
    </>
  ),
  games: (
    <>
      <g className="art-far">
        <path className="art-spark" d="M14 8v10M9 13h10m56-4 7 7m0-7-7 7" />
        <path d="M46 24V12q0-6 6-6h6" />
      </g>
      <g className="art-controller">
        <path className="art-solid" d="M31 20h32q13 0 17 16l5 17c3 13-10 18-18 9l-8-9H35l-8 9C19 71 6 66 9 53l5-17q4-16 17-16Z" />
        <path className="art-ink" d="M29 31v15m-7.5-7.5h15" />
        <circle className="art-cutout art-key" cx="60" cy="42" r="4.2" />
        <circle className="art-cutout art-key art-second" cx="70" cy="33" r="4.2" />
      </g>
    </>
  ),
};
