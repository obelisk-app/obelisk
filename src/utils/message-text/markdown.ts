import { parseMentions, MemberInfo, EVERYONE_REGEX_GLOBAL } from './mentions';
import { EVERYONE_PLACEHOLDER } from '@/constants/message-text/markdown';
import { BLOSSOM_IMAGE_SERVERS } from '@/constants/media/blossom';
import { replaceShortcodes } from './emoji-shortcodes';

// Literal code and link destinations belong to Markdown. Never expand chips,
// shortcodes, previews or attachment cards inside them.
const LITERAL = /```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`+[^`\n]+`+|\]\([^\n)]*\)|<https?:\/\/[^<>\s]+>/g;

export function markdownProse(source: string): string {
  return source.replace(LITERAL, ' ');
}

export function mapMarkdownProse(source: string, map: (part: string) => string): string {
  let out = '';
  let offset = 0;
  for (const match of source.matchAll(LITERAL)) {
    out += map(source.slice(offset, match.index)) + match[0];
    offset = match.index + match[0].length;
  }
  return out + map(source.slice(offset));
}

const PLACEHOLDER_PREFIX = '\u3008MENTION:';
const PLACEHOLDER_SUFFIX = '\u3009';

export interface MentionData {
  pubkey: string;
  displayName: string;
}

export interface PreprocessResult {
  text: string;
  mentions: Map<string, MentionData>;
}

/**
 * Replace mention tokens with placeholders so markdown parsing doesn't mangle them.
 * After markdown renders, swap placeholders back to React mention chips.
 */
export function preprocessForMarkdown(content: string, members: MemberInfo[], emojis?: Record<string, string>): PreprocessResult {
  const mentions = new Map<string, MentionData>();
  const text = mapMarkdownProse(content, (part) => {
    const segments = parseMentions(emojis ? replaceShortcodes(part, emojis) : part, members);
    return segments.map(seg => {
      if (seg.type === 'text') return seg.text.replace(EVERYONE_REGEX_GLOBAL, EVERYONE_PLACEHOLDER);
      const key = String(mentions.size);
      mentions.set(key, { pubkey: seg.pubkey, displayName: seg.displayName });
      return `${PLACEHOLDER_PREFIX}${key}${PLACEHOLDER_SUFFIX}`;
    }).join('');
  });

  return { text, mentions };
}

/**
 * Extract all URLs from text content.
 */
export function extractUrls(content: string): string[] {
  const urlRegex = /(https?:\/\/[^\s<>)"'\]]+)/g;
  const matches = content.match(urlRegex);
  return matches ? [...new Set(matches)] : [];
}

const IMAGE_REGEX = /\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i;

export function isImageUrl(url: string): boolean {
  return IMAGE_REGEX.test(url);
}

/** Some public Blossom descriptors use just the hash. Keep DM detection separate. */
export function isPublicImageUrl(url: string): boolean {
  return isImageUrl(url) || BLOSSOM_IMAGE_SERVERS.some(server =>
    url.startsWith(`${server}/`) && /^[\da-f]{64}(?:[?#].*)?$/i.test(url.slice(server.length + 1)));
}

const YOUTUBE_REGEX = /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{11})/;

export function extractYouTubeId(url: string): string | null {
  const match = url.match(YOUTUBE_REGEX);
  return match ? match[1] : null;
}

/** The YouTube links of a message that name a video, with the video id each one embeds. */
export function youtubeEmbeds(urls: ReadonlyArray<string>): Array<{ url: string; id: string }> {
  return urls.flatMap((url) => {
    const id = extractYouTubeId(url);
    return id ? [{ url, id }] : [];
  });
}

/**
 * What a markdown `code` element is: a fenced block (it has a
 * `language-*` class, or spans several lines of the source) drawn as a code
 * block, or inline code. `code` is the text without its final newline.
 */
export function markdownCode(className: string | undefined, children: unknown, hasPosition: boolean) {
  const match = /language-(\w+)/.exec(className || '');
  const code = String(children).replace(/\n$/, '');
  return { block: Boolean(match || (hasPosition && String(children).includes('\n'))), code, language: match?.[1] };
}
