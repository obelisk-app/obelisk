'use client';

import { useTranslations } from 'next-intl';
import ErrorState from '@/components/ui/feedback/ErrorState';
import FileInput from '@/components/ui/forms/FileInput';
import RemoteImage from '@/components/ui/media/RemoteImage';
import { useChannelAppearanceInput } from '@/hooks/media/upload/useChannelAppearanceInput';
import Label from '@/components/ui/forms/Label';
import { CameraIcon, HashIcon } from '@/assets/icons';

/** A channel's banner with its picture overlapping it, as the header shows them, and an upload button for each. */
export default function ChannelAppearanceInput({
  picture,
  banner,
  onPictureChange,
  onBannerChange,
  pictureOnly,
}: {
  picture: string;
  banner: string;
  onPictureChange: (url: string) => void;
  onBannerChange: (url: string) => void;
  pictureOnly?: boolean;
}) {
  const t = useTranslations();
  const { uploading, error, picked } = useChannelAppearanceInput(onPictureChange, onBannerChange);

  return (
    <div>
      <div
        className="relative mb-14 aspect-[4/1] w-full min-w-0 max-w-full overflow-visible rounded-xl border border-lc-border bg-gradient-to-br from-lc-green/20 via-lc-card to-lc-black"
        data-testid="channel-appearance-preview"
      >
        {banner && (
          <RemoteImage src={banner} alt={t('common.upload.bannerPreview')} className="h-full w-full rounded-xl object-cover" />
        )}
        <div className="absolute -bottom-11 left-5 grid h-24 w-24 place-items-center overflow-hidden rounded-full border-4 border-lc-dark bg-lc-card">
          {!picture && <HashIcon size={32} className="text-lc-green" />}
          {picture && (
            <RemoteImage src={picture} alt={t('common.upload.avatarPreview')} className="h-full w-full object-cover" />
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {([
          ['picture', t('media.blossom.uploadPicture')],
          ['banner', t('media.blossom.uploadBanner')],
        ] as const).slice(0, pictureOnly ? 1 : 2).map(([kind, label]) => (
          <Label key={kind} className="lc-pill lc-pill-secondary flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 text-center text-xs">
            <CameraIcon size={16} className="shrink-0" />
            {uploading === kind ? t('media.blossom.uploading') : label}
            <FileInput
              accept="image/*"
              aria-label={label}
              disabled={uploading !== null}
              onChange={(e) => picked(e.target, kind)}
            />
          </Label>
        ))}
      </div>
      {error && <ErrorState className="mt-1.5">{error}</ErrorState>}
    </div>
  );
}
