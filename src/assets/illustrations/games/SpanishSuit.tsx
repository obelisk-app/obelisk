import type { suits } from '@/lib/games/truco/cards';

export default function SpanishSuit({ kind }: { kind: typeof suits[number] }) {
  return (
    <svg viewBox="0 0 40 52" className="h-full w-full" aria-hidden="true" fill="currentColor">
      {kind === 'espada' && <path d="M20 1 25 9 22 35H34V39H23L24 48 20 51 16 48 17 39H6V35H18L15 9Z" />}
      {kind === 'oro' && <><circle cx="20" cy="26" r="18" /><circle cx="20" cy="26" r="13" stroke="#fff6d5" strokeWidth="2" fill="none" /><path fill="#fff6d5" d="M20 16 23 23 30 26 23 29 20 36 17 29 10 26 17 23Z" /></>}
      {kind === 'basto' && <path d="M16 49 15 34 8 25 11 20 6 11 12 6 15 9 16 3 25 2 29 8 27 13 33 15 29 25 25 28 22 49Z" />}
      {kind === 'copa' && <path d="M5 6H35L32 23Q31 30 23 33V41L32 45V48H8V45L17 41V33Q9 30 8 23ZM11 12 12 16H28L29 12Z" fillRule="evenodd" />}
    </svg>
  );
}
