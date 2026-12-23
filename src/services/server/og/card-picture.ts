import 'server-only';
import { get } from 'node:https';
import { isIP } from 'node:net';
import sharp from 'sharp';
import { UA } from '@/constants/server/link-preview';
import { publicHostAddresses } from '@/services/server/link-preview/safe-fetch';

const maxBytes = 5 * 1024 * 1024;
const pending = new Map<string, Promise<string | null>>();

/** Post attachments and profile pictures are untrusted. Check each redirect, pin the
 * checked addresses to TLS, and share one deadline across all hops. */
async function download(url: URL, signal: AbortSignal, redirects = 2): Promise<Buffer> {
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      isIP(url.hostname) || url.hostname.startsWith('[') || url.href.length > 2048) throw new Error('Invalid image URL');
  return new Promise((resolve, reject) => {
    const req = get(url, {
      signal, agent: false, headers: { 'user-agent': UA, accept: 'image/jpeg,image/png,image/webp,image/gif,image/avif' },
      lookup(host, options, callback) {
        publicHostAddresses(host).then(records => {
          if (options.all) return callback(null, records);
          const record = records.find(r => r.family === 4) ?? records[0];
          callback(null, record.address, record.family);
        }, error => callback(error, '', 0));
      },
    }, response => {
      response.on('error', reject);
      const status = response.statusCode ?? 0;
      const location = response.headers.location;
      if (redirects > 0 && status >= 300 && status < 400 && location && URL.canParse(location, url)) {
        response.destroy();
        return resolve(download(new URL(location, url), signal, redirects - 1));
      }
      if (status !== 200 || Number(response.headers['content-length']) > maxBytes) {
        response.destroy();
        return reject(new Error('Image unavailable'));
      }
      let length = 0;
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > maxBytes) response.destroy(new Error('Image too large'));
        else chunks.push(chunk);
      });
      response.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
  });
}

async function portrait(source: string) {
  const data = await download(new URL(source), AbortSignal.timeout(3000));
  // Never hand XML, remote references or arbitrary data URIs to the renderer.
  const magic = data.subarray(0, 12).toString('hex');
  if (!/^(ffd8ff|89504e470d0a1a0a|47494638(37|39)61|52494646.{8}57454250|.{8}66747970617669(66|73))/.test(magic)) return null;
  const image = await sharp(data, { limitInputPixels: 16_000_000, pages: 1 })
    .autoOrient().resize(352, 352, { fit: 'cover' }).png().timeout({ seconds: 1 }).toBuffer();
  return `data:image/png;base64,${image.toString('base64')}`;
}

export function cardPicture(source: string): Promise<string | null> {
  const active = pending.get(source);
  if (active) return active;
  if (pending.size >= 8 || source.length > 2048) return Promise.resolve(null);
  const task = portrait(source).catch(() => null).finally(() => pending.delete(source));
  pending.set(source, task);
  return task;
}
