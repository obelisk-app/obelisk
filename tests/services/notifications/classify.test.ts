import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerTranslator } from '@/i18n/runtime';
import { translator } from '@tests/support/intl';
import { nip19 } from 'nostr-tools';
import { extractMentionPubkeysFromMessage } from '@/utils/message-text/mentions';
import { classifyGroupPing, groupPingTitle, previewText, replyTargetId } from '@/services/notifications/classify';

const ME = 'a'.repeat(64);
const THEM = 'b'.repeat(64);
const OTHER = 'c'.repeat(64);

describe('classifyGroupPing', () => {
  it('never pings for my own events', () => {
    expect(classifyGroupPing({ pubkey: ME, tags: [['p', ME]], mentions: [ME] }, ME)).toBeNull();
  });

  it('returns null when logged out', () => {
    expect(classifyGroupPing({ pubkey: THEM, tags: [], mentions: [ME] }, null)).toBeNull();
  });

  it('classifies an explicit mention', () => {
    expect(classifyGroupPing({ pubkey: THEM, tags: [], mentions: [ME] }, ME)).toBe('mention');
  });

  it('classifies a reply whose loaded parent is mine', () => {
    const tags = [['e', 'parent', '', 'reply']];
    expect(classifyGroupPing({ pubkey: THEM, tags, mentions: [], parentAuthor: ME }, ME)).toBe('reply');
  });

  it('falls back to the p tag when the parent is not loaded', () => {
    const tags = [['e', 'parent', '', 'reply'], ['p', ME]];
    expect(classifyGroupPing({ pubkey: THEM, tags, mentions: [ME], parentAuthor: null }, ME)).toBe('reply');
  });

  it('treats a reply to someone else that also @s me as a mention', () => {
    const tags = [['e', 'parent', '', 'reply'], ['p', OTHER], ['p', ME]];
    expect(classifyGroupPing({ pubkey: THEM, tags, mentions: [OTHER, ME], parentAuthor: OTHER }, ME)).toBe('mention');
  });

  it('ignores ordinary traffic and replies to others', () => {
    expect(classifyGroupPing({ pubkey: THEM, tags: [], mentions: [] }, ME)).toBeNull();
    const tags = [['e', 'parent', '', 'reply'], ['p', OTHER]];
    expect(classifyGroupPing({ pubkey: THEM, tags, mentions: [OTHER], parentAuthor: OTHER }, ME)).toBeNull();
  });

  it('only counts marked reply e-tags', () => {
    expect(replyTargetId([['e', 'root', '', 'root']])).toBeNull();
    expect(replyTargetId([['e', 'x', '', 'reply']])).toBe('x');
  });
});

describe('alert text', () => {
  beforeAll(() => registerTranslator(translator('en')));
  afterAll(() => registerTranslator(null));

  it('builds titles', () => {
    expect(groupPingTitle('reply', 'Ana', '#general')).toBe('Ana replied to you in #general');
    expect(groupPingTitle('mention', 'Ana', null)).toBe('Ana mentioned you');
  });

  it('builds titles in the reader\'s language', () => {
    registerTranslator(translator('es'));
    expect(groupPingTitle('reply', 'Ana', '#general')).toBe('Ana te respondió en #general');
    registerTranslator(translator('pt'));
    expect(groupPingTitle('mention', 'Ana', null)).toBe('Ana mencionou você');
    registerTranslator(translator('en'));
  });

  it('collapses nostr URIs and whitespace, and truncates', () => {
    expect(previewText('hi  nostr:npub1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq\nthere')).toBe('hi @… there');
    expect(previewText('x'.repeat(200), 10)).toHaveLength(10);
  });

  it('resolves legacy, npub and nprofile mentions before clipping, including Markdown and redundant @ signs', () => {
    const ref = nip19.nprofileEncode({ pubkey: THEM, relays: ['wss://relay.example'] });
    const content = `**@nostr:npub1${ME}** y nostr:${ref} o nostr:${nip19.npubEncode(ME)}`;
    expect(extractMentionPubkeysFromMessage(content, [['p', ME]])).toEqual([ME, THEM]);
    expect(previewText(content, 140, pk => pk === ME ? '@Fabricio' : 'Ana')).toBe('@Fabricio y @Ana o @Fabricio');
  });
});
