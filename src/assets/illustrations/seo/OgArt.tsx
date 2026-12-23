import type { ReactElement } from 'react';
import type { OgIconName } from '@/utils/seo/cards';
import OgArtFrame from './OgArtFrame';

const lime = '#b4f953';
const mint = '#6fe7be';
const paper = '#efffda';
const gold = '#ffcf58';
const ink = '#10231f';
const line = { fill: 'none', stroke: ink, strokeWidth: 9, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Silhouettes stay distinct at the size of a link in a chat thread. */
const scenes: Record<OgIconName, ReactElement> = {
  landing: (
    <g>
      <circle cx="160" cy="144" r="92" fill={gold} />
      <path d="M42 189 Q125 143 278 195 L266 222 H56Z" fill={mint} />
      <path d="M42 190 Q172 228 278 178 L269 215 Q169 259 51 218Z" fill="#36875c" />
      <path d="M160 43 L183 74 L197 230 H123 L137 74Z" fill={ink} stroke={ink} strokeWidth="15" />
      <path d="M160 43 L137 74 L123 230 H160Z" fill="#80b845" />
      <path d="M160 43 L183 74 L197 230 H160Z" fill={lime} />
      <path d="M101 237 H219 M80 256 H240" {...line} stroke={paper} />
    </g>
  ),
  app: (
    <g>
      <path d="M149 122 H241 Q280 122 280 162 V203 Q280 235 245 235 L252 267 L202 235 H149 Q115 235 115 203 V162 Q115 122 149 122Z" fill={mint} />
      <path d="M79 65 H181 Q225 65 225 110 V147 Q225 192 181 192 H127 L65 234 L74 192 Q37 188 37 147 V110 Q37 65 79 65Z" fill={lime} stroke={ink} strokeWidth="9" />
      <path d="M86 128 H87 M131 128 H132 M176 128 H177" {...line} strokeWidth="20" />
    </g>
  ),
  voice: (
    <g>
      <rect x="119" y="42" width="82" height="147" rx="41" fill={lime} />
      <path d="M120 96 H141 M120 124 H141 M179 96 H200 M179 124 H200" {...line} />
      <path d="M83 141 A77 77 0 0 0 237 141 M160 219 V263 M124 265 H196" {...line} stroke={paper} strokeWidth="14" />
      <path d="M45 123 V146 M68 95 V120 M275 123 V146 M252 95 V120" {...line} stroke={mint} />
    </g>
  ),
  features: (
    <g>
      <path d="M81 57 H127 Q150 57 150 80 V120 Q150 141 127 141 H109 L76 162 V141 Q54 141 54 120 V80 Q54 57 81 57Z" fill={lime} />
      <path d="M82 99 H83 M102 99 H103 M122 99 H123" {...line} />
      <circle cx="221" cy="104" r="49" fill={mint} />
      <path d="M199 101 V107 M221 80 V128 M243 93 V115" {...line} />
      <path d="M107 166 L130 196 L154 211 L130 231 L106 265 L86 231 L58 211 L86 193Z" fill={gold} />
      <rect x="174" y="171" width="89" height="89" rx="22" fill={paper} />
      <path d="M199 195 H200 M237 195 H238 M218 215 H219 M199 235 H200 M237 235 H238" {...line} strokeWidth="12" />
    </g>
  ),
  desktop: (
    <g>
      <path d="M144 207 H176 L190 248 H130Z" fill={mint} />
      <rect x="39" y="69" width="242" height="157" rx="17" fill={paper} />
      <rect x="51" y="81" width="218" height="121" rx="8" fill={ink} />
      <path d="M105 250 H215" {...line} stroke={paper} strokeWidth="13" />
      <rect x="66" y="96" width="43" height="92" rx="10" fill="#34543a" />
      <path d="M87 113 H88 M87 142 H88 M87 170 H88" {...line} stroke={mint} strokeWidth="15" />
      <rect x="123" y="99" width="102" height="34" rx="13" fill={lime} />
      <rect x="171" y="149" width="83" height="34" rx="13" fill={mint} />
    </g>
  ),
  mobile: (
    <g>
      <rect x="82" y="34" width="143" height="250" rx="31" fill={mint} />
      <rect x="94" y="46" width="119" height="226" rx="21" fill={ink} />
      <path d="M139 63 H168 M132 255 H175" {...line} stroke={paper} />
      <path d="M64 93 H159 Q175 93 175 109 V136 Q175 152 159 152 H102 L75 174 V152 H64 Q48 152 48 136 V109 Q48 93 64 93Z" fill={lime} />
      <path d="M75 122 H146" {...line} />
      <path d="M156 160 H250 Q267 160 267 177 V200 Q267 217 250 217 H239 V238 L207 217 H156 Q139 217 139 200 V177 Q139 160 156 160Z" fill={paper} />
      <path d="M174 188 H175 M202 188 H203 M230 188 H231" {...line} strokeWidth="13" />
    </g>
  ),
  help: (
    <g>
      <path d="M160 44 C304 44 312 248 168 248 H134 L75 281 L87 226 C13 174 52 44 160 44Z" fill={lime} />
      <path d="M118 121 C118 70 204 67 204 118 C204 152 160 150 160 173" {...line} strokeWidth="22" />
      <circle cx="160" cy="207" r="13" fill={ink} />
      <path d="M239 80 L257 56 M257 101 L279 92" {...line} stroke={gold} />
    </g>
  ),
  helpLocalData: (
    <g>
      <path d="M62 88 H245 V217 C245 270 62 270 62 217Z" fill={mint} />
      <path d="M62 88 H245 V153 C245 204 62 204 62 153Z" fill="#4abb87" />
      <ellipse cx="153" cy="88" rx="92" ry="37" fill={paper} />
      <path d="M62 140 C62 192 245 192 245 140 M62 180 C62 232 245 232 245 180" {...line} />
      <circle cx="223" cy="214" r="52" fill={lime} stroke={ink} strokeWidth="8" />
      <path d="M199 215 L217 232 L245 197" {...line} />
    </g>
  ),
  support: (
    <g>
      <circle cx="160" cy="160" r="85" {...line} stroke={paper} strokeWidth="63" />
      <circle cx="160" cy="160" r="85" {...line} stroke={gold} strokeWidth="63" strokeDasharray="65 68.52" strokeDashoffset="32.5" strokeLinecap="butt" />
      <circle cx="160" cy="160" r="49" {...line} stroke={mint} />
      <circle cx="160" cy="160" r="125" {...line} stroke={mint} strokeWidth="4" />
    </g>
  ),
  privacy: (
    <g>
      <path d="M160 36 Q212 68 262 75 V147 Q262 232 160 283 Q58 232 58 147 V75 Q108 68 160 36Z" fill={mint} />
      <path d="M160 36 Q108 68 58 75 V147 Q58 232 160 283Z" fill={lime} />
      <path d="M128 143 V125 C128 78 192 78 192 125 V143" {...line} strokeWidth="17" />
      <rect x="106" y="133" width="108" height="78" rx="16" fill={ink} />
      <path d="M160 164 V182" {...line} stroke={paper} strokeWidth="15" />
    </g>
  ),
  terms: (
    <g>
      <path d="M73 43 H192 L241 92 V268 H73Z" fill={paper} />
      <path d="M192 43 L241 92 H192Z" fill={mint} />
      <path d="M102 90 H160 M102 126 H211 M102 161 H180 M102 232 L122 208 L128 228 L149 220" {...line} />
      <path d="M163 241 L171 207 L246 132 L272 158 L197 233Z" fill={gold} stroke={ink} strokeWidth="7" strokeLinejoin="round" />
      <path d="M226 153 L251 178" {...line} />
    </g>
  ),
  mediaKit: (
    <g>
      <rect x="58" y="71" width="203" height="166" rx="16" fill={mint} transform="rotate(-13 160 154)" />
      <rect x="53" y="79" width="214" height="171" rx="19" fill={paper} stroke={ink} strokeWidth="8" />
      <rect x="71" y="97" width="178" height="127" rx="7" fill="#254634" />
      <circle cx="205" cy="130" r="21" fill={gold} />
      <path d="M71 205 L135 131 L210 224 H71Z" fill={lime} />
      <path d="M142 224 L204 163 L249 206 V224Z" fill={mint} />
    </g>
  ),
  guides: (
    <g>
      <path d="M39 91 Q106 71 160 113 Q214 71 281 91 V246 Q209 228 160 264 Q111 228 39 246Z" fill={mint} />
      <path d="M53 70 Q109 53 160 96 Q211 53 267 70 V218 Q209 199 160 242 Q111 199 53 218Z" fill={paper} stroke={ink} strokeWidth="7" />
      <path d="M160 96 V240 M77 105 L132 119 M77 137 L132 151 M77 169 L132 183 M190 182 L240 169" {...line} />
      <path d="M194 72 Q215 61 238 62 V150 L215 133 L194 157Z" fill={gold} stroke={ink} strokeWidth="6" />
    </g>
  ),
  note: (
    <g>
      <path d="M88 63 H231 Q273 63 273 106 V181 Q273 225 231 225 H149 L81 272 L91 225 Q47 225 47 181 V106 Q47 63 88 63Z" fill={lime} />
      <path d="M88 109 H224 M88 144 H189 M88 179 H147" {...line} strokeWidth="12" />
      <path d="M188 244 L196 207 L254 149 L283 178 L225 236Z" fill={gold} stroke={ink} strokeWidth="8" strokeLinejoin="round" />
      <path d="M236 169 L263 196" {...line} />
    </g>
  ),
  tag: (
    <g>
      <path d="M78 123 H264 M55 204 H241" {...line} stroke={mint} strokeWidth="32" />
      <path d="M143 65 L93 257 M226 65 L176 257" {...line} stroke={lime} strokeWidth="32" />
      <path d="M76 123 H164 M151 204 H231" {...line} stroke={mint} strokeWidth="32" />
      <circle cx="257" cy="73" r="14" fill={gold} />
    </g>
  ),
  relay: (
    <g>
      <path d="M160 62 L61 229 H259Z M160 62 V158 L61 229 M160 158 L259 229" {...line} stroke={mint} />
      {[[160, 62], [61, 229], [259, 229]].map(([x, y]) => (
        <g key={x}><circle cx={x} cy={y} r="28" fill={ink} stroke={lime} strokeWidth="7" /><circle cx={x} cy={y} r="11" fill={paper} /></g>
      ))}
      <rect x="102" y="116" width="116" height="86" rx="14" fill={lime} stroke={ink} strokeWidth="8" />
      <path d="M106 159 H214 M126 138 H127 M126 180 H127 M162 138 H191 M162 180 H191" {...line} />
    </g>
  ),
};

export default function OgArt({ name }: { name: OgIconName }) {
  return <OgArtFrame>{scenes[name]}</OgArtFrame>;
}
