/**
 * Interactive SVG multi-source 24-hour comparison chart
 * Supports Temperature, Precipitation %, and Wind Speed metrics,
 * inline legend, touch/click interaction, and keyboard arrow-key scrubbing.
 */

export function renderHourlyChart(
  container,
  { consensus, hourlySeries = null, isNext24h = true, sources, enabledIds, unit, metric = 'temp', formatTemp, formatWind },
) {
  const hourly = hourlySeries || consensus?.hourly || [];
  if (hourly.length < 2) {
    container.innerHTML = `<div class="chart-empty">Not enough hourly data to plot comparison.</div>`;
    return;
  }

  const activeSources = sources.filter((s) => s.status === 'ok' && enabledIds.has(s.id));
  if (activeSources.length === 0) {
    container.innerHTML = `<div class="chart-empty">Enable at least one weather source to view the chart.</div>`;
    return;
  }

  const getMap = (h) => {
    if (metric === 'precip') return h.bySourcePrecip || {};
    if (metric === 'wind') return h.bySourceWind || {};
    return h.bySource || {};
  };

  const getConsensusVal = (h) => {
    if (metric === 'precip') return h.precipProb;
    if (metric === 'wind') return h.windKph;
    return h.tempC;
  };

  const formatVal = (val, short = false) => {
    if (typeof val !== 'number' || Number.isNaN(val)) return '—';
    if (metric === 'precip') return `${Math.round(val)}%`;
    if (metric === 'wind') return short ? `${Math.round(unit === 'F' ? val * 0.621371 : val)}` : formatWind(val);
    return formatTemp(val, !short);
  };

  const formatSpreadMetric = (spreadVal) => {
    if (metric === 'precip') return `±${Math.round(spreadVal / 2)}%`;
    if (metric === 'wind') {
      const half = (unit === 'F' ? spreadVal * 0.621371 : spreadVal) / 2;
      return `±${half.toFixed(1)} ${unit === 'F' ? 'mph' : 'km/h'}`;
    }
    const half = (unit === 'F' ? (spreadVal * 9) / 5 : spreadVal) / 2;
    return `±${half.toFixed(1)}°${unit}`;
  };

  const allVals = [];
  for (const h of hourly) {
    const map = getMap(h);
    for (const s of activeSources) {
      const v = map[s.id];
      if (typeof v === 'number') allVals.push(v);
    }
    const cv = getConsensusVal(h);
    if (typeof cv === 'number') allVals.push(cv);
  }

  if (allVals.length === 0) {
    container.innerHTML = `<div class="chart-empty">No ${metric} data available for enabled sources.</div>`;
    return;
  }

  let minVal;
  let maxVal;
  if (metric === 'precip') {
    minVal = 0;
    maxVal = 100;
  } else if (metric === 'wind') {
    minVal = 0;
    maxVal = Math.max(15, Math.ceil((Math.max(...allVals) + 4) / 5) * 5);
  } else {
    minVal = Math.min(...allVals) - 1.5;
    maxVal = Math.max(...allVals) + 1.5;
  }
  const span = Math.max(2, maxVal - minVal);

  const W = 820;
  const H = 260;
  const pad = { top: 20, right: 24, bottom: 36, left: 50 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const xAt = (idx) => pad.left + (idx / (hourly.length - 1)) * plotW;
  const yAt = (v) => pad.top + ((maxVal - v) / span) * plotH;

  const bandTop = [];
  const bandBottom = [];
  hourly.forEach((h, i) => {
    const map = getMap(h);
    const vals = activeSources.map((s) => map[s.id]).filter((v) => typeof v === 'number');
    if (vals.length >= 2) {
      bandTop.push(`${xAt(i).toFixed(1)},${yAt(Math.max(...vals)).toFixed(1)}`);
      bandBottom.unshift(`${xAt(i).toFixed(1)},${yAt(Math.min(...vals)).toFixed(1)}`);
    }
  });
  const bandPath = bandTop.length >= 2 ? `M ${bandTop.join(' L ')} L ${bandBottom.join(' L ')} Z` : '';

  const gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const val = minVal + (span * i) / 4;
    const y = yAt(val);
    gridLines.push(`
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" class="chart-grid" />
      <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-label">${formatVal(val, true)}</text>
    `);
  }

  const xLabels = hourly
    .map((h, i) => {
      if (i % 3 !== 0 && i !== hourly.length - 1) return '';
      const hourNum = Number(h.time.slice(11, 13));
      const label = isNext24h && i === 0 ? 'Now' : `${hourNum % 12 || 12}${hourNum >= 12 ? 'p' : 'a'}`;
      return `<text x="${xAt(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" class="chart-axis-label">${label}</text>`;
    })
    .join('');

  const sourcePaths = activeSources
    .map((src) => {
      const pts = [];
      hourly.forEach((h, i) => {
        const v = getMap(h)[src.id];
        if (typeof v === 'number') {
          pts.push(`${pts.length === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`);
        }
      });
      if (pts.length < 2) return '';
      return `<path d="${pts.join(' ')}" fill="none" stroke="${src.color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.9" />`;
    })
    .join('');

  const consensusPts = [];
  hourly.forEach((h, i) => {
    const map = getMap(h);
    const vals = activeSources.map((s) => map[s.id]).filter((v) => typeof v === 'number');
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : getConsensusVal(h);
    if (typeof mean === 'number') {
      consensusPts.push(`${consensusPts.length === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(mean).toFixed(1)}`);
    }
  });

  const colW = plotW / Math.max(1, hourly.length - 1);
  const hitTargets = hourly
    .map(
      (_, i) =>
        `<rect data-idx="${i}" x="${(xAt(i) - colW / 2).toFixed(1)}" y="${pad.top}" width="${colW.toFixed(1)}" height="${plotH}" fill="transparent" class="chart-hit" />`,
    )
    .join('');

  const metricLabel = metric === 'precip' ? 'precipitation probability' : metric === 'wind' ? `wind speed (${unit === 'F' ? 'mph' : 'km/h'})` : `temperature (°${unit})`;

  container.innerHTML = `
    <div class="chart-legend" aria-hidden="true">
      <span class="legend-item"><span class="legend-dash"></span>Consensus average</span>
      <span class="legend-item"><span class="legend-band"></span>Min–max model range</span>
      <span class="legend-hint">Hover, tap, or use ← / → keys to inspect</span>
    </div>
    <div class="chart-wrap">
      <svg
        viewBox="0 0 ${W} ${H}"
        class="chart-svg"
        role="img"
        tabindex="0"
        aria-label="24-hour multi-source ${metricLabel} comparison. Use left and right arrow keys to inspect hours."
      >
        ${gridLines.join('')}
        ${xLabels}
        ${bandPath ? `<path d="${bandPath}" class="chart-band" />` : ''}
        ${sourcePaths}
        ${consensusPts.length >= 2 ? `<path d="${consensusPts.join(' ')}" fill="none" class="chart-consensus-line" stroke-width="2.4" stroke-dasharray="5 4" />` : ''}
        <line id="chart-crosshair" x1="0" y1="${pad.top}" x2="0" y2="${H - pad.bottom}" class="chart-crosshair" visibility="hidden" />
        <g id="chart-dots" pointer-events="none"></g>
        ${hitTargets}
      </svg>
      <div class="chart-tooltip" id="chart-tooltip" hidden></div>
      <div class="sr-only" id="chart-sr-status" aria-live="polite"></div>
    </div>
  `;

  const svg = container.querySelector('.chart-svg');
  const crosshair = container.querySelector('#chart-crosshair');
  const dotsGroup = container.querySelector('#chart-dots');
  const tooltip = container.querySelector('#chart-tooltip');
  const srStatus = container.querySelector('#chart-sr-status');
  let activeIdx = -1;

  function showIdx(idx, announceSr = false) {
    const clamped = Math.max(0, Math.min(hourly.length - 1, idx));
    const h = hourly[clamped];
    if (!h) return;
    activeIdx = clamped;

    const x = xAt(clamped);
    crosshair.setAttribute('x1', x.toFixed(1));
    crosshair.setAttribute('x2', x.toFixed(1));
    crosshair.setAttribute('visibility', 'visible');

    const hourNum = Number(h.time.slice(11, 13));
    const timeLabel = `${hourNum % 12 || 12}:00 ${hourNum >= 12 ? 'PM' : 'AM'}`;
    const map = getMap(h);

    // Highlighted point markers for each active source at this hour
    dotsGroup.innerHTML = activeSources
      .map((s) => {
        const v = map[s.id];
        if (typeof v !== 'number') return '';
        return `<circle cx="${x.toFixed(1)}" cy="${yAt(v).toFixed(1)}" r="4.2" fill="${s.color}" class="chart-dot" />`;
      })
      .join('');

    const rows = activeSources
      .map((s) => {
        const v = map[s.id];
        if (typeof v !== 'number') return '';
        return `<div class="tt-row"><span class="tt-dot" style="background:${s.color}"></span><span class="tt-name">${s.name}</span><strong>${formatVal(v)}</strong></div>`;
      })
      .join('');

    const vals = activeSources.map((s) => map[s.id]).filter((v) => typeof v === 'number');
    const spreadVal = vals.length >= 2 ? Math.max(...vals) - Math.min(...vals) : 0;

    tooltip.innerHTML = `
      <div class="tt-head">
        <span>${timeLabel}</span>
        <span class="tt-spread">${vals.length >= 2 ? formatSpreadMetric(spreadVal) : ''}</span>
      </div>
      ${rows}
    `;
    tooltip.hidden = false;

    if (announceSr) {
      const summary = activeSources
        .map((s) => (typeof map[s.id] === 'number' ? `${s.name} ${formatVal(map[s.id])}` : ''))
        .filter(Boolean)
        .join(', ');
      srStatus.textContent = `${timeLabel}: ${summary}`;
    }

    // Keep tooltip safely inside chart bounds on mobile & desktop
    const pct = (x / W) * 100;
    tooltip.style.left = '';
    tooltip.style.right = '';
    if (pct > 58) {
      tooltip.style.right = `${Math.max(2, 100 - pct + 2)}%`;
    } else {
      tooltip.style.left = `${Math.max(2, pct + 2)}%`;
    }
  }

  function hideTooltip() {
    activeIdx = -1;
    crosshair.setAttribute('visibility', 'hidden');
    dotsGroup.innerHTML = '';
    tooltip.hidden = true;
  }

  const handlePointer = (e) => {
    const target = e.target.closest('.chart-hit');
    if (!target) return;
    showIdx(Number(target.dataset.idx), false);
  };

  svg.addEventListener('pointermove', handlePointer);
  svg.addEventListener('pointerdown', handlePointer);
  svg.addEventListener('pointerleave', hideTooltip);

  svg.addEventListener('focus', () => {
    if (activeIdx < 0) showIdx(0, true);
  });
  svg.addEventListener('blur', hideTooltip);
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      showIdx(activeIdx < 0 ? 0 : activeIdx + 1, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      showIdx(activeIdx < 0 ? 0 : activeIdx - 1, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      showIdx(0, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      showIdx(hourly.length - 1, true);
    } else if (e.key === 'Escape') {
      hideTooltip();
    }
  });
}
