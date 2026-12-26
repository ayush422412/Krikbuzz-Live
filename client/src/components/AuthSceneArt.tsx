export function AuthSceneArt() {
  return (
    <svg
      viewBox="0 0 520 400"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none mx-auto w-full max-w-[490px] drop-shadow-[0_24px_48px_rgba(0,0,0,0.65)]"
    >
      <defs>
        <linearGradient id="as-bat-face" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#fff0cc" />
          <stop offset="45%" stopColor="#e6bd7a" />
          <stop offset="100%" stopColor="#b07b3a" />
        </linearGradient>
        <linearGradient id="as-grip" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#374151" />
          <stop offset="50%" stopColor="#111827" />
          <stop offset="100%" stopColor="#1f2937" />
        </linearGradient>
        <linearGradient id="as-stump" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#fae0a2" />
          <stop offset="42%" stopColor="#e0a44f" />
          <stop offset="85%" stopColor="#9e601e" />
          <stop offset="100%" stopColor="#6f3e10" />
        </linearGradient>
        <radialGradient id="as-ball" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ff6679" />
          <stop offset="32%" stopColor="#df1c37" />
          <stop offset="76%" stopColor="#8f0c21" />
          <stop offset="100%" stopColor="#4c040f" />
        </radialGradient>
        <radialGradient id="as-ball-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ff4d63" stopOpacity="0.6" />
          <stop offset="55%" stopColor="#f59e0b" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#ff4d63" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="as-ring" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#ff455b" stopOpacity="0" />
          <stop offset="28%" stopColor="#ff5f6d" stopOpacity="0.92" />
          <stop offset="68%" stopColor="#ff9a5a" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#ff455b" stopOpacity="0" />
        </linearGradient>
        <filter id="as-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="as-soft-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#000000" floodOpacity="0.55" />
        </filter>
      </defs>

      {/* Impact ground shadow & warm glow */}
      <ellipse cx="262" cy="348" rx="190" ry="26" fill="#000000" opacity="0.55" />
      <circle cx="272" cy="212" r="118" fill="url(#as-ball-glow)" />

      {/* Back red orbit ring behind stumps */}
      <path
        d="M84 226 C115 165, 360 142, 422 198"
        stroke="url(#as-ring)"
        strokeWidth="5"
        strokeLinecap="round"
        opacity="0.65"
        filter="url(#as-glow)"
      />

      {/* Flying wooden stumps */}
      <g filter="url(#as-soft-shadow)">
        <g transform="rotate(-18 228 338)">
          <rect x="218" y="132" width="18" height="214" rx="9" fill="url(#as-stump)" />
          <ellipse cx="227" cy="135" rx="8" ry="3.2" fill="#fff0c4" opacity="0.8" />
        </g>
        <g transform="rotate(4 316 336)">
          <rect x="307" y="114" width="18" height="230" rx="9" fill="url(#as-stump)" />
          <ellipse cx="316" cy="117" rx="8" ry="3.2" fill="#fff0c4" opacity="0.85" />
        </g>
        <g transform="rotate(20 398 336)">
          <rect x="389" y="128" width="18" height="216" rx="9" fill="url(#as-stump)" />
          <ellipse cx="398" cy="131" rx="8" ry="3.2" fill="#fff0c4" opacity="0.8" />
        </g>
      </g>

      {/* Flying bails */}
      <g filter="url(#as-glow)">
        <g transform="translate(262 84) rotate(-22)">
          <rect x="-32" y="-7" width="64" height="14" rx="7" fill="#ecc479" />
          <circle cx="-22" cy="0" r="8" fill="#fae2ad" />
          <circle cx="22" cy="0" r="8" fill="#fae2ad" />
        </g>
        <g transform="translate(362 92) rotate(24)">
          <rect x="-30" y="-6.5" width="60" height="13" rx="6.5" fill="#ecc479" />
          <circle cx="-20" cy="0" r="7.5" fill="#fae2ad" />
          <circle cx="20" cy="0" r="7.5" fill="#fae2ad" />
        </g>
      </g>

      {/* Cricket bat on left */}
      <g transform="rotate(-17 156 260)" filter="url(#as-soft-shadow)">
        <rect x="142" y="28" width="22" height="106" rx="8" fill="url(#as-grip)" />
        <path d="M142 52h22m-22 14h22m-22 14h22m-22 14h22m-22 14h22" stroke="#64748b" strokeWidth="1.5" opacity="0.45" />
        <path d="M126 142 Q153 122 180 142 L184 328 Q184 342 170 344 L136 344 Q122 342 122 328 Z" fill="url(#as-bat-face)" />
        <path d="M153 134 L153 340" stroke="#996324" strokeWidth="2.5" opacity="0.35" />
        <path d="M127 144 Q153 127 179 144" stroke="#fff7df" strokeWidth="2" opacity="0.55" fill="none" />
      </g>

      {/* Foreground 3D crimson cricket ball */}
      <g transform="translate(268 214)" filter="url(#as-soft-shadow)">
        <circle cx="0" cy="0" r="46" fill="url(#as-ball)" />
        <path d="M-36 -28 C-12 -18, 18 6, 38 29" stroke="#530410" strokeWidth="7" opacity="0.52" />
        <path d="M-32 -32 C-8 -22, 22 2, 41 25" stroke="#fff7ed" strokeWidth="2.4" strokeDasharray="4 3" opacity="0.95" />
        <path d="M-39 -23 C-15 -13, 15 11, 34 34" stroke="#fff7ed" strokeWidth="2.4" strokeDasharray="4 3" opacity="0.95" />
        <ellipse cx="-14" cy="-18" rx="18" ry="12" fill="#ffffff" opacity="0.36" transform="rotate(-18 -14 -18)" />
      </g>

      {/* Front fiery red speed ring wrapping ball */}
      <path
        d="M84 226 C118 282, 348 278, 422 198"
        stroke="url(#as-ring)"
        strokeWidth="6.5"
        strokeLinecap="round"
        filter="url(#as-glow)"
      />
      <path
        d="M112 246 C172 284, 312 282, 396 226"
        stroke="#ffe2d1"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.72"
      />

      {/* Dust sparks / impact specks */}
      <g fill="#fde68a">
        <circle cx="195" cy="184" r="2.2" opacity="0.85" />
        <circle cx="348" cy="162" r="2.6" opacity="0.8" />
        <circle cx="418" cy="248" r="2" opacity="0.75" />
        <circle cx="122" cy="296" r="2.4" opacity="0.65" />
        <circle cx="364" cy="306" r="1.8" opacity="0.7" />
        <circle cx="298" cy="70" r="2.5" opacity="0.75" />
      </g>
    </svg>
  );
}
