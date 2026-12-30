'use client';

import Modal from '@/components/ui/overlays/Modal';
import { gameDescription, gameSummary } from '@/utils/games/copy/game-copy';
import { GameTypePreview } from './GamePreviews';
import { useTranslations } from 'next-intl';
import ErrorState from '@/components/ui/feedback/ErrorState';
import GamePickList from './GamePickList';
import GameGuide from '../table/GameGuide';
import GameSetupOptions from './GameSetupOptions';
import PlayersAndClock from './PlayersAndClock';
import { useNewGameForm } from '@/hooks/games/new-game/useNewGameForm';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import ModalFooter from '@/components/ui/overlays/ModalFooter';
import Text from '@/components/ui/layout/Text';
import Button from '@/components/ui/buttons/Button';
import { gameName } from '@/lib/games/core/catalog';
import { lazy, Suspense } from 'react';
import Skeleton from '@/components/ui/animations/Skeleton';

const PracticeTable = lazy(() => import('../table/PracticeTable'));

/**
 * Pick a game, set it up, open the table.
 *
 * Two steps, like the classic stack's picker: a list of what is playable with
 * a thumbnail each, then that game's own options. Everything shown comes from
 * the catalog keyed by game type; no screen hardcodes a game's name, which is
 * how a Vesta table used to end up captioned "Chain Reaction".
 *
 * Creating publishes the `create` event and then posts the `[[game:<id>]]`
 * marker as a chat message. Nobody is seated here beyond the host: who plays,
 * and which seats are local, is decided at `start` (see StartTableModal),
 * because until people have joined there is nobody to seat.
 */
export default function NewGameModal({
  channelId,
  onClose,
  onPostMarker,
}: {
  channelId: string;
  onClose: () => void;
  /** Posts the in-channel card. Given the table id once the relay accepts it. */
  onPostMarker: (marker: string) => void;
}) {
  const t = useTranslations();
  const form = useNewGameForm({ channelId, onClose, onPostMarker });
  const { selected, setSelected, choose, localPlayers, busy, error, create, privateGame, practice } = form;
  if (practice && form.playing) {
    return <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <PracticeTable key={practice.session.id} practice={practice} onEnd={form.endPractice}
        onBack={form.pausePractice} onChange={form.changePractice} />
    </Suspense>;
  }

  return (
    <Modal
      onClose={onClose}
      testId="new-game-modal"
      panelClassName="obelisk-desktop-bg w-full max-w-md mx-3 rounded-xl border border-lc-border shadow-xl flex flex-col overflow-hidden max-h-[92dvh]"
    >
      {!selected ? (
        <>
          <ModalHeader title={t('games.pick')} onClose={onClose} />
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {practice && <Button data-testid="resume-practice" className="mb-3 w-full" onClick={form.resumePractice}>
              {t('games.newGame.resumePractice', { game: gameName(practice.session.game) })}
            </Button>}
            <GamePickList onChoose={choose} />
          </div>
          <ModalFooter cancel={{ onClick: onClose }} />
        </>
      ) : (
        <>
          <ModalHeader
            icon={<GameTypePreview type={selected.type} size={44} icon={selected.icon} />}
            decorativeIcon={false}
            title={selected.displayName}
            titleTestId="config-title"
            subtitle={gameDescription(t, selected.type)}
            onClose={onClose}
          />

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <GameGuide game={selected.type} />
            <GameSetupOptions form={form} />
            <PlayersAndClock form={form} />

            <Text as="p" size="11" tone="muted" className="mt-3">
              {privateGame ? t('games.newGame.privateNotice') : t(localPlayers > 0 ? 'games.newGame.everyoneHere' : 'games.newGame.hostSeated', {
                summary: gameSummary(t, { ...selected, defaultTurnTimeoutS: form.timeout }),
              })}
            </Text>

            {error && <ErrorState className="mt-3">{error}</ErrorState>}
          </div>

          <ModalFooter
            cancel={{ onClick: () => setSelected(null), label: t('common.back'), testId: 'game-back' }}
            actions={[{
              label: t(busy ? 'games.newGame.creating' : privateGame ? 'games.newGame.practice' : localPlayers > 0 ? 'games.newGame.startPlaying' : 'games.newGame.createTable'),
              onClick: create,
              disabled: busy,
              tone: 'primary',
              testId: 'game-create',
            }]}
          />
        </>
      )}
    </Modal>
  );
}
