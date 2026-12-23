import 'server-only';

/**
 * Turning an event into the title/description/image a link preview needs.
 *
 * Kept separate from the fetch so it stays pure and testable: preview text is
 * fiddly (markdown, `nostr:` URIs, images-as-content) and getting it wrong is
 * visible to everyone the link is shared with.
 */

import type { Event as NostrEvent } from 'nostr-tools';
import { isIP } from 'node:net';
import type { Translate } from '@/i18n/keys';
import { parseImetaTag } from '@/services/social/imeta';
import { renderModeFor } from '@/services/social/kinds';
import { sensitiveInfo } from '@/services/social/sensitive';
import { isAudioUrl, isVideoUrl } from '@/utils/attachments/attachments';
import { extractUrls } from '@/utils/message-text/markdown';
import { excerpt } from '@/utils/seo/og';

const MAX_TITLE = 80;
const MAX_DESCRIPTION = 200;

/** Media URLs that appear as bare links in content. */
const IMAGE_PATH = /\.(?:png|jpe?g|gif|webp|avif)$/i;
const URL_RE = /https?:\/\/\S+/gi;
/** `nostr:` mentions are 60+ chars of bech32 and read as noise in a preview. */
const NOSTR_URI_RE = /nostr:[a-z0-9]+/gi;

function tagValue(note: Pick<NostrEvent, 'tags'>, name: string): string | null {
  return note.tags.find((tag) => tag[0] === name)?.[1]?.trim() || null;
}

/**
 * Strip the things that read badly in a one-line preview: markdown syntax,
 * bech32 mentions, and bare URLs.
 */
export function plainTextForPreview(content: string): string {
  return content
    .replace(NOSTR_URI_RE, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')          // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')        // links → their text
    .replace(/```[\s\S]*?```/g, ' ')                // fenced code
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')                    // headings
    .replace(/(\*\*|__|\*|_|~~)/g, '')              // emphasis
    .replace(/^>\s?/gm, '')                         // quotes
    .replace(URL_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

type PreviewSource = Pick<NostrEvent, 'content' | 'tags'> & Partial<Pick<NostrEvent, 'kind'>>;

/** Don't rediscover a warned attachment as an ordinary link later in the text. */
function warned(note: PreviewSource): boolean {
  return sensitiveInfo(note).sensitive || note.tags.some(tag => tag[0] === 'imeta' &&
    tag.some(part => part === 'content-warning' || part.startsWith('content-warning ')));
}

/** Candidates still go through the pinned HTTPS downloader and raster decoder on the image route. */
function candidate(value: string | null, mime?: string | null, explicit = false): string | null {
  if (!value || value.length > 2048 || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      isIP(url.hostname) || url.hostname.startsWith('[') || !url.hostname.includes('.')) return null;
  if (isVideoUrl(url.pathname) || isAudioUrl(url.pathname) || /\.svgz?$/i.test(url.pathname)) return null;
  if (mime && !/^image\/(?:png|jpe?g|gif|webp|avif)(?:;|$)/i.test(mime)) return null;
  return explicit || mime || IMAGE_PATH.test(url.pathname) ? url.href : null;
}

/** A cover or video poster, attached picture (NIP-92/94), then inline media. */
function mediaForPreview(note: PreviewSource) {
  const cover = candidate(tagValue(note, 'image'), null, true) ?? candidate(tagValue(note, 'thumb'), null, true);
  const video = note.kind !== undefined && renderModeFor(note.kind) === 'video';
  let alt: string | null = null;
  for (const tag of note.tags) {
    if (tag[0] !== 'imeta') continue;
    const item = parseImetaTag(tag);
    if (!item) continue;
    alt ??= item.alt;
    // An extensionless URL on a video event is normally the movie itself.
    const image = candidate(item.poster, null, true) ?? candidate(item.url, item.mimeType, !video);
    if (image && (!cover || cover === image)) return { image, alt: item.alt };
  }
  if (cover) return { image: cover, alt };
  const file = candidate(tagValue(note, 'url'), tagValue(note, 'm'));
  if (file) return { image: file };
  // Image markup, unlike an ordinary link, can identify an extensionless CDN photo.
  for (const match of note.content.matchAll(/!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)(?:\s+[^)]*)?\)/gi)) {
    const image = candidate(match[2], null, true);
    if (image) return { image, alt: match[1] };
  }
  for (const url of extractUrls(note.content)) {
    const image = candidate(url.replace(/[.,;!]+$/, ''));
    if (image) return { image };
  }
  return { image: null, alt };
}

export function previewImage(note: PreviewSource): string | null {
  return warned(note) ? null : mediaForPreview(note).image;
}

export type NotePreview = {
  title: string;
  description: string;
  image: string | null;
  isArticle: boolean;
};

/** The preview's own words, in the reader's language (`seo.notes.*`). */
export type NotePreviewLabels = {
  /** The site title template adds the brand after the author's name. */
  noteTitle: (authorName: string) => string;
  untitledArticle: string;
  sharedMedia: string;
  sensitive: string;
  unsupported: string;
  repost: string;
};

export function notePreviewLabels(t: Translate): NotePreviewLabels {
  return {
    noteTitle: name => t('seo.notes.title', { name }),
    untitledArticle: t('seo.notes.untitledArticle'),
    sharedMedia: t('seo.notes.sharedMedia'),
    sensitive: t('seo.notes.sensitive'),
    unsupported: t('social.unsupportedKind'),
    repost: t('seo.notes.repost'),
  };
}

export function buildNotePreview(
  note: Pick<NostrEvent, 'content' | 'tags' | 'kind'>,
  authorName: string,
  labels: NotePreviewLabels,
): NotePreview {
  const mode = renderModeFor(note.kind);
  const title = labels.noteTitle(excerpt(authorName, 48));
  // A raw event ID can name a non-post. Never print serialized events or
  // encrypted payloads, or fetch images from their contents.
  if (mode === 'unsupported' || mode === 'group' || mode === 'repost') {
    return { title, description: mode === 'repost' ? labels.repost : labels.unsupported, image: null, isArticle: false };
  }
  if (warned(note)) return { title, description: labels.sensitive, image: null, isArticle: false };

  const { image, alt } = mediaForPreview(note);
  const headline = plainTextForPreview(tagValue(note, 'title') ?? '');
  const summary = plainTextForPreview(tagValue(note, 'summary') ?? '');
  const body = plainTextForPreview(note.content);

  if (mode === 'article') {
    return {
      title: excerpt(headline || body || labels.untitledArticle, MAX_TITLE),
      description: excerpt(summary || body, MAX_DESCRIPTION),
      image,
      isArticle: true,
    };
  }

  // The author names the page. The card can lead with the actual caption.
  const caption = body || headline || summary || plainTextForPreview(alt || tagValue(note, 'alt') || '');
  return {
    title,
    description: excerpt(caption || labels.sharedMedia, MAX_DESCRIPTION),
    image,
    isArticle: false,
  };
}
