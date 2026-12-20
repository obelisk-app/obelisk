'use client';

import { useState, type DragEvent } from 'react';
import { useTranslations } from 'next-intl';
import { nostrActions, useConfiguredRelays, useCurrentRelayUrl } from '@/services/nostr-bridge';
import { confirmAndRemoveRelay } from '@/services/relay/remove-relay';
import type { RailMode } from '@/utils/shell/desktop/desktop-layout';

/** The desktop rail: the configured relays, which one is lit, removing one, and the add-relay dialog. */
export function useServerRail(mode: RailMode) {
  const t = useTranslations();
  const relays = useConfiguredRelays();
  const currentRelay = useCurrentRelayUrl();
  const [adding, setAdding] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  function finishDrag() {
    setDragging(null);
    setOver(null);
  }
  function move(url: string, target: string) {
    if (url !== target && relays.includes(url) && relays.includes(target)) void nostrActions.moveRelay(url, target);
  }
  return {
    relays,
    tileOrder: (url: string, index: number) => ({
      up: index > 0 ? () => move(url, relays[index - 1]) : undefined,
      down: index < relays.length - 1 ? () => move(url, relays[index + 1]) : undefined,
      marker: over === url && dragging && dragging !== url ? (relays.indexOf(dragging) < index ? 'below' : 'above') : null,
      handlers: {
        draggable: relays.length > 1,
        onDragStart: (event: DragEvent) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('application/x-obelisk-rail', String(index));
          setDragging(url);
        },
        onDragOver: (event: DragEvent) => {
          if (!dragging) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setOver(url);
        },
        onDragLeave: () => setOver(null),
        onDrop: (event: DragEvent) => {
          if (!dragging) return;
          event.preventDefault();
          move(dragging, url);
          finishDrag();
        },
        onDragEnd: finishDrag,
      },
    }),
    /** A relay tile is lit only while the rail is on relays and it is the open one. */
    isActive: (url: string) => mode.kind === 'relay' && currentRelay === url,
    /** Asks first; the last relay cannot be removed. */
    remove: (url: string) => void confirmAndRemoveRelay(url, relays.length, t),
    adding,
    openAdd: () => setAdding(true),
    closeAdd: () => setAdding(false),
  };
}
