/**
 * Browser-direct multi-source weather fetcher for GitHub Pages (100% static, no backend).
 * Fetches CORS-friendly, no-API-key sources in parallel:
 *   - ECMWF IFS, NOAA GFS, MET Norway, DWD ICON via Open-Meteo
 *   - Official US National Weather Service forecast + active alerts via api.weather.gov
 */

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map();

const WMO_CODES = {
  0: { label: 'Clear sky', icon: 'clear' },
  1: { label: 'Mainly clear', icon: 'partly-cloudy' },
  2: { label: 'Partly cloudy', icon: 'partly-cloudy' },
  3: { label: 'Overcast', icon: 'cloudy' },
  45: { label: 'Fog', icon: 'fog' },
  48: { label: 'Rime fog', icon: 'fog' },
  51: { label: 'Light drizzle', icon: 'drizzle' },
  53: { label: 'Drizzle', icon: 'drizzle' },
  55: { label: 'Dense drizzle', icon: 'drizzle' },
  56: { label: 'Freezing drizzle', icon: 'sleet' },
  57: { label: 'Heavy freezing drizzle', icon: 'sleet' },
  61: { label: 'Light rain', icon: 'rain' },
  63: { label: 'Rain', icon: 'rain' },
  65: { label: 'Heavy rain', icon: 'rain-heavy' },
  66: { label: 'Freezing rain', icon: 'sleet' },
  67: { label: 'Heavy freezing rain', icon: 'sleet' },
  71: { label: 'Light snow', icon: 'snow' },
  73: { label: 'Snow', icon: 'snow' },
  75: { label: 'Heavy snow', icon: 'snow' },
  77: { label: 'Snow grains', icon: 'snow' },
  80: { label: 'Light showers', icon: 'rain' },
  81: { label: 'Rain showers', icon: 'rain' },
  82: { label: 'Violent showers', icon: 'rain-heavy' },
  85: { label: 'Light snow showers', icon: 'snow' },
  86: { label: 'Heavy snow showers', icon: 'snow' },
  95: { label: 'Thunderstorm', icon: 'storm' },
  96: { label: 'Thunderstorm with hail', icon: 'storm' },
  99: { label: 'Severe thunderstorm', icon: 'storm' },
};

const OPEN_METEO_MODELS = [
  {
    id: 'ecmwf',
    name: 'ECMWF IFS',
    shortName: 'ECMWF',
    provider: 'European Centre (via Open-Meteo)',
    description: 'High-resolution European global model widely regarded for medium-range accuracy.',
    color: '#3b82f6',
    model: 'ecmwf_ifs025',
    coverage: 'Global',
    url: 'https://www.ecmwf.int/',
  },
  {
    id: 'gfs',
    name: 'NOAA GFS',
    shortName: 'GFS',
    provider: 'US Global Forecast System (via Open-Meteo)',
    description: 'US National Weather Service global numerical model updated every 6 hours.',
    color: '#f59e0b',
    model: 'gfs_seamless',
    coverage: 'Global',
    url: 'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast',
  },
  {
    id: 'metno',
    name: 'MET Norway',
    shortName: 'MET No.',
    provider: 'Norwegian Met Institute (via Open-Meteo)',
    description: 'Nordic high-resolution model (Yr.no) blended with global forecasts.',
    color: '#8b5cf6',
    model: 'metno_seamless',
    coverage: 'Nordic / Global',
    url: 'https://www.yr.no/',
  },
  {
    id: 'icon',
    name: 'DWD ICON',
    shortName: 'ICON',
    provider: 'German Weather Service (via Open-Meteo)',
    description: 'German Meteorological Service global icosahedral model strong on European & synoptic systems.',
    color: '#10b981',
    model: 'icon_seamless',
    coverage: 'Global',
    url: 'https://www.dwd.de/',
  },
];

function wmoToCondition(code) {
  return WMO_CODES[code] ?? { label: 'Cloudy', icon: 'cloudy' };
}

function nwsTextToCondition(text = '') {
  const t = text.toLowerCase();
  if (t.includes('thunder') || t.includes('t-storm')) return { label: text, icon: 'storm' };
  if (t.includes('sleet') || t.includes('freezing') || t.includes('ice')) return { label: text, icon: 'sleet' };
  if (t.includes('snow') || t.includes('flurr') || t.includes('blizzard')) return { label: text, icon: 'snow' };
  if (t.includes('heavy rain')) return { label: text, icon: 'rain-heavy' };
  if (t.includes('rain') || t.includes('shower')) return { label: text, icon: 'rain' };
  if (t.includes('drizzle')) return { label: text, icon: 'drizzle' };
  if (t.includes('fog') || t.includes('mist') || t.includes('haze')) return { label: text, icon: 'fog' };
  if (t.includes('partly') || t.includes('mostly sunny') || t.includes('mostly clear')) return { label: text, icon: 'partly-cloudy' };
  if (t.includes('cloud') || t.includes('overcast')) return { label: text, icon: 'cloudy' };
  if (t.includes('sunny') || t.includes('clear')) return { label: text, icon: 'clear' };
  return { label: text || 'Cloudy', icon: 'cloudy' };
}

function round1(val) {
  if (typeof val !== 'number' || Number.isNaN(val)) return null;
  return Math.round(val * 10) / 10;
}

function avg(values) {
  const valid = values.filter((v) => typeof v === 'number' && !Number.isNaN(v));
  if (valid.length === 0) return null;
  return round1(valid.reduce((sum, v) => sum + v, 0) / valid.length);
}

function spread(values) {
  const valid = values.filter((v) => typeof v === 'number' && !Number.isNaN(v));
  if (valid.length < 2) return 0;
  return round1(Math.max(...valid) - Math.min(...valid));
}

function mostCommon(items) {
  const counts = new Map();
  for (const item of items) {
    if (!item) continue;
    counts.set(item, (counts.get(item) || 0) + 1);
  }
  let best = null;
  let bestCount = 0;
  for (const [val, count] of counts.entries()) {
    if (count > bestCount) {
      best = val;
      bestCount = count;
    }
  }
  return best;
}

async function fetchOpenMeteoModel(config, lat, lon) {
  const started = performance.now();
  try {
    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      models: config.model,
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m',
      hourly: 'temperature_2m,precipitation_probability,weather_code,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max',
      timezone: 'auto',
      forecast_days: '8',
    });

    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const cur = data.current || {};
    if (typeof cur.temperature_2m !== 'number') {
      throw new Error('Outside model domain');
    }

    const cond = wmoToCondition(cur.weather_code);
    const hourlyTimes = data.hourly?.time || [];
    const nowPrefix = (cur.time || '').slice(0, 13);
    let startIdx = hourlyTimes.findIndex((t) => t.slice(0, 13) >= nowPrefix);
    if (startIdx < 0) startIdx = 0;

    const hourly = [];
    for (let i = startIdx; i < Math.min(startIdx + 24, hourlyTimes.length); i++) {
      const hCond = wmoToCondition(data.hourly.weather_code?.[i]);
      hourly.push({
        time: hourlyTimes[i],
        tempC: round1(data.hourly.temperature_2m?.[i]),
        precipProb: round1(data.hourly.precipitation_probability?.[i]),
        windKph: round1(data.hourly.wind_speed_10m?.[i]),
        icon: hCond.icon,
        condition: hCond.label,
      });
    }

    // Keep full 8-day hourly window (up to 192h) so all 7 days including Day 7 Overnight have daypart data
    const hourlyFull = [];
    for (let i = 0; i < Math.min(192, hourlyTimes.length); i++) {
      const hCond = wmoToCondition(data.hourly.weather_code?.[i]);
      hourlyFull.push({
        time: hourlyTimes[i],
        tempC: round1(data.hourly.temperature_2m?.[i]),
        precipProb: round1(data.hourly.precipitation_probability?.[i]),
        windKph: round1(data.hourly.wind_speed_10m?.[i]),
        icon: hCond.icon,
        condition: hCond.label,
      });
    }

    const daily = (data.daily?.time || []).map((date, i) => {
      const dCond = wmoToCondition(data.daily.weather_code?.[i]);
      return {
        date,
        highC: round1(data.daily.temperature_2m_max?.[i]),
        lowC: round1(data.daily.temperature_2m_min?.[i]),
        precipProb: round1(data.daily.precipitation_probability_max?.[i]),
        sunrise: data.daily.sunrise?.[i] || null,
        sunset: data.daily.sunset?.[i] || null,
        uvMax: round1(data.daily.uv_index_max?.[i]),
        icon: dCond.icon,
        condition: dCond.label,
      };
    });

    return {
      ...config,
      status: 'ok',
      latencyMs: Math.round(performance.now() - started),
      updatedAt: cur.time || new Date().toISOString(),
      timezone: data.timezone || 'UTC',
      current: {
        tempC: round1(cur.temperature_2m),
        feelsLikeC: round1(cur.apparent_temperature),
        humidity: round1(cur.relative_humidity_2m),
        windKph: round1(cur.wind_speed_10m),
        precipProb: hourly[0]?.precipProb ?? null,
        condition: cond.label,
        icon: cond.icon,
      },
      hourly,
      hourlyFull,
      daily,
    };
  } catch (err) {
    return {
      ...config,
      status: 'error',
      latencyMs: Math.round(performance.now() - started),
      error: err?.message || 'Unavailable',
    };
  }
}

async function fetchNws(lat, lon) {
  const meta = {
    id: 'nws',
    name: 'National Weather Service',
    shortName: 'NWS',
    provider: 'NOAA / weather.gov',
    description: 'Official US government human-curated & blend forecast from local NWS offices.',
    color: '#ef4444',
    coverage: 'US Only',
    url: 'https://www.weather.gov/',
  };
  const started = performance.now();
  try {
    const pointRes = await fetch(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, {
      headers: { Accept: 'application/geo+json' },
      signal: AbortSignal.timeout(7000),
    });
    if (pointRes.status === 404) {
      return { ...meta, status: 'unsupported', latencyMs: Math.round(performance.now() - started), error: 'Coverage limited to US locations' };
    }
    if (!pointRes.ok) throw new Error(`HTTP ${pointRes.status}`);
    const pointData = await pointRes.json();
    const forecastUrl = pointData.properties?.forecast;
    const hourlyUrl = pointData.properties?.forecastHourly;
    if (!forecastUrl || !hourlyUrl) throw new Error('Missing forecast URLs');

    const [dailyRes, hourlyRes] = await Promise.all([
      fetch(forecastUrl, { headers: { Accept: 'application/geo+json' }, signal: AbortSignal.timeout(8000) }),
      fetch(hourlyUrl, { headers: { Accept: 'application/geo+json' }, signal: AbortSignal.timeout(8000) }),
    ]);

    if (!hourlyRes.ok) throw new Error(`Hourly HTTP ${hourlyRes.status}`);
    const hourlyData = await hourlyRes.json();
    const dailyData = dailyRes.ok ? await dailyRes.json() : null;
    const periods = hourlyData.properties?.periods || [];
    if (periods.length === 0) throw new Error('Empty hourly forecast');

    const toC = (temp, unit) => (typeof temp !== 'number' ? null : unit === 'F' ? round1(((temp - 32) * 5) / 9) : round1(temp));
    const parseWindKph = (str = '') => {
      const nums = str.match(/\d+/g)?.map(Number) || [];
      if (!nums.length) return null;
      return round1((nums.reduce((a, b) => a + b, 0) / nums.length) * 1.60934);
    };

    const first = periods[0];
    const firstCond = nwsTextToCondition(first.shortForecast);
    const mapPeriod = (p) => {
      const c = nwsTextToCondition(p.shortForecast);
      return {
        time: p.startTime.slice(0, 16),
        tempC: toC(p.temperature, p.temperatureUnit),
        precipProb: round1(p.probabilityOfPrecipitation?.value ?? 0),
        windKph: parseWindKph(p.windSpeed),
        icon: c.icon,
        condition: c.label,
      };
    };
    const hourly = periods.slice(0, 24).map(mapPeriod);
    const hourlyFull = periods.slice(0, 192).map(mapPeriod);

    const dailyMap = new Map();
    for (const p of dailyData?.properties?.periods || []) {
      const date = p.startTime.slice(0, 10);
      if (!dailyMap.has(date)) {
        dailyMap.set(date, { date, highC: null, lowC: null, precipProb: null, icon: null, condition: null });
      }
      const entry = dailyMap.get(date);
      const tC = toC(p.temperature, p.temperatureUnit);
      const pop = p.probabilityOfPrecipitation?.value ?? 0;
      const c = nwsTextToCondition(p.shortForecast);
      if (p.isDaytime) {
        entry.highC = tC;
        entry.icon = c.icon;
        entry.condition = c.label;
      } else {
        entry.lowC = tC;
        if (!entry.icon) {
          entry.icon = c.icon;
          entry.condition = c.label;
        }
      }
      entry.precipProb = entry.precipProb == null ? pop : Math.max(entry.precipProb, pop);
    }

    return {
      ...meta,
      status: 'ok',
      latencyMs: Math.round(performance.now() - started),
      updatedAt: hourlyData.properties?.updateTime || first.startTime,
      current: {
        tempC: toC(first.temperature, first.temperatureUnit),
        feelsLikeC: toC(first.temperature, first.temperatureUnit),
        humidity: round1(first.relativeHumidity?.value),
        windKph: parseWindKph(first.windSpeed),
        precipProb: round1(first.probabilityOfPrecipitation?.value ?? 0),
        condition: firstCond.label,
        icon: firstCond.icon,
      },
      hourly,
      hourlyFull,
      daily: Array.from(dailyMap.values()).slice(0, 7),
    };
  } catch (err) {
    return {
      ...meta,
      status: 'error',
      latencyMs: Math.round(performance.now() - started),
      error: err?.message || 'Unavailable',
    };
  }
}

async function fetchNwsAlerts(lat, lon) {
  try {
    const res = await fetch(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`, {
      headers: { Accept: 'application/geo+json' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.features || []).slice(0, 5).map((f) => {
      const p = f.properties || {};
      return {
        id: f.id || p.id,
        event: p.event || 'Weather Alert',
        severity: (p.severity || 'Unknown').toLowerCase(),
        headline: p.headline || p.event || 'Active weather advisory',
        description: p.description || '',
        instruction: p.instruction || '',
        expires: p.expires || p.ends || '',
        sender: p.senderName || 'National Weather Service',
      };
    });
  } catch {
    return [];
  }
}

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function buildDaypartsForDate(activeSources, dateStr, currentLocalHour = null, isToday = false) {
  const nextDate = addDays(dateStr, 1);
  const periods = [
    { id: 'morning', label: 'Morning', range: '6 AM – 12 PM', date: dateStr, startH: 6, endH: 11 },
    { id: 'afternoon', label: 'Afternoon', range: '12 PM – 6 PM', date: dateStr, startH: 12, endH: 17 },
    { id: 'evening', label: 'Evening', range: '6 PM – 12 AM', date: dateStr, startH: 18, endH: 23 },
    { id: 'overnight', label: 'Overnight', range: '12 AM – 6 AM', date: nextDate, startH: 0, endH: 5 },
  ];

  return periods.map((p) => {
    const perSourceMeans = [];
    const allTemps = [];
    const allPrecips = [];
    const allWinds = [];
    const allIcons = [];
    const allConditions = [];

    for (const src of activeSources) {
      const list = src.hourlyFull || src.hourly || [];
      const matching = list.filter((h) => {
        if (!h.time || h.time.slice(0, 10) !== p.date) return false;
        const hr = Number(h.time.slice(11, 13));
        return hr >= p.startH && hr <= p.endH;
      });
      if (matching.length === 0) continue;

      const sTemps = matching.map((h) => h.tempC).filter((v) => typeof v === 'number');
      if (sTemps.length) {
        perSourceMeans.push(sTemps.reduce((a, b) => a + b, 0) / sTemps.length);
        allTemps.push(...sTemps);
      }
      const sPrecips = matching.map((h) => h.precipProb).filter((v) => typeof v === 'number');
      if (sPrecips.length) allPrecips.push(Math.max(...sPrecips));
      const sWinds = matching.map((h) => h.windKph).filter((v) => typeof v === 'number');
      if (sWinds.length) allWinds.push(sWinds.reduce((a, b) => a + b, 0) / sWinds.length);
      matching.forEach((h) => {
        if (h.icon) allIcons.push(h.icon);
        if (h.condition) allConditions.push(h.condition);
      });
    }

    const icon = mostCommon(allIcons) || 'cloudy';
    const isCurrent =
      isToday &&
      currentLocalHour != null &&
      ((p.date === dateStr && currentLocalHour >= p.startH && currentLocalHour <= p.endH) ||
        (p.id === 'overnight' && currentLocalHour >= 0 && currentLocalHour <= 5));

    return {
      id: p.id,
      label: p.label,
      range: p.range,
      isCurrent,
      hasData: allTemps.length > 0,
      tempC: avg(perSourceMeans),
      minTempC: allTemps.length ? round1(Math.min(...allTemps)) : null,
      maxTempC: allTemps.length ? round1(Math.max(...allTemps)) : null,
      spreadC: spread(perSourceMeans),
      precipProb: avg(allPrecips),
      windKph: avg(allWinds),
      icon,
      condition: mostCommon(allConditions) || 'Cloudy',
    };
  });
}

export function buildConsensus(sources, enabledIds = null) {
  const active = sources.filter((s) => s.status === 'ok' && s.current && (!enabledIds || enabledIds.has(s.id)));
  if (active.length === 0) return null;

  const temps = active.map((s) => s.current.tempC).filter((v) => typeof v === 'number');
  const tempSpreadC = spread(temps);
  const agreement =
    active.length < 2
      ? 'single'
      : tempSpreadC <= 1.5
        ? 'high'
        : tempSpreadC <= 3.5
          ? 'moderate'
          : 'diverging';

  const icon = mostCommon(active.map((s) => s.current.icon)) || 'cloudy';
  const matchingSource = active.find((s) => s.current.icon === icon) || active[0];

  // Identify warmest & coolest active source
  const sortedByTemp = [...active]
    .filter((s) => typeof s.current.tempC === 'number')
    .sort((a, b) => a.current.tempC - b.current.tempC);
  const coolestSource = sortedByTemp[0] || null;
  const warmestSource = sortedByTemp[sortedByTemp.length - 1] || null;

  const hourlyBuckets = new Map();
  for (const src of active) {
    for (const h of src.hourly || []) {
      const key = h.time.slice(0, 13);
      if (!hourlyBuckets.has(key)) {
        hourlyBuckets.set(key, {
          time: h.time,
          temps: [],
          precips: [],
          winds: [],
          icons: [],
          bySource: {},
          bySourcePrecip: {},
          bySourceWind: {},
        });
      }
      const bucket = hourlyBuckets.get(key);
      if (typeof h.tempC === 'number') {
        bucket.temps.push(h.tempC);
        bucket.bySource[src.id] = h.tempC;
      }
      if (typeof h.precipProb === 'number') {
        bucket.precips.push(h.precipProb);
        bucket.bySourcePrecip[src.id] = h.precipProb;
      }
      if (typeof h.windKph === 'number') {
        bucket.winds.push(h.windKph);
        bucket.bySourceWind[src.id] = h.windKph;
      }
      if (h.icon) bucket.icons.push(h.icon);
    }
  }

  const hourly = Array.from(hourlyBuckets.values())
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(0, 24)
    .map((b) => ({
      time: b.time,
      tempC: avg(b.temps),
      minTempC: b.temps.length ? round1(Math.min(...b.temps)) : null,
      maxTempC: b.temps.length ? round1(Math.max(...b.temps)) : null,
      spreadC: spread(b.temps),
      precipProb: avg(b.precips),
      windKph: avg(b.winds),
      icon: mostCommon(b.icons) || 'cloudy',
      bySource: b.bySource,
      bySourcePrecip: b.bySourcePrecip,
      bySourceWind: b.bySourceWind,
    }));

  const dailyBuckets = new Map();
  for (const src of active) {
    for (const d of src.daily || []) {
      const key = d.date.slice(0, 10);
      if (!dailyBuckets.has(key)) {
        dailyBuckets.set(key, { date: key, highs: [], lows: [], precips: [], icons: [], bySource: {} });
      }
      const bucket = dailyBuckets.get(key);
      if (typeof d.highC === 'number') bucket.highs.push(d.highC);
      if (typeof d.lowC === 'number') bucket.lows.push(d.lowC);
      if (typeof d.precipProb === 'number') bucket.precips.push(d.precipProb);
      if (d.icon) bucket.icons.push(d.icon);
      bucket.bySource[src.id] = { highC: d.highC, lowC: d.lowC, precipProb: d.precipProb, icon: d.icon, condition: d.condition };
    }
  }

  const daily = Array.from(dailyBuckets.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 7)
    .map((b) => ({
      date: b.date,
      highC: avg(b.highs),
      lowC: avg(b.lows),
      highSpreadC: spread(b.highs),
      lowSpreadC: spread(b.lows),
      precipProb: avg(b.precips),
      icon: mostCommon(b.icons) || 'cloudy',
      bySource: b.bySource,
    }));

  const todayFirst = daily[0] || null;
  const tomorrowSecond = daily[1] || null;
  const sunrise = active.map((s) => s.daily?.[0]?.sunrise).find(Boolean) || null;
  const sunset = active.map((s) => s.daily?.[0]?.sunset).find(Boolean) || null;
  const uvMax = avg(active.map((s) => s.daily?.[0]?.uvMax));

  const nowTimeStr = hourly[0]?.time || active[0]?.updatedAt || '';
  const currentLocalHour = nowTimeStr.length >= 13 ? Number(nowTimeStr.slice(11, 13)) : null;
  const daypartsByDate = {};
  const hourlyByDate = {};

  // Group full 192h hourly data by YYYY-MM-DD so the Hourly Spread chart can plot any selected day
  const fullBuckets = new Map();
  for (const src of active) {
    for (const h of src.hourlyFull || src.hourly || []) {
      const key = h.time.slice(0, 13);
      if (!fullBuckets.has(key)) {
        fullBuckets.set(key, {
          time: h.time,
          temps: [],
          precips: [],
          winds: [],
          icons: [],
          bySource: {},
          bySourcePrecip: {},
          bySourceWind: {},
        });
      }
      const bucket = fullBuckets.get(key);
      if (typeof h.tempC === 'number') {
        bucket.temps.push(h.tempC);
        bucket.bySource[src.id] = h.tempC;
      }
      if (typeof h.precipProb === 'number') {
        bucket.precips.push(h.precipProb);
        bucket.bySourcePrecip[src.id] = h.precipProb;
      }
      if (typeof h.windKph === 'number') {
        bucket.winds.push(h.windKph);
        bucket.bySourceWind[src.id] = h.windKph;
      }
      if (h.icon) bucket.icons.push(h.icon);
    }
  }

  const allFullHours = Array.from(fullBuckets.values())
    .sort((a, b) => a.time.localeCompare(b.time))
    .map((b) => ({
      time: b.time,
      tempC: avg(b.temps),
      minTempC: b.temps.length ? round1(Math.min(...b.temps)) : null,
      maxTempC: b.temps.length ? round1(Math.max(...b.temps)) : null,
      spreadC: spread(b.temps),
      precipProb: avg(b.precips),
      windKph: avg(b.winds),
      icon: mostCommon(b.icons) || 'cloudy',
      bySource: b.bySource,
      bySourcePrecip: b.bySourcePrecip,
      bySourceWind: b.bySourceWind,
    }));

  daily.forEach((d, idx) => {
    daypartsByDate[d.date] = buildDaypartsForDate(active, d.date, idx === 0 ? currentLocalHour : null, idx === 0);
    hourlyByDate[d.date] = allFullHours.filter((h) => h.time.slice(0, 10) === d.date);
  });

  return {
    sourceCount: active.length,
    agreement,
    tempSpreadC,
    warmestSource: warmestSource ? { id: warmestSource.id, name: warmestSource.name, tempC: warmestSource.current.tempC } : null,
    coolestSource: coolestSource ? { id: coolestSource.id, name: coolestSource.name, tempC: coolestSource.current.tempC } : null,
    today: {
      highC: todayFirst?.highC ?? null,
      lowC: todayFirst?.lowC ?? null,
      sunrise,
      sunset,
      uvMax,
    },
    daypartsByDate,
    hourlyByDate,
    current: {
      tempC: avg(temps),
      minTempC: temps.length ? round1(Math.min(...temps)) : null,
      maxTempC: temps.length ? round1(Math.max(...temps)) : null,
      feelsLikeC: avg(active.map((s) => s.current.feelsLikeC)),
      windKph: avg(active.map((s) => s.current.windKph)),
      humidity: avg(active.map((s) => s.current.humidity)),
      precipProb: avg(active.map((s) => s.current.precipProb)),
      icon,
      condition: matchingSource.current.condition,
    },
    hourly,
    daily,
  };
}

export async function getMultiSourceWeather({ lat, lon, name = '', region = '', forceRefresh = false }) {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cached = cache.get(key);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return {
      ...cached.payload,
      location: { ...cached.payload.location, name: name || cached.payload.location.name, region: region || cached.payload.location.region },
      cached: true,
    };
  }

  const [ecmwf, gfs, metno, icon, nws, alerts] = await Promise.all([
    fetchOpenMeteoModel(OPEN_METEO_MODELS[0], lat, lon),
    fetchOpenMeteoModel(OPEN_METEO_MODELS[1], lat, lon),
    fetchOpenMeteoModel(OPEN_METEO_MODELS[2], lat, lon),
    fetchOpenMeteoModel(OPEN_METEO_MODELS[3], lat, lon),
    fetchNws(lat, lon),
    fetchNwsAlerts(lat, lon),
  ]);

  const sources = [ecmwf, gfs, nws, metno, icon];
  const consensus = buildConsensus(sources);

  const payload = {
    location: {
      name: name || `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
      region,
      lat,
      lon,
    },
    fetchedAt: new Date().toISOString(),
    cached: false,
    alerts,
    consensus,
    sources,
  };

  if (consensus) {
    cache.set(key, { fetchedAt: Date.now(), payload });
  }
  return payload;
}
