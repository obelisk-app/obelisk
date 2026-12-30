import { useState } from 'react';
import { useTranslations } from 'next-intl';
import Button from '@/components/ui/buttons/Button';

/** Closing settings also dismisses any pending confirmation. */
export default function EndPracticeButton({ onEnd }: { onEnd: () => void }) {
  const t = useTranslations();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="game-actions">
      {confirm ? <>
        <Button variant="pillDanger" data-testid="resign" onClick={onEnd}>{t('games.newGame.confirmEnd')}</Button>
        <Button variant="outline" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>
      </> : <Button variant="ghost" data-testid="resign" onClick={() => setConfirm(true)}>{t('games.menu.endPractice')}</Button>}
    </div>
  );
}
