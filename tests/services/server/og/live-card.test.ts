// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { nip19 } from 'nostr-tools';
import { liveCardResponse } from '@/services/server/og/live-card';
import { noteCard, relayCard, tagCard } from '@/services/server/og/og-cards';
import { OG_LIVE_CACHE, OG_LIVE_MISS_CACHE, OG_SIZE } from '@/constants/seo/og';
import { shortNpubLabel } from '@/utils/identity/short-npub';

const mocks = vi.hoisted(() => ({ event: vi.fn(), author: vi.fn(), picture: vi.fn() }));
vi.mock('@/services/server/viewer/nostr-fetch', () => ({
  fetchEventForViewer: mocks.event,
  fetchAuthorForViewer: mocks.author,
}));
vi.mock('@/services/server/og/card-picture', () => ({ cardPicture: mocks.picture }));

const note = { id: 'a'.repeat(64), pubkey: 'b'.repeat(64), kind: 1, content: 'La primera **luz**', tags: [] };
const image = 'https://media.example/morning.jpg';

beforeEach(() => {
  vi.resetAllMocks();
  // next/og loads its bundled Yoga WASM through a data URI on first render.
  // Decode it locally and keep the test suite's network guard for all other URLs.
  const guardedFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const prefix = 'data:application/octet-stream;base64,';
    if (typeof input === 'string' && input.startsWith(prefix)) {
      return new Response(Buffer.from(input.slice(prefix.length), 'base64'));
    }
    return guardedFetch(input, init);
  });
  mocks.event.mockResolvedValue(note);
  mocks.author.mockResolvedValue({ displayName: ' Luz ', name: 'luz23', picture: 'https://avatar.example/luz' });
});

afterEach(() => { vi.unstubAllGlobals(); });

it('draws the Bitcoin glyph locally in bios and posts, with the two separate strokes above the B', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch');
  mocks.author.mockResolvedValue({ displayName: 'Satoshi', about: '₿itcoin' });
  mocks.event.mockResolvedValue({ ...note, content: '₿itcoin' });
  const response = await liveCardResponse('es', 'profile', nip19.npubEncode(note.pubkey));
  const png = sharp(Buffer.from(await response.arrayBuffer()));
  // The first 24px of the subtitle contain only the leading glyph.
  const pixels = await png.extract({ left: 460, top: 345, width: 24, height: 66 }).greyscale().raw().toBuffer();
  const first = Math.floor(pixels.findIndex(value => value > 120) / 24);
  expect(first).toBeGreaterThanOrEqual(0);
  const row = pixels.subarray(24 * (first + 1), 24 * (first + 2));
  expect(Array.from(row, value => value > 110 ? '1' : '0').join('')).toMatch(/^0+1+0+1+0+$/);
  await (await liveCardResponse('es', 'note', note.id)).arrayBuffer();
  expect(fetch.mock.calls.filter(([url]) => !String(url).startsWith('data:'))).toEqual([]);
});

describe('live note cards', () => {
  it('places the post photo in the final PNG, alongside the caption and the author', async () => {
    const bytes = await sharp({ create: { width: 352, height: 352, channels: 3, background: '#e94983' } }).png().toBuffer();
    const picture = `data:image/png;base64,${bytes.toString('base64')}`;
    mocks.picture.mockResolvedValue(picture);
    mocks.event.mockResolvedValue({ ...note, content: `${note.content} ${image}` });
    const card = await noteCard('es', note.id);
    expect(card.props).toMatchObject({ title: 'La primera luz', label: 'Nota en Nostr', detail: 'Luz', picture });
    expect(mocks.picture).toHaveBeenCalledExactlyOnceWith(image);
    const response = await liveCardResponse('es', 'note', note.id);
    expect(response.headers.get('cache-control')).toBe(OG_LIVE_CACHE);
    const png = sharp(Buffer.from(await response.arrayBuffer()));
    expect(await png.metadata()).toMatchObject({ ...OG_SIZE, format: 'png' });
    const center = await png.extract({ left: 237, top: 320, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
    expect(center.toString('hex')).toBe('e94983');
  });

  it('requests only the video poster and keeps the fallback for one minute when it fails', async () => {
    mocks.event.mockResolvedValue({ ...note, kind: 21, tags: [['imeta', 'url https://media.example/v.mp4', `image ${image}`]] });
    mocks.picture.mockResolvedValue(null);
    const response = await liveCardResponse('es', 'note', note.id);
    expect(mocks.picture).toHaveBeenCalledExactlyOnceWith(image);
    expect(response.headers.get('cache-control')).toBe(OG_LIVE_MISS_CACHE);
    expect(await sharp(Buffer.from(await response.arrayBuffer())).metadata()).toMatchObject(OG_SIZE);
  });

  it('labels media events and uses the video description without fetching a posterless movie', async () => {
    mocks.event.mockResolvedValueOnce({ ...note, kind: 22, content: '', tags: [['imeta', 'url https://media.example/watch', 'alt Um lago']] })
      .mockResolvedValueOnce({ ...note, kind: 20, tags: [['image', image]] });
    expect((await noteCard('pt', note.id)).props).toMatchObject({ title: 'Um lago', label: 'Vídeo no Nostr', picture: null });
    expect(mocks.picture).not.toHaveBeenCalled();
    expect((await noteCard('es', note.id)).props.label).toBe('Foto en Nostr');
    expect(mocks.picture).toHaveBeenCalledExactlyOnceWith(image);
  });

  it('keeps text readable without a profile and uses the short npub until it can retry', async () => {
    mocks.author.mockRejectedValue(new Error('relay timeout'));
    const card = await noteCard('en', note.id);
    expect(card.found).toBe(false);
    expect(card.props).toMatchObject({ title: 'La primera luz', detail: shortNpubLabel(note.pubkey), picture: null });
    expect(mocks.picture).not.toHaveBeenCalled();
  });

  it('keeps the full cache lifetime for text-only notes and hides warned text and media', async () => {
    expect((await noteCard('es', note.id)).found).toBe(true);
    mocks.event.mockResolvedValue({ ...note, tags: [['content-warning'], ['image', image]] });
    const card = await noteCard('pt', note.id);
    expect(card.props).toMatchObject({ title: 'Conteúdo sensível', picture: null, subtitle: '' });
    expect(mocks.picture).not.toHaveBeenCalled();
  });

  it('gives articles a headline and distinct summary, with no repeated paragraph for a missing title', async () => {
    const article = { ...note, kind: 30023 };
    mocks.event.mockResolvedValueOnce({ ...article, tags: [['title', 'Al amanecer'], ['summary', 'Una caminata.']] })
      .mockResolvedValueOnce(article);
    expect((await noteCard('es', note.id)).props).toMatchObject({
      label: 'Artículo en Nostr', title: 'Al amanecer', subtitle: 'Una caminata.', detail: 'Luz',
    });
    expect((await noteCard('pt', note.id)).props).toMatchObject({ label: 'Artigo no Nostr', title: 'La primera luz', subtitle: '' });
  });

  it('renders long article titles and summaries inside the same PNG', async () => {
    mocks.event.mockResolvedValue({ ...note, kind: 30023, tags: [['title', 'W'.repeat(102)], ['summary', 'many words '.repeat(28)]] });
    const response = await liveCardResponse('en', 'note', note.id);
    expect(await sharp(Buffer.from(await response.arrayBuffer())).metadata()).toMatchObject(OG_SIZE);
  });
});

it('uses the local La Crypta logo and localized tag and relay artwork without remote reads', async () => {
  const branded = await relayCard('es', 'lacrypta');
  expect(branded.props).toMatchObject({ title: 'La Crypta', detail: 'Comunidad La Crypta', picture: expect.stringMatching(/^data:image\/png;base64,/) });
  expect((await relayCard('pt', 'public')).props).toMatchObject({ icon: 'relay', picture: null, label: 'Relay do Nostr' });
  expect((await tagCard('es', 'CAF%C3%89')).props).toMatchObject({ icon: 'tag', title: '#café', subtitle: 'Notas recientes en Nostr' });
  expect(mocks.event).not.toHaveBeenCalled();
  expect(mocks.picture).not.toHaveBeenCalled();
});
