'use client';

import Row from '@/components/ui/layout/Row';
import { useTranslations } from 'next-intl';
import { CALL_RELAY_MAX } from '@/services/preferences/preferences';
import { CloseIcon } from '@/assets/icons';
import Input from '@/components/ui/forms/Input';
import Button from '@/components/ui/buttons/Button';
import { isBadRelayDraft } from '@/utils/settings/call-relays';
import { useCallRelayEditor, type CallRelayStatus } from '@/hooks/settings/notifications/useCallRelayEditor';

/** The call relay rows, with add, reset and save. */
export default function CallRelayEditor({
  saved, onStatus,
}: {
  saved: readonly string[]; onStatus: (s: CallRelayStatus) => void;
}) {
  const t = useTranslations();
  const vm = useCallRelayEditor(saved, onStatus);
  return (
    <>
      {vm.draft.map((relay, i) => (
        <Row key={i} gap="2" align="center">
          <Input
            value={relay}
            onChange={(e) => vm.change(i, e.target.value)}
            aria-label={`${t('settings.calls.relay')} ${i + 1}`}
            invalid={isBadRelayDraft(relay)}
            fontSize="xs"
            className="min-w-0 flex-1 font-mono"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="wss://relay.example"
            data-testid="call-relay-input"
          />
          <Button
            variant="ghost"
            tone="danger"
            size="icon-md"
            className="settings-remove"
            onClick={() => vm.remove(i)}
            disabled={vm.draft.length <= 1}
            aria-label={`${t('settings.calls.removeRelay')} ${relay || i + 1}`}
          >
            <CloseIcon size={14} />
          </Button>
        </Row>
      ))}
      <div className="settings-actions pt-2">
        <Button variant="outline" onClick={vm.add} disabled={vm.draft.length >= CALL_RELAY_MAX}>
          {t('settings.calls.addRelay')}
        </Button>
        <Button variant="outline" onClick={vm.reset}>
          {t('settings.calls.reset')}
        </Button>
        <Button className="ml-auto" onClick={vm.save} data-testid="call-relay-save">
          {t('common.save')}
        </Button>
      </div>
    </>
  );
}
