import OgArt from '@/assets/illustrations/seo/OgArt';
import type { OgCardProps } from '@/utils/seo/cards';
import { cardTitleSize } from '@/utils/seo/card-layout';
import { isLiveKind } from '@/utils/seo/og';
import PortraitOgCard from './PortraitOgCard';

/** Live posts, tags, relay links and pre-rendered site cards share the profile and guide frame. */
export default function OgCard({ label, title, subtitle, detail, footer, icon, picture }: OgCardProps) {
  // Satori's balance pass can retry an indivisible grapheme forever with break-word.
  // Keep balancing confined to pre-rendered site copy, outside the request handler.
  const allowBalance = !isLiveKind(icon);
  return (
    <PortraitOgCard label={label} detail={detail} compactDetail={detail.length > 24} footer={footer} portrait={
      picture?.startsWith('data:image/png;base64,')
        // Only a normalized raster or bundled logo goes into Satori's image loader.
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={picture} alt="" width={330} height={330} style={{ borderRadius: 165 }} />
        : <OgArt name={icon} />
    }>
      <div style={{
        display: 'block', fontSize: cardTitleSize(title), fontWeight: 800, letterSpacing: -1.2,
        WebkitTextStroke: '1.6px #fafcf9', lineHeight: 1.13, wordBreak: 'break-word',
        lineClamp: subtitle ? 3 : 5, textWrap: allowBalance && title.length <= 52 ? 'balance' : 'wrap',
      }}>{title}</div>
      {subtitle && <div style={{
        display: 'block', fontSize: 42, lineHeight: 1.18, color: '#e1e6df',
        lineClamp: 3, wordBreak: 'break-word', textWrap: allowBalance && subtitle.length <= 52 ? 'balance' : 'wrap',
      }}>{subtitle}</div>}
    </PortraitOgCard>
  );
}
