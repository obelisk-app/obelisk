import ObeliskTwoToneMark from '@/assets/brand/ObeliskTwoToneMark';
import { SITE_NAME } from '@/constants/seo/page';
import type { ProfileCardProps } from '@/utils/seo/cards';

/** Fixed portrait and line budgets keep user text inside the 1200x630 canvas. */
export default function ProfileOgCard({ title, subtitle, titleSize, label, picture, initial, identity, footer }: ProfileCardProps) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', width: '100%', height: '100%', padding: '36px 60px',
      backgroundColor: '#0c0f0e', backgroundImage: 'radial-gradient(circle at 20% 54%, #2c4220 0%, #0c0f0e 56%)',
      color: '#fafcf9', fontFamily: 'sans-serif',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', height: 88 }}>
        <ObeliskTwoToneMark width={96} height={96} leftFill="#b4f953" rightFill="#b4f953" style={{ marginLeft: -35, marginRight: -14 }} />
        <div style={{ fontSize: 60, fontWeight: 800, WebkitTextStroke: '2px #fafcf9', letterSpacing: -1.5 }}>{SITE_NAME}</div>
        <div style={{ flex: 1 }} />
        <div style={{ fontSize: 36, letterSpacing: 2, color: '#b4f953', textTransform: 'uppercase' }}>{label}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', flex: 1, gap: 46 }}>
        <div style={{
          display: 'flex', width: 354, height: 354, borderRadius: 177, border: '3px solid #b4f953',
          alignItems: 'center', justifyContent: 'center', backgroundColor: '#162115', color: '#b4f953', fontSize: 150,
        }}>
          {/* Satori embeds a server-normalized PNG directly in the drawing. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {picture ? <img src={picture} width={330} height={330} alt="" style={{ borderRadius: 165 }} /> : initial}
        </div>
        <div style={{ display: 'flex', width: 680, flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'block', fontSize: titleSize, fontWeight: 800, WebkitTextStroke: '2px #fafcf9', letterSpacing: -1.5, lineHeight: 1.09, lineClamp: 2, wordBreak: 'break-word' }}>{title}</div>
          {subtitle && <div style={{ display: 'block', fontSize: 44, lineHeight: 1.21, color: '#e1e6df', lineClamp: 3, wordBreak: 'break-word' }}>{subtitle}</div>}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', borderTop: '2px solid #364033', paddingTop: 16, fontSize: 34, color: '#c2cbbf' }}>
        <div style={{ display: 'block', fontSize: 44, color: '#e1e6df', maxWidth: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{identity}</div>
        <div style={{ flex: 1 }} />
        <div>{footer}</div>
      </div>
    </div>
  );
}
