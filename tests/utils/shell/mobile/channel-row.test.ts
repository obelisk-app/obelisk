import { describe, expect, it } from 'vitest';
import { channelRowClass, isVoiceKind, rowCount } from '@/utils/shell/mobile/channel-row';
import { groupBadges } from '@/utils/shell/panes/sidebar/group-node';

const NL = String.fromCharCode(10);

describe('channelRowClass', () => {
  it('lists the row states newline-joined, in a fixed order', () => {
    expect(channelRowClass({ unread: 0 })).toBe('ch-row');
    expect(channelRowClass({ active: true, unread: 2, indent: true, split: true })).toBe(['ch-row', 'active', 'unread', 'ch-thread', 'ch-row-split'].join(NL));
  });
});

describe('rowCount', () => {
  it('caps at 99+', () => {
    expect(rowCount(99)).toBe(99);
    expect(rowCount(100)).toBe('99+');
  });
});

describe('rowAttention', () => {
  it('silences an unfollowed channel traffic but not its mentions', () => {
    expect(groupBadges({ unread: 5, mentionsOrReplies: 2, muted: false, unfollowed: true })).toEqual({ unread: 0, mentionsOrReplies: 2 });
  });

  it('keeps quiet channels quiet', () => {
    expect(groupBadges({ unread: 5, mentionsOrReplies: 3, muted: true })).toEqual({ unread: 0, mentionsOrReplies: 0 });
  });
});

describe('isVoiceKind', () => {
  it('is true for both voice kinds only', () => {
    expect(isVoiceKind('voice')).toBe(true);
    expect(isVoiceKind('voice-sfu')).toBe(true);
    expect(isVoiceKind('forum')).toBe(false);
  });
});
