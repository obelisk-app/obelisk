import GuideOgArt from '@/assets/illustrations/seo/GuideOgArt';
import PortraitOgCard from '@/components/seo/PortraitOgCard';
import type { GuideCardProps } from '@/utils/seo/card-layout';

/** Guide previews use the article's own title and a text-free portrait of its subject. */
export default function GuideOgCard({ label, title, subtitle, titleSize, art, readTime, footer }: GuideCardProps) {
  return (
    <PortraitOgCard label={label} detail={readTime} footer={footer} portrait={<GuideOgArt name={art} />}>
      <div style={{
        display: 'block', fontSize: titleSize, fontWeight: 800, WebkitTextStroke: '3px #fafcf9',
        letterSpacing: -1.8, lineHeight: 1.08, lineClamp: 4, wordBreak: 'break-word', textWrap: 'balance',
      }}>{title}</div>
      {subtitle && <div style={{ display: 'block', fontSize: 46, lineHeight: 1.15, color: '#e1e6df', lineClamp: 3, wordBreak: 'break-word', textWrap: 'balance' }}>{subtitle}</div>}
    </PortraitOgCard>
  );
}
