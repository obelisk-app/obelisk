import { useEffect, useState } from 'react';

/** Let a cached panel replace its placeholder as soon as its import settles.
 * Each call site imports one fixed module. Closing cancels the pending mount. */
export function useOnDemandView<T>(importModule: () => Promise<T>, open = true) {
  const [load] = useState(() => importModule);
  const [result, setResult] = useState<{ view: T } | { error: unknown } | null>(null);
  useEffect(() => {
    if (!open || result) return;
    let current = true;
    void load().then(
      view => { if (current) setResult({ view }); },
      error => { if (current) setResult({ error }); },
    );
    return () => { current = false; };
  }, [open, load, result]);
  if (open && result && 'error' in result) throw result.error;
  return result && 'view' in result ? result.view : null;
}
