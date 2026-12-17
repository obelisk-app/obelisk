import { expect, it } from 'vitest';
import { applyLayout } from '@/services/relay/channel-layout';

it('keeps explicit positions ahead of unplaced channels across delivery orders', () => {
  const layout = { updatedAt: 0, categories: [], channels: [{ id: 'z', categoryId: null, position: 0 }] };
  for (const ids of [['b', 'z', 'a'], ['a', 'b', 'z', 'a']]) {
    expect(applyLayout(layout, ids).uncategorized).toEqual(['z', 'a', 'b']);
  }
});
