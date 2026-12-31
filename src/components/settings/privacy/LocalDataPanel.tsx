'use client';

import List from '@/components/ui/layout/List';
import Card from '@/components/ui/layout/Card';
import { useTranslations } from 'next-intl';
import Link from '@/components/ui/navigation/Link';
import Button from '@/components/ui/buttons/Button';
import AnalyticsSetting from '@/components/analytics/AnalyticsSetting';
import LocalDataCategoryRow from './LocalDataCategoryRow';
import { useClearLocalData } from '@/hooks/shell/settings/useClearLocalData';
import Text from '@/components/ui/layout/Text';
import Heading from '@/components/ui/layout/Heading';

/**
 * Settings > Data on this device, on both shells: every category of local
 * data with what it is for and roughly how much it takes, a Remove per
 * category, and "Remove everything from this device". The copy of each
 * category is the help page's (`help.localData.categories.*`). Above the
 * list, the Google Analytics answer, which can be changed here at any time.
 */
export default function LocalDataPanel({ mobile = false }: { mobile?: boolean }) {
  const t = useTranslations();
  const { categories, storedOnly, toggleStored, usage, busy, removeCategory, removeAll } = useClearLocalData();

  return (
    <div className={mobile ? 'space-y-3' : 'space-y-4'} data-testid="local-data-panel">
      <Text as="p" variant="muted" className="leading-6">{t('settings.localData.intro')}</Text>
      <AnalyticsSetting />
      <div className="settings-actions justify-between">
        <Button variant="bare" className="settings-choice font-semibold" aria-pressed={storedOnly} disabled={!usage}
          onClick={toggleStored} data-testid="local-data-stored-only">{t('settings.localData.storedOnly')}</Button>
        <Link href="/help/local-data" variant="text" className="inline-block text-sm" data-testid="local-data-learn-more">
          {t('settings.localData.learnMore')}
        </Link>
      </div>
      {!categories.length && <Text as="p" variant="muted" role="status">{t('settings.localData.empty')}</Text>}
      {!!categories.length && <List marker="none" spacing="none" className="settings-panel settings-rows">
        {categories.map((category) => (
          <LocalDataCategoryRow
            key={category.id}
            category={category}
            usage={usage ? usage[category.id] : null}
            busy={busy}
            onRemove={() => void removeCategory(category.id)}
          />
        ))}
      </List>}
      <Card as="section" className="settings-panel settings-danger" tone="danger" data-testid="local-data-everything">
        <div className="settings-pair settings-storage">
          <div className="min-w-0">
            <Heading as="h3" variant="panel">{t('settings.localData.removeAll.title')}</Heading>
            <Text as="p" variant="caption" className="mt-0.5 leading-5">{t('settings.localData.removeAll.description')}</Text>
          </div>
          <Button
            variant="danger"
            size="sm"
            className="shrink-0"
            onClick={() => void removeAll()}
            disabled={busy !== null}
            data-testid="local-data-remove-all"
          >
            {busy === 'all' ? t('settings.localData.removing') : t('settings.localData.removeAll.button')}
          </Button>
        </div>
      </Card>
    </div>
  );
}
