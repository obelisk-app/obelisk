vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  return sessionMock({
    useMyPubkey: () => 'pk-host',
  });
});
import '@tests/support/game-engines';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { resetRelayClients } from '@/services/common/reset';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import NewGameModal from '@/components/games/new-game/NewGameModal';
import GameCard from '@/components/games/card/GameCard';
import { useGamesStore } from '@/store/games';
import { suspendedRunCount } from '@/lib/games/stacker/run-registry';
import { buildCreate, parseGameEvent, type GameEvent, type ParsedGameEvent } from '@/lib/games/protocol/protocol';
import { LocaleProvider } from '@tests/support/intl';

/** The component reads its copy from the dictionary, so it needs a provider. */
const renderLocalized = (ui: React.ReactElement) => render(
  <LocaleProvider initialLocale="en">{ui}</LocaleProvider>,
);


const publishCreate = vi.hoisted(() => vi.fn());
const publishStart = vi.hoisted(() => vi.fn());
vi.mock('@/services/games/transport', () => ({ publishCreate, publishStart }));
vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({  useGroupMemberInfo: () => [] });
});

const CH = 'channel-1';
const HOST = 'pk-host';

function parsed(id: string, pubkey: string, createdAt: number, template: { kind: number; content: string; tags: string[][] }): ParsedGameEvent {
  const ev: GameEvent = { id, pubkey, created_at: createdAt, kind: template.kind, tags: template.tags, content: template.content };
  const p = parseGameEvent(ev);
  if (!p) throw new Error('unparseable');
  return p;
}

describe('NewGameModal', () => {
  beforeEach(() => {
    publishCreate.mockReset();
    publishStart.mockReset();
    publishCreate.mockResolvedValue('a'.repeat(64));
    publishStart.mockResolvedValue(undefined);
    useGamesStore.setState({ logs: {}, channelOf: {}, openGameId: null });
  });

  const open = () => renderLocalized(
    <NewGameModal channelId={CH} onClose={vi.fn()} onPostMarker={vi.fn()} />,
  );

  it('lists every registered game with its own thumbnail', () => {
    open();
    expect(screen.getByTestId('pick-chain-reaction')).toBeInTheDocument();
    expect(screen.getByTestId('pick-vesta')).toBeInTheDocument();
    expect(screen.getByLabelText('Chain Reaction preview')).toBeInTheDocument();
    expect(screen.getByLabelText('Vesta preview')).toBeInTheDocument();
  });

  it('wears the shared modal header and footer in both steps', () => {
    const onClose = vi.fn();
    renderLocalized(<NewGameModal channelId={CH} onClose={onClose} onPostMarker={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Pick a game' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByTestId('pick-vesta'));
    expect(screen.getByRole('heading', { level: 2 })).toBe(screen.getByTestId('config-title'));
    // The picked game's preview sits in the header and still announces itself.
    expect(screen.getByRole('img', { name: 'Vesta preview' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('shows each game\'s own player range and default clock', () => {
    open();
    expect(screen.getByTestId('pick-chain-reaction')).toHaveTextContent('2–8 players · 45s turns');
    expect(screen.getByTestId('pick-vesta')).toHaveTextContent('2–4 players · no turn clock');
  });

  it('creates a VESTA table when Vesta is picked', async () => {
    open();
    fireEvent.click(screen.getByTestId('pick-vesta'));
    expect(screen.getByTestId('config-title')).toHaveTextContent('Vesta');

    fireEvent.click(screen.getByTestId('game-create'));
    await waitFor(() => expect(publishCreate).toHaveBeenCalled());

    const [channelId, params] = publishCreate.mock.calls[0];
    expect(channelId).toBe(CH);
    expect(params.game).toBe('vesta');
    expect(params.opts).toHaveProperty('seed');
  });

  it('creates a Chain Reaction table when Chain Reaction is picked', async () => {
    open();
    fireEvent.click(screen.getByTestId('pick-chain-reaction'));
    fireEvent.click(screen.getByTestId('game-size-large'));
    fireEvent.click(screen.getByTestId('game-create'));
    await waitFor(() => expect(publishCreate).toHaveBeenCalled());

    const [, params] = publishCreate.mock.calls[0];
    expect(params.game).toBe('chain-reaction');
    expect(params.opts).toEqual({ size: 'large' });
  });

  it('goes back to the list and can then create the other game', async () => {
    open();
    fireEvent.click(screen.getByTestId('pick-vesta'));
    fireEvent.click(screen.getByTestId('game-back'));
    fireEvent.click(screen.getByTestId('pick-chain-reaction'));
    fireEvent.click(screen.getByTestId('game-create'));
    await waitFor(() => expect(publishCreate).toHaveBeenCalled());
    expect(publishCreate.mock.calls[0][1].game).toBe('chain-reaction');
  });

  it('offers each game only its own options', () => {
    open();
    fireEvent.click(screen.getByTestId('pick-vesta'));
    expect(screen.getByTestId('vesta-seed')).toBeInTheDocument();
    expect(screen.queryByTestId('game-size-large')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('game-back'));
    fireEvent.click(screen.getByTestId('pick-chain-reaction'));
    expect(screen.getByTestId('game-size-large')).toBeInTheDocument();
    expect(screen.queryByTestId('vesta-seed')).not.toBeInTheDocument();
  });

  it('takes each game\'s default clock when it is picked', async () => {
    open();
    fireEvent.click(screen.getByTestId('pick-chain-reaction'));
    fireEvent.click(screen.getByTestId('game-create'));
    await waitFor(() => expect(publishCreate).toHaveBeenCalled());
    expect(publishCreate.mock.calls[0][1].turnTimeoutS).toBe(45);
  });

  describe('playing on one machine', () => {
    it('keeps the Stacker board only until the practice is discarded, replaced or closed', async () => {
      const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      const picker = open();
      const tap = (key: string) => fireEvent.click(screen.getByTestId(key));
      const start = async () => {
        tap('pick-stacker'); tap('mode-practice'); tap('game-create');
        await screen.findByTestId('stacker-table', {}, { timeout: 5000 });
        await waitFor(() => expect(suspendedRunCount()).toBe(1));
      };
      const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      await start();
      back(); expect(suspendedRunCount()).toBe(1);
      tap('resume-practice'); tap('game-settings'); tap('resign'); tap('resign');
      await waitFor(() => expect(suspendedRunCount()).toBe(0));
      await start(); back(); await start(); back();
      act(() => resetRelayClients());
      await waitFor(() => expect(suspendedRunCount()).toBe(0));
      await start(); back(); picker.unmount();
      await waitFor(() => expect(suspendedRunCount()).toBe(0));
      canvas.mockRestore();
      expect(publishCreate).not.toHaveBeenCalled();
    });

    it('plays privately, returns to the same turn and discards only after confirmation', async () => {
      const onPostMarker = vi.fn();
      const onClose = vi.fn();
      const { container } = renderLocalized(<NewGameModal channelId={CH} onClose={onClose} onPostMarker={onPostMarker} />);
      const tap = (key: string) => fireEvent.click(screen.getByTestId(key));
      tap('pick-chain-reaction');
      tap('mode-practice');
      tap('players-local-3');
      tap('game-size-large');
      expect(screen.queryByTestId('players-online')).toBeNull();
      expect(screen.queryByText('45s')).toBeNull();
      tap('game-create');
      await screen.findByTestId('game-modal', {}, { timeout: 5000 });
      expect(screen.queryByTestId('table-call')).toBeNull();
      const cells = container.ownerDocument.querySelectorAll('.cr-cell');
      expect(cells).toHaveLength(96);
      fireEvent.click(cells[3]);
      await waitFor(() => expect(screen.getByTestId('game-modal-title')).toHaveTextContent('Player 2'));
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      tap('resume-practice');
      expect(screen.getByTestId('game-modal-title')).toHaveTextContent('Player 2');
      tap('game-settings');
      tap('resign');
      tap('game-resume');
      tap('game-settings');
      expect(screen.getByTestId('resign')).toHaveTextContent('End practice');
      tap('resign');
      tap('resign');
      expect(screen.queryByTestId('resume-practice')).toBeNull();
      expect(screen.getByTestId('game-list')).toBeInTheDocument();
      expect(publishCreate).not.toHaveBeenCalled();
      expect(publishStart).not.toHaveBeenCalled();
      expect(onPostMarker).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(useGamesStore.getState().logs).toEqual({});
    });

    it('drops a private game on a relay reset, with the next hand still hidden', async () => {
      open();
      const tap = (key: string) => fireEvent.click(screen.getByTestId(key));
      tap('pick-truco');
      tap('mode-practice');
      tap('game-create');
      await screen.findByTestId('truco-reveal', {}, { timeout: 5000 });
      tap('truco-reveal');
      tap('bid-raise');
      expect(screen.queryByTestId('bid-accept')).toBeNull();
      tap('truco-reveal');
      expect(screen.getByTestId('bid-accept')).toBeInTheDocument();
      act(() => resetRelayClients());
      expect(screen.queryByTestId('game-modal')).toBeNull();
      expect(screen.queryByTestId('resume-practice')).toBeNull();
      expect(publishCreate).not.toHaveBeenCalled();
    });

    it('can go back to public hosting after reviewing private options', async () => {
      open();
      for (const key of ['pick-chain-reaction', 'mode-practice', 'players-local-4', 'mode-channel', 'game-create']) {
        fireEvent.click(screen.getByTestId(key));
      }
      await waitFor(() => expect(publishCreate).toHaveBeenCalledOnce());
      expect(publishCreate.mock.calls[0][1].turnTimeoutS).toBe(45);
      expect(publishStart).not.toHaveBeenCalled();
    });

    it('defaults to a table other people join, and starts nothing', async () => {
      open();
      fireEvent.click(screen.getByTestId('pick-chain-reaction'));
      fireEvent.click(screen.getByTestId('game-create'));
      await waitFor(() => expect(publishCreate).toHaveBeenCalled());
      expect(publishStart).not.toHaveBeenCalled();
    });

    it('seats every local player on this account and starts immediately', async () => {
      open();
      fireEvent.click(screen.getByTestId('pick-chain-reaction'));
      fireEvent.click(screen.getByTestId('players-local-3'));
      fireEvent.click(screen.getByTestId('game-create'));
      await waitFor(() => expect(publishStart).toHaveBeenCalled());

      const [channelId, gameId, seats] = publishStart.mock.calls[0];
      expect(channelId).toBe(CH);
      expect(gameId).toBe('a'.repeat(64));
      expect(seats).toHaveLength(3);
      // Separate players, one signature.
      expect(seats.map((s: { id: string }) => s.id)).toEqual([HOST, `${HOST}#1`, `${HOST}#2`]);
      expect(seats.every((s: { by: string }) => s.by === HOST)).toBe(true);
    });

    it('offers only the seat counts the game allows', () => {
      open();
      fireEvent.click(screen.getByTestId('pick-vesta'));
      expect(screen.getByTestId('players-local-2')).toBeInTheDocument();
      expect(screen.getByTestId('players-local-4')).toBeInTheDocument();
      // Vesta tops out at four.
      expect(screen.queryByTestId('players-local-5')).not.toBeInTheDocument();
      // Chain Reaction goes to eight.
      fireEvent.click(screen.getByTestId('game-back'));
      fireEvent.click(screen.getByTestId('pick-chain-reaction'));
      expect(screen.getByTestId('players-local-8')).toBeInTheDocument();
    });

    it('forgets the local choice when a different game is picked', async () => {
      open();
      fireEvent.click(screen.getByTestId('pick-chain-reaction'));
      fireEvent.click(screen.getByTestId('players-local-4'));
      fireEvent.click(screen.getByTestId('game-back'));
      fireEvent.click(screen.getByTestId('pick-vesta'));
      fireEvent.click(screen.getByTestId('game-create'));
      await waitFor(() => expect(publishCreate).toHaveBeenCalled());
      expect(publishStart).not.toHaveBeenCalled();
    });

    it('still posts the card so the channel can watch', async () => {
      const onPostMarker = vi.fn();
      renderLocalized(<NewGameModal channelId={CH} onClose={vi.fn()} onPostMarker={onPostMarker} />);
      fireEvent.click(screen.getByTestId('pick-chain-reaction'));
      fireEvent.click(screen.getByTestId('players-local-2'));
      fireEvent.click(screen.getByTestId('game-create'));
      await waitFor(() => expect(onPostMarker).toHaveBeenCalled());
    });
  });

  it('posts the marker for the table it just created', async () => {
    const onPostMarker = vi.fn();
    renderLocalized(<NewGameModal channelId={CH} onClose={vi.fn()} onPostMarker={onPostMarker} />);
    fireEvent.click(screen.getByTestId('pick-vesta'));
    fireEvent.click(screen.getByTestId('game-create'));
    await waitFor(() => expect(onPostMarker).toHaveBeenCalledWith(`[[game:${'a'.repeat(64)}]]`));
  });
});

describe('a table is labelled with its own game', () => {
  beforeEach(() => {
    useGamesStore.setState({ logs: {}, channelOf: {}, openGameId: null });
  });

  it('calls a Vesta table Vesta, not Chain Reaction', () => {
    const id = 'v'.repeat(64);
    useGamesStore.getState().ingest(
      parsed(id, HOST, Math.floor(Date.now() / 1000) - 5, buildCreate(CH, { game: 'vesta', opts: { seed: 1 }, turnTimeoutS: 0 })),
    );
    renderLocalized(<GameCard gameId={id} />);
    expect(screen.getByTestId('game-card-name')).toHaveTextContent('Vesta');
    expect(screen.getByTestId('game-card-name')).not.toHaveTextContent('Chain Reaction');
  });

  it('still calls a Chain Reaction table Chain Reaction', () => {
    const id = 'c'.repeat(64);
    useGamesStore.getState().ingest(
      parsed(id, HOST, Math.floor(Date.now() / 1000) - 5, buildCreate(CH, { game: 'chain-reaction', turnTimeoutS: 45 })),
    );
    renderLocalized(<GameCard gameId={id} />);
    expect(screen.getByTestId('game-card-name')).toHaveTextContent('Chain Reaction');
  });
});

describe('NewGameModal fields', () => {
  it('names the seed field and the save picker', () => {
    renderLocalized(<NewGameModal channelId={CH} onClose={vi.fn()} onPostMarker={vi.fn()} />);
    fireEvent.click(screen.getByTestId('pick-vesta'));
    expect(screen.getByTestId('vesta-seed')).toHaveAccessibleName('Board seed');
    expect(screen.getByTestId('vesta-import-input')).toHaveAccessibleName('Load a Vesta save…');
  });
});
