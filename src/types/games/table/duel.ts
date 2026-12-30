import type { GameSession } from '@/lib/games/session/session';

export interface DuelProps {
  session: GameSession;
  mySeats: string[];
  busy: boolean;
  seatLabel: (seat: string) => string;
  onAction: (action: unknown, seat: string) => Promise<void>;
  onRevealChange?: (playing: boolean) => void;
}
