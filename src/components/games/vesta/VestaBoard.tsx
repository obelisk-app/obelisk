'use client';

import { CANVAS_WIDTH, CANVAS_HEIGHT } from 'vesta';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import Button from '@/components/ui/buttons/Button';
import { MaximizeIcon, MinimizeIcon } from '@/assets/icons';
import { useVestaBoard, type VestaBoardInput } from '@/hooks/games/vesta/useVestaBoard';

export type VestaBoardProps = VestaBoardInput;

/**
 * The board, drawn on a canvas from the engine's own geometry.
 *
 * The set of legal spots comes from upstream's `getValidPositions`, not from
 * anything this component believes about the rules, so the highlights are the
 * rules, and a click that lands on one is a move the engine will accept.
 */
export default function VestaBoard(props: VestaBoardProps) {
  const t = useTranslations();
  const { canvasRef, onClick, pickable, frame } = useVestaBoard(props);
  const [zoom, setZoom] = useState(false);
  return (
    <div className="vesta-stage">
      <div className="vesta-window" data-testid="vesta-viewport">
        <div className="vesta-island" style={{ aspectRatio: frame.ratio, width: zoom ? '170%' : `min(100%, ${100 * frame.ratio}cqh)` }}>
          <canvas ref={canvasRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT} onClick={onClick}
            className={`absolute max-w-none ${pickable ? 'cursor-pointer' : ''}`} style={frame.style}
            data-testid="vesta-board" aria-label={t('games.vestaBoard')} />
        </div>
      </div>
      <Button variant="outlinePill" size="icon-touch" aria-label={t(zoom ? 'games.guide.fit' : 'games.guide.zoom')}
        title={t(zoom ? 'games.guide.fit' : 'games.guide.zoom')} aria-pressed={zoom} onClick={() => setZoom(!zoom)} data-testid="vesta-zoom">
        {zoom ? <MinimizeIcon size={18} /> : <MaximizeIcon size={18} />}
      </Button>
    </div>
  );
}
