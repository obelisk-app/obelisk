import Text from '@/components/ui/layout/Text';
import Card from '@/components/ui/layout/Card';
import Button from '@/components/ui/buttons/Button';
import { useTranslations } from 'next-intl';
import type { JsGroup } from '@/services/nostr-bridge';
import Skeleton from '@/components/ui/animations/Skeleton';
import RemoteImage from '@/components/ui/media/RemoteImage';

export function ThreadGalleryCardSkeleton({
  thread,
  onOpen,
}: {
  thread: JsGroup;
  onOpen: () => void;
}) {
  const t = useTranslations();
  const hero = thread.banner || thread.picture;
  return (
    <Card variant="interactive" padding="none" asChild>
      <Button
        variant="bare"
        type="button"
        onClick={onOpen}
        className="flex flex-col overflow-hidden hover:border-lc-green/40 transition-colors text-left"
        data-testid="thread-gallery-card-skeleton"
        data-thread-id={thread.id}
        aria-label={thread.name ? t('chat.forum.openLoading', { name: thread.name }) : t('chat.forum.openLoadingUntitled')}
      >
        <div className="h-28 w-full bg-lc-black border-b border-lc-border overflow-hidden">
          {hero ? <RemoteImage src={hero} alt="" className="w-full h-full object-cover" /> : <Skeleton className="h-full w-full" />}
        </div>
        <div className="w-full min-w-0 p-3 space-y-2">
          <Text as="div" size="sm" weight="semibold" tone="default" truncate="truncate">
            {thread.name || t('chat.forum.loadingTitle')}
          </Text>
          {thread.about ? <Text as="div" size="sm" className="line-clamp-2 break-words">{thread.about}</Text> : <Skeleton className="h-3 w-3/4" />}
          <Skeleton className="h-2 w-1/2" />
        </div>
      </Button>
    </Card>
  );
}
