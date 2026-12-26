/**
 * Crisp inline SVG icons and Kali Linux desktop wallpapers (using the user's
 * uploaded HACKRUN crimson cyberpunk wallpaper as default + optional Kali themes).
 */

export const KALI_DRAGON_IMG = `<img src="../textures/kali_logo.png" class="kali-logo-img" alt="Kali" draggable="false" />`;

export const ICONS = {
  kali: KALI_DRAGON_IMG,
  terminal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2.5" fill="#0c0f16" stroke="#ef232d"/><polyline points="6 9 10 12 6 15" stroke="#ff5e66"/><line x1="12" y1="15" x2="17" y2="15" stroke="#f8fafc"/></svg>`,
  folder: `<svg viewBox="0 0 24 24" fill="none"><path d="M2 6.5A2.5 2.5 0 0 1 4.5 4H9l2 2.2h8.5A2.5 2.5 0 0 1 22 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5v-11Z" fill="#2c63b8"/><path d="M2 9.2h20v8.3a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5V9.2Z" fill="#468af5"/></svg>`,
  folderHome: `<svg viewBox="0 0 24 24" fill="none"><path d="M2 6.5A2.5 2.5 0 0 1 4.5 4H9l2 2.2h8.5A2.5 2.5 0 0 1 22 8.7v8.8a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5v-11Z" fill="#991b1b"/><path d="M2 9.2h20v8.3a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5V9.2Z" fill="#dc2626"/><path d="M12 11.2l-3.6 2.8h1.1v3h5v-3h1.1L12 11.2Z" fill="#fee2e2"/></svg>`,
  drive: `<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="2.2" fill="#232833" stroke="#64748b" stroke-width="1.3"/><rect x="5" y="13" width="14" height="5" rx="1" fill="#0d1118"/><circle cx="16.5" cy="15.5" r="1" fill="#22c55e"/><line x1="7" y1="15.5" x2="12" y2="15.5" stroke="#475569" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" stroke="#94a3b8" stroke-width="1.8" stroke-linecap="round"/><path d="M6.5 7l1 12a2 2 0 0 0 2 1.8h5a2 2 0 0 0 2-1.8l1-12" fill="#334155" stroke="#94a3b8" stroke-width="1.4"/><line x1="10" y1="11" x2="10" y2="16.5" stroke="#cbd5e1" stroke-width="1.4" stroke-linecap="round"/><line x1="14" y1="11" x2="14" y2="16.5" stroke="#cbd5e1" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  fileText: `<svg viewBox="0 0 24 24" fill="none"><path d="M6 3h8l4 4v13a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 20V4.5A1.5 1.5 0 0 1 6 3Z" fill="#e2e8f0"/><path d="M14 3v4h4" fill="#94a3b8"/><line x1="8" y1="11" x2="16" y2="11" stroke="#475569" stroke-width="1.5" stroke-linecap="round"/><line x1="8" y1="14.2" x2="16" y2="14.2" stroke="#475569" stroke-width="1.5" stroke-linecap="round"/><line x1="8" y1="17.4" x2="13" y2="17.4" stroke="#64748b" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  fileCode: `<svg viewBox="0 0 24 24" fill="none"><path d="M6 3h8l4 4v13a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 20V4.5A1.5 1.5 0 0 1 6 3Z" fill="#1e293b" stroke="#38bdf8" stroke-width="1.2"/><path d="M14 3v4h4" fill="#0ea5e9" opacity="0.65"/><polyline points="10 12 8 14 10 16" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><polyline points="14 12 16 14 14 16" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  fileImage: `<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="2" fill="#1e293b" stroke="#f43f5e" stroke-width="1.3"/><circle cx="8.5" cy="9.5" r="1.8" fill="#fbbf24"/><path d="M4.5 17.5l4.8-5 3.6 3.5 2.5-2.6 4.1 4.1H4.5Z" fill="#ef4444"/></svg>`,
  browser: `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" fill="#0f2544" stroke="#38bdf8" stroke-width="1.8"/><ellipse cx="12" cy="12" rx="4" ry="8.8" stroke="#60a5fa" stroke-width="1.3"/><line x1="3.4" y1="9.5" x2="20.6" y2="9.5" stroke="#60a5fa" stroke-width="1.2"/><line x1="3.4" y1="14.5" x2="20.6" y2="14.5" stroke="#60a5fa" stroke-width="1.2"/></svg>`,
  editor: `<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2" fill="#1e293b" stroke="#60a5fa" stroke-width="1.4"/><line x1="7.5" y1="8" x2="16.5" y2="8" stroke="#93c5fd" stroke-width="1.4" stroke-linecap="round"/><line x1="7.5" y1="12" x2="16.5" y2="12" stroke="#64748b" stroke-width="1.4" stroke-linecap="round"/><line x1="7.5" y1="16" x2="13" y2="16" stroke="#64748b" stroke-width="1.4" stroke-linecap="round"/><path d="M13.5 17.5l5.2-5.2 2 2-5.2 5.2-2.6.6.6-2.6Z" fill="#38bdf8"/></svg>`,
  vnc: `<svg viewBox="0 0 24 24" fill="none"><rect x="2.5" y="4" width="19" height="13" rx="2" fill="#0c1527" stroke="#f43f5e" stroke-width="1.6"/><path d="M8 20h8M12 17v3" stroke="#94a3b8" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="10.5" r="3" stroke="#38bdf8" stroke-width="1.5"/><circle cx="12" cy="10.5" r="1.1" fill="#f43f5e"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="#cbd5e1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z"/></svg>`,
  wifi: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 8.8a15 15 0 0 1 20 0"/><path d="M5.5 12.6a10 10 0 0 1 13 0"/><path d="M9 16.4a5 5 0 0 1 6 0"/><circle cx="12" cy="19.6" r="1.2" fill="currentColor" stroke="none"/></svg>`,
  wifiOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 8.8a15 15 0 0 1 20 0" opacity="0.35"/><path d="M5.5 12.6a10 10 0 0 1 13 0" opacity="0.35"/><line x1="3" y1="3" x2="21" y2="21" stroke="#f87171"/></svg>`,
  volume: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.8a9 9 0 0 1 0 12.4"/></svg>`,
  battery: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="7" width="17" height="10" rx="2"/><path d="M21 10.5v3" stroke-linecap="round"/><rect x="4" y="9" width="11" height="6" rx="1" fill="#4ade80" stroke="none"/></svg>`,
  power: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v9"/><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M12 2l7 3v6c0 5.2-3.1 9.5-7 11-3.9-1.5-7-5.8-7-11V5l7-3Z"/><path d="M9 12l2 2 4-4" stroke-linecap="round"/></svg>`,
};

function encodeSvg(svg) {
  const encoded = encodeURIComponent(svg.trim()).replace(/'/g, '%27');
  return `url("data:image/svg+xml;charset=utf-8,${encoded}")`;
}

export const KALI_WALLPAPERS = {
  hackrun: {
    name: 'HACKRUN Crimson',
    css: 'url("../textures/hackrun_wallpaper.jpg")',
  },
  dragon: {
    name: 'Kali Dragon Blue',
    css: encodeSvg(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
  <defs>
    <radialGradient id="g1" cx="52%" cy="46%" r="58%">
      <stop offset="0%" stop-color="#194a96"/>
      <stop offset="48%" stop-color="#0b1f44"/>
      <stop offset="100%" stop-color="#040812"/>
    </radialGradient>
    <linearGradient id="drag" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#60b0ff" stop-opacity="0.95"/>
      <stop offset="55%" stop-color="#2563eb" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="#0c2a6b" stop-opacity="0.65"/>
    </linearGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="16" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect width="1600" height="900" fill="url(#g1)"/>
  <circle cx="800" cy="435" r="245" fill="none" stroke="#38bdf8" stroke-opacity="0.12" stroke-width="1.5" stroke-dasharray="14 10"/>
  <g transform="translate(590,210) scale(6.6)" filter="url(#glow)">
    <path d="M51 11c-5.5 2.2-10.4 6.1-13.8 10.6-3.7-1.4-8.3-1.2-12.5 1-3.1 1.6-6.2 4.6-8.3 8.1 3.4-1.8 6.8-2.4 10-1.8-4.5 2.7-8.1 7.3-10.2 12.6-1.5 3.8-2.1 7.8-1.9 11.4 2.4-4.7 5.7-8.8 9.6-11.8-1.1 3.5-1.2 7.2-.2 10.7 2.8-5.1 7.2-9.2 12.4-11.6 3.7-1.7 7.8-2.4 11.6-2-2.6-2.8-6-4.7-9.8-5.3 4.5-1.5 9.2-1.1 13.3.7-1.5-4.3-4.6-8-8.6-10.4 3.4-1.1 6.9-.9 10.1.2-1.3-3.5-3.9-6.4-7.2-8.2 2.4-2.1 4.1-4.8 5.5-8.8Z" fill="url(#drag)"/>
  </g>
  <text x="800" y="728" text-anchor="middle" fill="#93c5fd" fill-opacity="0.34" font-family="system-ui,Segoe UI,sans-serif" font-size="22" font-weight="600" letter-spacing="10">KALI LINUX</text>
</svg>`),
  },
  stealth: {
    name: 'Kali Obsidian',
    css: encodeSvg(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
  <defs>
    <radialGradient id="sg" cx="50%" cy="44%" r="60%">
      <stop offset="0%" stop-color="#1e2433"/>
      <stop offset="65%" stop-color="#0a0c12"/>
      <stop offset="100%" stop-color="#030406"/>
    </radialGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#sg)"/>
  <g transform="translate(615,235) scale(5.8)" opacity="0.24">
    <path d="M51 11c-5.5 2.2-10.4 6.1-13.8 10.6-3.7-1.4-8.3-1.2-12.5 1-3.1 1.6-6.2 4.6-8.3 8.1 3.4-1.8 6.8-2.4 10-1.8-4.5 2.7-8.1 7.3-10.2 12.6-1.5 3.8-2.1 7.8-1.9 11.4 2.4-4.7 5.7-8.8 9.6-11.8-1.1 3.5-1.2 7.2-.2 10.7 2.8-5.1 7.2-9.2 12.4-11.6 3.7-1.7 7.8-2.4 11.6-2-2.6-2.8-6-4.7-9.8-5.3 4.5-1.5 9.2-1.1 13.3.7-1.5-4.3-4.6-8-8.6-10.4 3.4-1.1 6.9-.9 10.1.2-1.3-3.5-3.9-6.4-7.2-8.2 2.4-2.1 4.1-4.8 5.5-8.8Z" fill="#e2e8f0"/>
  </g>
</svg>`),
  },
};
