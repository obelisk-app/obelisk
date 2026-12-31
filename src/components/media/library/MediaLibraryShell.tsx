'use client';

import type { ReactNode } from 'react';
import Modal from '@/components/ui/overlays/Modal';

/** The library inside a modal, or bare when a settings screen embeds it. */
export default function MediaLibraryShell({ embedded, fromSettings, onClose, closeOnEscape, children }: {
  embedded: boolean;
  fromSettings?: boolean;
  onClose: () => void;
  closeOnEscape: boolean;
  children: ReactNode;
}) {
  if (embedded) {
    return <div data-testid="media-library-embedded" className="settings-tools settings-library flex h-full min-h-0 w-full overflow-hidden bg-lc-black">{children}</div>;
  }
  return (
    <Modal
      onClose={onClose}
      closeOnEscape={closeOnEscape}
      testId="media-library-modal"
      layerClassName="z-[110]"
      surface="card"
      panelClassName={`mx-2 flex h-[calc(100dvh_-_1rem)] max-h-[calc(100%_-_1rem)] w-full max-w-4xl overflow-hidden sm:mx-3 sm:h-[min(740px,94dvh)] sm:max-h-none ${fromSettings ? 'settings-tools settings-library' : 'bg-lc-dark'}`}
    >
      {children}
    </Modal>
  );
}
