import { createContext, type ComponentType } from 'react';
import type { GameSession } from '@/lib/games/session/session';

export interface PlayerPortraitProps {
  pubkey: string;
  name: string;
  publicRoom: boolean;
  hidden: boolean;
}

/** Only a channel table provides identities. Android supplies local thumbnails
 * through its private port, so the boards never import the profile services. */
export const TableProfiles = createContext<{
  session: GameSession;
  Portrait: ComponentType<PlayerPortraitProps>;
  publicRoom?: boolean;
  muted?: readonly string[];
} | null>(null);
