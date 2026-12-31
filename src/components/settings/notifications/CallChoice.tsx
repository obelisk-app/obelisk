'use client';

import Chip from '@/components/ui/data/Chip';
import { useSegmentedControl } from '@/hooks/common/useSegmentedControl';

/** A row of radio chips for one call setting. */
export default function CallChoice<T extends string>({
  name, label, value, options, onChange, mobile,
}: {
  name: string; label: string; value: T; options: ReadonlyArray<{ value: T; label: string }>; onChange: (v: T) => void; mobile: boolean;
}) {
  const { onKeyDown, tabRef } = useSegmentedControl(options, value, onChange);
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((o, index) => (
        <Chip
          key={o.value}
          ref={tabRef(index)}
          tabIndex={value === o.value ? 0 : -1}
          behavior="radio"
          size="touch"
          state={value === o.value ? 'selected' : 'idle'}
          onClick={() => onChange(o.value)}
          className={mobile ? 'settings-choice flex-auto font-semibold' : 'settings-choice font-semibold'}
          data-testid={`${name}-${o.value}`}
        >
          {o.label}
        </Chip>
      ))}
    </div>
  );
}
