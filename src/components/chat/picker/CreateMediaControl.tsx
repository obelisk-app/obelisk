'use client';

import Button from '@/components/ui/buttons/Button';
import { useRef } from 'react';
import { PlusIcon } from '@/assets/icons';
import type { JsMediaKind } from '@/services/nostr-bridge';
import { useTranslations } from 'next-intl';
import FileInput from '@/components/ui/forms/FileInput';
import { useCreateMediaControl } from '@/hooks/chat/picker/useCreateMediaControl';

/** Upload a file of the current type from the search toolbar. */
export function CreateMediaControl({
  kind,
  disabled,
  uploading,
  onFile,
}: {
  kind: JsMediaKind;
  disabled?: boolean;
  uploading: boolean;
  onFile: (file: File | undefined, kind: JsMediaKind) => void;
}) {
  const t = useTranslations();
  const fileRef = useRef<HTMLInputElement>(null);
  const { onChange } = useCreateMediaControl(kind, onFile);
  return <>
    <FileInput
      ref={fileRef}
      accept="image/png,image/jpeg,image/webp,image/gif"
      aria-label={t('media.upload')}
      onChange={onChange}
    />
    <Button
      variant="outline"
      size="sm"
      type="button"
      disabled={uploading || disabled}
      onClick={() => fileRef.current?.click()}
      className="picker-create min-h-11 shrink-0"
      aria-label={t(`chat.mediaPicker.createKind.${kind}`)}
    >
      <PlusIcon size={18} /><span>{t(uploading ? 'chat.mediaPicker.creating' : 'chat.mediaPicker.create')}</span>
    </Button>
  </>;
}
