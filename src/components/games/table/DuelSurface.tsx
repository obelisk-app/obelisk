import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { GearIcon, HelpCircleIcon } from '@/assets/icons';
import { TableSettings } from '@/contexts/games/table-settings';
import { useTableSurface } from '@/hooks/games/table/useTableSurface';
import Button from '@/components/ui/buttons/Button';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import { gameName } from '@/lib/games/core/catalog';
import GameGuide from './GameGuide';
import './duel.css';

/** The full viewport belongs to the board, including when the phone turns. */
export default function DuelSurface({ game, status, onClose, children, actions, error, call, compact, result }: {
  call?: ReactNode; compact?: boolean; result?: ReactNode;
  game: string; status: ReactNode; children: ReactNode; actions?: ReactNode; error?: ReactNode; onClose: () => void;
}) {
  const t = useTranslations();
  const { setTarget, ...vm } = useTableSurface(game, onClose);
  const help = vm.panel === 'help';
  return (
    <Modal onClose={vm.close} closeOnEscape={!vm.panel} layerClassName="z-50 game-backdrop" panelClassName={`obelisk-desktop-bg duel-screen${compact ? ' game-compact' : ''}`} testId="game-modal" aria-label={gameName(game)}>
      <div className="game-surface" inert={!!vm.panel || undefined}>
        <ModalHeader title={<span className="duel-turn" aria-live="polite">{status}</span>}
          titleTestId="game-modal-title" onBack={vm.close} className="duel-bar">
          {call}
          <Button variant="ghost" size="icon-touch" aria-label={t('games.guide.title')} title={t('games.guide.title')} aria-expanded={help}
            onClick={() => vm.setPanel('help')} data-testid="duel-help"><HelpCircleIcon size={21} /></Button>
          <Button variant="ghost" size="icon-touch" aria-label={t('games.menu.title')} title={t('games.menu.title')} aria-expanded={vm.panel === 'settings'}
            onClick={() => vm.setPanel('settings')} data-testid="game-settings"><GearIcon size={20} /></Button>
        </ModalHeader>
        <div className="duel-area">
          <TableSettings.Provider value={{ target: vm.target, covered: !!vm.panel }}>{children}</TableSettings.Provider>
        </div>
        {error && <div className="duel-error" role="alert">{error}</div>}
      </div>
      {vm.panel && <Modal onClose={vm.closePanel} testId={help ? 'duel-guide' : 'game-menu'} layerClassName="z-[110]" panelClassName="duel-guide game-panel">
        <ModalHeader icon={help ? <HelpCircleIcon size={20} /> : <GearIcon size={20} />} title={t(help ? 'games.guide.title' : 'games.menu.title')} onClose={vm.closePanel} />
        {help ? <div className="p-5"><GameGuide game={game} expanded /></div> : <div className="game-options">
          {result}
          {game !== 'stacker' && <Button variant="ghost" role="switch" aria-checked={vm.music} data-testid="game-music" onClick={vm.toggleMusic}>{t('games.menu.music')}</Button>}
          <div ref={setTarget} className="game-options-extra" />
          {actions}
          <Button variant="primary" className="game-resume" onClick={vm.closePanel} data-testid="game-resume">{t('games.menu.back')}</Button>
        </div>}
      </Modal>}
    </Modal>
  );
}
