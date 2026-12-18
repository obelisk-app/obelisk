'use client';

import Button from '@/components/ui/buttons/Button';

/**
 * One menu row. Defined at module scope on purpose: declared inside the
 * sheet, it was a new component type on every render, so React unmounted
 * and remounted every row (fresh DOM nodes, focus lost) each time the sheet
 * re-rendered, which it does on every busy-hint and toast change.
 */
export function RelayMenuRow({
  icon,
  rowLabel,
  hint,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  rowLabel: string;
  hint?: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <Button
      variant="mobileRow"
      onClick={onClick}
      className={danger ? 'server-leave' : undefined}
    >
      <span className="server-option-icon">{icon}</span>
      <span className="min-w-0 flex-1">
        {rowLabel}
        {hint && <span className="mt-0.5 block text-xs font-normal text-lc-muted">{hint}</span>}
      </span>
    </Button>
  );
}
