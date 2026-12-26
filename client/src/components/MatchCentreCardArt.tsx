export function CardBackArt() {
  return (
    <svg
      viewBox="0 0 640 400"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    >
      <defs>
        <linearGradient id="mc-turf-base" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#6eb84f" />
          <stop offset="55%" stopColor="#4c9235" />
          <stop offset="100%" stopColor="#326925" />
        </linearGradient>
        <linearGradient id="mc-turf-stripe" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8ed462" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#4b8d32" stopOpacity="0.1" />
        </linearGradient>
        <linearGradient id="mc-stump-wood" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#f8cc77" />
          <stop offset="38%" stopColor="#e6a343" />
          <stop offset="76%" stopColor="#c77d24" />
          <stop offset="100%" stopColor="#8a5014" />
        </linearGradient>
        <linearGradient id="mc-swoosh" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="40%" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#e2ffd0" stopOpacity="0.06" />
        </linearGradient>
        <filter id="mc-bail-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id="mc-mound-clip">
          <path d="M-20 330 Q300 246 660 314 L660 420 L-20 420 Z" />
        </clipPath>
      </defs>

      {/* Soft motion swooshes behind title */}
      <path d="M-10 190 Q150 118 330 165 T660 155" stroke="url(#mc-swoosh)" strokeWidth="14" fill="none" strokeLinecap="round" opacity="0.28" />
      <path d="M30 232 Q190 192 340 248 T650 220" stroke="url(#mc-swoosh)" strokeWidth="5" fill="none" strokeLinecap="round" opacity="0.32" />

      {/* Green curved pitch mound */}
      <g clipPath="url(#mc-mound-clip)">
        <rect x="-20" y="240" width="680" height="180" fill="url(#mc-turf-base)" />
        <path d="M-10 385 L230 262 L305 262 L135 410 Z" fill="url(#mc-turf-stripe)" />
        <path d="M235 410 L360 262 L440 262 L385 410 Z" fill="url(#mc-turf-stripe)" />
        <path d="M475 410 L515 265 L615 275 L645 410 Z" fill="url(#mc-turf-stripe)" />
        <ellipse cx="355" cy="368" rx="185" ry="26" fill="#234f18" opacity="0.28" />
      </g>
      <path d="M-20 330 Q300 246 660 314" stroke="#b9f28c" strokeWidth="2" fill="none" opacity="0.5" />

      {/* Three wooden stumps (behind text/ball) */}
      <g>
        {/* Left stump */}
        <g transform="rotate(-7.5 316 392)">
          <rect x="307" y="128" width="17" height="270" rx="8.5" fill="url(#mc-stump-wood)" />
          <ellipse cx="315.5" cy="131" rx="7.5" ry="3.2" fill="#fde3a8" opacity="0.8" />
        </g>
        {/* Middle stump */}
        <g transform="rotate(1.5 390 392)">
          <rect x="382" y="114" width="17" height="284" rx="8.5" fill="url(#mc-stump-wood)" />
          <ellipse cx="390.5" cy="117" rx="7.5" ry="3.2" fill="#fde3a8" opacity="0.85" />
        </g>
        {/* Right stump */}
        <g transform="rotate(9.5 478 392)">
          <rect x="469" y="132" width="17" height="266" rx="8.5" fill="url(#mc-stump-wood)" />
          <ellipse cx="477.5" cy="135" rx="7.5" ry="3.2" fill="#fde3a8" opacity="0.8" />
        </g>
      </g>

      {/* Flying glowing bails */}
      <g filter="url(#mc-bail-glow)">
        <g transform="translate(335 76) rotate(-17)">
          <rect x="-32" y="-6.5" width="64" height="13" rx="6.5" fill="#fff3b0" />
          <circle cx="-21" cy="0" r="7.5" fill="#fde68a" />
          <circle cx="21" cy="0" r="7.5" fill="#fde68a" />
          <rect x="-12" y="-4" width="24" height="8" rx="4" fill="#fffbeb" />
        </g>
        <g transform="translate(454 88) rotate(22)">
          <rect x="-30" y="-6.5" width="60" height="13" rx="6.5" fill="#fff3b0" />
          <circle cx="-19" cy="0" r="7.5" fill="#fde68a" />
          <circle cx="19" cy="0" r="7.5" fill="#fde68a" />
          <rect x="-11" y="-4" width="22" height="8" rx="4" fill="#fffbeb" />
        </g>
      </g>

      {/* Subtle golden sparks near flying bails */}
      <g fill="#fff8c5">
        <circle cx="288" cy="86" r="2.2" opacity="0.8" />
        <circle cx="384" cy="54" r="2.8" opacity="0.7" />
        <circle cx="406" cy="100" r="1.8" opacity="0.85" />
        <circle cx="508" cy="106" r="2.4" opacity="0.75" />
      </g>
    </svg>
  );
}

export function CardFrontBallArt() {
  return (
    <svg
      viewBox="0 0 640 400"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    >
      <defs>
        <radialGradient id="hero-ball-body" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#ff5f74" />
          <stop offset="28%" stopColor="#eb1e3b" />
          <stop offset="72%" stopColor="#a70d25" />
          <stop offset="100%" stopColor="#5d0413" />
        </radialGradient>
        <radialGradient id="hero-ball-gloss" cx="32%" cy="24%" r="32%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ball-trail-grad" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.65" />
          <stop offset="60%" stopColor="#dfffe0" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#dfffe0" stopOpacity="0" />
        </linearGradient>
        <filter id="ball-drop-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="-8" dy="14" stdDeviation="12" floodColor="#1c080c" floodOpacity="0.48" />
        </filter>
      </defs>

      {/* Motion trail sweeping right from the ball */}
      <path d="M350 245 Q440 282 548 270" stroke="url(#ball-trail-grad)" strokeWidth="18" fill="none" strokeLinecap="round" opacity="0.55" />
      <path d="M354 275 Q448 308 566 286" stroke="url(#ball-trail-grad)" strokeWidth="9" fill="none" strokeLinecap="round" opacity="0.42" />
      <path d="M342 294 Q425 322 518 310" stroke="url(#ball-trail-grad)" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.35" />

      {/* 3D Cricket Ball overlapping right side of title & stumps */}
      <g filter="url(#ball-drop-shadow)" transform="translate(304 264)">
        <circle cx="0" cy="0" r="61" fill="url(#hero-ball-body)" />
        {/* Curved seam shadow */}
        <path d="M-47 -37 C-16 -24, 24 8, 49 38" stroke="#610514" strokeWidth="9" fill="none" opacity="0.48" />
        {/* Outer seam stitches */}
        <path d="M-42 -42 C-12 -28, 28 5, 53 33" stroke="#fff7ed" strokeWidth="3" strokeDasharray="5 4" fill="none" opacity="0.96" />
        <path d="M-51 -31 C-21 -17, 19 16, 44 44" stroke="#fff7ed" strokeWidth="3" strokeDasharray="5 4" fill="none" opacity="0.96" />
        {/* Center seam line */}
        <path d="M-46.5 -36.5 C-16.5 -22.5, 23.5 10.5, 48.5 38.5" stroke="#fff7ed" strokeWidth="1.5" strokeDasharray="2 3" fill="none" opacity="0.88" />
        <path d="M-54 -25 C-24 -10, 16 23, 39 50" stroke="#7f1d1d" strokeWidth="1.2" fill="none" opacity="0.55" />
        {/* Glossy highlight */}
        <ellipse cx="-16" cy="-24" rx="26" ry="18" fill="url(#hero-ball-gloss)" transform="rotate(-18 -16 -24)" />
        <circle cx="0" cy="0" r="61" fill="none" stroke="rgba(255,210,210,0.22)" strokeWidth="1.2" />
      </g>
    </svg>
  );
}
