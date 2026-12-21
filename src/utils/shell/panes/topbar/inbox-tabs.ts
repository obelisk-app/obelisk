/**
 * The bell popover's streams. Personal history has no unread state.
 */

export type NotifTab = 'mentions' | 'dms' | 'social' | 'mine';

export interface InboxTab {
  readonly key: NotifTab;
  readonly count: number;
  readonly testId: string;
}

/** Mentions first, then DMs, in the order the segmented control shows them. */
export function inboxTabs(unreadMentions: number, unreadDms: number, social: number): InboxTab[] {
  return [
    { key: 'mentions', count: unreadMentions, testId: 'notif-tab-mentions' },
    { key: 'dms', count: unreadDms, testId: 'notif-tab-dms' },
    { key: 'social', count: social, testId: 'notif-tab-social' },
    { key: 'mine', count: 0, testId: 'notif-tab-mine' },
  ];
}
