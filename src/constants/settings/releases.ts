import type { Messages } from 'next-intl';

type ReleaseKey = Exclude<keyof Messages['settings']['releases'], 'version' | 'available' | 'planned' | 'next'>;
type WebRelease = {
  readonly title: ReleaseKey;
  readonly changes: readonly ReleaseKey[];
} & ({ readonly version: 'next'; readonly status: 'planned' } | { readonly version: string; readonly status: 'available' });

/** Newest first. Published identifiers are immutable. See docs/operations/release-notes.md. */
export const WEB_RELEASES: readonly WebRelease[] = [
  { version: 'ad760dd2', status: 'available', title: 'settingsTools', changes: ['searchControls', 'individualColors', 'storedData', 'accountLogout'] },
  { version: '204b0c88', status: 'available', title: 'preferencesAndMedia', changes: ['findSettings', 'mediaDraft', 'gameHistory'] },
  {
    version: '191feb00', status: 'available', title: 'readingAndDiscovery',
    changes: ['savedFeed', 'noteContext', 'publicLikes', 'dmFollowing', 'peopleLookup', 'publicImages', 'publicationTopics', 'guideQuestions'],
  },
  { version: 'b3bb8585', status: 'available', title: 'channelUpdates', changes: ['readRecovery', 'alertTarget', 'partialFeed', 'hostedCall'] },
  { version: '01e744f0', status: 'available', title: 'publicVisitors', changes: ['visitorAccess', 'visitorContact'] },
  { version: '44e214cf', status: 'available', title: 'channelReactions', changes: ['freeReactions', 'confirmZaps', 'mobileProfile', 'changeServer', 'coverDownload'] },
  { version: 'b0fc4cab', status: 'available', title: 'pingReads', changes: ['pingPriority', 'pingArrival'] },
  { version: '425f3aa1', status: 'available', title: 'autoReads', changes: ['autoSetup', 'autoSigner'] },
  { version: 'e2802e08', status: 'available', title: 'readSync', changes: ['readSetup', 'readSigners', 'readMentions'] },
  { version: 'c998f31f', status: 'available', title: 'channels', changes: ['names', 'badges', 'speed', 'searchJump', 'previews'] },
  { version: 'b670e94b', status: 'available', title: 'guest', changes: ['login', 'confirm'] },
  { version: '6cf9d10b', status: 'available', title: 'guides', changes: ['art'] },
] as const;
