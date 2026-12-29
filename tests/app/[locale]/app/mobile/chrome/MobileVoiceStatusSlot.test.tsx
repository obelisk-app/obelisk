vi.mock('@/hooks/session/useSession', async () => {
  const { sessionMock } = await import('@tests/support/mocks/session');
  return sessionMock();
});
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// VoiceStatusBar reads from the bridge and the voice store. We mock the
// bridge wholesale and stub the store import so the slot can mount in
// isolation without booting nostr-tools / SimplePool.
vi.mock('@/services/nostr-bridge', async () => {
  const { bridgeMock } = await import('@tests/support/mocks/nostr-bridge');
  return bridgeMock({
    useGroups: () => [],
  });
});

vi.mock('@/services/voice/active-client', () => ({
  getActiveVoiceClient: () => null,
  setActiveVoiceClient: () => {},
}));

vi.mock('@/services/voice/jump-to-voice', () => ({
  requestVoiceJump: () => {},
}));

import { useVoiceStore } from '@/store/voice';
import { shouldHideMobileBottomNav } from '@/utils/shell/mobile/bottom-nav';
import { MobileVoiceStatusSlot } from '@/app/[locale]/app/mobile/chrome/MobileVoiceStatusSlot';
import { LocaleProvider } from '@tests/support/intl';

/** The component reads its copy from the dictionary, so it needs a provider. */
const renderLocalized = (ui: React.ReactElement) => render(
  <LocaleProvider initialLocale="en">{ui}</LocaleProvider>,
);


describe('MobileVoiceStatusSlot', () => {
  it('stays mounted across screens during a call so the bar can show via CSS', () => {
    useVoiceStore.setState({ currentVoiceChannelId: 'group-1' });
    const { rerender } = renderLocalized(<MobileVoiceStatusSlot screen="voice-room" kbInset={0} />);
    const slot = screen.getByTestId('mobile-voice-status-slot');
    expect(slot.classList.contains('is-hidden')).toBe(true);
    expect(screen.getByTestId('voice-status-bar')).toBeTruthy();

    rerender(<LocaleProvider initialLocale="en">{<><MobileVoiceStatusSlot screen="server" kbInset={0} /></>}</LocaleProvider>);
    expect(slot.classList.contains('is-hidden')).toBe(false);
    expect(screen.getByTestId('voice-status-bar')).toBeTruthy();

    useVoiceStore.getState().leaveVoice();
  });

  it('hides the slot while the on-screen keyboard is open', () => {
    useVoiceStore.setState({ currentVoiceChannelId: 'group-1' });
    renderLocalized(<MobileVoiceStatusSlot screen="channel" kbInset={320} />);
    const slot = screen.getByTestId('mobile-voice-status-slot');
    expect(slot.classList.contains('is-hidden')).toBe(true);
    useVoiceStore.getState().leaveVoice();
  });

  it('renders an empty slot when there is no active call', () => {
    useVoiceStore.getState().leaveVoice();
    renderLocalized(<MobileVoiceStatusSlot screen="server" kbInset={0} />);
    const slot = screen.getByTestId('mobile-voice-status-slot');
    expect(slot.classList.contains('is-hidden')).toBe(false);
    expect(slot.children.length).toBe(0);
  });
});

describe('shouldHideMobileBottomNav', () => {
  it('hides on full-screen/transient mobile routes and while the keyboard is open', () => {
    expect(shouldHideMobileBottomNav('search', 0)).toBe(false);
    expect(shouldHideMobileBottomNav('search', 280)).toBe(true);
    expect(shouldHideMobileBottomNav('channel', 280)).toBe(true);
  });

  it('keeps top-level tabs visible when there is no keyboard inset', () => {
    expect(shouldHideMobileBottomNav('server', 0)).toBe(false);
    expect(shouldHideMobileBottomNav('dms-list', 0)).toBe(false);
    expect(shouldHideMobileBottomNav('inbox', 0)).toBe(false);
    expect(shouldHideMobileBottomNav('voice-room', 0)).toBe(false);
  });
});
