import type { ReactNode } from 'react';

/** In the two-column grid, leave room for the fixed navbar and let a tall list scroll to its last relay. */
export default function ViewerSidebar({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <aside
      data-testid={testId}
      className="min-w-0 px-4 [overflow-wrap:anywhere] sm:px-0 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:[scrollbar-width:thin]"
    >
      {children}
    </aside>
  );
}
