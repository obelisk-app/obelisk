/** Newest first. Published identifiers are immutable. See docs/operations/release-notes.md. */
export const WEB_RELEASES = [
  { version: 'next', status: 'planned', title: 'channels', changes: ['names', 'badges', 'speed', 'searchJump'] },
  { version: 'b670e94b', status: 'available', title: 'guest', changes: ['login', 'confirm'] },
  { version: '6cf9d10b', status: 'available', title: 'guides', changes: ['art'] },
] as const;
