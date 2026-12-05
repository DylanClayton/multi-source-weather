/**
 * Crisp inline SVG weather icons for normalized condition keys.
 */

const ICONS = {
  clear: `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <circle cx="16" cy="16" r="6" fill="#f59e0b"/>
    <g stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round">
      <line x1="16" y1="3" x2="16" y2="6.5"/>
      <line x1="16" y1="25.5" x2="16" y2="29"/>
      <line x1="3" y1="16" x2="6.5" y2="16"/>
      <line x1="25.5" y1="16" x2="29" y2="16"/>
      <line x1="6.8" y1="6.8" x2="9.3" y2="9.3"/>
      <line x1="22.7" y1="22.7" x2="25.2" y2="25.2"/>
      <line x1="25.2" y1="6.8" x2="22.7" y2="9.3"/>
      <line x1="9.3" y1="22.7" x2="6.8" y2="25.2"/>
    </g>
  </svg>`,

  'partly-cloudy': `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="5" fill="#f59e0b"/>
    <g stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round">
      <line x1="12" y1="3" x2="12" y2="5"/>
      <line x1="3" y1="12" x2="5" y2="12"/>
      <line x1="5.6" y1="5.6" x2="7.2" y2="7.2"/>
      <line x1="18.4" y1="5.6" x2="16.8" y2="7.2"/>
    </g>
    <path d="M11 25h13a4.5 4.5 0 0 0 .8-8.93A6 6 0 0 0 13.3 14.5 4.5 4.5 0 0 0 11 25Z" fill="#94a3b8"/>
  </svg>`,

  cloudy: `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M9 24h14.5a5 5 0 0 0 .9-9.92A6.8 6.8 0 0 0 11.4 12a5.2 5.2 0 0 0-2.4 12Z" fill="#94a3b8"/>
  </svg>`,

  fog: `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M9 17h14a4 4 0 0 0 .7-7.94A5.8 5.8 0 0 0 12.6 7.5 4.2 4.2 0 0 0 9 17Z" fill="#94a3b8"/>
    <g stroke="#94a3b8" stroke-width="2" stroke-linecap="round">
      <line x1="6" y1="21" x2="26" y2="21"/>
      <line x1="9" y1="25" x2="23" y2="25"/>
    </g>
  </svg>`,

  drizzle: `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M9 19h14a4.2 4.2 0 0 0 .8-8.32A6 6 0 0 0 12.2 9a4.4 4.4 0 0 0-3.2 10Z" fill="#94a3b8"/>
    <g stroke="#38bdf8" stroke-width="2" stroke-linecap="round">
      <line x1="11" y1="22" x2="10" y2="25"/>
      <line x1="16" y1="22" x2="15" y2="25"/>
      <line x1="21" y1="22" x2="20" y2="25"/>
    </g>
  </svg>`,

  rain: `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M9 18h14a4.2 4.2 0 0 0 .8-8.32A6 6 0 0 0 12.2 8a4.4 4.4 0 0 0-3.2 10Z" fill="#64748b"/>
    <g stroke="#3b82f6" stroke-width="2.2" stroke-linecap="round">
      <line x1="11" y1="21" x2="9.5" y2="26"/>
      <line x1="16.5" y1="21" x2="15" y2="26"/>
      <line x1="22" y1="21" x2="20.5" y2="26"/>
    </g>
  </svg>`,

  'rain-heavy': `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M9 17.5h14a4.2 4.2 0 0 0 .8-8.32A6 6 0 0 0 12.2 7.5a4.4 4.4 0 0 0-3.2 10Z" fill="#475569"/>
    <g stroke="#2563eb" stroke-width="2.3" stroke-linecap="round">
      <line x1="9.5" y1="20.5" x2="7.5" y2="27"/>
      <line x1="14.5" y1="20.5" x2="12.5" y2="27"/>
      <line x1="19.5" y1="20.5" x2="17.5" y2="27"/>
      <line x1="24" y1="20.5" x2="22" y2="27"/>
    </g>
  </svg>`,

  sleet: `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M9 18h14a4.2 4.2 0 0 0 .8-8.32A6 6 0 0 0 12.2 8a4.4 4.4 0 0 0-3.2 10Z" fill="#64748b"/>
    <line x1="11" y1="21" x2="9.5" y2="26" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>
    <circle cx="16.5" cy="24" r="1.8" fill="#cbd5e1"/>
    <line x1="22" y1="21" x2="20.5" y2="26" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>
  </svg>`,

  snow: `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M9 18h14a4.2 4.2 0 0 0 .8-8.32A6 6 0 0 0 12.2 8a4.4 4.4 0 0 0-3.2 10Z" fill="#94a3b8"/>
    <g fill="#e2e8f0">
      <circle cx="10.5" cy="23" r="1.8"/>
      <circle cx="16" cy="25.5" r="1.8"/>
      <circle cx="21.5" cy="23" r="1.8"/>
    </g>
  </svg>`,

  storm: `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M9 17.5h14a4.2 4.2 0 0 0 .8-8.32A6 6 0 0 0 12.2 7.5a4.4 4.4 0 0 0-3.2 10Z" fill="#475569"/>
    <path d="M17 18.5 13 24h3.5l-1 5 5.5-6.5h-3.5l1.5-4Z" fill="#facc15"/>
  </svg>`,
};

export function weatherIcon(name) {
  return ICONS[name] || ICONS.cloudy;
}
