'use client';

import { useState } from 'react';

/**
 * Rasterize a DOM node to PNG and trigger a download. `pixelWidth` lets us
 * upscale to the banner's intended export size regardless of how wide the
 * preview is rendered on screen.
 */
export function usePngDownload(
  targetRef: React.RefObject<HTMLElement | null>,
  filename: string,
  pixelWidth?: number,
) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    const node = targetRef.current;
    if (!node) return;
    setBusy(true);
    try {
      const { toPng } = await import('html-to-image');
      await document.fonts?.ready;
      const rect = node.getBoundingClientRect();
      const artwork = node.firstElementChild;
      const vector = artwork instanceof SVGSVGElement && artwork.viewBox.baseVal.width > 0 ? artwork : null;
      const pixelRatio = pixelWidth
        ? Math.max(1, pixelWidth / rect.width)
        : 2;
      // html-to-image handles SVG roots in cloneNode, although its TS
      // declaration accepts only HTMLElement. Give it the artboard itself.
      const dataUrl = await toPng((vector ?? node) as HTMLElement, {
        ...(vector ? { width: vector.viewBox.baseVal.width, height: vector.viewBox.baseVal.height, pixelRatio: 1 } : { pixelRatio }),
        cacheBust: true,
        backgroundColor: '#0a0a0a',
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setBusy(false);
    }
  };
  return { busy, download };
}
