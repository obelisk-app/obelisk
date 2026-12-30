export default function ArcadePreview({ type, size }: { type: string; size: number }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" width={size} height={size} className="shrink-0 rounded-xl">
      <rect width="64" height="64" fill={type === 'stacker' ? '#18203a' : '#126655'} />
      {type === 'stacker' ? <>
        <path fill="#50d6f5" d="M7 45h49v11H7z" /><path fill="#aa88ff" d="M7 32h23V20h12v24H7z" />
        <path fill="#b4f953" d="M32 6h24v12H44V30H32z" /><path stroke="#18203a" strokeWidth="2" d="M19 30v28M31 5v53M43 4v52M5 44h50M5 31h40M30 18h29" />
      </> : type === 'pool' ? <>
        <circle cx="38" cy="27" r="21" fill="#101316" /><circle cx="38" cy="27" r="11" fill="#fff" />
        <circle cx="38" cy="24" r="3.3" stroke="black" strokeWidth="2" fill="none" /><circle cx="38" cy="31" r="3.8" stroke="black" strokeWidth="2" fill="none" />
        <circle cx="16" cy="48" r="12" fill="#fff7e4" /><circle cx="12" cy="43" r="4" fill="white" />
      </> : <>
        <g transform="rotate(-15 23 32)"><rect x="8" y="9" width="30" height="43" rx="4" fill="#fff9ea" /><circle cx="20" cy="27" r="8" fill="#e39821" /></g>
        <g transform="rotate(12 38 33)"><rect x="24" y="12" width="30" height="44" rx="4" stroke="#18594b" strokeWidth="2" fill="#fff9ea" /><path fill="#15457d" d="M39 17 43 23 41 39H48V42H41V50H37V42H30V39H37L35 23Z" /></g>
      </>}
    </svg>
  );
}
