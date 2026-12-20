import { describe, expect, it } from 'vitest';
import { parseUrl, reconcileChannelScreen } from '@/utils/shell/mobile/url-state';

describe('mobile channel conversion', () => {
  const { nav } = parseUrl('?c=5b789f9ad6f8148b&relay=lacrypta-relay.obelisk.ar&s=channel');
  it('repairs text to voice to text without changing the selected group', () => {
    expect(reconcileChannelScreen(nav, undefined)).toBe(nav);
    const voice = reconcileChannelScreen(nav, 'voice');
    expect(voice.screen).toBe('voice-room');
    expect(reconcileChannelScreen(voice, 'text')).toMatchObject({ screen: 'channel', groupId: nav.groupId });
  });
  it('preserves intentional voice chat and unrelated navigation', () => {
    const chat = { ...nav, parentScreen: 'voice-room' as const };
    expect(reconcileChannelScreen(chat, 'voice-sfu')).toBe(chat);
    const profile = { ...nav, screen: 'profile-view' as const };
    expect(reconcileChannelScreen(profile, 'voice')).toBe(profile);
  });
});
