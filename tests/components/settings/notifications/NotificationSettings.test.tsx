import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const previewRingtone = vi.fn();
vi.mock('@/services/notifications/sound', () => ({
  previewRingtone: (...a: unknown[]) => previewRingtone(...a),
  RINGTONES: ['crystal', 'marimba', 'aurora', 'bubble'],
}));

import NotificationSettings from '@/components/settings/notifications/NotificationSettings';
import { LocaleProvider } from '@tests/support/intl';

const renderLocalized = (ui: React.ReactElement) => render(<LocaleProvider initialLocale="en">{ui}</LocaleProvider>);
import { getPreferences, setPreference } from '@/services/preferences/preferences';
import { renderWithBridge } from '@tests/support/render-with-bridge';
import { fakeBridge } from '@tests/support/fake-bridge';
import { useGroupSync } from '@/store/read-state/group-sync';
import { useReadStateStore } from '@/store/read-state';

describe('encrypted channel reads', () => {
  const relay = 'wss://community.test';
  const owner = 'd'.repeat(64);
  const run = vi.fn();
  beforeEach(() => {
    useGroupSync.setState({ owner, relay, run, status: 'local' });
    run.mockClear();
  });
  afterEach(() => {
    useGroupSync.setState(useGroupSync.getInitialState());
    useReadStateStore.getState().reset();
  });
  it.each([false, true])('defaults on and lets this account opt out per server (mobile=%s)', mobile => {
    renderWithBridge(<NotificationSettings mobile={mobile} />, fakeBridge({ myPubkey: owner, currentRelayUrl: relay }));
    const toggle = screen.getByTestId('notif-toggle-groupReads');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(useReadStateStore.getState().groupSync).toBeUndefined();
    expect(screen.getByTestId('sync-reads')).toBeEnabled();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(useReadStateStore.getState().groupSync).toEqual({ [relay]: 0 });
    expect(screen.queryByTestId('sync-reads')).toBeNull();
    fireEvent.click(toggle);
    expect(useReadStateStore.getState().groupSync).toEqual({ [relay]: 1 });
    fireEvent.click(screen.getByTestId('sync-reads'));
    expect(run).toHaveBeenCalledOnce();
    fireEvent.click(toggle);
    expect(useReadStateStore.getState().groupSync).toEqual({ [relay]: 0 });
  });
  it.each(['nip07', 'bunker'] as const)('allows opt-out and retry of a paused %s signer', myLoginMethod => {
    useGroupSync.setState({ status: 'paused' });
    renderWithBridge(<NotificationSettings />, fakeBridge({ myPubkey: owner, myLoginMethod, currentRelayUrl: relay }));
    const toggle = screen.getByTestId('notif-toggle-groupReads');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/signer could not complete/)).toBeVisible();
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('sync-reads'));
    expect(run).toHaveBeenCalledOnce();
    fireEvent.click(toggle);
    expect(screen.queryByTestId('sync-reads')).toBeNull();
  });
});

describe('NotificationSettings', () => {
  beforeEach(() => {
    setPreference('notificationSounds', true);
    setPreference('browserNotifications', true);
    setPreference('backgroundRelayWatch', true);
    previewRingtone.mockReset();
    setPreference('notificationRingtone', 'crystal');
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([false, true])('renders the three toggles (mobile=%s)', (mobile) => {
    renderLocalized(<NotificationSettings mobile={mobile} />);
    expect(screen.getByTestId('notif-toggle-notificationSounds').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('notif-toggle-browserNotifications').getAttribute('aria-checked')).toBe('false');
    expect(screen.getByTestId('notif-toggle-backgroundRelayWatch').getAttribute('aria-checked')).toBe('true');
  });

  it('toggles sounds and the background watch', () => {
    renderLocalized(<NotificationSettings />);
    fireEvent.click(screen.getByTestId('notif-toggle-notificationSounds'));
    fireEvent.click(screen.getByTestId('notif-toggle-backgroundRelayWatch'));
    expect(getPreferences().notificationSounds).toBe(false);
    expect(getPreferences().backgroundRelayWatch).toBe(false);
  });

  it('plays a test chime in the chosen ringtone', () => {
    renderLocalized(<NotificationSettings />);
    fireEvent.click(screen.getByTestId('notif-test-sound'));
    expect(previewRingtone).toHaveBeenCalledWith('crystal', 'dm');
  });

  it('moves a single tab stop with the selection and previews the new ringtone', () => {
    renderLocalized(<NotificationSettings />);
    const crystal = screen.getByTestId('ringtone-crystal');
    const bubble = screen.getByTestId('ringtone-bubble');
    expect(crystal.tabIndex).toBe(0);
    fireEvent.keyDown(crystal, { key: 'ArrowLeft' });
    expect(bubble).toHaveFocus();
    expect(bubble.tabIndex).toBe(0);
    expect(crystal.tabIndex).toBe(-1);
    expect(previewRingtone).toHaveBeenCalledWith('bubble', 'mention');
    fireEvent.keyDown(bubble, { key: 'Home' });
    expect(crystal).toHaveFocus();
    expect(getPreferences().notificationRingtone).toBe('crystal');
  });

  it.each([false, true])('picking a ringtone saves and previews it (mobile=%s)', (mobile) => {
    renderLocalized(<NotificationSettings mobile={mobile} />);
    expect(screen.getByTestId('ringtone-crystal').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByTestId('ringtone-aurora'));
    expect(getPreferences().notificationRingtone).toBe('aurora');
    expect(previewRingtone).toHaveBeenCalledWith('aurora', 'mention');
    expect(screen.getByTestId('ringtone-aurora').getAttribute('aria-checked')).toBe('true');
  });

  it('hides the ringtone picker when sounds are off', () => {
    setPreference('notificationSounds', false);
    renderLocalized(<NotificationSettings />);
    expect(screen.queryByTestId('ringtone-picker')).toBeNull();
  });

  it('shows browser notifications off until the browser grants permission, and asks on click', async () => {
    const requestPermission = vi.fn(async () => {
      (N as unknown as { permission: string }).permission = 'granted';
      return 'granted';
    });
    const N = Object.assign(vi.fn(), { permission: 'default', requestPermission });
    vi.stubGlobal('Notification', N);
    renderLocalized(<NotificationSettings />);
    // The preference defaults on, but it isn't really on until the browser says so.
    expect(screen.getByTestId('notif-toggle-browserNotifications').getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByTestId('notif-toggle-browserNotifications'));
    await waitFor(() => expect(
      screen.getByTestId('notif-toggle-browserNotifications').getAttribute('aria-checked'),
    ).toBe('true'));
    expect(requestPermission).toHaveBeenCalled();
    expect(getPreferences().browserNotifications).toBe(true);
  });

  it('turning it off in Preferences silences them without asking the browser', async () => {
    const requestPermission = vi.fn();
    vi.stubGlobal('Notification', Object.assign(vi.fn(), { permission: 'granted', requestPermission }));
    renderLocalized(<NotificationSettings />);
    const toggle = screen.getByTestId('notif-toggle-browserNotifications');
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(toggle);
    expect(getPreferences().browserNotifications).toBe(false);
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'));
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('is disabled with an explanation when the browser blocked notifications', async () => {
    vi.stubGlobal('Notification', Object.assign(vi.fn(), { permission: 'denied', requestPermission: vi.fn() }));
    renderLocalized(<NotificationSettings />);
    await waitFor(() => expect(
      (screen.getByTestId('notif-toggle-browserNotifications') as HTMLButtonElement).disabled,
    ).toBe(true));
    expect(screen.getByText(/Blocked in your browser/)).toBeTruthy();
  });

  it('leaves browser notifications off when the popup is refused', async () => {
    const N = Object.assign(vi.fn(), { permission: 'default', requestPermission: vi.fn(async () => 'denied') });
    vi.stubGlobal('Notification', N);
    renderLocalized(<NotificationSettings />);
    fireEvent.click(screen.getByTestId('notif-toggle-browserNotifications'));
    await waitFor(() => expect(N.requestPermission).toHaveBeenCalled());
    await waitFor(() => expect(getPreferences().browserNotifications).toBe(false));
  });

  it('each switch is the Toggle primitive, named and described by its row', () => {
    renderLocalized(<NotificationSettings />);
    const sounds = screen.getByTestId('notif-toggle-notificationSounds');
    expect(sounds).toHaveAttribute('role', 'switch');
    expect(sounds).toHaveClass('focus-visible:ring-2');
    expect(sounds.getAttribute('aria-describedby')).toBeTruthy();
    expect(sounds).toHaveAccessibleDescription(/./);
  });

  it('follows a permission granted elsewhere when the window regains focus', async () => {
    const N = Object.assign(vi.fn(), { permission: 'default', requestPermission: vi.fn() });
    vi.stubGlobal('Notification', N);
    renderLocalized(<NotificationSettings />);
    const toggle = screen.getByTestId('notif-toggle-browserNotifications');
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    (N as unknown as { permission: string }).permission = 'granted';
    fireEvent.focus(window);
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
  });

  it('says notifications are unsupported where the browser has none', () => {
    vi.stubGlobal('Notification', undefined);
    renderLocalized(<NotificationSettings mobile />);
    expect((screen.getByTestId('notif-toggle-browserNotifications').closest('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('picking a ringtone saves it and plays it', () => {
    renderLocalized(<NotificationSettings mobile />);
    fireEvent.click(screen.getByTestId('ringtone-marimba'));
    expect(getPreferences().notificationRingtone).toBe('marimba');
    expect(previewRingtone).toHaveBeenCalledWith('marimba', 'mention');
    expect(screen.getByTestId('ringtone-marimba')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('ringtone-crystal')).toHaveAttribute('aria-checked', 'false');
  });
});
