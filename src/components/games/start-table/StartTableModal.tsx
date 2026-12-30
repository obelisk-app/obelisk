'use client';

import List from '@/components/ui/layout/List';

import Row from '@/components/ui/layout/Row';
import Modal from '@/components/ui/overlays/Modal';
import Input from '@/components/ui/forms/Input';
import type { GameSession } from '@/lib/games/session/session';
import type { SeatSpec } from '@/lib/games/protocol/protocol';
import { useTranslations } from 'next-intl';
import { useStartTableModal } from '@/hooks/games/start-table/useStartTableModal';
import Button from '@/components/ui/buttons/Button';
import Chip from '@/components/ui/data/Chip';
import { ChevronDownIcon, ChevronUpIcon, CloseIcon } from '@/assets/icons';
import Text from '@/components/ui/layout/Text';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import ModalFooter from '@/components/ui/overlays/ModalFooter';
import PlayerAvatar from '../table/PlayerAvatar';

/**
 * The host's last decision before a table starts: who plays which seat, and
 * from where.
 *
 * There is exactly one control that matters per seat (**which account signs
 * its moves**), and everything else follows from it:
 *
 *   - an account holding one seat plays it **remotely**, from their own
 *     client, with their own key;
 *   - an account holding several is playing them **on one machine**: the
 *     hot-seat case. They are still separate players with separate resources;
 *     they just share a keyboard and a signature.
 *
 * When the table is resuming a save, the rows are fixed: one per player in the
 * saved game, in the save's own order, showing the name that player had. Seat
 * order is player order, so row 1 inherits saved player 1's board. That
 * mapping used to be implicit in the row order and unexplained; now the host
 * assigns each saved player to an account on purpose.
 */
export default function StartTableModal({
  session,
  nameOf,
  onClose,
  onStart,
}: {
  session: GameSession;
  nameOf: (pubkey: string) => string;
  onClose: () => void;
  onStart: (seats: SeatSpec[]) => void;
}) {
  const t = useTranslations();
  const vm = useStartTableModal(session, nameOf, onStart);

  return (
    <Modal
      onClose={onClose}
      testId="start-table-modal"
      panelClassName="game-seats obelisk-desktop-bg w-full max-w-lg mx-2 rounded-xl border border-lc-border shadow-xl flex flex-col overflow-hidden max-h-[94dvh]"
    >
      <ModalHeader title={t('games.seats')} onClose={onClose} />

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        <Text as="p" size="xs" tone="muted" className="mb-3">{vm.subtitle}</Text>
        <List marker="none" data-testid="seat-list">
          {vm.rows.map(({ row, shared, chips, mode }, i) => (
            <li key={row.rowId} className="rounded-lg border border-lc-border p-2">
              <Row gap="1" align="center">
                <span className="w-4 shrink-0 text-center text-xs text-lc-muted">{i + 1}</span>
                <Input
                  size="sm"
                  maxLength={32}
                  autoComplete="off"
                  value={row.label}
                  onChange={(e) => vm.rename(row.rowId, e.target.value)}
                  className="min-w-0 flex-1"
                  aria-label={t('games.startTable.seatName', { n: i + 1 })}
                />
                <div className="flex shrink-0 items-center gap-0.5">
                  <Button variant="ghost" size="icon" disabled={i === 0} onClick={() => vm.move(i, -1)} aria-label={t('shell.desktop.layout.moveUp')}><ChevronUpIcon /></Button>
                  <Button variant="ghost" size="icon" disabled={i === vm.rows.length - 1} onClick={() => vm.move(i, 1)} aria-label={t('shell.desktop.layout.moveDown')}><ChevronDownIcon /></Button>
                  {vm.canRemove && (
                    <Button
                      variant="ghost"
                      size="icon"
                      tone="danger"
                      onClick={() => vm.removeRow(row.rowId)}
                      aria-label={t('games.removeSeat')}
                    >
                      <CloseIcon size={14} />
                    </Button>
                  )}
                </div>
              </Row>

              {/* Who signs for this seat */}
              <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-5">
                <Text size="10" variant="label" tone="muted">{t('games.playedBy')}</Text>
                {chips.map((chip) => (
                  <Chip
                    key={chip.pubkey}
                    size="touch"
                    className="inline-flex max-w-full items-center gap-1.5 pl-1.5"
                    state={chip.selected ? 'selected' : 'idle'}
                    disabled={chip.disabled}
                    onClick={() => vm.setController(row.rowId, chip.pubkey)}
                    data-testid={`seat-${i}-by-${chip.pubkey}`}
                  >
                    <PlayerAvatar seat={chip.pubkey} name={nameOf(chip.pubkey)} />
                    <span className="truncate">{nameOf(chip.pubkey)}</span>
                  </Chip>
                ))}
                <span className={`max-w-full truncate text-[11px] ${shared ? 'text-lc-green' : 'text-lc-muted'}`}
                  data-testid={`seat-mode-${i}`}>{mode}</span>
              </div>

              {row.savedName && (
                <Text as="p" size="10" tone="muted" className="mt-1 pl-7">
                  {t('games.startTable.takesOver', { name: row.savedName })}
                </Text>
              )}
            </li>
          ))}
        </List>

        {vm.canAdd && (
          <Button
            variant="outlinePill"
            size="xs"
            disabled={vm.addDisabled}
            onClick={vm.addRow} className="mt-3"
            data-testid="add-seat"
          >
            {t('games.startTable.addSeat')}
          </Button>
        )}
      </div>

      <ModalFooter
        className="flex-wrap !gap-y-1 !px-3 [&>div:last-child]:max-w-full"
        meta={vm.meta}
        cancel={{ onClick: onClose }}
        actions={[{
          label: t('games.start'),
          onClick: vm.start,
          disabled: vm.startDisabled,
          tone: 'primary',
          testId: 'confirm-start',
        }]}
      />
    </Modal>
  );
}
