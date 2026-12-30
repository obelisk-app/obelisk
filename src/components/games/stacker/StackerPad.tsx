import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';
import Container from '@/components/ui/layout/Container';
import { ArrowDownIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, RotateIcon } from '@/assets/icons';
import type { StackerRunner } from '@/lib/games/stacker/runner';
import { useStackerPad } from '@/hooks/games/stacker/useStackerPad';

export default function StackerPad({ runner, onSound }: { runner: StackerRunner; onSound?: () => void }) {
  const t = useTranslations();
  const bind = useStackerPad(runner);
  return (
    <Container width="sm" onPointerDownCapture={onSound} className="stacker-pad grid w-full touch-none grid-cols-4 gap-1.5 select-none" data-testid="stacker-pad">
      {(['ccw', 'cw', 'flip', 'hold', 'left', 'soft', 'right', 'hard'] as const).map((key) => (
        <Button key={key} variant={key === 'hard' ? 'primary' : 'outline'} size="xs" {...bind(key)}
          className="min-h-12 touch-none text-center leading-tight active:scale-95 active:ring-2 active:ring-lc-green"
          aria-label={t(`games.stacker.action.${key}`)} title={t(`games.stacker.action.${key}`)} data-testid={`stacker-${key}`}>
          {key === 'left' ? <ChevronLeftIcon size={23} /> : key === 'right' ? <ChevronRightIcon size={23} /> : key === 'soft' ? <ChevronDownIcon size={23} />
            : key === 'hard' ? <ArrowDownIcon size={23} /> : key === 'flip' ? t('games.menu.flip') : key === 'hold' ? t('games.hold')
            : <RotateIcon size={21} className={key === 'ccw' ? '-scale-x-100' : undefined} />}
        </Button>
      ))}
    </Container>
  );
}
