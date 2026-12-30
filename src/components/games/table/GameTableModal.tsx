'use client';

import Modal from '@/components/ui/overlays/Modal';
import ChainReactionBoard from '../chain-reaction/ChainReactionBoard';
import GameOverOverlay from '../results/GameOverOverlay';
import { LazyDuelTable, LazyStackerTable as StackerTable, LazyVestaTable as VestaTable } from './LazyTables';
import GameGuide from './GameGuide';
import DuelSurface from './DuelSurface';
import TableCall from './TableCall';
import StartTableModal from '../start-table/StartTableModal';
import GameResults from '../results/GameResults';
import GameModalStatus from './GameModalStatus';
import GameRoster from './GameRoster';
import PlayerPortrait from './PlayerPortrait';
import { TableProfiles } from '@/contexts/games/table-profiles';
import GameActionsBar from './GameActionsBar';
import { useGameTableModal } from '@/hooks/games/table/useGameTableModal';
import type { GameState } from 'vesta';
import { useTranslations } from 'next-intl';
import ErrorState from '@/components/ui/feedback/ErrorState';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import Button from '@/components/ui/buttons/Button';
import { MaximizeIcon, MinimizeIcon } from '@/assets/icons';
import { gameName } from '@/lib/games/core/catalog';
import Skeleton from '@/components/ui/animations/Skeleton';

/** Keep the call and the board mounted through turns, menus and the winning animation. */
export default function GameTableModal({ gameId, onClose }: { gameId: string; onClose: () => void }) {
  const t = useTranslations();
  const vm = useGameTableModal(gameId);
  const { session, myPubkey, mySeats, fullscreen } = vm;

  if (!session) {
    return (
      <Modal onClose={onClose} testId="game-modal" panelClassName="flex w-full max-w-md mx-4 flex-col overflow-hidden rounded-xl border border-lc-border bg-lc-dark shadow-xl">
        <ModalHeader title={vm.failed ? t('games.tableUnavailable') : t('games.loadingTable')} onClose={onClose} />
        <div className="px-5 py-4">
          {vm.failed ? <Button onClick={vm.retry}>{t('common.retry')}</Button> : <Skeleton className="h-40 w-full rounded-lg" />}
        </div>
      </Modal>
    );
  }

  const profiles = { session, Portrait: PlayerPortrait, publicRoom: vm.publicRoom, muted: vm.muted };
  const status = <GameModalStatus session={session} mySeats={mySeats} secondsLeft={vm.secondsLeft} nameOf={vm.seatLabelFor} seatLabelFor={vm.seatLabelFor} />;
  const actions = <GameActionsBar session={session} myPubkey={myPubkey} mySeats={mySeats} busy={vm.busy} run={vm.run} onOpenSeatPicker={vm.openSeatPicker} />;
  if (session.status === 'waiting' || session.status === 'cancelled') {
    return (
      <Modal onClose={onClose} closeOnEscape={!vm.seatPickerOpen} testId="game-modal" aria-label={gameName(session.game)}
        panelClassName="obelisk-desktop-bg mx-3 flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-lc-border shadow-xl">
        <TableProfiles.Provider value={profiles}>
          {vm.seatPickerOpen && <StartTableModal session={session} nameOf={vm.nameOf} onClose={vm.closeSeatPicker} onStart={vm.startWithSeats} />}
          <ModalHeader title={gameName(session.game)} titleTestId="game-modal-title" subtitle={status} onClose={onClose} />
          <div className="min-h-0 space-y-3 overflow-y-auto p-4">
            <GameRoster session={session} myPubkey={myPubkey} nameOf={vm.nameOf} />
            <GameGuide game={session.game} />
            {vm.error && <ErrorState>{vm.error}</ErrorState>}
            {actions}
          </div>
        </TableProfiles.Provider>
      </Modal>
    );
  }

  const duel = session.game === 'truco' || session.game === 'pool';
  const board = { session, mySeats, seatLabel: vm.seatLabelFor, busy: vm.busy };
  return (
    <TableProfiles.Provider value={profiles}>
    <DuelSurface key={gameId} game={session.game} onClose={onClose} compact={!duel && !fullscreen}
      error={vm.error} call={<TableCall session={session} />} status={status}
      result={session.status === 'finished' && <GameResults session={session} seatLabel={vm.seatLabelFor} myPubkey={myPubkey} />}
      actions={<>
        {!duel && <Button variant="ghost" onClick={vm.toggleFullscreen} data-testid="game-fullscreen"
          aria-label={t(fullscreen ? 'games.header.exitFullscreen' : 'games.header.fullscreen')}>
          {t(fullscreen ? 'games.header.exitFullscreen' : 'games.header.fullscreen')}
          {fullscreen ? <MinimizeIcon size={18} /> : <MaximizeIcon size={18} />}
        </Button>}
        {actions}
      </>}>
      {duel ? <LazyDuelTable key={`${session.turnIndex}:${session.status}`} {...board} onAction={vm.onAction} onRevealChange={vm.setBoardRevealing} />
        : session.match ? <StackerTable {...board} runScope={vm.runScope} match={session.match} fullscreen={fullscreen}
          onAttack={vm.onStackerAttack} onCheckpoint={vm.onStackerCheckpoint} onTopOut={vm.onStackerTopOut} />
        : session.game === 'vesta' ? <VestaTable {...board} state={session.state as GameState} onAction={vm.onSeatAction} />
        : <ChainReactionBoard {...board} game={session} onAction={vm.onAction} maxWidth={vm.boardMaxWidth}
          maxHeight={vm.boardMaxHeight} onRevealChange={vm.setBoardRevealing} />}
      {vm.showSplash && <GameOverOverlay session={session} myPubkey={myPubkey} nameOf={vm.seatLabelFor} onClose={onClose} />}
    </DuelSurface>
    </TableProfiles.Provider>
  );
}
