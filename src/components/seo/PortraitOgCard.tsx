import ObeliskTwoToneMark from '@/assets/brand/ObeliskTwoToneMark';
import { SITE_NAME } from '@/constants/seo/page';
import type { ReactNode } from 'react';

/** All previews share the 1200x630 frame, brand mark and 330px portrait. */
export default function PortraitOgCard({ label, portrait, detail, compactDetail, footer, children }: {
  label: string; portrait: ReactNode; detail: string; compactDetail?: boolean; footer: string; children: ReactNode;
}) {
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
          {portrait}
        </div>
        <div style={{ display: 'flex', width: 680, flexDirection: 'column', gap: 20 }}>
          {children}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', borderTop: '2px solid #364033', paddingTop: 16, fontSize: 34, color: '#c2cbbf' }}>
        <div style={{ display: 'block', fontSize: compactDetail ? 34 : 44, color: '#e1e6df', maxWidth: compactDetail ? 610 : 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{detail}</div>
        <div style={{ flex: 1 }} />
        <div>{footer}</div>
      </div>
    </div>
  );
}
