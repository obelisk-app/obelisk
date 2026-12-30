'use client';

import Link from '@/components/ui/navigation/Link';
import { createPortal } from 'react-dom';

import Stack from '@/components/ui/layout/Stack';
import { MUSIC_CREDIT } from '@/lib/games/stacker/audio';
import { useStackerTable, type StackerTableInput } from '@/hooks/games/stacker/useStackerTable';
import StackerBoard from './StackerBoard';
import StackerPad from './StackerPad';
import PieceChip from './PieceChip';
import StackerStat from './StackerStat';
import StackerOpponent from './StackerOpponent';
import PlayerAvatar from '../table/PlayerAvatar';
import StackerKeysPanel from './StackerKeysPanel';
import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import Text from '@/components/ui/layout/Text';

export interface StackerTableProps extends StackerTableInput {
  seatLabel: (seatId: string) => string;
}

/**
 * A match: your board at full speed, everyone else's as a meter.
 *
 * Opponents are deliberately coarse. Their real boards run on their own
 * machines and only reach us through checkpoints every few seconds, and drawing a
 * detailed board that is seconds stale would be a lie, so we show the one thing
 * that stays true between updates: how buried they are.
 */
export default function StackerTable({ seatLabel, touchOnly, ...input }: StackerTableProps & { touchOnly?: boolean }) {
  const t = useTranslations();
  const { slot, ...vm } = useStackerTable(input);
  const { runner, stats, banner } = vm;
  const { match } = input;

  return (
    <div className="stacker-play" data-watching={vm.watching} data-testid="stacker-table">
      {vm.unavailable && <Text as="p" className="text-center text-amber-300" data-testid="stacker-missing">{t('games.boardUnavailable')}</Text>}
      {!vm.watching && <div className="stacker-slot" ref={slot}>
        <div className="relative flex items-stretch gap-1">
          <div
            className="flex w-1 flex-col-reverse overflow-hidden rounded-full bg-white/5"
            title={t('games.stacker.linesIncoming', { count: stats.incoming })}
            data-testid="stacker-garbage-meter"
          >
            <div
              className="w-full rounded-full bg-gradient-to-t from-red-600 to-red-400 transition-[height] duration-150 ease-out"
              style={{ height: `${vm.meterPercent}%` }}
            />
          </div>

          <StackerBoard runner={runner} cell={vm.cell} dimmed={vm.dimmed} />

          {/* Clear banner: brief, centred, never in the way of the stack */}
          {banner && (
            <div className="pointer-events-none absolute inset-x-0 top-[38%] flex justify-center">
              <span
                className="cr-win-title rounded-lg bg-black/70 px-3 py-1 text-center text-sm font-black tracking-wide"
                style={{ color: vm.bannerColor }}
                data-testid="stacker-banner"
              >
                {banner.spin ? 'SPIN' : banner.lines === 4 ? 'QUAD' : `${banner.lines}×`}
                {banner.attack > 0 && <span className="ml-1 text-lc-white">+{banner.attack}</span>}
              </span>
            </div>
          )}

          {vm.showDead && (
            <div className="absolute inset-0 flex items-center justify-center" data-testid="stacker-dead">
              <span className="rounded-lg bg-black/80 px-4 py-2 text-base font-black tracking-wide text-red-400">
                {t('games.toppedOut')}
              </span>
            </div>
          )}
        </div>

      </div>}
      <div className="stacker-rail">
        {!vm.watching && <Stack gap="1.5" className="stacker-stats">
          <div className="stacker-player stacker-self text-[11px] text-lc-white">
            <PlayerAvatar seat={input.mySeats[0]} name={seatLabel(input.mySeats[0])} />
            <span className="truncate">{t('games.menu.self')}</span>
          </div>
          <div className="stacker-pieces">
            <PieceChip kind={runner.state.hold} label={t('games.hold')} dim={!runner.state.hold} />
          </div>
          <div className="stacker-pieces">
            <PieceChip kind={runner.state.queue[0] ?? null} label={t('games.next')} />
            <div className="stacker-queue mt-1 space-y-1 opacity-80">
              {runner.state.queue.slice(1, 5).map((kind, i) => (
                <PieceChip key={`${kind}-${i}`} kind={kind} dim />
              ))}
            </div>
          </div>
          <StackerStat label={t('games.lines')} value={stats.linesCleared} />
          <StackerStat label={t('games.level')} value={stats.level} accent="#22d3ee" testId="stacker-level" />
          <StackerStat label={t('games.sent')} value={stats.attacksSent} accent="#b4f953" testId="stacker-sent" />
          {stats.combo > 1 && <StackerStat label={t('games.combo')} value={`${stats.combo}×`} accent="#facc15" />}
          {stats.backToBack > 0 && <StackerStat label="B2B" value={stats.backToBack} accent="#a855f7" />}
        </Stack>}
      {/* Opponents */}
      {vm.hasOpponents && (
        <div className="stacker-rivals" data-testid="stacker-opponents">
          {vm.opponents.map((o) => (
            <StackerOpponent key={o.seat} seat={o.seat} progress={o.progress} name={seatLabel(o.seat)} cell={vm.miniCell} />
          ))}
        </div>
      )}

      </div>
      {vm.iAmAlive && !match.over && <StackerPad runner={runner} onSound={vm.startSound} />}
      {vm.menu && createPortal(<>
        {!touchOnly && !vm.watching && <Button variant="ghost" onClick={vm.openKeys} data-testid="stacker-keys-open">{t('games.menu.keys')}</Button>}
        <Button variant="ghost" role="switch" aria-checked={!vm.muted} onClick={vm.toggleMuted} data-testid="stacker-mute">{t('games.menu.sound')}</Button>
        <Button variant="ghost" role="switch" aria-checked={vm.music} onClick={vm.toggleMusic} data-testid="game-music">{t('games.menu.music')}</Button>
        {vm.music && !touchOnly && (
          <Link native
            href={MUSIC_CREDIT.source}
            target="_blank"
            rel="noreferrer noopener"
            className="block px-3 pb-2 text-xs text-lc-muted underline decoration-dotted hover:text-lc-white"
            title={t('games.stacker.credit', { track: vm.track, author: MUSIC_CREDIT.author })}
            data-testid="stacker-music-credit"
          >
            ♫ {vm.track} - {MUSIC_CREDIT.author}
          </Link>
        )}
      </>, vm.menu)}

      {vm.keysOpen && <StackerKeysPanel onClose={vm.closeKeys} />}

      {match.over && (
        <Text as="p" size="xs" tone="default" className="text-center" data-testid="stacker-result">
          {match.winner
            ? t('games.stacker.lastStanding', { name: seatLabel(match.winner) })
            : t('games.stacker.allToppedOut')}
        </Text>
      )}
    </div>
  );
}
