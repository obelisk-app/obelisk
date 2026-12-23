import type { MentionSegment } from '@/utils/message-text/mentions';
import type { SearchTerm } from './search-query';

type Part = { type: 'text' | 'match'; text: string } | { type: 'mention'; pubkey: string };

/** Start a long hit close to its first matching word. Mentions are atomic:
 * neither clipping nor a match inside an encoded key may expose the key. */
export function messageExcerpt(segments: readonly MentionSegment[], terms: readonly SearchTerm[]): Part[] {
  const words = terms.map(t => t.text.toLowerCase()).filter(Boolean).slice(0, 16);
  const length = (s: MentionSegment) => s.type === 'mention' ? s.displayName.length + 1 : s.text.length;
  let from = 0;
  let position = 0;
  for (const segment of segments) {
    if (segment.type === 'text' && words.length) {
      const text = segment.text.toLowerCase();
      const first = Math.min(...words.map(w => text.indexOf(w)).filter(i => i >= 0));
      if (Number.isFinite(first)) { from = Math.max(0, position + first - 36); break; }
    }
    position += length(segment);
  }
  const parts: Part[] = [];
  if (from) parts.push({ type: 'text', text: '…' });
  const end = from + 160;
  position = 0;
  for (const segment of segments) {
    const start = position;
    position += length(segment);
    if (position <= from) continue;
    if (start >= end) { parts.push({ type: 'text', text: '…' }); break; }
    if (segment.type === 'mention') { parts.push(segment); continue; }
    const text = segment.text.slice(Math.max(0, from - start), end - start);
    const lower = text.toLowerCase();
    let plain = 0;
    for (let i = 0; i < text.length; i++) {
      const word = words.find(w => lower.startsWith(w, i));
      if (!word) continue;
      if (i > plain) parts.push({ type: 'text', text: text.slice(plain, i) });
      parts.push({ type: 'match', text: text.slice(i, i + word.length) });
      plain = i + word.length;
      i = plain - 1;
    }
    if (plain < text.length) parts.push({ type: 'text', text: text.slice(plain) });
    if (position > end) { parts.push({ type: 'text', text: '…' }); break; }
  }
  return parts;
}
