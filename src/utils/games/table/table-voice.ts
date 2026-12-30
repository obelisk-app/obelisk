import type { GameSession } from '@/lib/games/session/session';

/** One participant per controller, even on a shared device. A chat member,
 * a spectator and a player who joined but was left off the start have no seat. */
export function tablePlayers(session: GameSession, me: string | null): string[] {
  if (!me || session.status !== 'in_progress' || !session.startId || !/^[a-f0-9]{64}$/.test(session.startId)) return [];
  const people = new Set<string>();
  for (const { id, by } of session.seats) {
    if (!session.participants.includes(id) || !session.joined.includes(by) || !/^[a-f0-9]{64}$/.test(by)) continue;
    if (session.eliminated.includes(id) || session.resigned?.includes(id) || (session.match && !session.match.alive.includes(id))) continue;
    people.add(by);
  }
  return people.has(me) && people.size > 1 ? [...people].sort() : [];
}
