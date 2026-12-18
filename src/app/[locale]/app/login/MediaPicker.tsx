import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { CameraIcon, ImageIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import FileInput from '@/components/ui/forms/FileInput';
import RemoteImage from '@/components/ui/media/RemoteImage';
import type { useAccountSetup } from '@/hooks/session/useAccountSetup';

export default function MediaPicker({ kind, vm }: { kind: 'picture' | 'banner'; vm: ReturnType<typeof useAccountSetup> }) {
  const t = useTranslations('shell.login.profile');
  const file = useRef<HTMLInputElement>(null);
  const url = vm.draft[kind];
  const picture = kind === 'picture';
  const label = picture ? (url ? t('change') : t('addPicture')) : (url ? t('changeBanner') : t('uploadBanner'));
  return <div data-kind={kind} className={`login-${kind}`}>
    <Button variant="bare" className="login-media" aria-label={label} disabled={vm.busy} onClick={() => file.current?.click()}>
      {url && <RemoteImage src={url} alt="" />}
      <span>{picture ? <CameraIcon size={22} /> : <><ImageIcon />{label}</>}</span>
    </Button>
    <FileInput ref={file} accept="image/*" onChange={e => void vm.upload(kind, e.currentTarget)} />
  </div>;
}
