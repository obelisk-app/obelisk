import { useId } from 'react';

/** One artboard keeps the lettering, skyline and vanishing point in
 * register at any preview width. Keep the lower left clear of profile photos. */
export default function ObeliskProfileCover({ name, tagline }: { name: string; tagline: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 1500 500" width="1500" height="500" style={{ width: '100%', height: 'auto', display: 'block' }}
      role="img" aria-label={`${name} · ${tagline}`} data-testid="profile-cover">
      <defs>
        <radialGradient id={`${id}-sky`} cx="74%" cy="62%" r="49%" gradientTransform="translate(0 -1.24) scale(1 3)">
          <stop stopColor="#67992b" />
          <stop offset=".28" stopColor="#283f17" />
          <stop offset=".65" stopColor="#0e170f" />
          <stop offset="1" stopColor="#080b0a" />
        </radialGradient>
        <linearGradient id={`${id}-sun`} x2="0" y2="1">
          <stop stopColor="#d8ff86" />
          <stop offset=".53" stopColor="#b4f953" />
          <stop offset="1" stopColor="#83ca29" />
        </linearGradient>
        <linearGradient id={`${id}-stone`} x2="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".72" stopColor="#f2f6e7" />
          <stop offset="1" stopColor="#a5b797" />
        </linearGradient>
        <linearGradient id={`${id}-shade`} x2="0" y2="1">
          <stop stopColor="#82927c" />
          <stop offset="1" stopColor="#233328" />
        </linearGradient>
        <linearGradient id={`${id}-fade`}>
          <stop stopColor="#080b0a" />
          <stop offset=".72" stopColor="#080b0a" stopOpacity=".97" />
          <stop offset="1" stopColor="#080b0a" stopOpacity="0" />
        </linearGradient>
        <pattern id={`${id}-windows`} width="31" height="24" patternUnits="userSpaceOnUse">
          <path fill="#ceff91" d="M1 2h4v3H1zM19 2h7v3h-7zM11 17h4v3h-4z" />
          <path fill="#698752" d="M1 10h6v3H1zM19 17h4v3h-4zM11 2h4v3h-4z" />
        </pattern>
        <pattern id={`${id}-stars`} width="349" height="167" patternUnits="userSpaceOnUse">
          <path stroke="#e5ffc3" strokeLinecap="round" strokeWidth="1.6" d="M12 47h.1M117 83h.1M204 14h.1M250 116h.1M318 62h.1M60 140h.1" />
          <path stroke="#a4d97c" d="M139 20h1M228 71h1M35 109h1M76 66h1M330 151h1M179 120h1" />
        </pattern>
        <path id={`${id}-buildings`} d="M605 400v-43h50v-37h26v24h22v-13h25v-16h33v48h24v-72h22v24h12v-51h5v-7h24v7h6v70h14v-28h24v-18h24v65h9v-20h34v38h44v29zm590 0v-42h29v-38h17v-18h14v18h12v-36h23v-15h22v61h18v-81h26v-29h6v-13h15v13h5v86h22v-43h31v16h12v-21h56v142z" />
      </defs>
      <path fill={`url(#${id}-sky)`} d="M0 0h1500v500H0z" />
      <path fill={`url(#${id}-stars)`} opacity=".53" d="M0 0h1500v384H0z" />
      <g fill="none" stroke="#bdff72">
        <circle cx="1110" cy="248" r="205" opacity=".18" />
        <circle cx="1110" cy="248" r="260" strokeDasharray="2 9" opacity=".44" />
        <circle cx="1110" cy="248" r="334" opacity=".1" />
        <path d="M721 364Q937 -68 1510 151M803 418Q1122 304 1411 -24M893 -8Q1233 69 1519 344" opacity=".38" />
      </g>
      <g fill="#b4f953">
        <circle cx="835" cy="204" r="4" /><circle cx="1315" cy="95" r="5" />
        <circle cx="1417" cy="253" r="3" /><circle cx="980" cy="16" r="3" />
      </g>
      <circle cx="1110" cy="248" r="168" fill={`url(#${id}-sun)`} />
      <path fill="#425f29" d="M828 403v-68h47v-99h14v26h29v32h15v-53h20v66h17v-36h21v51h25v-26h12v61h38v47zm327 0v-55h32v-52h21v24h10v-58h13v-9h11v48h19v-63h22v110h13v-88h21v-37h8v100h37v80z" />
      <use href={`#${id}-buildings`} fill="#172619" />
      <use href={`#${id}-buildings`} fill={`url(#${id}-windows)`} opacity=".35" />
      <path fill="#0a100d" d="M0 500V349h677v-36h33v31h33v-69h24v-6h8v6h10v78h21v-21h42v34h25v-70h7v-10h9v-15h4v15h9v10h7v50h25v-27h13v-7h9v7h13v39h12v-22h27v39h25v-17h28v41h94v-29h35v-23h12v-9h20v9h13v28h20v-44h21v-8h23v40h9v-61h14v-9h21v9h8v30h21v-28h22v-33h36v19h35v-61h33v261z" />
      <g fill="none" stroke="#8bb75d" strokeWidth="2">
        <path d="M748 281h33m-33 8h33m-33 8h14m116 10h25m-25 9h12m-12 9h25m-25 9h25m37 4h23m-23 8h23m40 9h15m200-1h8m44-17h32m-32 10h32m-32 10h19m32-43h33m-33 10h22m61-27h28m-28 9h28m29-45h21m-21 9h21m-21 9h21" opacity=".6" />
        <path d="M888 276v-23m477-46v-34m-158 162v-13m-83 32v-42" strokeWidth="1" />
      </g>
      <path fill="#090e0b" d="M0 389h1500v111H0z" />
      <g fill="none" stroke="#75ab43">
        <path d="M434 500l584-96m-367 96 383-96m-145 96 162-96m466 77-334-77m342 33-300-33m135 96-188-96" opacity=".42" />
        <path d="M676 415h824M596 429h904M514 454h986M421 492h1079" opacity=".16" />
        <path d="M634 477l384-73m490 71-314-71M855 505l194-101m323 107-198-107" strokeWidth="2" />
        <path d="M752 500l283-96m446 96-292-96" stroke="#c0ff58" strokeWidth="3" />
      </g>
      <path fill={`url(#${id}-fade)`} d="M0 0h925v500H0z" />
      <g stroke="#b4f953" strokeWidth="2" strokeDasharray="4 13 12 8 5 7">
        <path d="M838 388h205m139 0h320" /><path d="M904 394h125m175 0h297" opacity=".55" />
      </g>
      <g transform="translate(1110 0)">
        <path d="M-64 405h128l10 95H-74z" fill="#172319" />
        <path d="M-62 405H62L44 500h-88z" fill={`url(#${id}-shade)`} opacity=".19" />
        <path d="M-56 391H56v7h10v7H-66v-7h10z" fill="#56684c" />
        <path d="M0 391h56v7h10v7H0z" fill="#b8caaa" />
        <path d="M0 39l-28 42-18 310H0z" fill={`url(#${id}-shade)`} />
        <path d="M0 39l28 42 18 310H0z" fill={`url(#${id}-stone)`} />
        <path d="M0 39l-28 42L0 77z" fill="#acbda4" />
        <path d="M0 39l28 42L0 77z" fill="#fff" />
        <path d="M-15 92v12m30-12v12" stroke="#182519" strokeWidth="4" />
      </g>
      <text x="222" y="256" fill="#fafafa" fontSize="154" fontWeight="800" letterSpacing="-8">{name}</text>
      <text x="232" y="325" fill="#b4f953" fontSize="42" fontWeight="500" letterSpacing="-1.4">{tagline}</text>
    </svg>
  );
}
