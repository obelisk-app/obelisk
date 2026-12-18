'use client';

import Text from '@/components/ui/layout/Text';
import Modal from '@/components/ui/overlays/Modal';
import ModalHeader from '@/components/ui/overlays/ModalHeader';
import ModalFooter from '@/components/ui/overlays/ModalFooter';
import { useTranslations } from 'next-intl';
import { useCreateGroupSection } from '@/hooks/shell/panes/sidebar/useCreateGroupSection';
import Form from '@/components/ui/forms/Form';
import FormError from '@/components/ui/forms/FormError';
import Input from '@/components/ui/forms/Input';
import Button from '@/components/ui/buttons/Button';
import { HashIcon, PlusIcon } from '@/assets/icons';
import { ChannelKindPicker } from '@/components/chat/channel/ChannelKindPicker';

/**
 * Desktop skin of the new-channel form: a `+` in the channels header that
 * opens the creation dialog. The form itself is `createChannelForm`, shared
 * with the phone's `CreateChannelSheet`.
 */
export function CreateGroupSection({ count, onCreated }: { count: number | null; onCreated: (groupId: string) => void }) {
  const t = useTranslations();
  const { open, form, toggle } = useCreateGroupSection(onCreated);
  const toggleLabel = t('shell.channel.create.submit');

  return (
    <div className="mt-2 shrink-0">
      <Text as="div" variant="label" size="10" tone="muted" weight="bold" className="flex items-center justify-between px-3 py-1">
        <span className="truncate">{count === null ? t('shell.search.channels') : t('shell.channel.create.header', { count: String(count) })}</span>
        {/* Icons rather than the `×` / `+` glyphs, which rendered in the OS font. */}
        <Button variant="ghost" size="icon" onClick={toggle} className="-my-0.5 shrink-0" title={toggleLabel} aria-label={toggleLabel}>
          <PlusIcon size={18} />
        </Button>
      </Text>
      {open && (
        <Modal onClose={toggle} aria-label={toggleLabel} surface="card"
          panelClassName="mx-4 flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-lc-border bg-lc-dark shadow-2xl">
          <ModalHeader title={toggleLabel} icon={<HashIcon size={22} />} onClose={toggle} closeClassName="rounded-full bg-white/5" />
          <Form form={form} className="space-y-5 overflow-y-auto p-5">
            <Input
              label={t('shell.desktop.channel.namePlaceholder')}
              autoFocus
              {...form.field('name')}
              placeholder={t('shell.channel.create.examplePlaceholder')}
              className="min-h-11"
              data-testid="create-channel-input"
            />
            <ChannelKindPicker form={form} />
            <FormError>{form.error}</FormError>
          </Form>
          <ModalFooter cancel={{ onClick: toggle }} actions={[{
            form: form.id, label: form.submitting ? t('shell.channel.create.creating') : toggleLabel,
            disabled: !form.canSubmit, testId: 'create-channel-submit',
          }]} />
        </Modal>
      )}
    </div>
  );
}
