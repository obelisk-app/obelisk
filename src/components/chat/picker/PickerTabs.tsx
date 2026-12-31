import Button from '@/components/ui/buttons/Button';
import { SmileIcon, ImageIcon, StickerIcon } from '@/assets/icons';
import { useTranslations } from 'next-intl';
import type { MediaPickerTab } from '@/utils/chat/picker/media-catalog';

const tabs = [['emoji', SmileIcon], ['gif', ImageIcon], ['sticker', StickerIcon]] as const;
export function PickerTabs({
  tab,
  onTab,
}: {
  tab: MediaPickerTab;
  onTab: (tab: MediaPickerTab) => void;
}) {
  const t = useTranslations();
  return (
    <div className="picker-tabs" role="group" aria-label={t('chat.mediaPicker.title')}>
      {tabs.map(([value, Icon]) => (
        <Button
          variant="bare"
          type="button"
          key={value}
          onClick={() => onTab(value)}
          aria-pressed={tab === value}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold"
        >
          <Icon size={18} />{t(`chat.mediaPicker.tab.${value}`)}
        </Button>
      ))}
    </div>
  );
}
