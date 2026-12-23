// @vitest-environment node
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { LookupFunction } from 'node:net';
import sharp from 'sharp';
import { beforeEach, expect, it, vi } from 'vitest';
import { cardPicture } from '@/services/server/og/card-picture';

const mocks = vi.hoisted(() => ({ get: vi.fn(), lookup: vi.fn() }));
vi.mock('node:https', () => ({ get: mocks.get }));
vi.mock('node:dns/promises', () => ({ default: { lookup: mocks.lookup } }));
const source = 'https://avatar.example/portrait';

function respond(data: Buffer, location?: string) {
  mocks.get.mockImplementationOnce((url: URL, options: { lookup: LookupFunction }, send) => {
    const request = new EventEmitter();
    options.lookup(url.hostname, { all: true }, (error, records) => {
      if (error) return request.emit('error', error);
      expect(records).toEqual([{ family: 4, address: '93.184.216.34' }]);
      const response = Object.assign(new PassThrough(), { statusCode: location ? 302 : 200, headers: { location } });
      send(response);
      response.end(data);
    });
    return request;
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.lookup.mockResolvedValue([{ family: 4, address: '93.184.216.34' }]);
});

it('coalesces image downloads and embeds only a small square raster without metadata', async () => {
  respond(await sharp({ create: { width: 1024, height: 768, channels: 3, background: '#b4f953' } }).withMetadata().webp().toBuffer());
  const [first, second] = await Promise.all([cardPicture(source), cardPicture(source)]);
  expect(first).toMatch(/^data:image\/png;base64,/);
  expect(first).toEqual(second);
  expect(mocks.get).toHaveBeenCalledOnce();
  const meta = await sharp(Buffer.from(first!.split(',')[1], 'base64')).metadata();
  expect(meta).toMatchObject({ width: 352, height: 352, format: 'png' });
  expect(meta.exif).toBeUndefined();
});

it('declines non-HTTPS, credentials, IP literals and private redirect destinations', async () => {
  for (const url of ['file:///photo', 'http://avatar.example', 'https://[::1]', 'https://127.1', 'https://user@example.org']) {
    expect(await cardPicture(url)).toBeNull();
  }
  expect(mocks.get).not.toHaveBeenCalled();
  respond(Buffer.alloc(0), 'https://private.example/img');
  respond(Buffer.alloc(0));
  mocks.lookup.mockResolvedValueOnce([{ family: 4, address: '93.184.216.34' }]).mockResolvedValueOnce([{ family: 4, address: '10.0.0.1' }]);
  expect(await cardPicture(source)).toBeNull();
  expect(mocks.lookup).toHaveBeenCalledTimes(2);
});

it('falls back on markup or an oversized chunked response', async () => {
  respond(Buffer.from('<svg/>'));
  expect(await cardPicture(source)).toBeNull();
  respond(Buffer.alloc(5 * 1024 * 1024 + 1));
  expect(await cardPicture(source)).toBeNull();
});

it('normalizes an AVIF attachment to a PNG for the same portrait frame', async () => {
  respond(await sharp({ create: { width: 96, height: 128, channels: 3, background: '#2d3a1a' } }).avif().toBuffer());
  const picture = await cardPicture('https://media.example/cover.avif');
  expect(picture).toMatch(/^data:image\/png;base64,/);
});
