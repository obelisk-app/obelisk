import { useTranslations } from 'next-intl';
import IconButton from '@/components/ui/buttons/IconButton';
import { EditIcon } from '@/assets/icons';

export default function ComposeFab({ onCompose, mobile, testId }: {
  onCompose: () => void; mobile: boolean; testId: string;
}) {
  const t = useTranslations();
  const label = t('social.profileFeed.createPost');
  return (
    <IconButton tone="primary" size="14" onClick={onCompose} aria-label={label} title={label}
      className={`absolute right-5 z-20 shadow-2xl shadow-black/50 active:scale-95 ${mobile ? 'bottom-6' : 'bottom-5'}`}
      data-testid={testId}>
      <EditIcon size={24} strokeWidth={2} />
    </IconButton>
  );
}
