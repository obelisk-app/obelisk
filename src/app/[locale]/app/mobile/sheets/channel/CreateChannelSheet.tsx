'use client';

import { useId } from 'react';
import { ChannelKindPicker } from '@/components/chat/channel/ChannelKindPicker';
import type { CreateChannelValues } from '@/services/chat/channel/create-channel-form';
import { useTranslations } from 'next-intl';
import { useCreateChannelSheet } from '@/hooks/shell/mobile/sheets/channel/useCreateChannelSheet';
import Sheet from '@/components/ui/overlays/Sheet';
import Form from '@/components/ui/forms/Form';
import SheetActions from '@/components/ui/overlays/SheetActions';
import FormError from '@/components/ui/forms/FormError';
import Input from '@/components/ui/forms/Input';
import SheetHeader from '@/components/ui/overlays/SheetHeader';
import Label from '@/components/ui/forms/Label';

/**
 * Phone skin of the new-channel form, as a bottom sheet over the channel
 * list. The form itself is `createChannelForm`, shared with the desktop
 * sidebar's `CreateGroupSection`.
 */
export function CreateChannelSheet({
  relayLabel,
  close,
  onCreated,
}: {
  relayLabel: string;
  close: () => void;
  onCreated: (groupId: string, kind: CreateChannelValues['kind']) => void;
}) {
  const t = useTranslations();
  const nameId = useId();
  const form = useCreateChannelSheet(onCreated, close);

  return (
    <Sheet onClose={close} screen="create-channel" label={t('mobile.space.newChannel')} maxHeight="88%">
      <SheetHeader title={t('mobile.space.newChannel')} onClose={close} />
      <Form form={form} layout="sheet" className="server-sheet-body">
        <Label htmlFor={nameId}>
          {t('shell.channel.create.nameOn', { relay: relayLabel })}
        </Label>
        <div className="setup-input-wrap">
          <Input
            variant="mobile"
            id={nameId}
            {...form.field('name')}
            placeholder={t('shell.channel.create.examplePlaceholder')}
            spellCheck={false}
            data-testid="mobile-create-channel-input"
          />
        </div>
        <ChannelKindPicker form={form} />
        <FormError variant="sheet">{form.error}</FormError>
      </Form>
      <SheetActions primary={{
        form: form.id, label: t('shell.channel.create.submit'), busyLabel: t('shell.channel.create.creating'),
        busy: form.submitting, disabled: !form.canSubmit, testId: 'mobile-create-channel-submit',
      }} />
    </Sheet>
  );
}
