/**
 * Draws a preview card: the one renderer (`next/og`'s `ImageResponse`,
 * satori underneath) for the live route and for `npm run snap-og`, so a
 * static card on disk and a live one look alike, pixel for pixel.
 */

import type { ReactElement } from 'react';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { OG_SIZE } from '@/constants/seo/og';

// Supplying any fonts replaces next/og's default. Keep its Geist first and
// add our small Inter currency subset so ₿ works without a dynamic lookup.
async function loadFonts() {
  const [geist, currency] = await Promise.all([
    readFile(join(process.cwd(), 'node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf')),
    readFile(join(process.cwd(), 'src/app/[locale]/og/currency.ttf')),
  ]);
  return [{ name: 'geist', data: geist }, { name: 'currency', data: currency }];
}
let fonts: ReturnType<typeof loadFonts> | undefined;

/** Static copy uses the renderer's defaults. Live text may include other currencies. */
export async function drawCard(element: ReactElement, cacheControl?: string): Promise<ImageResponse> {
  if (!cacheControl) return new ImageResponse(element, OG_SIZE);
  fonts ??= loadFonts();
  return new ImageResponse(element, { ...OG_SIZE, fonts: await fonts, headers: { 'cache-control': cacheControl } });
}

/** The card as PNG bytes, for a file. */
export async function drawCardPng(element: ReactElement): Promise<Buffer> {
  return Buffer.from(await (await drawCard(element)).arrayBuffer());
}
