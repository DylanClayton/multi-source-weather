import { weatherIcon } from './icons.js';
import { renderHourlyChart } from './chart.js';
import { POPULAR_CITIES, searchLocations } from './geocode.js';
import { getMultiSourceWeather } from './weather.js';

const state = {
  unit: localStorage.getItem('skyblend_unit') || 'F',
  theme: localStorage.getItem('skyblend_theme') || 'system',
  cities: POPULAR_CITIES,
  currentLocation: null,
  data: null,
  enabledSources: new Set(['ecmwf', 'gfs', 'nws', 'metno', 'icon']),
};

const els = {
  quickCities: document.getElementById('quick-cities'),
  cityInput: document.getElementById('city-input'),
  searchResults: document.getElementById('search-results'),
  searchForm: document.getElementById('search-form'),
  geoBtn: document.getElementById('geo-btn'),
  unitF: document.getElementById('unit-f'),
  unitC: document.getElementById('unit-c'),
  themeBtn: document.getElementById('theme-btn'),
  themeIcon: document.getElementById('theme-icon'),
  banner: document.getElementById('status-banner'),
  hero: document.getElementById('hero-section'),
  sourcePills: document.getElementById('source-pills'),
  sourcesGrid: document.getElementById('sources-grid'),
  hourlyChart: document.getElementById('hourly-chart'),
  dailyTable: document.getElementById('daily-table'),
};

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

function showBanner(message, actionLabel = null, onAction = null) {
  els.banner.innerHTML = `<span>${message}</span>`;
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
  els.quickCities.innerHTML = state.cities
    .map((c) => {
      const isActive = state.currentLocation && state.currentLocation.name === c.name;
      return `<button type="button" class="city-chip ${isActive ? 'active' : ''}" data-city="${c.name}">${c.name}</button>`;
    })
    .join('');

  els.quickCities.querySelectorAll('.city-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const city = state.cities.find((c) => c.name === btn.dataset.city);
      if (city) loadLocation(city);
    });
  });
}

function renderHero() {
  const { data } = state;
  if (!data || !data.consensus) {
    els.hero.innerHTML = `
      <div>
        <h1>${data?.location?.name || 'Weather Unavailable'}</h1>
        <p class="hero-region">Could not retrieve live weather from upstream providers.</p>
      </div>
    `;
    return;
  }

  const { location, consensus } = data;
  const cur = consensus.current;
  const agreementLabel = {
    high: `High Agreement (${formatSpread(consensus.tempSpreadC)})`,
    moderate: `Moderate Spread (${formatSpread(consensus.tempSpreadC)})`,
    diverging: `Diverging Models (${formatSpread(consensus.tempSpreadC)})`,
    single: 'Single Active Source',
  }[consensus.agreement];

  els.hero.innerHTML = `
    <div>
      <div class="hero-location">
        <h1>${location.name}</h1>
        ${location.region ? `<span class="hero-region">${location.region}</span>` : ''}
      </div>
      <div class="hero-main">
        <div class="hero-icon">${weatherIcon(cur.icon)}</div>
        <div>
          <div class="hero-temp">${formatTemp(cur.tempC)}</div>
          <div class="hero-cond">${cur.condition}</div>
          <div class="hero-range">
            Blended across ${consensus.sourceCount} source${consensus.sourceCount === 1 ? '' : 's'}
            · Range ${formatTemp(cur.minTempC, false)} – ${formatTemp(cur.maxTempC)}
          </div>
        </div>
      </div>
      <div style="margin-top: 0.9rem;">
        <span class="agreement-pill ${consensus.agreement}">${agreementLabel}</span>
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
  `;
}

function renderSources() {
  const { data } = state;
  if (!data) return;

  const consensusTemp = data.consensus?.current?.tempC ?? null;

  els.sourcePills.innerHTML = data.sources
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
          ${s.name}
        </button>
      `;
    })
    .join('');

  els.sourcePills.querySelectorAll('.source-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.source;
      if (state.enabledSources.has(id)) {
        state.enabledSources.delete(id);
      } else {
        state.enabledSources.add(id);
      }
      renderSources();
      renderChart();
      renderDailyTable();
    });
  });

  els.sourcesGrid.innerHTML = data.sources
    .map((s) => {
      const ok = s.status === 'ok';
      const muted = !ok || !state.enabledSources.has(s.id);
      if (!ok) {
        return `
          <article class="source-card muted" style="--src-color:${s.color}">
            <div class="source-card-head">
              <div>
                <div class="source-name">${s.name}</div>
                <div class="source-provider">${s.provider}</div>
              </div>
              <span class="delta-badge">${s.status === 'unsupported' ? 'US Only' : 'Unavailable'}</span>
            </div>
            <div class="source-unavailable">${s.error || 'Source currently unavailable.'}</div>
          </article>
        `;
      }

      const delta = consensusTemp != null && s.current.tempC != null ? s.current.tempC - consensusTemp : null;
      return `
        <article class="source-card ${muted ? 'muted' : ''}" style="--src-color:${s.color}">
          <div class="source-card-head">
            <div>
              <div class="source-name">${s.name}</div>
              <div class="source-provider">${s.provider}</div>
            </div>
            <span class="delta-badge" title="Difference from multi-source average">${formatDelta(delta)}</span>
          </div>
          <div class="source-temp-row">
            <div class="source-icon">${weatherIcon(s.current.icon)}</div>
            <div>
              <div class="source-temp">${formatTemp(s.current.tempC)}</div>
              <div class="source-cond">${s.current.condition}</div>
            </div>
          </div>
          <div class="source-stats">
            <div><span>Wind</span><strong>${formatWind(s.current.windKph)}</strong></div>
            <div><span>Humidity</span><strong>${s.current.humidity != null ? `${Math.round(s.current.humidity)}%` : '—'}</strong></div>
            <div><span>Precip</span><strong>${s.current.precipProb != null ? `${Math.round(s.current.precipProb)}%` : '—'}</strong></div>
          </div>
          <div class="source-footer">
            <span>${s.coverage}</span>
            <span>${s.latencyMs ? `${s.latencyMs} ms` : 'Live'}</span>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderChart() {
  if (!state.data?.consensus) {
    els.hourlyChart.innerHTML = `<div class="chart-empty">No hourly forecast data available.</div>`;
    return;
  }
  renderHourlyChart(els.hourlyChart, {
    consensus: state.data.consensus,
    sources: state.data.sources,
    enabledIds: state.enabledSources,
    unit: state.unit,
    formatTemp,
  });
}

function renderDailyTable() {
  const thead = els.dailyTable.querySelector('thead');
  const tbody = els.dailyTable.querySelector('tbody');
  const daily = state.data?.consensus?.daily || [];

  if (daily.length === 0) {
    thead.innerHTML = '';
    tbody.innerHTML = `<tr><td colspan="6" class="chart-empty">No daily forecast data available.</td></tr>`;
    return;
  }

  const activeSources = state.data.sources.filter((s) => s.status === 'ok' && state.enabledSources.has(s.id));

  thead.innerHTML = `
    <tr>
      <th>Day</th>
      <th>Consensus</th>
      <th>Spread</th>
      ${activeSources
        .map((s) => `<th><span class="dot" style="background:${s.color};margin-right:6px"></span>${s.name}</th>`)
        .join('')}
    </tr>
  `;

  tbody.innerHTML = daily
    .map((d, idx) => {
      const cells = activeSources
        .map((s) => {
          const entry = d.bySource?.[s.id];
          if (!entry) return `<td class="muted">—</td>`;
          return `
            <td>
              <div class="temp-pair">
                <strong>${formatTemp(entry.highC, false)}</strong>
                <span class="low">${formatTemp(entry.lowC, false)}</span>
              </div>
              ${entry.precipProb != null ? `<span class="precip-tag">${Math.round(entry.precipProb)}%</span>` : ''}
            </td>
          `;
        })
        .join('');

      return `
        <tr>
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
            ${d.precipProb != null ? `<span class="precip-tag">${Math.round(d.precipProb)}% rain</span>` : ''}
          </td>
          <td><span class="spread-chip">${formatSpread(d.highSpreadC)}</span></td>
          ${cells}
        </tr>
      `;
    })
    .join('');
}

function renderAll() {
  renderQuickCities();
  renderHero();
  renderSources();
  renderChart();
  renderDailyTable();
}

function buildDemoData(city) {
  const base = 11.5;
  const now = new Date();
  const makeHourly = (offset) =>
    Array.from({ length: 24 }, (_, i) => {
      const d = new Date(now.getTime() + i * 3600_000);
      const iso = d.toISOString().slice(0, 13) + ':00';
      const wave = Math.sin((i - 6) / 3.8) * 3.8;
      return {
        time: iso,
        tempC: Math.round((base + offset + wave) * 10) / 10,
        precipProb: i > 10 && i < 18 ? 45 : 10,
        windKph: 14 + offset * 2,
        icon: i > 10 && i < 18 ? 'rain' : 'partly-cloudy',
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
    { id: 'ecmwf', name: 'ECMWF IFS', provider: 'European Centre (Demo)', color: '#3b82f6', coverage: 'Global', status: 'ok', latencyMs: 142, current: { tempC: 11.8, feelsLikeC: 10.4, humidity: 64, windKph: 15, precipProb: 20, condition: 'Partly cloudy', icon: 'partly-cloudy' }, hourly: makeHourly(0.3), daily: makeDaily(0.4) },
    { id: 'gfs', name: 'NOAA GFS', provider: 'US Global Forecast System (Demo)', color: '#f59e0b', coverage: 'Global', status: 'ok', latencyMs: 168, current: { tempC: 12.6, feelsLikeC: 11.3, humidity: 58, windKph: 18, precipProb: 15, condition: 'Mainly clear', icon: 'partly-cloudy' }, hourly: makeHourly(1.0), daily: makeDaily(1.1) },
    { id: 'nws', name: 'National Weather Service', provider: 'NOAA / weather.gov (Demo)', color: '#ef4444', coverage: 'US Only', status: 'ok', latencyMs: 210, current: { tempC: 11.1, feelsLikeC: 10.1, humidity: 66, windKph: 16, precipProb: 30, condition: 'Mostly Cloudy', icon: 'cloudy' }, hourly: makeHourly(-0.4), daily: makeDaily(-0.3) },
    { id: 'metno', name: 'MET Norway', provider: 'Norwegian Met Institute (Demo)', color: '#8b5cf6', coverage: 'Nordic / Global', status: 'ok', latencyMs: 195, current: { tempC: 10.9, feelsLikeC: 9.8, humidity: 69, windKph: 14, precipProb: 25, condition: 'Partly cloudy', icon: 'partly-cloudy' }, hourly: makeHourly(-0.6), daily: makeDaily(-0.5) },
    { id: 'icon', name: 'DWD ICON', provider: 'German Weather Service (Demo)', color: '#10b981', coverage: 'Global', status: 'ok', latencyMs: 155, current: { tempC: 11.5, feelsLikeC: 10.3, humidity: 62, windKph: 13, precipProb: 20, condition: 'Partly cloudy', icon: 'partly-cloudy' }, hourly: makeHourly(0.0), daily: makeDaily(0.1) },
  ];

  const hourly = sources[0].hourly.map((h, i) => {
    const bySource = Object.fromEntries(sources.map((s) => [s.id, s.hourly[i].tempC]));
    const vals = Object.values(bySource);
    return {
      time: h.time,
      tempC: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
      minTempC: Math.min(...vals),
      maxTempC: Math.max(...vals),
      spreadC: Math.round((Math.max(...vals) - Math.min(...vals)) * 10) / 10,
      precipProb: h.precipProb,
      icon: h.icon,
      bySource,
    };
  });

  const daily = sources[0].daily.map((d, i) => {
    const bySource = Object.fromEntries(sources.map((s) => [s.id, s.daily[i]]));
    const highs = sources.map((s) => s.daily[i].highC);
    const lows = sources.map((s) => s.daily[i].lowC);
    return {
      date: d.date,
      highC: Math.round((highs.reduce((a, b) => a + b, 0) / highs.length) * 10) / 10,
      lowC: Math.round((lows.reduce((a, b) => a + b, 0) / lows.length) * 10) / 10,
      highSpreadC: Math.round((Math.max(...highs) - Math.min(...highs)) * 10) / 10,
      precipProb: d.precipProb,
      icon: d.icon,
      bySource,
    };
  });

  return {
    location: { name: city.name, region: `${city.admin1 ? `${city.admin1}, ` : ''}${city.country} (Demo)`, lat: city.lat, lon: city.lon },
    consensus: {
      sourceCount: 5,
      agreement: 'moderate',
      tempSpreadC: 1.7,
      current: { tempC: 11.6, minTempC: 10.9, maxTempC: 12.6, feelsLikeC: 10.4, windKph: 15.2, humidity: 63.8, precipProb: 22, icon: 'partly-cloudy', condition: 'Partly cloudy' },
      hourly,
      daily,
    },
    sources,
  };
}

async function loadLocation(loc) {
  state.currentLocation = loc;
  renderQuickCities();
  hideBanner();
  els.hero.innerHTML = `<div class="skeleton">Fetching live forecasts for ${loc.name} from 5 sources…</div>`;

  const region = [loc.admin1, loc.country].filter(Boolean).join(', ');
  try {
    const payload = await getMultiSourceWeather({
      lat: loc.lat,
      lon: loc.lon,
      name: loc.name,
      region,
    });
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
    }
    renderAll();
  } catch (err) {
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
  }
}

let searchTimer = null;
els.cityInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = els.cityInput.value.trim();
  if (q.length < 2) {
    els.searchResults.hidden = true;
    return;
  }
  searchTimer = setTimeout(async () => {
    try {
      const results = await searchLocations(q);
      if (results.length === 0) {
        els.searchResults.hidden = true;
        return;
      }
      els.searchResults.innerHTML = results
        .map(
          (r, i) => `
          <li role="option">
            <button type="button" data-idx="${i}">
              <strong>${r.name}</strong>
              <span class="sub">${[r.admin1, r.country].filter(Boolean).join(', ')}</span>
            </button>
          </li>`,
        )
        .join('');
      els.searchResults.hidden = false;

      els.searchResults.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = results[Number(btn.dataset.idx)];
          els.cityInput.value = picked.name;
          els.searchResults.hidden = true;
          loadLocation(picked);
        });
      });
    } catch {
      els.searchResults.hidden = true;
    }
  }, 220);
});

els.searchForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = els.cityInput.value.trim();
  if (!q) return;
  try {
    const results = await searchLocations(q);
    if (results[0]) {
      els.searchResults.hidden = true;
      loadLocation(results[0]);
    }
  } catch {
    // ignore
  }
});

document.addEventListener('click', (e) => {
  if (!els.searchForm.contains(e.target)) {
    els.searchResults.hidden = true;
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
loadLocation(state.cities[0]);
