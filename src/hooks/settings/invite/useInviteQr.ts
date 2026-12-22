'use client';

import { useEffect, useRef, useState } from 'react';

/** Render only on demand, locally. A remote QR service would learn the bearer code. */
export function useInviteQr(link: string) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const visible = shown === link;
  useEffect(() => {
    const element = canvas.current;
    if (!visible || !element) return;
    let active = true;
    void import('qrcode').then(qr => {
      if (active) return qr.toCanvas(element, link, { width: 320, margin: 4, errorCorrectionLevel: 'M' });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [link, visible]);
  return { canvas, visible, error, toggle: () => { setError(false); setShown(visible ? null : link); } };
}
