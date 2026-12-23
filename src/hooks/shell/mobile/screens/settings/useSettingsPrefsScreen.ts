import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useHistoryDismiss } from '@/hooks/common/useHistoryDismiss';
import { useTranslations } from 'next-intl';
import { setDmOptInEnabled } from '@/services/chat/dm/opt-in';
import { useDmOptInEnabled } from '@/hooks/chat/dm/unlock/useDmOptInEnabled';
import { disconnect, replayHints } from '@/services/shell/mobile/settings-actions';
import { useCanInvite } from '@/hooks/settings/invite/useCanInvite';
import { acknowledgeSettingsSection, onOpenSettings, requestedSettingsSection, type SettingsSection } from '@/services/settings/open-settings';

/** The preferences sub-screens that replace the list while open. */
export type SettingsPrefsView = 'main' | 'releases' | 'appearance' | 'data' | 'invites' | 'notifications' | 'relays' | 'calls' | 'wallet' | 'privacy' | 'developer';

function requestedView(section: SettingsSection | null): SettingsPrefsView {
  switch (section) {
    case 'releases': case 'appearance': case 'data': case 'invites': case 'notifications': case 'relays': case 'wallet': case 'privacy': return section;
    default: return 'main';
  }
}

/**
 * The phone preferences screen: which sub-screen is open (appearance, data
 * on this device, invite people when one of the person's relays allows it
 * or they made links there), the media library, the DM opt-in toggle, replaying the
 * hints, and the disconnect confirmation.
 */
export function useSettingsPrefsScreen() {
  const t = useTranslations();
  const dmOptInEnabled = useDmOptInEnabled();
  const canInvite = useCanInvite();
  const [view, setView] = useState<SettingsPrefsView>(() => requestedView(requestedSettingsSection()));
  const [phoneHistory] = useState(() => typeof window !== 'undefined' && !!window.history.state?.phoneHistory);
  const closeView = useHistoryDismiss(phoneHistory && view !== 'main', () => setView('main'));
  const listRef = useRef<HTMLDivElement>(null);
  const scroll = useRef(0);
  useLayoutEffect(() => {
    if (view === 'main' && listRef.current) listRef.current.scrollTop = scroll.current;
  }, [view]);
  useEffect(() => {
    if (view !== 'main' && view !== 'calls' && view !== 'developer') acknowledgeSettingsSection(view);
  }, [view]);
  useEffect(() => onOpenSettings(({ section }) => {
    setView(requestedView(section));
    acknowledgeSettingsSection(section);
  }), []);
  const [mediaLibraryOpen, setMediaLibraryOpen] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  return {
    view,
    openView: (next: SettingsPrefsView) => {
      scroll.current = listRef.current?.scrollTop ?? 0;
      setView(next);
    },
    closeView,
    listRef,
    canInvite,
    dmOptInEnabled,
    toggleDms: () => setDmOptInEnabled(!dmOptInEnabled),
    replayHints: () => replayHints(t('shell.hints.replayed')),
    mediaLibraryOpen,
    openMediaLibrary: () => setMediaLibraryOpen(true),
    closeMediaLibrary: () => setMediaLibraryOpen(false),
    confirmingLogout,
    askLogout: () => setConfirmingLogout(true),
    cancelLogout: () => setConfirmingLogout(false),
    confirmLogout: () => {
      setConfirmingLogout(false);
      disconnect();
    },
  };
}
