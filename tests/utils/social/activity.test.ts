import { describe, expect, it } from 'vitest';
import { finalizeEvent, generateSecretKey, type Event as NostrEvent } from 'nostr-tools/pure';
import { activityFor, groupActivity, interactionsFor, publicRoutes } from '@/utils/social/activity';

const owner = 'a'.repeat(64);
const author = 'b'.repeat(64);
const target = 'c'.repeat(64);
const event = (changes: Partial<NostrEvent> = {}): NostrEvent => ({
  id: 'd'.repeat(64), pubkey: author, kind: 7, content: '+', tags: [['e', target], ['p', owner]], created_at: 10, sig: '', ...changes,
});

describe('public social activity', () => {
  it('groups by target and reaction, counts people once, and keeps each reply accessible', () => {
    const other = '2'.repeat(64);
    const rows = [event(), event({ id: '1'.repeat(64), pubkey: other }), event({ id: '3'.repeat(64) }),
      event({ id: '4'.repeat(64), content: '🔥' }), event({ id: '5'.repeat(64), tags: [['p', owner], ['e', other]] }),
      ...[1, 1, 6, 16].map((kind, i) => event({ id: String(i+6).repeat(64), kind, content: String(i) }))];
    const notices = activityFor(owner, rows.reverse(), new Set());
    const groups = groupActivity(notices, [rows[0].id, rows[1].id, '1'.repeat(64)]);
    expect(groups.map(g => [g.reason, g.ids.length, g.people, g.read])).toEqual([
      ['reaction', 3, 2, false], ['reaction', 1, 1, false], ['reaction', 1, 1, false],
      ['reply', 1, 1, false], ['reply', 1, 1, false], ['repost', 2, 1, true],
    ]);
    expect(groupActivity(activityFor(owner, rows, new Set([other])))[0].people).toBe(1);
  });
  it('uses the newest permitted inbox list, excluding write-only and unsolicited URLs', () => {
    const approved = ['wss://one.example', 'wss://two.example'];
    const latest = event({ kind: 10002, pubkey: owner, tags: [['r', approved[0], 'write'], ['r', `${approved[1]}/`, 'read'], ['r', 'wss://other.example']] });
    const older = { ...latest, created_at: 9, tags: [['r', approved[0]]] };
    expect(publicRoutes(owner, approved, [older, latest, { ...older, pubkey: author, created_at: 11 }], 'read')).toEqual([approved[1]]);
    expect(publicRoutes(owner, approved, [older, latest], 'write')).toEqual([approved[0]]);
    expect(publicRoutes(owner, approved, [], 'read')).toEqual(approved);
  });

  it('merges notifications, ignoring group activity, muted people and unrelated results', () => {
    const reaction = event();
    const reply = event({ id: 'e'.repeat(64), kind: 1, created_at: 15 });
    const hidden = '1'.repeat(64);
    expect(activityFor(owner, [reaction, reply, reaction, event({ id: target, pubkey: hidden }),
      event({ id: target, tags: [...reply.tags, ['h', 'room']] }), event({ id: target, tags: [] }),
      event({ id: target, pubkey: owner })], new Set([hidden]))).toEqual([
      { reason: 'reply', target: reply.id, event: reply }, { reason: 'reaction', target, event: reaction },
    ]);
  });

  it('retains different emojis on the same post and respects only the owner’s public deletion', () => {
    const like = event({ pubkey: owner, tags: [['e', author], ['e', target]] });
    const fire = { ...like, id: 'e'.repeat(64), content: '🔥', created_at: 11 };
    const star = { ...like, id: 'f'.repeat(64), content: ':star:', created_at: 12 };
    const deletion = event({ kind: 5, tags: [['e', like.id]] });
    const records = [like, like, fire, star, deletion, event(), { ...like, content: 'private', tags: [['h','room'], ['e', target]] }];
    expect(interactionsFor(owner, records).map(row => row.type)).toEqual(['emoji', 'emoji', 'likes']);
    expect(interactionsFor(owner, [...records, { ...deletion, pubkey: owner }]).map(row => row.reaction)).toEqual([':star:', '🔥']);
  });

  it('requires the nested zap request to be signed by the account for this exact public post', () => {
    const tags = [['p', author], ['e', target]];
    const request = finalizeEvent({ kind: 9734, tags: [...tags, ['amount', '1000']], created_at: 10, content: '' }, generateSecretKey());
    const receipt = event({ kind: 9735, tags: [...tags, ['P', request.pubkey], ['bolt11', 'lnbc10n1fixture'], ['description', JSON.stringify(request)]] });
    const forged = { ...receipt, tags: [...receipt.tags.slice(0,-1), ['description', JSON.stringify({ ...request, content: 'changed' })]] };
    const moved = { ...receipt, tags: receipt.tags.map(t => t[0] === 'e' ? ['e', author] : t) };
    expect(interactionsFor(request.pubkey, [request, moved, forged])).toEqual([]);
    expect(interactionsFor(request.pubkey, [receipt, receipt])).toMatchObject([{ type: 'zaps', target }]);
  });
});
