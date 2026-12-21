import type { ReactElement } from 'react';

// Small, text-free counterparts of the wide article heroes, keyed by heroComponent.
const lime = '#b4f953';
const mint = '#6fe7be';
const paper = '#efffda';
const gold = '#ffcf58';
const ink = '#10231f';
const line = { fill: 'none', stroke: lime, strokeWidth: 9, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

const scenes: Record<string, ReactElement> = {
  'admin-cli': (
    <g>
      <path d="M160 38 Q209 67 265 75 V146 Q265 232 160 286 Q55 232 55 146 V75 Q111 67 160 38Z" fill="#78bb44" />
      <path d="M160 38 Q111 67 55 75 V146 Q55 232 160 286Z" fill={lime} />
      <path d="M160 56 Q205 81 249 88 V146 Q249 221 160 268 Q71 221 71 146 V88 Q115 81 160 56Z" fill="#244932" />
      <path d="M160 56 Q205 81 249 88 V146 Q249 221 160 268Z" fill="#183729" />
      <circle cx="112" cy="140" r="17" fill={mint} /><circle cx="208" cy="140" r="17" fill={mint} />
      <path d="M86 178 Q112 141 138 178 L126 198 H98Z M234 178 Q208 141 182 178 L194 198 H222Z" fill={mint} />
      <circle cx="160" cy="129" r="30" fill={paper} stroke={ink} strokeWidth="7" />
      <path d="M110 205 C110 145 210 145 210 205 Q210 211 201 211 H119 Q110 211 110 205Z" fill={paper} stroke={ink} strokeWidth="7" />
      <circle cx="228" cy="216" r="45" fill={lime} stroke={ink} strokeWidth="8" />
      <path d="M208 216 L222 230 L248 202" {...line} stroke={ink} strokeWidth="11" />
    </g>
  ),
  'bitcoin-zaps': (
    <g>
      <path d="M89 90 H222 Q266 90 266 133 V184 Q266 227 222 227 H145 L80 270 L88 226 Q48 223 48 183 V133 Q48 90 89 90Z" fill="#315139" stroke={lime} strokeWidth="8" />
      <path d="M72 160 H87 M225 160 H242 M98 75 L83 55 M225 76 L241 56" {...line} stroke={paper} />
      <path d="M165 39 H225 L171 132 H222 L115 263 L140 174 H96Z" stroke={ink} strokeWidth="15" strokeLinejoin="round" fill={gold} />
      <path d="M165 39 H225 L171 132 H222 L115 263 L140 174 H96Z" fill={gold} />
      <path d="M165 39 H225 L96 174Z" fill="#fff5aa" />
    </g>
  ),
  'chain-reaction': (
    <g>
      <path d="M69 119 H251 M69 201 H251 M119 69 V251 M201 69 V251" {...line} stroke="#436b56" strokeWidth="5" />
      <path d="M96 94 L126 124 M224 94 L194 124 M96 226 L126 196 M224 226 L194 196" {...line} stroke={paper} />
      <path d="M160 34 V79 M141 62 L160 82 L179 62 M160 286 V241 M141 258 L160 238 L179 258 M34 160 H79 M62 141 L82 160 L62 179 M286 160 H241 M258 141 L238 160 L258 179" {...line} />
      {[[83, 83], [237, 237], [237, 83], [83, 237], [160, 130], [134, 177], [186, 177]].map(([x, y], i) => (
        <g key={i}><circle cx={x} cy={y} r="26" fill={i < 2 ? '#ff806e' : i < 4 ? mint : lime} stroke={ink} strokeWidth="4" /><circle cx={x - 7} cy={y - 8} r="7" fill={paper} /></g>
      ))}
    </g>
  ),
  'future-relays': (
    <g>
      <path d="M42 197 H76 M123 242 V277 M85 232 L60 257" {...line} stroke={gold} />
      <path d="M109 173 Q63 186 55 246 Q116 237 129 193Z" fill={gold} />
      <path d="M100 182 L79 222 L119 201Z" fill="#fff9c0" />
      <path d="M134 108 Q72 94 40 159 L101 161Z M203 177 Q219 239 151 271 L150 210Z" fill={mint} />
      <path d="M84 158 Q141 48 265 47 Q267 170 152 228Z" fill={paper} />
      <path d="M119 194 L265 47 Q267 170 152 228Z" fill={lime} />
      <path d="M191 60 Q224 47 265 47 Q265 86 252 122Z" fill="#57bf8b" />
      <circle cx="179" cy="133" r="30" fill={ink} /><circle cx="179" cy="133" r="19" fill={mint} />
      <path d="M168 134 L176 142 L190 125" {...line} stroke={ink} strokeWidth="6" />
    </g>
  ),
  'how-obelisk-works': (
    <g>
      <path d="M160 82 L70 223 H250Z" {...line} stroke={mint} strokeDasharray="9 17" />
      <rect x="99" y="42" width="122" height="47" rx="13" fill={paper} />
      <rect x="99" y="96" width="122" height="47" rx="13" fill={lime} />
      <path d="M119 66 H123 M119 120 H123 M162 66 H199 M162 120 H199" {...line} stroke={ink} />
      <circle cx="79" cy="225" r="45" fill={mint} stroke={ink} strokeWidth="6" />
      <circle cx="69" cy="215" r="11" {...line} stroke={ink} /><path d="M77 223 L98 244 M96 242 L103 235" {...line} stroke={ink} />
      <path d="M212 185 H263 Q284 185 284 206 V232 Q284 253 263 253 H235 L210 276 V253 Q192 253 192 232 V206 Q192 185 212 185Z" fill={lime} stroke={ink} strokeWidth="6" />
      <path d="M214 211 H261 M214 229 H245" {...line} stroke={ink} strokeWidth="7" />
    </g>
  ),
  'obelisk-bots': (
    <g>
      <path d="M160 62 V103" {...line} stroke={paper} /><circle cx="160" cy="57" r="18" fill={gold} />
      <rect x="29" y="137" width="262" height="62" rx="23" fill={mint} />
      <rect x="53" y="91" width="214" height="153" rx="52" fill={lime} stroke={ink} strokeWidth="8" />
      <rect x="57" y="95" width="206" height="132" rx="49" fill={paper} />
      <rect x="77" y="119" width="166" height="86" rx="39" fill={ink} />
      <path d="M112 150 V174 M208 150 V174 M144 167 Q160 187 176 167" {...line} strokeWidth="12" />
      <path d="M90 265 Q160 236 230 265 Q160 303 90 265Z" fill={mint} />
    </g>
  ),
  'quantum-safe': (
    <g>
      <ellipse cx="160" cy="167" rx="145" ry="55" transform="rotate(-34 160 167)" {...line} stroke={mint} strokeWidth="5" />
      <ellipse cx="160" cy="167" rx="145" ry="55" transform="rotate(34 160 167)" {...line} stroke={mint} strokeWidth="5" />
      <circle cx="49" cy="100" r="13" fill={paper} /><circle cx="274" cy="228" r="13" fill={gold} />
      <path d="M109 146 V104 A51 51 0 0 1 211 104 V146" {...line} stroke={paper} strokeWidth="20" />
      <rect x="70" y="124" width="180" height="124" rx="23" fill={lime} stroke={ink} strokeWidth="8" />
      <path d="M77 139 L160 201 L243 139 M77 232 L135 183 M243 232 L185 183" {...line} stroke={ink} />
      <circle cx="160" cy="188" r="28" fill={ink} /><path d="M160 183 V198" {...line} /><circle cx="160" cy="182" r="8" fill={lime} />
    </g>
  ),
  'run-your-own-relay': (
    <g>
      <path d="M79 59 Q20 119 79 179 M241 59 Q300 119 241 179" {...line} stroke={mint} />
      <path d="M108 82 Q70 119 108 156 M212 82 Q250 119 212 156" {...line} strokeWidth="13" />
      <path d="M94 266 L160 120 L226 266 M120 209 H200 M103 247 L180 177 M217 247 L140 177" {...line} stroke={paper} strokeWidth="11" />
      <path d="M76 268 H244" {...line} />
      <circle cx="160" cy="119" r="34" fill={lime} stroke={ink} strokeWidth="8" /><circle cx="160" cy="119" r="12" fill={paper} />
    </g>
  ),
  stacker: (
    <g>
      <path d="M117 50 V72 M160 35 V72 M203 50 V72" {...line} stroke={paper} strokeWidth="6" />
      {([
        [1, 0, lime], [2, 0, lime], [3, 0, lime], [2, 1, lime],
        [0, 3, mint], [1, 3, mint], [3, 3, gold], [4, 3, gold],
        [0, 4, mint], [1, 4, '#89aeff'], [2, 4, '#89aeff'], [3, 4, '#89aeff'], [4, 4, gold],
      ] as const).map(([x, y, color]) => (
        <g key={`${x}-${y}`} transform={`translate(${55 + 43 * x} ${77 + 38 * y})`}>
          <rect width="38" height="34" rx="6" fill={color} />
          <path d="M6 28 V6 H32" fill="none" stroke={paper} strokeWidth="4" opacity="0.58" />
        </g>
      ))}
      <path d="M160 162 V207 M146 195 L160 209 L174 195" {...line} strokeWidth="6" />
    </g>
  ),
  'swap-anything': (
    <g>
      {[[mint, '#258471'], ['#75d992', '#399865'], [lime, '#659d42'], [paper, '#88c759']].map(([top, side], i) => (
        <g key={side} transform={`translate(0 ${i * -39})`} stroke={ink} strokeWidth="6" strokeLinejoin="round">
          <path d="M48 210 L160 159 L272 210 V232 L160 284 L48 232Z" fill={side} />
          <path d="M48 210 L160 159 L272 210 L160 262Z" fill={top} />
        </g>
      ))}
      <path d="M120 86 H195 L179 72 M200 100 H125 L141 114" {...line} stroke={ink} strokeWidth="7" />
    </g>
  ),
  vesta: (
    <g>
      <path d="M160 29 L274 95 V226 L160 292 L46 226 V95Z" fill="#254a37" stroke={mint} strokeWidth="7" />
      <circle cx="207" cy="108" r="34" fill={gold} />
      <path d="M49 199 Q148 133 271 172 V224 L160 288 L49 224Z" fill="#76b842" />
      <path d="M49 179 Q170 178 241 240 L160 288 L49 224Z" fill={lime} />
      <path d="M81 139 L138 90 L194 139 V208 H81Z" fill={paper} stroke={ink} strokeWidth="7" />
      <path d="M66 148 L138 83 L209 148" {...line} stroke={ink} strokeWidth="15" />
      <path d="M118 211 V173 Q138 144 158 173 V211Z" fill={ink} />
      <rect x="176" y="168" width="82" height="82" rx="16" fill={gold} stroke={ink} strokeWidth="7" />
      <path d="M197 189 H198 M236 189 H237 M217 209 H218 M197 229 H198 M236 229 H237" {...line} stroke={ink} strokeWidth="12" />
    </g>
  ),
  wot: (
    <g>
      <circle cx="160" cy="160" r="110" fill="none" stroke="#507956" strokeWidth="5" />
      <path d="M160 46 L268 125 L227 252 H93 L52 125Z M160 46 V160 M52 125 L160 160 L268 125 M93 252 L160 160 L227 252" {...line} stroke={mint} strokeWidth="6" />
      {[[160, 46], [268, 125], [227, 252], [93, 252], [52, 125]].map(([x, y]) => (
        <g key={x}><circle cx={x} cy={y} r="25" fill={ink} stroke={lime} strokeWidth="6" /><circle cx={x} cy={y} r="10" fill={paper} /></g>
      ))}
      <circle cx="160" cy="160" r="54" fill={lime} stroke={ink} strokeWidth="7" />
      <circle cx="160" cy="143" r="17" fill={ink} /><path d="M128 187 C128 152 192 152 192 187Z" fill={ink} />
    </g>
  ),
  'what-is-obelisk': (
    <g>
      <path d="M143 144 H240 Q278 144 278 182 V215 Q278 249 244 249 L246 277 L203 249 H143 Q109 249 109 215 V182 Q109 144 143 144Z" fill={mint} />
      <path d="M90 57 H186 Q233 57 233 104 V158 Q233 205 186 205 H129 L70 248 L77 203 Q40 194 40 158 V104 Q40 57 90 57Z" fill={lime} stroke={ink} strokeWidth="9" />
      <path d="M136 77 L126 92 L120 179 H136Z" fill="#467134" /><path d="M136 77 L146 92 L152 179 H136Z" fill={ink} />
      <path d="M62 143 H80 M70 119 H88 M179 119 H200 M188 143 H206" {...line} stroke={ink} strokeWidth="7" />
    </g>
  ),
};

export default function GuideOgArt({ name }: { name: string }) {
  return (
    <svg width="330" height="330" viewBox="0 0 320 320">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#315036" /><stop offset="100%" stopColor="#081b1b" />
        </linearGradient>
      </defs>
      <circle cx="160" cy="160" r="160" fill="url(#sky)" />
      <path d="M83 30 L86 40 L96 43 L86 46 L83 56 L80 46 L70 43 L80 40Z M257 247 L260 256 L269 259 L260 262 L257 271 L254 262 L245 259 L254 256Z" fill={paper} />
      <path d="M217 32 H218 M99 283 H100 M300 165 H301 M20 146 H21" {...line} strokeWidth="6" />
      {Object.hasOwn(scenes, name) ? scenes[name] : scenes['what-is-obelisk']}
    </svg>
  );
}
