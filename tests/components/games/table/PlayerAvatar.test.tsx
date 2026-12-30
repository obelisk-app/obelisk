import '@tests/support/game-engines';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBridge } from '@tests/support/fake-bridge';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { userMetadataFixture } from '@tests/support/mocks/nostr-bridge';
import { TableProfiles } from '@/contexts/games/table-profiles';
import PlayerAvatar from '@/components/games/table/PlayerAvatar';
import PlayerPortrait from '@/components/games/table/PlayerPortrait';
import GameOverOverlay from '@/components/games/results/GameOverOverlay';
import { replayLog } from '@/lib/games/session/session';
import { nostrActions } from '@/services/nostr-bridge';

const host = 'a'.repeat(64);
const guest = 'b'.repeat(64);
const observer = 'c'.repeat(64);
const base = { gameId: '0'.repeat(64), pubkey: host, channelId: 'plaza' };
const photo = 'https://pictures.invalid/host.png';
const profile = (picture: string | null) => userMetadataFixture({ pubkey: host, picture, createdAt: 20 });
const session = replayLog([
  { ...base, id: base.gameId, createdAt: 1, op: 'create', game: 'pool', opts: {}, turnTimeoutS: 0 },
  { ...base, pubkey: guest, id: 'j', createdAt: 2, op: 'join' },
  { ...base, id: 's', createdAt: 3, op: 'start', seats: [
    { id: observer, by: host, label: 'Mate' }, { id: `${host}#1`, by: host, label: 'Luna' },
  ] },
])!;
const table = { session, Portrait: PlayerPortrait, publicRoom: true };
const social = vi.hoisted(() => vi.fn((_key: string | null) => null));
vi.mock('@/hooks/social/profile/useSocialProfile', () => ({ useSocialProfile: social }));
afterEach(() => { vi.restoreAllMocks(); social.mockClear(); });

describe('table portraits', () => {
  it('binds every shared seat to its controller, including the winning seat', () => {
    const ensure = vi.spyOn(nostrActions, 'ensureUserMetadata').mockResolvedValue(undefined);
    const bridge = fakeBridge({ userMetadata: { [host]: profile(photo) } });
    const winner = `${host}#1`;
    renderWithBridge(<TableProfiles.Provider value={table}>
      <PlayerAvatar seat={observer} name="Mate" />
      <PlayerAvatar seat={winner} name="Luna" />
      <PlayerAvatar seat={guest} name="Not seated" />
      <GameOverOverlay session={{ ...session, status: 'finished', winner }} myPubkey={observer}
        nameOf={key => session.seats.find(s => s.id === key)!.label!} onClose={vi.fn()} />
    </TableProfiles.Provider>, bridge);
    expect(screen.getByTestId('game-over-winner')).toHaveTextContent('Luna');
    const faces = screen.getAllByTestId('player-avatar');
    expect(faces).toHaveLength(3);
    for (const face of faces) {
      expect(face.querySelector('img')).toHaveAttribute('src', photo);
      expect(face.querySelector('img')).toHaveAttribute('referrerpolicy', 'no-referrer');
    }
    expect(ensure).toHaveBeenCalledWith(host);
    expect(ensure).not.toHaveBeenCalledWith(observer);
    expect(ensure).not.toHaveBeenCalledWith(guest);
    expect(social.mock.calls.every(([key]) => key === host)).toBe(true);
  });

  it('replaces initials on late arrival, broken images, a new URL and explicit removal', () => {
    const bridge = fakeBridge();
    renderWithBridge(<TableProfiles.Provider value={{ ...table, publicRoom: false }}>
      <PlayerAvatar seat={observer} name="Mate" />
    </TableProfiles.Provider>, bridge);
    const face = screen.getByTestId('player-avatar');
    const update = (picture: string | null) => act(() => bridge.stores.userMetadata.set({ [host]: profile(picture) }));
    expect(face).toHaveTextContent('M');
    update(photo);
    fireEvent.error(face.querySelector('img')!);
    expect(face).toHaveTextContent('M');
    update(`${photo}?v=2`);
    expect(face.querySelector('img')).toHaveAttribute('src', `${photo}?v=2`);
    update(null);
    expect(face.querySelector('img')).toBeNull();
    expect(face).toHaveTextContent('M');
    expect(social).not.toHaveBeenCalledWith(host);
  });

  it('skips lookups in private practice and for muted controllers', () => {
    const ensure = vi.spyOn(nostrActions, 'ensureUserMetadata').mockResolvedValue(undefined);
    const bridge = fakeBridge({ userMetadata: { [host]: profile(photo) } });
    renderWithBridge(<>
      <PlayerAvatar seat={host} name="Practice" />
      <TableProfiles.Provider value={{ ...table, muted: [host] }}>
        <PlayerAvatar seat={observer} name="Mate" />
      </TableProfiles.Provider>
    </>, bridge);
    expect(screen.getByTestId('player-avatar')).toHaveTextContent('M');
    expect(ensure).not.toHaveBeenCalled();
    expect(social).not.toHaveBeenCalledWith(host);
  });
});
