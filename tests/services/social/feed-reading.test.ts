import { beforeEach, describe, expect, it } from 'vitest';
import { invalidateRuntimeCaches, inspectRuntimeCaches } from '@/services/local-data/runtime-caches';
import { lastFeedSelection, readingPage, selectFeed, trackFeedReading } from '@/services/social/feed-reading';

function feed() {
  const root = document.createElement('div');
  const rows = document.createElement('div');
  rows.dataset.feedRows = '';
  root.appendChild(rows);
  Object.defineProperty(root, 'clientHeight', { value: 600 });
  for (let i = 0; i < 80; i++) {
    const row = document.createElement('div');
    row.dataset.feedRow = `post${i}`;
    row.getBoundingClientRect = () => new DOMRect(0, Array.from(rows.children).indexOf(row) * 90 - root.scrollTop, 320, 90);
    rows.appendChild(row);
  }
  return {
    root, rows,
    read: (key: string, view = 'recent') => trackFeedReading(root, key, view, () => ({ notes: [], pending: [], cursor: 42 })),
    move: (y: number) => { root.scrollTop = y; root.dispatchEvent(new Event('scroll')); },
  };
}

beforeEach(() => { invalidateRuntimeCaches({ scope: 'account', categories: ['channels'] }); });

describe('in-memory feed visits', () => {
  it('isolates selection, account, servers, content, follows and sort', () => {
    const { read, move, root } = feed();
    selectFeed('alice:a', { tab: 'global', filter: 'all', sort: 'top', highlights: false });
    expect(lastFeedSelection('bob:a')).toBeUndefined();
    expect(lastFeedSelection('alice:b')).toBeUndefined();
    const id = 'alice:a:following(bob):notes';
    const visit = read(id); move(217); visit.stop();
    for (const other of ['bob:a:following(bob):notes', 'alice:b:following(bob):notes', 'alice:a:following(c):notes', 'alice:a:following(bob):media']) {
      const next = read(other); expect(root.scrollTop).toBe(0); next.stop();
    }
    const top = read(id, 'top'); expect(root.scrollTop).toBe(0); move(122); top.stop();
    const back = read(id); expect(root.scrollTop).toBe(217); move(0); back.stop();
    const again = read(id, 'top'); expect(root.scrollTop).toBe(122); again.stop();
    read(id).stop(); expect(root.scrollTop).toBe(0);
  });

  it('follows the actual card when a row changes and respects a later scroll', () => {
    const { read, move, root, rows } = feed();
    const visit = read('global'); move(2417);
    rows.firstElementChild!.remove(); visit.update(); expect(root.scrollTop).toBe(2327);
    move(305); visit.update(); expect(root.scrollTop).toBe(305);
    visit.stop(); rows.children[3].remove(); read('global').stop();
    expect(root.scrollTop).toBe(0);
  });

  it('keeps four recent pages and clears pending work along with the cache', () => {
    const { read, move } = feed();
    for (let i = 0; i < 5; i++) { const v = read(String(i)); move(320); v.stop(); }
    expect(readingPage('0')).toBeUndefined();
    expect(readingPage('1')?.cursor).toBe(42);
    expect(inspectRuntimeCaches().find(c => c.id === 'social-feed-reading')?.entries).toBe(4);
    const active = read('4');
    invalidateRuntimeCaches({ scope: 'account' }); move(100); active.update(); active.stop();
    expect(readingPage('4')).toBeUndefined();
  });
});
