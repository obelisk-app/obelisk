import '@tests/support/game-engines';
import { describe, expect, it } from 'vitest';
import { newPractice, advancePractice } from '@/lib/games/session/practice';
import { gameCatalog } from '@/lib/games/core/catalog';
import { replayLog } from '@/lib/games/session/session';
import { standingsFor } from '@/lib/games/core/standings';

describe('private practice', () => {
  it.each(gameCatalog())('opens $type without an identity, a clock or a signed record', (game) => {
    const names = Array.from({ length: game.minPlayers }, (_, i) => String(i));
    const p = newPractice(game.type, { seed: 42 }, names);
    expect(p.session.status).toBe('in_progress');
    expect(p.session.turnDeadline).toBeNull();
    expect(p.session.seats.map(s => s.label)).toEqual(names);
    expect(p.log.every(e => e.pubkey === 'local' && e.channelId === 'local')).toBe(true);
    expect(replayLog(JSON.parse(JSON.stringify(p.log)))).toEqual(p.session);
  });

  it('keeps the final solo score without producing periodic publications', () => {
    const p = newPractice('stacker', { seed: 34 }, ['Player']);
    const final = advancePractice(p, 'local', { op: 'topout', frame: 630, stackHeight: 20, linesCleared: 4, attacksSent: 2 });
    expect(p.log).toHaveLength(2);
    expect(final.session.status).toBe('finished');
    expect(standingsFor(final.session)[0].score).toEqual({ kind: 'stacker', lines: 4, attacks: 2 });
    expect(final.log.map(e => e.op)).toEqual(['create', 'start', 'checkpoint', 'topout']);
  });

  it('rejects wrong turns and invalid moves without changing the log', () => {
    const p = newPractice('pool', {}, ['A', 'B']);
    const shot = { op: 'move' as const, action: { dx: 10000, dy: 0, power: 65 } };
    expect(advancePractice(p, 'local#1', shot)).toBe(p);
    expect(advancePractice(p, 'local', { ...shot, action: {} })).toBe(p);
    expect(advancePractice(p, 'local', shot).session.turnIndex).toBe(1);
    expect(p.log).toHaveLength(2);
    expect(() => newPractice('stacker', {}, ['A', 'B'])).toThrow();
  });
});
