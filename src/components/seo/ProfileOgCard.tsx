import type { ProfileCardProps } from '@/utils/seo/cards';
import PortraitOgCard from './PortraitOgCard';

/** Fixed portrait and line budgets keep user text inside the 1200x630 canvas. */
export default function ProfileOgCard({ title, subtitle, titleSize, label, picture, initial, identity, footer }: ProfileCardProps) {
  return (
    <PortraitOgCard label={label} detail={identity} footer={footer} portrait={
      // Satori embeds a server-normalized PNG directly in the drawing.
      // eslint-disable-next-line @next/next/no-img-element
      picture ? <img src={picture} width={330} height={330} alt="" style={{ borderRadius: 165 }} /> : initial
    }>
      <div style={{ display: 'block', fontSize: titleSize, fontWeight: 800, WebkitTextStroke: '2px #fafcf9', letterSpacing: -1.5, lineHeight: 1.09, lineClamp: 2, wordBreak: 'break-word' }}>{title}</div>
      {subtitle && <div style={{ display: 'block', fontSize: 44, lineHeight: 1.21, color: '#e1e6df', lineClamp: 3, wordBreak: 'break-word' }}>{subtitle}</div>}
    </PortraitOgCard>
  );
}
