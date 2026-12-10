import { weatherIcon } from './icons.js';
import { renderHourlyChart } from './chart.js';
import { POPULAR_CITIES, searchLocations } from './geocode.js';
import { buildConsensus, getMultiSourceWeather } from './weather.js';

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const ALL_SOURCE_IDS = ['ecmwf', 'gfs', 'nws', 'metno', 'icon'];

function loadEnabledSources() {
  const saved = loadJsonStorage('skyblend_enabled_sources', null);
  if (Array.isArray(saved) && saved.length > 0) {
    return new Set(saved.filter((id) => ALL_SOURCE_IDS.includes(id)));
  }
  return new Set(ALL_SOURCE_IDS);
}

const state = {
  unit: localStorage.getItem('skyblend_unit') || 'F',
  theme: localStorage.getItem('skyblend_theme') || 'system',
  metric: 'temp',
  daypartIndex: 0,
  favorites: loadJsonStorage('skyblend_favorites', []),
  cities: POPULAR_CITIES,
  currentLocation: null,
  data: null,
  enabledSources: loadEnabledSources(),
  searchResults: [],
  searchHighlight: -1,
  loadSeq: 0,
};

const els = {
  quickCities: document.getElementById('quick-cities'),
  cityInput: document.getElementById('city-input'),
  searchResults: document.getElementById('search-results'),
  searchForm: document.getElementById('search-form'),
  geoBtn: document.getElementById('geo-btn'),
  refreshBtn: document.getElementById('refresh-btn'),
  unitF: document.getElementById('unit-f'),
  unitC: document.getElementById('unit-c'),
  themeBtn: document.getElementById('theme-btn'),
  themeIcon: document.getElementById('theme-icon'),
  banner: document.getElementById('status-banner'),
  srAnnounce: document.getElementById('sr-announce'),
  alerts: document.getElementById('alerts-section'),
  hero: document.getElementById('hero-section'),
  daypartSection: document.getElementById('daypart-section'),
  daypartSummary: document.getElementById('daypart-summary'),
  daypartSwitcher: document.getElementById('daypart-switcher'),
  daypartGrid: document.getElementById('daypart-grid'),
  sourcePills: document.getElementById('source-pills'),
  sourcesGrid: document.getElementById('sources-grid'),
  hourlyHeading: document.getElementById('hourly-heading'),
  hourlySub: document.getElementById('hourly-sub'),
  hourlyResetBtn: document.getElementById('hourly-reset-btn'),
  metricSwitcher: document.getElementById('metric-switcher'),
  hourlyStrip: document.getElementById('hourly-strip'),
  hourlyChart: document.getElementById('hourly-chart'),
  dailyTable: document.getElementById('daily-table'),
};

function locationKey(loc) {
  return `${Number(loc.lat).toFixed(2)},${Number(loc.lon).toFixed(2)}`;
}

function isFavorite(loc) {
  if (!loc) return false;
  const k = locationKey(loc);
  return state.favorites.some((f) => locationKey(f) === k);
}

function toggleFavorite(loc) {
  if (!loc) return;
  const k = locationKey(loc);
  if (isFavorite(loc)) {
    state.favorites = state.favorites.filter((f) => locationKey(f) !== k);
  } else {
    state.favorites = [
      {
        name: loc.name,
        admin1: loc.admin1 || '',
        country: loc.country || '',
        lat: loc.lat,
        lon: loc.lon,
      },
      ...state.favorites,
    ].slice(0, 8);
  }
  localStorage.setItem('skyblend_favorites', JSON.stringify(state.favorites));
  renderQuickCities();
  renderHero();
}

function syncUrl(loc) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('city', loc.name);
    url.searchParams.set('lat', Number(loc.lat).toFixed(4));
    url.searchParams.set('lon', Number(loc.lon).toFixed(4));
    const region = [loc.admin1, loc.country].filter(Boolean).join(', ');
    if (region) url.searchParams.set('region', region);
    else url.searchParams.delete('region');
    window.history.replaceState({}, '', url);
  } catch {
    // ignore in restricted contexts
  }
}

function getInitialLocation() {
  try {
    const params = new URLSearchParams(window.location.search);
    const lat = Number(params.get('lat'));
    const lon = Number(params.get('lon'));
    const city = params.get('city');
    if (city && !Number.isNaN(lat) && !Number.isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      return { name: city, admin1: '', country: params.get('region') || '', lat, lon };
    }
  } catch {
    // ignore
  }
  const saved = loadJsonStorage('skyblend_last_location', null);
  if (saved && typeof saved.lat === 'number' && typeof saved.lon === 'number') {
    return saved;
  }
  return state.cities[0];
}

function getActiveConsensus() {
  if (!state.data?.sources) return null;
  return buildConsensus(state.data.sources, state.enabledSources);
}

function formatTemp(tempC, withUnit = true) {
  if (typeof tempC !== 'number' || Number.isNaN(tempC)) return '—';
  const val = state.unit === 'F' ? (tempC * 9) / 5 + 32 : tempC;
  return `${Math.round(val)}°${withUnit ? state.unit : ''}`;
}

function formatDelta(deltaC) {
  if (typeof deltaC !== 'number' || Number.isNaN(deltaC)) return '—';
  const val = state.unit === 'F' ? (deltaC * 9) / 5 : deltaC;
  const rounded = Math.round(val * 10) / 10;
  if (Math.abs(rounded) < 0.2) return 'On avg';
  return `${rounded > 0 ? '+' : ''}${rounded}°${state.unit}`;
}

function formatSpread(spreadC) {
  if (typeof spreadC !== 'number' || Number.isNaN(spreadC)) return '—';
  const half = (state.unit === 'F' ? (spreadC * 9) / 5 : spreadC) / 2;
  return `±${half.toFixed(1)}°${state.unit}`;
}

function formatWind(kph) {
  if (typeof kph !== 'number' || Number.isNaN(kph)) return '—';
  if (state.unit === 'F') return `${Math.round(kph * 0.621371)} mph`;
  return `${Math.round(kph)} km/h`;
}

function formatDayName(dateStr, idx) {
  if (idx === 0) return 'Today';
  const d = new Date(`${dateStr}T12:00:00`);
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatFetchedTime(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    return `Updated ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  } catch {
    return '';
  }
}

function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function applyTheme() {
  if (state.theme === 'system') {
    document.documentElement.removeAttribute('data-theme');
    els.themeIcon.textContent = '◐';
  } else {
    document.documentElement.setAttribute('data-theme', state.theme);
    els.themeIcon.textContent = state.theme === 'dark' ? '☾' : '☀';
  }
}

function applyUnitButtons() {
  els.unitF.setAttribute('aria-pressed', String(state.unit === 'F'));
  els.unitC.setAttribute('aria-pressed', String(state.unit === 'C'));
}

function applyMetricButtons() {
  els.metricSwitcher.querySelectorAll('button').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.metric === state.metric));
  });
}

function showBanner(message, actionLabel = null, onAction = null) {
  els.banner.innerHTML = `<span>${escapeHtml(message)}</span>`;
  if (actionLabel && onAction) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = actionLabel;
    btn.addEventListener('click', onAction);
    els.banner.appendChild(btn);
  }
  els.banner.hidden = false;
}

function hideBanner() {
  els.banner.hidden = true;
}

function renderQuickCities() {
  const favKeys = new Set(state.favorites.map(locationKey));
  const combined = [
    ...state.favorites.map((c) => ({ ...c, _fav: true })),
    ...state.cities.filter((c) => !favKeys.has(locationKey(c))).map((c) => ({ ...c, _fav: false })),
  ];

  const activeKey = state.currentLocation ? locationKey(state.currentLocation) : null;

  els.quickCities.innerHTML = combined
    .map((c, i) => {
      const isActive = activeKey && locationKey(c) === activeKey;
      return `
        <button type="button" class="city-chip ${isActive ? 'active' : ''}" data-idx="${i}">
          ${c._fav ? '<span class="star-mark" aria-hidden="true">★</span>' : ''}
          ${escapeHtml(c.name)}
        </button>
      `;
    })
    .join('');

  els.quickCities.querySelectorAll('.city-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const city = combined[Number(btn.dataset.idx)];
      if (city) loadLocation(city);
    });
  });
}

function renderAlerts() {
  const alerts = state.data?.alerts || [];
  if (alerts.length === 0) {
    els.alerts.hidden = true;
    els.alerts.innerHTML = '';
    return;
  }

  els.alerts.innerHTML = alerts
    .map(
      (a) => `
      <details class="alert-item ${escapeHtml(a.severity)}">
        <summary>
          <span>⚠ ${escapeHtml(a.event)} — ${escapeHtml(a.headline)}</span>
          <span class="alert-badge">${escapeHtml(a.severity)}</span>
        </summary>
        <div class="alert-body">
          <div class="alert-meta">${escapeHtml(a.sender)}${a.expires ? ` · Until ${new Date(a.expires).toLocaleString()}` : ''}</div>
          ${escapeHtml(a.description)}
          ${a.instruction ? `\n\n<strong>Recommended action:</strong>\n${escapeHtml(a.instruction)}` : ''}
        </div>
      </details>
    `,
    )
    .join('');
  els.alerts.hidden = false;
}

function formatClockTime(isoStr) {
  if (!isoStr) return '';
  try {
    // Handles both YYYY-MM-DDTHH:MM and full ISO timestamps
    const timePart = isoStr.includes('T') ? isoStr.split('T')[1].slice(0, 5) : '';
    if (timePart && !isoStr.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(isoStr)) {
      const [hStr, mStr] = timePart.split(':');
      const h = Number(hStr);
      return `${h % 12 || 12}:${mStr} ${h >= 12 ? 'PM' : 'AM'}`;
    }
    return new Date(isoStr).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

function buildTakeaway(consensus) {
  const parts = [];
  const hourly = consensus.hourly || [];
  const peakPrecip = hourly.reduce(
    (best, h) => (typeof h.precipProb === 'number' && h.precipProb > (best?.precipProb ?? -1) ? h : best),
    null,
  );
  if (peakPrecip && peakPrecip.precipProb >= 35) {
    const hr = Number(peakPrecip.time.slice(11, 13));
    const hrLabel = `${hr % 12 || 12} ${hr >= 12 ? 'PM' : 'AM'}`;
    const isFrozen =
      peakPrecip.icon === 'snow' ||
      peakPrecip.icon === 'sleet' ||
      (typeof peakPrecip.tempC === 'number' && peakPrecip.tempC <= 1);
    const kind = isFrozen ? 'Snow/mix' : 'Rain';
    parts.push(`${kind} chance peaks around ${hrLabel} (${Math.round(peakPrecip.precipProb)}%)`);
  } else {
    parts.push('Low precipitation chance over the next 24 hours');
  }

  if (consensus.sourceCount >= 2 && consensus.warmestSource && consensus.coolestSource && consensus.warmestSource.id !== consensus.coolestSource.id) {
    parts.push(
      `Warmest: ${consensus.warmestSource.name} (${formatTemp(consensus.warmestSource.tempC)}) · Coolest: ${consensus.coolestSource.name} (${formatTemp(consensus.coolestSource.tempC)})`,
    );
  }
  return parts.join(' · ');
}

function renderHero(consensus = getActiveConsensus()) {
  const { data } = state;
  if (!data || !consensus) {
    els.hero.dataset.condition = 'cloudy';
    els.hero.innerHTML = `
      <div>
        <h1>${escapeHtml(data?.location?.name || 'Weather Unavailable')}</h1>
        <p class="hero-region">${
          data?.sources?.some((s) => s.status === 'ok')
            ? 'Enable at least one weather source below to compute the consensus.'
            : 'Could not retrieve live weather from upstream providers.'
        }</p>
      </div>
    `;
    return;
  }

  const { location } = data;
  const cur = consensus.current;
  els.hero.dataset.condition = cur.icon || 'partly-cloudy';
  document.title = `${formatTemp(cur.tempC)} ${location.name} · SkyBlend`;

  const agreementLabel = {
    high: `High Agreement (${formatSpread(consensus.tempSpreadC)})`,
    moderate: `Moderate Spread (${formatSpread(consensus.tempSpreadC)})`,
    diverging: `Diverging Models (${formatSpread(consensus.tempSpreadC)})`,
    single: 'Single Active Source',
  }[consensus.agreement];

  const fav = isFavorite(state.currentLocation);
  const takeaway = buildTakeaway(consensus);
  const today = consensus.today || {};
  const todayChips = [
    today.highC != null && today.lowC != null
      ? `<span class="hero-chip">Today H ${formatTemp(today.highC, false)} / L ${formatTemp(today.lowC)}</span>`
      : '',
    today.sunrise && today.sunset
      ? `<span class="hero-chip">☀ ${formatClockTime(today.sunrise)} – ${formatClockTime(today.sunset)}</span>`
      : '',
    today.uvMax != null ? `<span class="hero-chip">Peak UV ${Math.round(today.uvMax)}</span>` : '',
  ]
    .filter(Boolean)
    .join('');

  els.hero.innerHTML = `
    <div>
      <div class="hero-location">
        <h1>${escapeHtml(location.name)}</h1>
        <button type="button" id="fav-toggle-btn" class="fav-btn" aria-pressed="${fav}" title="${fav ? 'Remove from saved cities' : 'Save city'}">
          ${fav ? '★ Saved' : '☆ Save'}
        </button>
        <button type="button" id="share-btn" class="fav-btn" title="Copy shareable link to this city">
          ↗ Share
        </button>
        ${location.region ? `<span class="hero-region">${escapeHtml(location.region)}</span>` : ''}
      </div>
      <div class="hero-main">
        <div class="hero-icon">${weatherIcon(cur.icon)}</div>
        <div>
          <div class="hero-temp">${formatTemp(cur.tempC)}</div>
          <div class="hero-cond">${escapeHtml(cur.condition)}</div>
          <div class="hero-range">
            Blended across ${consensus.sourceCount} active source${consensus.sourceCount === 1 ? '' : 's'}
            · Model spread ${formatTemp(cur.minTempC, false)} – ${formatTemp(cur.maxTempC)}
          </div>
        </div>
      </div>
      ${todayChips ? `<div class="hero-today-chips">${todayChips}</div>` : ''}
      <div class="hero-meta-row">
        <span class="agreement-pill ${consensus.agreement}">${agreementLabel}</span>
        ${data.fetchedAt ? `<span class="updated-tag">${formatFetchedTime(data.fetchedAt)}${data.cached ? ' (cached)' : ''}</span>` : ''}
      </div>
    </div>

    <div class="hero-metrics">
      <div class="metric-box">
        <span>Feels Like</span>
        <strong>${formatTemp(cur.feelsLikeC)}</strong>
      </div>
      <div class="metric-box">
        <span>Wind</span>
        <strong>${formatWind(cur.windKph)}</strong>
      </div>
      <div class="metric-box">
        <span>Humidity</span>
        <strong>${cur.humidity != null ? `${Math.round(cur.humidity)}%` : '—'}</strong>
      </div>
      <div class="metric-box">
        <span>Precip Chance</span>
        <strong>${cur.precipProb != null ? `${Math.round(cur.precipProb)}%` : '—'}</strong>
      </div>
    </div>

    <div class="takeaway-strip">
      <strong>Takeaway:</strong> <span>${escapeHtml(takeaway)}</span>
    </div>
  `;

  document.getElementById('fav-toggle-btn')?.addEventListener('click', () => {
    toggleFavorite(state.currentLocation);
  });

  document.getElementById('share-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const shareTitle = `${location.name} Weather · SkyBlend`;
    const shareText = `${location.name}: ${formatTemp(cur.tempC)} (${cur.condition}) blended across ${consensus.sourceCount} sources`;
    if (navigator.share) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: window.location.href });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      btn.textContent = '✓ Copied';
      setTimeout(() => {
        btn.textContent = '↗ Share';
      }, 1800);
    } catch {
      btn.textContent = 'Copy URL from bar';
      setTimeout(() => {
        btn.textContent = '↗ Share';
      }, 2000);
    }
  });
}

function formatShortDayPill(dateStr, idx) {
  if (idx === 0) return 'Today';
  if (idx === 1) return 'Tomorrow';
  const d = new Date(`${dateStr}T12:00:00`);
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function renderDayparts(consensus = getActiveConsensus()) {
  const daily = consensus?.daily || [];
  if (daily.length === 0) {
    els.daypartSwitcher.innerHTML = '';
    if (els.daypartSummary) els.daypartSummary.hidden = true;
    els.daypartGrid.innerHTML = `<div class="chart-empty" style="grid-column:1/-1">Daypart breakdown unavailable.</div>`;
    return;
  }

  if (state.daypartIndex >= daily.length) state.daypartIndex = 0;
  const selectedDay = daily[state.daypartIndex];
  const periods = consensus?.daypartsByDate?.[selectedDay.date] || [];

  if (els.daypartSummary) {
    const dayLabel = formatDayName(selectedDay.date, state.daypartIndex);
    const precipText = selectedDay.precipProb != null ? ` · ${Math.round(selectedDay.precipProb)}% precip` : '';
    els.daypartSummary.textContent = `${dayLabel} · H ${formatTemp(selectedDay.highC, false)} / L ${formatTemp(selectedDay.lowC)}${precipText}`;
    els.daypartSummary.hidden = false;
  }

  els.daypartSwitcher.innerHTML = daily
    .map((d, idx) => {
      const active = idx === state.daypartIndex;
      return `
        <button
          type="button"
          class="day-pill"
          data-day-idx="${idx}"
          aria-pressed="${active}"
          title="${formatDayName(d.date, idx)}: High ${formatTemp(d.highC, false)} / Low ${formatTemp(d.lowC)}"
        >
          ${escapeHtml(formatShortDayPill(d.date, idx))}
        </button>
      `;
    })
    .join('');

  els.daypartSwitcher.querySelectorAll('.day-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.daypartIndex = Number(btn.dataset.dayIdx);
      const c = getActiveConsensus();
      renderDayparts(c);
      renderChart(c);
      renderDailyTable(c);
    });
  });

  if (periods.length === 0) {
    els.daypartGrid.innerHTML = `<div class="chart-empty" style="grid-column:1/-1">Daypart breakdown unavailable for this date.</div>`;
    return;
  }

  els.daypartGrid.innerHTML = periods
    .map((p) => {
      if (!p.hasData) {
        return `
          <article class="daypart-card">
            <div class="daypart-head">
              <div>
                <div class="daypart-title">${escapeHtml(p.label)}</div>
                <div class="daypart-range">${escapeHtml(p.range)}</div>
              </div>
            </div>
            <div class="source-unavailable">No hourly data for this window</div>
          </article>
        `;
      }

      const hasSwing =
        typeof p.minTempC === 'number' && typeof p.maxTempC === 'number' && p.maxTempC - p.minTempC >= 2;

      return `
        <article class="daypart-card ${p.isCurrent ? 'is-current' : ''}">
          <div class="daypart-head">
            <div>
              <div class="daypart-title">${escapeHtml(p.label)}</div>
              <div class="daypart-range">${escapeHtml(p.range)}</div>
            </div>
            ${p.isCurrent ? '<span class="now-badge">Now</span>' : ''}
          </div>
          <div class="daypart-main">
            <div class="daypart-icon">${weatherIcon(p.icon)}</div>
            <div style="min-width:0">
              <div class="daypart-temp">${formatTemp(p.tempC)}</div>
              ${hasSwing ? `<div class="daypart-swing">${formatTemp(p.minTempC, false)} – ${formatTemp(p.maxTempC)}</div>` : ''}
              <div class="daypart-cond" title="${escapeHtml(p.condition)}">${escapeHtml(p.condition)}</div>
            </div>
          </div>
          <div class="daypart-meta">
            <span class="daypart-precip">${p.precipProb != null ? `${Math.round(p.precipProb)}% precip` : '—'}</span>
            <span>${formatWind(p.windKph)}</span>
            ${p.spreadC > 0 ? `<span title="Model spread">${formatSpread(p.spreadC)}</span>` : ''}
          </div>
        </article>
      `;
    })
    .join('');
}

function renderSources(consensus = getActiveConsensus()) {
  const { data } = state;
  if (!data) return;

  const consensusTemp = consensus?.current?.tempC ?? null;

  const okSources = data.sources.filter((s) => s.status === 'ok');
  const anyDisabled = okSources.some((s) => !state.enabledSources.has(s.id));

  els.sourcePills.innerHTML =
    data.sources
      .map((s) => {
        const ok = s.status === 'ok';
        const active = ok && state.enabledSources.has(s.id);
        return `
          <button
            type="button"
            class="source-pill"
            data-source="${s.id}"
            aria-pressed="${active}"
            ${ok ? '' : 'disabled'}
            title="${ok ? `Toggle ${s.name}` : s.error || 'Unavailable'}"
          >
            <span class="dot" style="background:${s.color}"></span>
            ${escapeHtml(s.name)}
          </button>
        `;
      })
      .join('') +
    (anyDisabled ? `<button type="button" id="reset-sources-btn" class="reset-btn">Reset all</button>` : '');

  document.getElementById('reset-sources-btn')?.addEventListener('click', () => {
    okSources.forEach((s) => state.enabledSources.add(s.id));
    localStorage.setItem('skyblend_enabled_sources', JSON.stringify([...state.enabledSources]));
    renderDashboard();
  });

  els.sourcePills.querySelectorAll('.source-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.source;
      if (state.enabledSources.has(id)) {
        state.enabledSources.delete(id);
      } else {
        state.enabledSources.add(id);
      }
      localStorage.setItem('skyblend_enabled_sources', JSON.stringify([...state.enabledSources]));
      // Single-pass consensus recalculation across the entire dashboard
      renderDashboard();
    });
  });

  // Sort active sources ahead of unavailable/region-limited ones for cleaner visual grid balance
  const sortedSources = [...data.sources].sort((a, b) => (a.status === 'ok' ? 0 : 1) - (b.status === 'ok' ? 0 : 1));

  els.sourcesGrid.innerHTML = sortedSources
    .map((s) => {
      const ok = s.status === 'ok';
      const muted = !ok || !state.enabledSources.has(s.id);
      const nameHtml = s.url
        ? `<a href="${s.url}" target="_blank" rel="noreferrer">${escapeHtml(s.name)} ↗</a>`
        : escapeHtml(s.name);

      if (!ok) {
        return `
          <article class="source-card muted" style="--src-color:${s.color}">
            <div class="source-card-head">
              <div>
                <div class="source-name">${nameHtml}</div>
                <div class="source-provider">${escapeHtml(s.provider)}</div>
              </div>
              <span class="delta-badge">${s.status === 'unsupported' ? 'US Only' : 'Unavailable'}</span>
            </div>
            ${s.description ? `<p class="source-desc">${escapeHtml(s.description)}</p>` : ''}
            <div class="source-unavailable">${escapeHtml(s.error || 'Source currently unavailable.')}</div>
          </article>
        `;
      }

      const delta = consensusTemp != null && s.current.tempC != null ? s.current.tempC - consensusTemp : null;
      return `
        <article class="source-card ${muted ? 'muted' : ''}" style="--src-color:${s.color}">
          <div class="source-card-head">
            <div>
              <div class="source-name">${nameHtml}</div>
              <div class="source-provider">${escapeHtml(s.provider)}</div>
            </div>
            <span class="delta-badge" title="Difference from active consensus average">${formatDelta(delta)}</span>
          </div>
          ${s.description ? `<p class="source-desc">${escapeHtml(s.description)}</p>` : ''}
          <div class="source-temp-row">
            <div class="source-icon">${weatherIcon(s.current.icon)}</div>
            <div>
              <div class="source-temp">${formatTemp(s.current.tempC)}</div>
              <div class="source-cond">${escapeHtml(s.current.condition)}</div>
            </div>
          </div>
          <div class="source-stats">
            <div><span>Wind</span><strong>${formatWind(s.current.windKph)}</strong></div>
            <div><span>Humidity</span><strong>${s.current.humidity != null ? `${Math.round(s.current.humidity)}%` : '—'}</strong></div>
            <div><span>Precip</span><strong>${s.current.precipProb != null ? `${Math.round(s.current.precipProb)}%` : '—'}</strong></div>
          </div>
          <div class="source-footer">
            <span>${escapeHtml(s.coverage)}${s.updatedAt ? ` · ${formatClockTime(s.updatedAt)}` : ''}</span>
            <span>${s.latencyMs ? `${s.latencyMs} ms` : 'Live'}</span>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderHourlyStrip(series, isNext24h) {
  if (!els.hourlyStrip) return;
  if (!series || series.length === 0) {
    els.hourlyStrip.innerHTML = '';
    els.hourlyStrip.hidden = true;
    return;
  }

  els.hourlyStrip.hidden = false;
  els.hourlyStrip.innerHTML = series
    .map((h, i) => {
      const hr = Number(h.time.slice(11, 13));
      const isNow = isNext24h && i === 0;
      const timeLabel = isNow ? 'Now' : `${hr % 12 || 12} ${hr >= 12 ? 'PM' : 'AM'}`;
      const precipVal = typeof h.precipProb === 'number' ? Math.round(h.precipProb) : null;
      const isWet = precipVal != null && precipVal >= 15;
      return `
        <div class="hour-card ${isNow ? 'is-now' : ''}" role="listitem">
          <span class="hour-time">${timeLabel}</span>
          <span class="hour-icon">${weatherIcon(h.icon)}</span>
          <strong class="hour-temp">${formatTemp(h.tempC, false)}</strong>
          <span class="hour-precip ${isWet ? '' : 'dry'}">${precipVal != null ? `${precipVal}%` : '—'}</span>
          <span class="hour-wind">${formatWind(h.windKph)}</span>
          ${h.spreadC > 0 ? `<span class="hour-spread" title="Model spread">${formatSpread(h.spreadC)}</span>` : ''}
        </div>
      `;
    })
    .join('');
}

function renderChart(consensus = getActiveConsensus()) {
  if (!consensus) {
    if (els.hourlyStrip) {
      els.hourlyStrip.innerHTML = '';
      els.hourlyStrip.hidden = true;
    }
    els.hourlyChart.innerHTML = `<div class="chart-empty">No hourly forecast data available.</div>`;
    return;
  }

  const daily = consensus.daily || [];
  const selectedDay = state.daypartIndex > 0 ? daily[state.daypartIndex] : null;
  const dayHours = selectedDay ? consensus.hourlyByDate?.[selectedDay.date] : null;
  const useFutureDay = Boolean(selectedDay && dayHours && dayHours.length >= 2);
  const series = useFutureDay ? dayHours : consensus.hourly;

  if (useFutureDay) {
    const label = formatDayName(selectedDay.date, state.daypartIndex);
    els.hourlyHeading.textContent = `Hourly Breakdown & Spread — ${label}`;
    els.hourlySub.textContent = `Quick-look hourly cards and 24-hour model comparison for ${label} (12 AM – 11 PM).`;
    els.hourlyResetBtn.hidden = false;
  } else {
    els.hourlyHeading.textContent = 'Next 24 Hours — Breakdown & Spread';
    els.hourlySub.textContent = 'Scroll through hourly cards at a glance or inspect model spread on the chart below.';
    els.hourlyResetBtn.hidden = true;
  }

  renderHourlyStrip(series, !useFutureDay);

  renderHourlyChart(els.hourlyChart, {
    consensus,
    hourlySeries: series,
    isNext24h: !useFutureDay,
    sources: state.data.sources,
    enabledIds: state.enabledSources,
    unit: state.unit,
    metric: state.metric,
    formatTemp,
    formatWind,
  });
}

function renderDailyTable(consensus = getActiveConsensus()) {
  const colgroup = els.dailyTable.querySelector('colgroup');
  const thead = els.dailyTable.querySelector('thead');
  const tbody = els.dailyTable.querySelector('tbody');
  const daily = consensus?.daily || [];

  if (daily.length === 0) {
    if (colgroup) colgroup.innerHTML = '';
    thead.innerHTML = '';
    tbody.innerHTML = `<tr><td colspan="6" class="chart-empty">No daily forecast data available.</td></tr>`;
    return;
  }

  const activeSources = state.data.sources.filter((s) => s.status === 'ok' && state.enabledSources.has(s.id));
  const dayColW = 132;
  const consColW = 104;
  const spreadColW = 76;
  const srcColW = 90;
  els.dailyTable.style.minWidth = `${dayColW + consColW + spreadColW + activeSources.length * srcColW}px`;

  if (colgroup) {
    colgroup.innerHTML = `
      <col style="width:${dayColW}px" />
      <col style="width:${consColW}px" />
      <col style="width:${spreadColW}px" />
      ${activeSources.map(() => `<col style="width:${srcColW}px" />`).join('')}
    `;
  }

  thead.innerHTML = `
    <tr>
      <th>Day</th>
      <th>Consensus</th>
      <th>Spread</th>
      ${activeSources
        .map(
          (s) =>
            `<th title="${escapeHtml(s.name)}" aria-label="${escapeHtml(s.name)}"><span class="th-model"><span class="dot" style="background:${s.color}"></span><span>${escapeHtml(s.shortName || s.name)}</span></span></th>`,
        )
        .join('')}
    </tr>
  `;

  tbody.innerHTML = daily
    .map((d, idx) => {
      const highs = activeSources
        .map((s) => d.bySource?.[s.id]?.highC)
        .filter((v) => typeof v === 'number');
      const maxHigh = highs.length >= 2 ? Math.max(...highs) : null;
      const minHigh = highs.length >= 2 ? Math.min(...highs) : null;

      const cells = activeSources
        .map((s) => {
          const entry = d.bySource?.[s.id];
          if (!entry) return `<td class="muted">—</td>`;
          let cls = '';
          if (maxHigh != null && minHigh != null && maxHigh - minHigh >= 1.5) {
            if (entry.highC === maxHigh) cls = 'cell-warm';
            else if (entry.highC === minHigh) cls = 'cell-cool';
          }
          return `
            <td class="${cls}" title="${cls === 'cell-warm' ? 'Warmest source for this day' : cls === 'cell-cool' ? 'Coolest source for this day' : ''}">
              <div class="temp-pair">
                <strong>${formatTemp(entry.highC, false)}</strong>
                <span class="low">${formatTemp(entry.lowC, false)}</span>
              </div>
              ${entry.precipProb != null ? `<span class="precip-tag">${Math.round(entry.precipProb)}%</span>` : ''}
            </td>
          `;
        })
        .join('');

      const precipWord = d.icon === 'snow' ? 'snow' : d.icon === 'sleet' ? 'mix' : 'rain';

      return `
        <tr
          data-day-idx="${idx}"
          tabindex="0"
          aria-selected="${idx === state.daypartIndex}"
          class="${idx === state.daypartIndex ? 'is-selected' : ''}"
          title="Select to view Morning / Afternoon / Evening / Overnight and hourly breakdown"
        >
          <td>
            <div class="day-cell">
              <span class="day-icon">${weatherIcon(d.icon)}</span>
              <span>${formatDayName(d.date, idx)}</span>
            </div>
          </td>
          <td>
            <div class="temp-pair">
              <strong>${formatTemp(d.highC, false)}</strong>
              <span class="low">${formatTemp(d.lowC, false)}</span>
            </div>
            ${d.precipProb != null ? `<span class="precip-tag">${Math.round(d.precipProb)}% ${precipWord}</span>` : ''}
          </td>
          <td><span class="spread-chip">${formatSpread(d.highSpreadC)}</span></td>
          ${cells}
        </tr>
      `;
    })
    .join('');

  const selectDayRow = (row) => {
    state.daypartIndex = Number(row.dataset.dayIdx);
    const c = getActiveConsensus();
    renderDayparts(c);
    renderChart(c);
    renderDailyTable(c);
    els.daypartSection?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  tbody.querySelectorAll('tr[data-day-idx]').forEach((row) => {
    row.addEventListener('click', () => selectDayRow(row));
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectDayRow(row);
      }
    });
  });
}

function renderDashboard() {
  const consensus = getActiveConsensus();
  renderHero(consensus);
  renderDayparts(consensus);
  renderSources(consensus);
  renderChart(consensus);
  renderDailyTable(consensus);
}

function renderAll() {
  renderQuickCities();
  renderAlerts();
  renderDashboard();
}

function buildDemoData(city) {
  const base = 11.5;
  const now = new Date();
  const makeHourly = (offset, hours = 24) =>
    Array.from({ length: hours }, (_, i) => {
      const d = new Date(now.getTime() + i * 3600_000);
      const iso = d.toISOString().slice(0, 13) + ':00';
      const wave = Math.sin((i - 6) / 3.8) * 3.8;
      return {
        time: iso,
        tempC: Math.round((base + offset + wave) * 10) / 10,
        precipProb: i % 24 > 10 && i % 24 < 18 ? Math.min(95, Math.round(55 + offset * 12)) : Math.max(5, Math.round(12 + offset * 4)),
        windKph: Math.max(4, Math.round((14 + offset * 3 + Math.cos(i / 4) * 5) * 10) / 10),
        icon: i % 24 > 10 && i % 24 < 18 ? 'rain' : 'partly-cloudy',
        condition: i % 24 > 10 && i % 24 < 18 ? 'Rain showers' : 'Partly cloudy',
      };
    });

  const makeDaily = (offset) =>
    Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now.getTime() + i * 86400_000);
      const date = d.toISOString().slice(0, 10);
      return {
        date,
        highC: Math.round((15 + offset + Math.sin(i) * 2) * 10) / 10,
        lowC: Math.round((6 + offset + Math.cos(i) * 1.5) * 10) / 10,
        precipProb: i % 3 === 1 ? 60 : 15,
        icon: i % 3 === 1 ? 'rain' : i % 2 === 0 ? 'partly-cloudy' : 'clear',
        condition: i % 3 === 1 ? 'Rain showers' : 'Partly cloudy',
      };
    });

  const sources = [
    { id: 'ecmwf', name: 'ECMWF IFS', shortName: 'ECMWF', provider: 'European Centre (Demo)', description: 'High-resolution European global model.', color: '#3b82f6', coverage: 'Global', url: 'https://www.ecmwf.int/', status: 'ok', latencyMs: 142, current: { tempC: 11.8, feelsLikeC: 10.4, humidity: 64, windKph: 15, precipProb: 20, condition: 'Partly cloudy', icon: 'partly-cloudy' }, hourly: makeHourly(0.3, 24), hourlyFull: makeHourly(0.3, 192), daily: makeDaily(0.4) },
    { id: 'gfs', name: 'NOAA GFS', shortName: 'GFS', provider: 'US Global Forecast System (Demo)', description: 'US National Weather Service global model.', color: '#f59e0b', coverage: 'Global', url: 'https://www.ncei.noaa.gov/', status: 'ok', latencyMs: 168, current: { tempC: 12.9, feelsLikeC: 11.5, humidity: 58, windKph: 18, precipProb: 15, condition: 'Mainly clear', icon: 'partly-cloudy' }, hourly: makeHourly(1.1, 24), hourlyFull: makeHourly(1.1, 192), daily: makeDaily(1.2) },
    { id: 'nws', name: 'National Weather Service', shortName: 'NWS', provider: 'NOAA / weather.gov (Demo)', description: 'Official US human-curated forecast.', color: '#ef4444', coverage: 'US Only', url: 'https://www.weather.gov/', status: 'ok', latencyMs: 210, current: { tempC: 11.1, feelsLikeC: 10.1, humidity: 66, windKph: 16, precipProb: 30, condition: 'Mostly Cloudy', icon: 'cloudy' }, hourly: makeHourly(-0.4, 24), hourlyFull: makeHourly(-0.4, 156), daily: makeDaily(-0.3) },
    { id: 'metno', name: 'MET Norway', shortName: 'MET No.', provider: 'Norwegian Met Institute (Demo)', description: 'Nordic high-res model blended globally.', color: '#8b5cf6', coverage: 'Nordic / Global', url: 'https://www.yr.no/', status: 'ok', latencyMs: 195, current: { tempC: 10.7, feelsLikeC: 9.6, humidity: 69, windKph: 14, precipProb: 25, condition: 'Partly cloudy', icon: 'partly-cloudy' }, hourly: makeHourly(-0.7, 24), hourlyFull: makeHourly(-0.7, 192), daily: makeDaily(-0.6) },
    { id: 'icon', name: 'DWD ICON', shortName: 'ICON', provider: 'German Weather Service (Demo)', description: 'German Meteorological Service global model.', color: '#10b981', coverage: 'Global', url: 'https://www.dwd.de/', status: 'ok', latencyMs: 155, current: { tempC: 11.5, feelsLikeC: 10.3, humidity: 62, windKph: 13, precipProb: 20, condition: 'Partly cloudy', icon: 'partly-cloudy' }, hourly: makeHourly(0.0, 24), hourlyFull: makeHourly(0.0, 192), daily: makeDaily(0.1) },
  ];

  return {
    location: { name: city.name, region: `${city.admin1 ? `${city.admin1}, ` : ''}${city.country} (Demo)`, lat: city.lat, lon: city.lon },
    fetchedAt: new Date().toISOString(),
    cached: false,
    alerts: [],
    consensus: buildConsensus(sources),
    sources,
  };
}

async function loadLocation(loc, { forceRefresh = false } = {}) {
  const seq = ++state.loadSeq;
  const isNewCity = !state.currentLocation || locationKey(state.currentLocation) !== locationKey(loc);
  if (isNewCity) state.daypartIndex = 0;
  state.currentLocation = loc;
  localStorage.setItem('skyblend_last_location', JSON.stringify(loc));
  syncUrl(loc);
  renderQuickCities();
  hideBanner();
  els.refreshBtn.classList.add('spinning');
  els.hero.innerHTML = `<div class="skeleton">Fetching live forecasts for ${escapeHtml(loc.name)} from 5 sources…</div>`;

  const region = [loc.admin1, loc.country].filter(Boolean).join(', ');
  try {
    const payload = await getMultiSourceWeather({
      lat: loc.lat,
      lon: loc.lon,
      name: loc.name,
      region,
      forceRefresh,
    });
    if (seq !== state.loadSeq) return;
    state.data = payload;

    if (!payload.consensus) {
      showBanner(
        'Live weather providers could not be reached right now (check your internet connection).',
        'Load Demo Forecast',
        () => {
          state.data = buildDemoData(loc);
          showBanner('Showing interactive demo multi-source forecast data.');
          renderAll();
        },
      );
    } else if (els.srAnnounce) {
      els.srAnnounce.textContent = `Loaded weather for ${payload.location.name}: ${formatTemp(payload.consensus.current.tempC)}, ${payload.consensus.current.condition}.`;
    }
    renderAll();
  } catch (err) {
    if (seq !== state.loadSeq) return;
    showBanner(
      `Failed to load weather: ${err.message}`,
      'Load Demo Forecast',
      () => {
        state.data = buildDemoData(loc);
        showBanner('Showing interactive demo multi-source forecast data.');
        renderAll();
      },
    );
    renderAll();
  } finally {
    if (seq === state.loadSeq) {
      els.refreshBtn.classList.remove('spinning');
    }
  }
}

function closeSearchDropdown() {
  els.searchResults.hidden = true;
  els.cityInput.setAttribute('aria-expanded', 'false');
  state.searchHighlight = -1;
}

function renderSearchDropdown() {
  if (state.searchResults.length === 0) {
    closeSearchDropdown();
    return;
  }
  els.searchResults.innerHTML = state.searchResults
    .map(
      (r, i) => `
      <li role="option" aria-selected="${i === state.searchHighlight}">
        <button type="button" data-idx="${i}" class="${i === state.searchHighlight ? 'highlighted' : ''}">
          <strong>${escapeHtml(r.name)}</strong>
          <span class="sub">${escapeHtml([r.admin1, r.country].filter(Boolean).join(', '))}</span>
        </button>
      </li>`,
    )
    .join('');
  els.searchResults.hidden = false;
  els.cityInput.setAttribute('aria-expanded', 'true');

  els.searchResults.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const picked = state.searchResults[Number(btn.dataset.idx)];
      if (!picked) return;
      els.cityInput.value = picked.name;
      closeSearchDropdown();
      loadLocation(picked);
    });
  });
}

let searchTimer = null;
els.cityInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = els.cityInput.value.trim();
  if (q.length < 2) {
    state.searchResults = [];
    closeSearchDropdown();
    return;
  }
  searchTimer = setTimeout(async () => {
    try {
      state.searchResults = await searchLocations(q);
      state.searchHighlight = -1;
      renderSearchDropdown();
    } catch {
      state.searchResults = [];
      closeSearchDropdown();
    }
  }, 220);
});

els.cityInput.addEventListener('keydown', (e) => {
  if (els.searchResults.hidden || state.searchResults.length === 0) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    state.searchHighlight = (state.searchHighlight + 1) % state.searchResults.length;
    renderSearchDropdown();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    state.searchHighlight = (state.searchHighlight - 1 + state.searchResults.length) % state.searchResults.length;
    renderSearchDropdown();
  } else if (e.key === 'Escape') {
    closeSearchDropdown();
  } else if (e.key === 'Enter' && state.searchHighlight >= 0) {
    e.preventDefault();
    const picked = state.searchResults[state.searchHighlight];
    if (picked) {
      els.cityInput.value = picked.name;
      closeSearchDropdown();
      loadLocation(picked);
    }
  }
});

els.searchForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = els.cityInput.value.trim();
  if (!q) return;
  try {
    const results = await searchLocations(q);
    if (results[0]) {
      closeSearchDropdown();
      loadLocation(results[0]);
    }
  } catch {
    // ignore
  }
});

document.addEventListener('click', (e) => {
  if (!els.searchForm.contains(e.target)) {
    closeSearchDropdown();
  }
});

els.geoBtn.addEventListener('click', () => {
  if (!navigator.geolocation) {
    showBanner('Geolocation is not supported by your browser.');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      loadLocation({
        name: 'Current Location',
        admin1: '',
        country: `${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)}`,
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
      });
    },
    () => showBanner('Could not access your location. Please search for a city instead.'),
  );
});

els.refreshBtn.addEventListener('click', () => {
  if (state.currentLocation) {
    loadLocation(state.currentLocation, { forceRefresh: true });
  }
});

els.hourlyResetBtn.addEventListener('click', () => {
  state.daypartIndex = 0;
  const c = getActiveConsensus();
  renderDayparts(c);
  renderChart(c);
  renderDailyTable(c);
});

els.metricSwitcher.querySelectorAll('button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.metric = btn.dataset.metric;
    applyMetricButtons();
    renderChart();
  });
});

els.unitF.addEventListener('click', () => {
  state.unit = 'F';
  localStorage.setItem('skyblend_unit', 'F');
  applyUnitButtons();
  renderAll();
});

els.unitC.addEventListener('click', () => {
  state.unit = 'C';
  localStorage.setItem('skyblend_unit', 'C');
  applyUnitButtons();
  renderAll();
});

els.themeBtn.addEventListener('click', () => {
  const order = ['system', 'dark', 'light'];
  state.theme = order[(order.indexOf(state.theme) + 1) % order.length];
  localStorage.setItem('skyblend_theme', state.theme);
  applyTheme();
});

// Boot
applyTheme();
applyUnitButtons();
applyMetricButtons();
loadLocation(getInitialLocation());
