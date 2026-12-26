import { create } from 'zustand';

export type GroupSyncStatus = 'local' | 'syncing' | 'synced' | 'pending' | 'paused';

/** Operations and signer requests never persist across sessions. */
export const useGroupSync = create<{
  owner?: string;
  relay?: string;
  status: GroupSyncStatus;
  run?: () => void;
}>(() => ({ status: 'local' }));
