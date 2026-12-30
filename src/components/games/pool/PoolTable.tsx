import { useTranslations } from 'next-intl';
import { ChevronLeftIcon, ChevronRightIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import Range from '@/components/ui/forms/Range';
import type { DuelProps } from '@/types/games/table/duel';
import { usePoolTable } from '@/hooks/games/pool/usePoolTable';
import { ballColor } from '@/utils/games/pool/draw-table';
import PlayerAvatar from '../table/PlayerAvatar';
import './pool.css';

export default function PoolTable(props: DuelProps) {
  const t = useTranslations();
  const { canvas: canvasRef, ...vm } = usePoolTable(props);
  return (
    <div className="pool-room" data-testid="pool-table" data-vertical={vm.vertical} data-player={vm.mine}>
      <div className="pool-players">
        {vm.seats.map((row) => (
          <div key={row.seat} className="pool-player" data-active={row.active}>
            <div className="pool-identity">
              <PlayerAvatar seat={row.seat} name={row.name} />
              <div className="pool-name"><span className="truncate" title={row.name}>{row.name}</span><span>{row.group}</span></div>
            </div>
            {row.left.length > 0 && <div className="pool-rack" data-striped={row.striped}>
              {row.left.map(id => <span key={id} style={{ borderColor: ballColor(id) }}>{id}</span>)}
            </div>}
          </div>
        ))}
      </div>
      <div className="pool-stage">
        <canvas ref={canvasRef} width={vm.width} height={vm.height} aria-label={t('games.pool.aim')} data-testid="pool-felt"
          aria-describedby="pool-info" onPointerDown={vm.pick} onPointerMove={vm.pick} onPointerUp={vm.release}
          onPointerCancel={vm.release} onLostPointerCapture={vm.release} data-enabled={vm.enabled} data-held={vm.held} />
      </div>
      <div className="pool-controls">
        <div id="pool-info" className={vm.foul || !vm.mine || vm.showPots ? 'pool-hint' : 'pool-tip'} role="status">
          {!vm.playing && vm.hint}
        </div>
        {vm.mine && <>
          <div className="pool-aim">
            <Button variant="bare" disabled={!vm.enabled || vm.placing} onClick={() => vm.nudge(-1)} aria-label={`${t('games.pool.aim')} −0.1°`}><ChevronLeftIcon size={19} /></Button>
            <span className="pool-aim-value">{vm.angle}°</span>
            <Range className="pool-slider" aria-label={t('games.pool.aim')} value={vm.angle} disabled={!vm.enabled || vm.placing}
              min={-180} max={180} step={0.1} onChange={(e) => vm.setAngle(e.target.valueAsNumber)} />
            <Button variant="bare" disabled={!vm.enabled || vm.placing} onClick={() => vm.nudge(1)} aria-label={`${t('games.pool.aim')} +0.1°`}><ChevronRightIcon size={19} /></Button>
          </div>
          <div className="pool-power">
            <span>{t('games.pool.power')} <strong>{vm.power}%</strong></span>
            <div className="pool-meter">
              <span style={{width:`${vm.power}%`}} />
              <Range variant="overlay" aria-label={t('games.pool.power')} value={vm.power} disabled={!vm.enabled}
                min={1} max={100} onChange={(e) => vm.setPower(e.target.valueAsNumber)} />
            </div>
          </div>
          <div className="pool-fire">
            {vm.foul && <Button variant="outline" size="xs" disabled={!vm.enabled} aria-pressed={vm.placing} onClick={vm.toggle} data-testid="pool-place">{t(vm.placing ? 'games.pool.aim' : 'games.pool.place')}</Button>}
            <Button onClick={vm.shoot} loading={props.busy} disabled={!vm.enabled || vm.placing} data-testid="pool-shoot">{t('games.pool.shoot')}</Button>
          </div>
        </>}
      </div>
    </div>
  );
}
