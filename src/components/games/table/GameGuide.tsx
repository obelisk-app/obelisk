import { useTranslations } from 'next-intl';
import Link from '@/components/ui/navigation/Link';
import type { MessageKey } from '@/i18n/keys';

export default function GameGuide({ game, expanded }: { game: string; expanded?: boolean }) {
  const t = useTranslations();
  return (
    <div className="space-y-1 text-xs leading-relaxed text-lc-muted">
      {game === 'truco' && (
        <div>
          <Link native href="https://marianogappa.github.io/truco-argentino/" target="_blank" rel="noopener noreferrer"
            className="text-lc-green underline underline-offset-2">{t('games.guide.credit')}</Link>
          <div>{t('games.guide.notice')}</div>
        </div>
      )}
      {expanded ? <div className="text-base leading-relaxed text-lc-white">{t(`games.guide.${game}` as MessageKey)}</div> : <details className="rounded-xl border border-lc-border bg-lc-black/30 px-3">
        <summary className="cursor-pointer py-2.5 font-semibold text-lc-white hover:text-lc-green">{t('games.guide.title')}</summary>
        <div className="pb-3">{t(`games.guide.${game}` as MessageKey)}</div>
      </details>}
    </div>
  );
}
