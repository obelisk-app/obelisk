import { expect, it, vi } from 'vitest';
import { MetadataEoseLadder, type MetadataEoseContext } from '@/services/nostr-bridge/groups/metadata/metadata-eose';
import { StateStore } from '@/services/nostr-bridge/common/state-store';
import type { JsGroup } from '@/services/nostr-bridge/common/types';

it('keeps retrying after an incomplete empty reply and ignores a cancelled timer', async () => {
  vi.useFakeTimers();
  try {
    const query = vi.fn().mockResolvedValueOnce({ events: [], complete: false })
      .mockResolvedValue({ events: [], complete: true });
    const url = 'wss://test.example';
    const settled = new StateStore(false);
    const ladder = new MetadataEoseLadder({
      session: () => ({} as NonNullable<ReturnType<MetadataEoseContext['session']>>),
      currentRelayUrl: new StateStore(url), relays: () => [url], queryRelaysWithConfidence: query,
    }, { groups: new StateStore<JsGroup[]>([]), groupMetadataEose: settled, ingest: vi.fn() });
    ladder.handleEose();
    await vi.advanceTimersByTimeAsync(1500);
    expect(settled.get()).toBe(false);
    await vi.advanceTimersByTimeAsync(8000);
    expect(query).toHaveBeenCalledTimes(3);
    expect(settled.get()).toBe(true);
    ladder.handleEose();
    ladder.clear();
    await vi.runAllTimersAsync();
    expect(query).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
  }
});
