import { useEffect, useState } from 'react';

/** Keep initials on a failed load. A new URL or returning connection can retry. */
export function useAvatarImage(picture: string | null | undefined) {
  const [failed, setFailed] = useState<string>();
  const retry = !!picture && failed === picture;
  useEffect(() => {
    if (!retry) return;
    const reset = () => setFailed(undefined);
    window.addEventListener('online', reset);
    return () => window.removeEventListener('online', reset);
  }, [retry]);
  return { src: retry ? null : picture, onError: () => setFailed(picture ?? undefined) };
}
