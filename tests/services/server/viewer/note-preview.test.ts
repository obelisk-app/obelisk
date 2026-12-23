import { describe, expect, it } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools';
import { buildNotePreview, notePreviewLabels, plainTextForPreview, previewImage } from '@/services/server/viewer/note-preview';
import { translator } from '@tests/support/intl';
import type { Locale } from '@/i18n';

/** The labels the note page builds from `seo.notes.*`. */
function labels(locale: Locale = 'en') {
  return notePreviewLabels(translator(locale));
}

const ev = (over: Partial<NostrEvent> = {}): NostrEvent => ({
  id: 'a'.repeat(64),
  pubkey: 'b'.repeat(64),
  content: '',
  created_at: 1000,
  tags: [],
  kind: 1,
  sig: '',
  ...over,
});

describe('plainTextForPreview', () => {
  it('strips markdown syntax that reads as noise in a card', () => {
    expect(plainTextForPreview('## Title\n\n**bold** and _italic_ and `code`'))
      .toBe('Title bold and italic and code');
  });

  it('keeps link text but drops the URL', () => {
    expect(plainTextForPreview('see [the docs](https://example.com/x) now'))
      .toBe('see the docs now');
  });

  it('drops bech32 mentions, which are 60 chars of noise', () => {
    const out = plainTextForPreview('hey nostr:npub1abcdefghijklmnop look');
    expect(out).toBe('hey look');
  });

  it('drops bare urls and collapses the whitespace they leave', () => {
    expect(plainTextForPreview('look https://example.com/a.jpg at this')).toBe('look at this');
  });
});

describe('previewImage', () => {
  it('prefers an explicit image tag', () => {
    expect(previewImage(ev({ tags: [['image', 'https://cdn.example/hero.jpg']] })))
      .toBe('https://cdn.example/hero.jpg');
  });

  it('falls back to the imeta url', () => {
    expect(previewImage(ev({ tags: [['imeta', 'url https://cdn.example/a.png', 'm image/png']] })))
      .toBe('https://cdn.example/a.png');
  });

  it('prefers the cover over attached media, then a video poster over the movie', () => {
    const movie = ['imeta', 'url https://cdn.example/watch', 'm video/mp4', 'thumb https://cdn.example/poster'];
    expect(previewImage(ev({ tags: [['image', 'https://cdn.example/cover'], movie] }))).toBe('https://cdn.example/cover');
    expect(previewImage(ev({ tags: [movie] }))).toBe('https://cdn.example/poster');
    expect(previewImage(ev({ tags: [['imeta', 'url https://cdn.example/x.mov', 'image https://cdn.example/still']] }))).toBe('https://cdn.example/still');
  });

  it('finds the first picture after audio, video, invalid or non-public schemes', () => {
    const tags = [['image', 'data:image/svg+xml,x'], ['thumb', 'http://cdn.example/insecure'],
      ['imeta', 'url https://cdn.example/audio', 'm audio/ogg'], ['imeta', 'url https://cdn.example/clip.mp4'],
      ['imeta', 'url https://cdn.example/photo', 'm image/avif']];
    expect(previewImage(ev({ tags }))).toBe('https://cdn.example/photo');
    expect(previewImage(ev({ tags: [['url', 'https://cdn.example/file'], ['m', 'image/webp']] }))).toBe('https://cdn.example/file');
    expect(previewImage(ev({ tags: [['url', 'https://cdn.example/movie.mp4'], ['m', 'video/mp4']] }))).toBeNull();
  });

  it('keeps image queries intact while stripping markdown and does not fetch arbitrary article links', () => {
    const image = 'https://cdn.example/imagen.AVIF?w=1220&fit=crop';
    expect(previewImage(ev({ content: `![vista](${image})` }))).toBe(image);
    expect(previewImage(ev({ content: 'https://example.org/?link=foo.jpg https://example.org/pic.png.html' }))).toBeNull();
  });

  it('accepts extensionless Markdown pictures, not ordinary links, and reads their alt text', () => {
    const url = 'https://media.example/photo-xyz?size=1024';
    expect(previewImage(ev({ content: `[link](${url})` }))).toBeNull();
    expect(buildNotePreview(ev({ content: `![A mountain lake](${url} "Lake")` }), 'Alice', labels()))
      .toMatchObject({ image: url, description: 'A mountain lake' });
  });

  it('skips non-raster and local candidates before selecting the next image', () => {
    const tags = [['image', 'https://127.0.0.1/p.png'], ['thumb', 'https://localhost/p.png'],
      ['imeta', 'url https://cdn.example/vector', 'm image/svg+xml'], ['imeta', 'url https://user@cdn.example/p.png']];
    expect(previewImage(ev({ tags, content: 'https://cdn.example/real.jpg' }))).toBe('https://cdn.example/real.jpg');
  });

  it('finally falls back to an image url in the content', () => {
    expect(previewImage(ev({ content: 'hi https://cdn.example/b.webp' })))
      .toBe('https://cdn.example/b.webp');
  });

  it('is null when there is no image', () => {
    expect(previewImage(ev({ content: 'just text' }))).toBeNull();
  });
});

describe('buildNotePreview', () => {
  it('titles a plain note with its author, since notes have no title', () => {
    const preview = buildNotePreview(ev({ content: 'gm nostr' }), 'Alice', labels());
    expect(preview.title).toBe('Note by Alice');
    expect(preview.description).toBe('gm nostr');
    expect(preview.isArticle).toBe(false);
  });

  it('uses the article title and summary for long-form', () => {
    const preview = buildNotePreview(ev({
      kind: 30023,
      content: '## Body',
      tags: [['title', 'On Relays'], ['summary', 'Why they matter.']],
    }), 'Alice', labels());
    expect(preview).toMatchObject({
      title: 'On Relays',
      description: 'Why they matter.',
      isArticle: true,
    });
  });

  it('says something for an image-only post rather than going blank', () => {
    const preview = buildNotePreview(ev({ content: 'https://cdn.example/a.jpg' }), 'Alice', labels());
    expect(preview.description).toBe('Shared media');
    expect(preview.image).toBe('https://cdn.example/a.jpg');
  });

  it('uses attachment alt text for an uncaptioned photo and gives a caption priority', () => {
    const photo = ev({ kind: 20, tags: [['imeta', 'url https://cdn.example/p', 'alt Una plaza **iluminada**']] });
    expect(buildNotePreview(photo, 'Luz', labels('es')).description).toBe('Una plaza iluminada');
    expect(buildNotePreview({ ...photo, content: 'Anoche' }, 'Luz', labels('es')).description).toBe('Anoche');
  });

  it.each([['content-warning'], ['t', 'NSFW'], ['imeta', 'url https://cdn.example/p.png', 'content-warning']])(
    'keeps warned media out of the card and metadata even if it is repeated in text (%s)', (...tag) => {
      const note = ev({ tags: [tag], content: 'Hidden https://cdn.example/p.png' });
      expect(previewImage(note)).toBeNull();
      expect(buildNotePreview(note, 'Ana', labels('pt'))).toMatchObject({ image: null, description: 'Conteúdo sensível' });
    },
  );

  it.each([4, 9, 1059, 30078, 6])('skips opaque event bodies and attachments for kind %i', kind => {
    const note = ev({ kind, content: 'opaque', tags: [['image', 'https://cdn.example/p.png']] });
    const preview = buildNotePreview(note, 'Ana', labels());
    expect(preview.image).toBeNull();
    expect(preview.description).not.toContain('opaque');
  });

  it('truncates on a word boundary', () => {
    const long = `${'word '.repeat(80)}end`;
    const preview = buildNotePreview(ev({ content: long }), 'Alice', labels());
    expect(preview.description.length).toBeLessThanOrEqual(201);
    expect(preview.description.endsWith('…')).toBe(true);
    // Not cut mid-word.
    expect(preview.description).not.toMatch(/wo…$/);
  });
});

describe('buildNotePreview in another language', () => {
  it('takes its own words from the labels the page passes', () => {
    const preview = buildNotePreview({ kind: 1, tags: [], content: 'https://cdn.example/a.jpg' }, 'Ana', labels('es'));
    expect(preview.title).toBe('Nota de Ana');
    expect(preview.description).toBe('Contenido multimedia compartido');
  });
});
