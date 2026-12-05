/**
 * Interactive SVG multi-source 24-hour temperature comparison chart
 * showing individual source curves, consensus line, and min-max spread band.
 */

export function renderHourlyChart(container, { consensus, sources, enabledIds, unit, formatTemp }) {
  const hourly = consensus?.hourly || [];
  if (hourly.length < 2) {
    container.innerHTML = `<div class="chart-empty">Not enough hourly data to plot comparison.</div>`;
    return;
  }

  const activeSources = sources.filter((s) => s.status === 'ok' && enabledIds.has(s.id));

  const allVals = [];
  for (const h of hourly) {
    for (const s of activeSources) {
      const v = h.bySource?.[s.id];
      if (typeof v === 'number') allVals.push(v);
    }
    if (typeof h.tempC === 'number') allVals.push(h.tempC);
  }
  if (allVals.length === 0) {
    container.innerHTML = `<div class="chart-empty">Enable at least one weather source to view the chart.</div>`;
    return;
  }

  const minC = Math.min(...allVals) - 1.5;
  const maxC = Math.max(...allVals) + 1.5;
  const spanC = Math.max(2, maxC - minC);

  const W = 820;
  const H = 260;
  const pad = { top: 20, right: 24, bottom: 36, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const xAt = (idx) => pad.left + (idx / (hourly.length - 1)) * plotW;
  const yAt = (tempC) => pad.top + ((maxC - tempC) / spanC) * plotH;

  const bandTop = [];
  const bandBottom = [];
  hourly.forEach((h, i) => {
    const vals = activeSources
      .map((s) => h.bySource?.[s.id])
      .filter((v) => typeof v === 'number');
    if (vals.length >= 2) {
      bandTop.push(`${xAt(i).toFixed(1)},${yAt(Math.max(...vals)).toFixed(1)}`);
      bandBottom.unshift(`${xAt(i).toFixed(1)},${yAt(Math.min(...vals)).toFixed(1)}`);
    }
  });
  const bandPath = bandTop.length >= 2 ? `M ${bandTop.join(' L ')} L ${bandBottom.join(' L ')} Z` : '';

  const gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const valC = minC + (spanC * i) / 4;
    const y = yAt(valC);
    gridLines.push(`
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" class="chart-grid" />
      <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-label">${formatTemp(valC, false)}</text>
    `);
  }

  const xLabels = hourly
    .map((h, i) => {
      if (i % 3 !== 0 && i !== hourly.length - 1) return '';
      const hourNum = Number(h.time.slice(11, 13));
      const label = i === 0 ? 'Now' : `${hourNum % 12 || 12}${hourNum >= 12 ? 'p' : 'a'}`;
      return `<text x="${xAt(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" class="chart-axis-label">${label}</text>`;
    })
    .join('');

  const sourcePaths = activeSources
    .map((src) => {
      const pts = [];
      hourly.forEach((h, i) => {
        const v = h.bySource?.[src.id];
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
    const vals = activeSources.map((s) => h.bySource?.[s.id]).filter((v) => typeof v === 'number');
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : h.tempC;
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

  container.innerHTML = `
    <div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="24-hour multi-source temperature comparison in °${unit}">
        ${gridLines.join('')}
        ${xLabels}
        ${bandPath ? `<path d="${bandPath}" class="chart-band" />` : ''}
        ${sourcePaths}
        ${consensusPts.length >= 2 ? `<path d="${consensusPts.join(' ')}" fill="none" class="chart-consensus-line" stroke-width="2.4" stroke-dasharray="5 4" />` : ''}
        <line id="chart-crosshair" x1="0" y1="${pad.top}" x2="0" y2="${H - pad.bottom}" class="chart-crosshair" visibility="hidden" />
        ${hitTargets}
      </svg>
      <div class="chart-tooltip" id="chart-tooltip" hidden></div>
    </div>
  `;

  const svg = container.querySelector('.chart-svg');
  const crosshair = container.querySelector('#chart-crosshair');
  const tooltip = container.querySelector('#chart-tooltip');

  function showIdx(idx) {
    const h = hourly[idx];
    if (!h) return;
    const x = xAt(idx);
    crosshair.setAttribute('x1', x.toFixed(1));
    crosshair.setAttribute('x2', x.toFixed(1));
    crosshair.setAttribute('visibility', 'visible');

    const hourNum = Number(h.time.slice(11, 13));
    const timeLabel = `${hourNum % 12 || 12}:00 ${hourNum >= 12 ? 'PM' : 'AM'}`;
    const rows = activeSources
      .map((s) => {
        const v = h.bySource?.[s.id];
        if (typeof v !== 'number') return '';
        return `<div class="tt-row"><span class="tt-dot" style="background:${s.color}"></span><span class="tt-name">${s.name}</span><strong>${formatTemp(v)}</strong></div>`;
      })
      .join('');

    const vals = activeSources.map((s) => h.bySource?.[s.id]).filter((v) => typeof v === 'number');
    const spreadVal = vals.length >= 2 ? Math.max(...vals) - Math.min(...vals) : 0;
    const spreadFormatted = unit === 'F' ? `±${((spreadVal * 9) / 5 / 2).toFixed(1)}°F` : `±${(spreadVal / 2).toFixed(1)}°C`;

    tooltip.innerHTML = `
      <div class="tt-head">
        <span>${timeLabel}</span>
        <span class="tt-spread">${vals.length >= 2 ? spreadFormatted : ''}</span>
      </div>
      ${rows}
    `;
    tooltip.hidden = false;
    const pct = (x / W) * 100;
    tooltip.style.left = pct > 68 ? `${pct - 26}%` : `${pct + 2}%`;
  }

  svg.addEventListener('pointermove', (e) => {
    const target = e.target.closest('.chart-hit');
    if (!target) return;
    showIdx(Number(target.dataset.idx));
  });

  svg.addEventListener('pointerleave', () => {
    crosshair.setAttribute('visibility', 'hidden');
    tooltip.hidden = true;
  });
}
