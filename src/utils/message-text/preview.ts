import { parseMentions, type MentionSegment } from './mentions';
import { isImageUrl, extractYouTubeId } from './markdown';
import { isVideoUrl, isAudioUrl, isUploadUrl } from '@/utils/attachments/attachments';

export interface PreviewLabels { image: string; video: string; audio: string; file: string }

/** Plain-text surfaces cannot draw Markdown. Keep the words and resolve identities before clipping. */
function previewProse(content: string) {
  return content
    .replace(/^\s{0,3}(?:#{1,6}|>|[-+*])\s+/gm, '')
    .replace(/(\*\*|__|~~|`|\*)[^\n]*?\1/g, (match, delimiter: string) => match.slice(delimiter.length, -delimiter.length))
    .replace(/(^|\s)_([^_\n]+)_(?=\s|[.,!?:;]|$)/g, '$1$2');
}

/** Shape before truncating: mention tokens must never be cut in half. */
export function messagePreviewSegments(content: string, labels: PreviewLabels, max = 140): MentionSegment[] {
  const labelUrl = (url: string) => isImageUrl(url) ? labels.image
    : isVideoUrl(url) || extractYouTubeId(url) ? labels.video
    : isAudioUrl(url) ? labels.audio
    : isUploadUrl(url) || /\.(?:pdf|txt|md|zip|json|docx?|xlsx?)(?:[?#]|$)/i.test(url) ? labels.file : null;
  const shaped = previewProse(content
    .replace(/!?\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_raw, name: string, url: string) => labelUrl(url) ?? (name || labels.file))
    .replace(/https?:\/\/[^\s<>]+/g, (url) => labelUrl(url) ?? url))
    .replace(/\s+/g, ' ').trim();
  const output: MentionSegment[] = [];
  let remaining = max;
  for (const segment of parseMentions(shaped, [])) {
    if (remaining <= 0) break;
    if (segment.type === 'mention') {
      output.push(segment);
      remaining -= segment.displayName.length + 1;
    } else {
      // A persisted preview from an older client can already be truncated.
      const text = segment.text.replace(/@?nostr:(?:npub|nprofile)1[a-z0-9]+…?/gi, '@…');
      output.push({ type: 'text', text: text.length > remaining ? text.slice(0, Math.max(0, remaining - 1)) + '…' : text });
      remaining -= text.length;
    }
  }
  return output;
}
