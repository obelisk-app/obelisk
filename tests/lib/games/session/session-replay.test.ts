import '@tests/support/game-engines';
import { describe, expect, it, vi } from 'vitest';
import { stacker } from '@/lib/games/stacker/definition';
import { replayLog } from '@/lib/games/session/session-replay';
import * as entry from '@/lib/games/session/session';
import { buildCreate, buildGameOp, parseGameEvent, type ParsedGameEvent } from '@/lib/games/protocol/protocol';
import { chainReaction } from '@/lib/games/chain-reaction/chain-reaction';

function parsed(pubkey: string, at: number, id: string, template: { kind: number; content: string; tags: string[][] }): ParsedGameEvent {
  const p = parseGameEvent({ id, pubkey, created_at: at, ...template });
  if (!p) throw new Error('unparseable');
  return p;
}

describe('session-replay', () => {
  it('returns null for a log without a create', () => {
    expect(replayLog([])).toBeNull();
  });

  it('does not read the clock: the same log replays to the same table at any time', () => {
    const create = parsed('host', 1000, 'g'.repeat(64), buildCreate('ch', { game: chainReaction.type, opts: { size: 'small' }, turnTimeoutS: 0 }));
    const log = [create, parsed('b', 1001, 'j', buildGameOp('ch', create.gameId, 'join'))];
    const first = replayLog(log);
    const later = replayLog([...log].reverse());
    expect(later).toEqual(first);
    expect(first?.status).toBe('waiting');
  });

  it('a start whose seats include a bystander who never joined is ignored', () => {
    const create = parsed('host', 1000, 'g'.repeat(64), buildCreate('ch', { game: chainReaction.type, opts: { size: 'small' }, turnTimeoutS: 0 }));
    const start = parsed('host', 1002, 's', buildGameOp('ch', create.gameId, 'start', { seats: ['host', 'bystander'] }));
    expect(replayLog([create, start])?.status).toBe('waiting');
  });

  it('is what the session entry point re-exports', () => {
    expect(entry.replayLog).toBe(replayLog);
  });

  it('checks only the final validly attributed proof per seat while folding long Stacker histories', () => {
    const id = 'e'.repeat(64);
    const log = [parsed('host', 1, id, buildCreate('ch', { game: 'stacker', turnTimeoutS: 0 })),
      parsed('other', 2, 'join', buildGameOp('ch', id, 'join')),
      parsed('host', 3, 'start', buildGameOp('ch', id, 'start', { seats: ['host', 'other'] }))];
    for (let n = 4; n < 4100; n++) {
      const by = n % 2 ? 'host' : 'other';
      log.push(parsed(by, n, String(n), buildGameOp('ch', id, 'checkpoint', {
        seat: by, frame: n, inputs: '1l', board: String(n), linesCleared: n === 4 ? 8 : 0, attacksSent: n === 4099 ? 3 : 0,
      })));
    }
    log.push(parsed('other', 4100, 'attack', buildGameOp('ch', id, 'attack', { seat: 'other', target: 'host', lines: 2, hole: 3, nonce: 99 })),
      parsed('host', 4101, 'board', buildGameOp('ch', id, 'checkpoint', { seat: 'host', frame: 4200, board: 'newer' })),
      parsed('other', 4102, 'fake', buildGameOp('ch', id, 'checkpoint', { seat: 'host', frame: 5000, inputs: '' })),
      parsed('host', 4103, 'out', buildGameOp('ch', id, 'topout', { seat: 'host' })),
      parsed('host', 4104, 'late', buildGameOp('ch', id, 'checkpoint', { seat: 'host', frame: 6000, inputs: '' })));
    const verify = vi.spyOn(stacker.match!, 'verifyProgress');
    try {
      const match = replayLog(log.reverse())!.match!;
      expect(verify).toHaveBeenCalledTimes(2);
      expect(match.progress.host).toMatchObject({ frame: 4200, attacksSent: 3, board: 'newer', verified: false, alive: false });
      expect(match.progress.other).toMatchObject({ frame: 4098, linesCleared: 8, verified: true });
      expect(match.attacks).toHaveLength(1);
      expect(match.winner).toBe('other');
    } finally { verify.mockRestore(); }
  });

  describe.each(['truco', 'pool'])('%s channel log', (game) => {
    const root = 'f'.repeat(64);
    const create = parsed('host', 1000, root, buildCreate('plaza', { game, turnTimeoutS: 15 }));
    const join = parsed('guest', 1000, 'e', buildGameOp('plaza', root, 'join'));
    const start = parsed('host', 1000, 'd', buildGameOp('plaza', root, 'start', { seats: ['host', 'guest'] }));
    const log = [create, join, start];
    const action = game === 'truco' ? { kind: 'raise' } : { dx: -10000, dy: 0, power: 8 };
    const answer = game === 'truco' ? { kind: 'accept' } : { dx: 10000, dy: 0, power: 5, cue: { x: 200, y: 240 } };
    const first = parsed('host', 1000, 'c', buildGameOp('plaza', root, 'move', { n: 0, seat: 'host', action }));
    const second = parsed('guest', 1000, 'b', buildGameOp('plaza', root, 'move', { n: 1, seat: 'guest', action: answer }));

    it('replays a start, move and reply in the same second with descending IDs', () => {
      const expected = replayLog([...log, first, second]);
      expect(expected).toMatchObject({ turnIndex: 2, status: 'in_progress', currentTurn: 'host' });
      expect(replayLog([second, first, start, join, first, create, join, second])).toEqual(expected);
    });

    it('discards other roots and channels, events before creation, wrong seats and stale turns', () => {
      const invalid = [
        parsed('host', 1000, '0', buildGameOp('other', root, 'resign')),
        parsed('host', 1000, '1', buildGameOp('plaza', 'a'.repeat(64), 'resign')),
        parsed('host', 999, '2', buildGameOp('plaza', root, 'cancel')),
        parsed('guest', 1000, '3', buildGameOp('plaza', root, 'move', { n: 0, seat: 'host', action })),
        parsed('guest', 1001, '4', buildGameOp('plaza', root, 'move', { n: 0, seat: 'guest', action: answer })),
      ];
      expect(replayLog([...invalid, ...log, first])).toEqual(replayLog([...log, first]));
    });

    it('expires only at the deadline with the right sequence; a finished game stays finished', () => {
      const timeout = (at: number, n: number) => parsed('guest', at, `clock${at}${n}`, buildGameOp('plaza', root, 'timeout', { n }));
      expect(replayLog([...log, timeout(1014, 0), timeout(1015, 1)])?.status).toBe('in_progress');
      const expired = replayLog([...log, timeout(1015, 0)]);
      expect(expired).toMatchObject({ status: 'finished', winner: 'guest' });
      expect(replayLog([...log, timeout(1015, 0), { ...first, createdAt: 1016 }])).toEqual(expired);
    });
  });
});
