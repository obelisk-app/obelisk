export function RelayHorizon({ accent }: { accent: string }) {
  return (
    <svg aria-hidden="true" data-testid="relay-horizon" viewBox="0 0 320 152" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full bg-lc-black" style={{ color: accent }}>
      <path fill="currentColor" opacity=".26" d="M0 0H320V152H0Z" />
      <g className="motion-safe:animate-pulse [animation-duration:6s]" fill="currentColor">
        <circle cx="247" cy="96" r="62" opacity=".16" />
        <circle cx="247" cy="96" r="45" opacity=".32" />
        <circle cx="247" cy="96" r="31" />
      </g>
      <path fill="currentColor" opacity=".65" d="M0 122 53 88 99 117 163 75 220 115 278 84 320 108V152H0Z" />
      <path fill="var(--color-lc-black)" opacity=".7" d="M0 102 86 133 141 107 199 129 291 99 320 107V152H0Z" />
      <path fill="currentColor" d="M234 128 238 80 246 67 254 80 258 128Z" />
      <path fill="black" opacity=".65" d="M246 67 254 80 258 128H246Z M0 128Q83 158 192 128T320 131V152H0Z" />
    </svg>
  );
}
