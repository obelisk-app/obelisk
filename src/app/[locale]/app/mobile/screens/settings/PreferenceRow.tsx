import type { ReactNode } from 'react';
import { ChevronRightIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';

/** Navigation, immediate actions and switches share one full-width touch target. */
export function PreferenceRow({ icon, label, description, onClick, testId, checked, action }: {
  icon: ReactNode;
  label: string;
  description?: string;
  onClick: () => void;
  testId: string;
  checked?: boolean;
  action?: boolean;
}) {
  return (
    <Button variant="mobileRow" onClick={onClick} data-testid={testId}
      role={checked === undefined ? undefined : 'switch'} aria-checked={checked}>
      {icon}
      <span className="min-w-0 flex-1">
        <span>{label}</span>
        {description && <span className="settings-row-meta mt-0.5 block">{description}</span>}
      </span>
      {checked !== undefined ? <span aria-hidden="true" className={`toggle ${checked ? 'on' : ''}`} />
        : !action && <ChevronRightIcon size={17} className="shrink-0 text-lc-white/55" />}
    </Button>
  );
}
