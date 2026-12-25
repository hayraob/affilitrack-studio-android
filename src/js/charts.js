import Chart from 'chart.js/auto';
import { STATUS_META } from './config.js';
import { state } from './state.js';
import { escapeHtml, formatCompactIDR, formatIDR, formatNum, parseDateValue, toIsoDate } from './utils.js';
import { getStatusAmount, isPotentialStatus } from './finance.js';

function getPalette() {
  const isDark = document.documentElement.classList.contains('dark');
  return {
    isDark,
    gridColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(9,9,11,0.06)',
    tickColor: isDark ? '#71717a' : '#71717a',
    labelColor: isDark ? '#a1a1aa' : '#52525b',
    accent: isDark ? '#f4f4f5' : '#09090b',
    accentFg: isDark ? '#09090b' : '#f4f4f5',
    barHighlight: isDark ? 'rgba(244,244,245,0.82)' : 'rgba(9,9,11,0.82)',
    dimBar: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(9,9,11,0.12)',
    dimBarMid: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(9,9,11,0.22)',
    dimBarHover: isDark ? 'rgba(255,255,255,0.85)' : 'rgba(9,9,11,0.85)',
    surface: isDark ? '#111114' : '#ffffff',
    tooltipBg: isDark ? '#18181c' : '#ffffff',
    tooltipBorder: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(9,9,11,0.12)',
    tooltipText: isDark ? '#f4f4f5' : '#09090b',
    tooltipMuted: isDark ? '#a1a1aa' : '#71717a',
    crosshair: isDark ? 'rgba(255,255,255,0.20)' : 'rgba(9,9,11,0.16)',
    areaTop: isDark ? 'rgba(244,244,245,0.12)' : 'rgba(9,9,11,0.10)',
    areaBot: isDark ? 'rgba(244,244,245,0.0)' : 'rgba(9,9,11,0.0)',
  };
}

function getReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// Custom plugin: Vertical hairline crosshair + pure monochrome white active X-axis pill
const activePillPlugin = {
  id: 'activeXAxisPill',
  afterDatasetsDraw(chart) {
    const opts = chart.options?.plugins?.activeXAxisPill;
    if (!opts?.enabled) return;
    const { ctx, scales, chartArea } = chart;
    const xScale = scales?.x;
    if (!xScale || !chartArea || !chart.data?.labels?.length) return;

    const activeEls = chart.getActiveElements?.() || [];
    const fallbackIdx =
      typeof opts.defaultIndex === 'number' && opts.defaultIndex >= 0 && opts.defaultIndex < chart.data.labels.length
        ? opts.defaultIndex
        : chart.data.labels.length - 1;
    const idx = activeEls.length ? activeEls[0].index : fallbackIdx;
    const label = String(chart.data.labels[idx] || '');
    if (!label) return;

    const xPos = xScale.getPixelForValue(idx);
    if (!Number.isFinite(xPos)) return;
    const pal = getPalette();

    // Subtle vertical hairline guide strictly clipped inside chartArea
    if (chart.config.type === 'line') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(chartArea.left, chartArea.top, chartArea.right - chartArea.left, chartArea.bottom - chartArea.top);
      ctx.clip();
      ctx.strokeStyle = pal.crosshair;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(xPos, chartArea.top);
      ctx.lineTo(xPos, chartArea.bottom);
      ctx.stroke();
      ctx.restore();
    }

    // Active rounded pill on X-axis (f4f4f5 dark mode / 09090b light mode)
    ctx.save();
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const padX = 8;
    const pillW = Math.min(chartArea.right - chartArea.left, textW + padX * 2);
    const pillH = 20;
    const clampedX = Math.max(chartArea.left + pillW / 2, Math.min(chart.width - pillW / 2 - 2, xPos));
    const pillY = chartArea.bottom + 6;

    drawRoundRect(ctx, clampedX - pillW / 2, pillY, pillW, pillH, 999);
    ctx.fillStyle = pal.accent;
    ctx.fill();

    ctx.fillStyle = pal.accentFg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, clampedX, pillY + pillH / 2 + 0.5);
    ctx.restore();
  },
};

export function setChart(id, config) {
  if (state.charts[id]) {
    state.charts[id].destroy();
    delete state.charts[id];
  }
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const pal = getPalette();
  const reduced = getReducedMotion();

  config.options = config.options || {};
  config.options.plugins = config.options.plugins || {};

  // Matte tooltip styling
  config.options.plugins.tooltip = {
    backgroundColor: pal.tooltipBg,
    borderColor: pal.tooltipBorder,
    borderWidth: 1,
    titleColor: pal.tooltipMuted,
    bodyColor: pal.tooltipText,
    padding: 10,
    cornerRadius: 10,
    titleFont: { family: 'Inter, system-ui, sans-serif', size: 11, weight: '500' },
    bodyFont: { family: 'JetBrains Mono, Inter, monospace', size: 11, weight: '600' },
    displayColors: true,
    boxWidth: 7,
    boxHeight: 7,
    usePointStyle: true,
    ...config.options.plugins.tooltip,
  };

  if (config.options?.scales) {
    Object.values(config.options.scales).forEach((sc) => {
      if (sc.grid && sc.grid.display !== false) sc.grid.color = pal.gridColor;
      if (sc.border === undefined) sc.border = { display: false };
      if (sc.ticks && !sc.ticks.color) sc.ticks.color = pal.tickColor;
    });
  }
  if (config.options?.plugins?.legend?.labels) {
    config.options.plugins.legend.labels.color = pal.labelColor;
  }

  // Global animation guardrails
  if (reduced) {
    config.options.animation = false;
    config.options.transitions = { active: { animation: { duration: 0 } } };
  } else {
    if (config.options.animation === undefined) {
      config.options.animation = {
        duration: 540,
        easing: 'easeOutQuart',
      };
    }
    config.options.transitions = {
      active: { animation: { duration: 400 } },
      ...config.options.transitions,
    };
  }

  state.charts[id] = new Chart(canvas.getContext('2d'), config);
}

export function getBucketKey(d, gran) {
  if (gran === 'month') return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  if (gran === 'week') {
    const dt = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diff = dt.getDate() - dt.getDay() + (dt.getDay() === 0 ? -6 : 1);
    return toIsoDate(new Date(dt.setDate(diff)));
  }
  return toIsoDate(d);
}

export function renderTrendChart(data) {
  const pal = getPalette();
  const useSettle = state.trendMetric === 'settlement';
  const subEl = document.getElementById('trendSubtitle');
  if (subEl) {
    subEl.textContent = useSettle
      ? 'Komisi cair berdasarkan tanggal penyelesaian pembayaran'
      : 'Pergerakan berdasarkan tanggal checkout pesanan';
  }

  const buckets = new Map();
  for (const r of data) {
    const dt = useSettle ? r.settleDate : r.orderDate;
    if (!dt) continue;
    const k = getBucketKey(dt, state.trendGranularity);
    if (!buckets.has(k)) {
      buckets.set(k, { paid: 0, pending: 0, lost: 0, gmv: 0, units: 0, orders: new Set() });
    }
    const b = buckets.get(k);
    if (r.statusKey === 'PAID') b.paid += r.finalEarned;
    else if (isPotentialStatus(r.statusKey)) b.pending += r.estComm;
    else b.lost += r.estComm;
    b.gmv += r.gmv;
    b.units += r.units;
    b.orders.add(r.orderId);
  }

  const keys = Array.from(buckets.keys()).sort();
  const labels = keys.map((k) => {
    const d = parseDateValue(k);
    if (!d) return k;
    if (state.trendGranularity === 'month') return `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    const s = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    return state.trendGranularity === 'week' ? `Mg ${s}` : s;
  });

  // Determine peak bucket index for default active pill & highlight
  const totals = keys.map((k) => {
    const b = buckets.get(k);
    if (state.trendMetric === 'commission') return b.paid + b.pending + b.lost;
    if (state.trendMetric === 'settlement') return b.paid;
    if (state.trendMetric === 'gmv') return b.gmv;
    if (state.trendMetric === 'units') return b.units;
    return b.orders.size;
  });
  let peakIdx = Math.max(0, totals.length - 1);
  let peakVal = -1;
  totals.forEach((v, i) => {
    if (v >= peakVal) {
      peakVal = v;
      peakIdx = i;
    }
  });

  const reduced = getReducedMotion();
  const isSinglePoint = keys.length <= 1;
  const barThicknessMax = isSinglePoint ? 42 : keys.length <= 4 ? 36 : 26;
  let datasets = [];
  let legendItems = [];
  let isCurr = false;
  let type = 'bar';
  let stacked = false;

  if (state.trendMetric === 'commission') {
    isCurr = true;
    stacked = true;
    const cPaid = pal.isDark ? 'rgba(52, 211, 153, 0.58)' : 'rgba(21, 128, 61, 0.58)';
    const cPaidHov = pal.isDark ? 'rgba(52, 211, 153, 0.85)' : 'rgba(21, 128, 61, 0.85)';
    const cPend = pal.isDark ? 'rgba(96, 165, 250, 0.44)' : 'rgba(3, 105, 161, 0.44)';
    const cPendHov = pal.isDark ? 'rgba(96, 165, 250, 0.74)' : 'rgba(3, 105, 161, 0.74)';
    const cLost = pal.isDark ? 'rgba(244, 63, 94, 0.36)' : 'rgba(190, 18, 60, 0.36)';
    const cLostHov = pal.isDark ? 'rgba(244, 63, 94, 0.66)' : 'rgba(190, 18, 60, 0.66)';

    legendItems = [
      { label: 'Sudah Dibayar', color: cPaidHov },
      { label: 'Proses / Belum', color: cPendHov },
      { label: 'Batal / Ditahan', color: cLostHov },
    ];

    datasets = [
      {
        label: 'Sudah Dibayar',
        data: keys.map((k) => Math.round(buckets.get(k).paid)),
        backgroundColor: cPaid,
        hoverBackgroundColor: cPaidHov,
        borderColor: pal.surface,
        borderWidth: 1,
        borderRadius: 4,
        borderSkipped: 'bottom',
        maxBarThickness: barThicknessMax,
        barPercentage: 0.72,
        categoryPercentage: 0.78,
        clip: true,
      },
      {
        label: 'Proses / Belum',
        data: keys.map((k) => Math.round(buckets.get(k).pending)),
        backgroundColor: cPend,
        hoverBackgroundColor: cPendHov,
        borderColor: pal.surface,
        borderWidth: 1,
        borderRadius: 4,
        borderSkipped: 'bottom',
        maxBarThickness: barThicknessMax,
        barPercentage: 0.72,
        categoryPercentage: 0.78,
        clip: true,
      },
      {
        label: 'Batal / Ditahan',
        data: keys.map((k) => Math.round(buckets.get(k).lost)),
        backgroundColor: cLost,
        hoverBackgroundColor: cLostHov,
        borderColor: pal.surface,
        borderWidth: 1,
        borderRadius: { topLeft: 4, topRight: 4, bottomLeft: 2, bottomRight: 2 },
        borderSkipped: 'bottom',
        maxBarThickness: barThicknessMax,
        barPercentage: 0.72,
        categoryPercentage: 0.78,
        clip: true,
      },
    ];
  } else if (state.trendMetric === 'settlement') {
    isCurr = true;
    legendItems = [{ label: 'Komisi Cair', color: pal.barHighlight }];
    datasets = [
      {
        label: 'Komisi Cair',
        data: keys.map((k) => Math.round(buckets.get(k).paid)),
        backgroundColor: (ctx) => (ctx.dataIndex === peakIdx ? pal.barHighlight : pal.dimBar),
        hoverBackgroundColor: pal.accent,
        borderRadius: { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 },
        borderSkipped: 'bottom',
        maxBarThickness: barThicknessMax,
        barPercentage: 0.72,
        categoryPercentage: 0.78,
        clip: true,
      },
    ];
  } else if (state.trendMetric === 'gmv' || state.trendMetric === 'units') {
    isCurr = state.trendMetric === 'gmv';
    type = 'line';
    legendItems = [{ label: isCurr ? 'GMV' : 'Unit Terjual', color: pal.accent }];
    datasets = [
      {
        label: isCurr ? 'GMV' : 'Unit',
        data: keys.map((k) => (isCurr ? Math.round(buckets.get(k).gmv) : buckets.get(k).units)),
        borderColor: pal.accent,
        borderWidth: 1.75,
        fill: !isSinglePoint,
        backgroundColor: (ctx) => {
          const { chart } = ctx;
          const { ctx: c, chartArea } = chart;
          if (!chartArea) return pal.areaTop;
          const grad = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
          grad.addColorStop(0, pal.areaTop);
          grad.addColorStop(1, pal.areaBot);
          return grad;
        },
        tension: 0.34,
        pointRadius: (ctx) => (isSinglePoint || ctx.dataIndex === peakIdx ? 4.5 : 0),
        pointHoverRadius: 5.5,
        pointBackgroundColor: pal.accent,
        pointBorderColor: pal.surface,
        pointBorderWidth: 2,
        clip: true,
      },
    ];
  } else {
    legendItems = [{ label: 'Pesanan Unik', color: pal.barHighlight }];
    datasets = [
      {
        label: 'Pesanan Unik',
        data: keys.map((k) => buckets.get(k).orders.size),
        backgroundColor: (ctx) => (ctx.dataIndex === peakIdx ? pal.barHighlight : pal.dimBar),
        hoverBackgroundColor: pal.accent,
        borderRadius: { topLeft: 4, topRight: 4, bottomLeft: 0, bottomRight: 0 },
        borderSkipped: 'bottom',
        maxBarThickness: barThicknessMax,
        barPercentage: 0.72,
        categoryPercentage: 0.78,
        clip: true,
      },
    ];
  }

  // Render crisp HTML legend OUTSIDE/ABOVE the canvas so shapes can never overlap or clip it
  const legendEl = document.getElementById('trendLegend');
  if (legendEl) {
    legendEl.innerHTML = legendItems
      .map(
        (it) =>
          `<span class="inline-flex items-center gap-1.5 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${it.color}"></span><span>${escapeHtml(it.label)}</span></span>`
      )
      .join('');
  }

  setChart('trendChart', {
    type,
    data: { labels, datasets },
    plugins: [activePillPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      clip: true,
      layout: { padding: { top: 8, right: 10, bottom: 14, left: 6 } },
      interaction: { mode: 'index', intersect: false },
      animation: reduced
        ? false
        : {
            duration: 540,
            easing: 'easeOutQuart',
            delay: (ctx) => (ctx.type === 'data' && ctx.mode === 'default' ? Math.min(260, ctx.dataIndex * 18) : 0),
          },
      plugins: {
        activeXAxisPill: { enabled: labels.length > 0, defaultIndex: peakIdx },
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${isCurr ? formatIDR(ctx.parsed.y) : formatNum(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        x: {
          stacked,
          grid: { display: false },
          border: { display: false },
          ticks: {
            font: { size: 10, family: 'Inter, system-ui, sans-serif' },
            maxRotation: 0,
            autoSkipPadding: 14,
            padding: 10,
          },
        },
        y: {
          stacked,
          beginAtZero: true,
          grace: '12%',
          border: { display: false },
          grid: {},
          ticks: {
            padding: 8,
            font: { size: 10, family: 'JetBrains Mono, Inter, monospace' },
            maxTicksLimit: 5,
            callback: (v) => (isCurr ? formatCompactIDR(v) : formatNum(v)),
          },
        },
      },
    },
  });
}

export function renderStatusBreakdown(data) {
  const pal = getPalette();
  const rawMap = new Map();
  data.forEach((r) => {
    const statusKey = STATUS_META[r.statusKey] ? r.statusKey : 'UNKNOWN';
    if (!rawMap.has(r.statusRaw)) {
      rawMap.set(r.statusRaw, { raw: r.statusRaw, key: statusKey, orders: new Set(), units: 0, val: 0 });
    }
    const s = rawMap.get(r.statusRaw);
    s.orders.add(r.orderId);
    s.units += r.units;
    s.val += getStatusAmount(r);
  });
  const items = Array.from(rawMap.values()).sort((a, b) => b.val - a.val);

  setChart('statusChart', {
    type: 'doughnut',
    data: {
      labels: items.map((i) => i.raw),
      datasets: [
        {
          data: items.map((i) => Math.round(i.val)),
          backgroundColor: items.map((i) => (STATUS_META[i.key] || STATUS_META.UNKNOWN).color),
          borderWidth: 2,
          borderColor: pal.surface,
          hoverOffset: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      animation: getReducedMotion() ? false : { animateRotate: true, duration: 560, easing: 'easeOutQuart' },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${formatIDR(ctx.parsed)}` } },
      },
    },
  });

  const tbody = document.getElementById('statusTableBody');
  if (tbody) {
    tbody.innerHTML =
      items
        .map((i) => {
          const meta = STATUS_META[i.key] || STATUS_META.UNKNOWN;
          return `
            <tr>
              <td class="py-2 pr-2">
                <span class="inline-flex items-center gap-1.5 font-medium">
                  <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${meta.color}"></span>
                  <span class="leading-tight">${escapeHtml(i.raw)}</span>
                </span>
                <span class="block text-[10px] subtle-txt pl-3">${escapeHtml(meta.label)}</span>
              </td>
              <td class="py-2 px-2 text-right num muted">${formatNum(i.orders.size)}</td>
              <td class="py-2 px-2 text-right num muted">${formatNum(i.units)}</td>
              <td class="py-2 pl-2 text-right num idr-nowrap font-semibold">${formatIDR(i.val)}</td>
            </tr>
          `;
        })
        .join('') || `<tr><td colspan="4" class="py-4 text-center muted">Tidak ada data.</td></tr>`;
  }
}

export function renderTimePatternChart(data) {
  const pal = getPalette();
  const badge = document.getElementById('peakTimeBadge');
  const reduced = getReducedMotion();

  if (state.timePatternMode === 'hour') {
    const hours = new Array(24).fill(0);
    data.forEach((r) => {
      if (r.orderDate) hours[r.orderDate.getHours()] += r.units;
    });
    const maxV = Math.max(...hours);
    const peak = hours.indexOf(maxV);
    if (badge) badge.textContent = maxV > 0 ? `Pukul ${String(peak).padStart(2, '0')}:00 (${formatNum(maxV)} unit)` : '-';
    setChart('timePatternChart', {
      type: 'bar',
      data: {
        labels: hours.map((_, h) => `${String(h).padStart(2, '0')}`),
        datasets: [
          {
            label: 'Unit',
            data: hours,
            backgroundColor: hours.map((v) => (v === maxV && v > 0 ? pal.accent : pal.dimBar)),
            hoverBackgroundColor: pal.accent,
            borderRadius: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reduced
          ? false
          : {
              duration: 500,
              easing: 'easeOutQuart',
              delay: (ctx) => (ctx.type === 'data' && ctx.mode === 'default' ? Math.min(280, ctx.dataIndex * 12) : 0),
            },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { title: (it) => `Pukul ${it[0].label}:00`, label: (ctx) => `${formatNum(ctx.parsed.y)} unit` } },
        },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { font: { size: 10 }, maxTicksLimit: 12 } },
          y: { beginAtZero: true, border: { display: false }, grid: {}, ticks: { font: { size: 10 }, maxTicksLimit: 5 } },
        },
      },
    });
  } else {
    const days = new Array(7).fill(0);
    const names = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    data.forEach((r) => {
      if (r.orderDate) days[(r.orderDate.getDay() + 6) % 7] += r.units;
    });
    const maxV = Math.max(...days);
    const peak = days.indexOf(maxV);
    if (badge) badge.textContent = maxV > 0 ? `Hari ${names[peak]} (${formatNum(maxV)} unit)` : '-';
    setChart('timePatternChart', {
      type: 'bar',
      data: {
        labels: names,
        datasets: [
          {
            label: 'Unit',
            data: days,
            backgroundColor: days.map((v) => (v === maxV && v > 0 ? pal.accent : pal.dimBar)),
            hoverBackgroundColor: pal.accent,
            borderRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reduced
          ? false
          : {
              duration: 500,
              easing: 'easeOutQuart',
              delay: (ctx) => (ctx.type === 'data' && ctx.mode === 'default' ? Math.min(260, ctx.dataIndex * 28) : 0),
            },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => `${formatNum(ctx.parsed.y)} unit` } },
        },
        scales: {
          x: { grid: { display: false }, border: { display: false }, ticks: { font: { size: 10 } } },
          y: { beginAtZero: true, border: { display: false }, grid: {}, ticks: { font: { size: 10 }, maxTicksLimit: 5 } },
        },
      },
    });
  }
}

export function renderTopProductsChart(prods, metric) {
  const pal = getPalette();
  const top10 = [...prods].sort((a, b) => b[metric] - a[metric]).slice(0, 10);
  const isCurr = metric !== 'units';
  const isNarrow = typeof window !== 'undefined' && window.innerWidth < 520;
  const maxChars = isNarrow ? 16 : 26;
  const truncateLabel = (s) => {
    const clean = String(s || '').trim();
    return clean.length > maxChars ? `${clean.slice(0, maxChars - 1)}…` : clean;
  };
  const reduced = getReducedMotion();

  setChart('topProductsChart', {
    type: 'bar',
    data: {
      labels: top10.map((p) => truncateLabel(p.name)),
      datasets: [
        {
          label: isCurr ? 'Rp' : 'Unit',
          data: top10.map((p) => Math.round(p[metric])),
          backgroundColor: top10.map((_, i) => (i === 0 ? pal.barHighlight : i < 3 ? pal.dimBarMid : pal.dimBar)),
          hoverBackgroundColor: pal.accent,
          borderRadius: 4,
          maxBarThickness: 28,
          clip: true,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      layout: {
        padding: { left: isNarrow ? 8 : 4, right: 8, top: 2, bottom: 2 },
      },
      animation: reduced
        ? false
        : {
            duration: 540,
            easing: 'easeOutQuart',
            delay: (ctx) => (ctx.type === 'data' && ctx.mode === 'default' ? Math.min(240, ctx.dataIndex * 24) : 0),
          },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (it) => top10[it[0].dataIndex]?.name || '',
            label: (ctx) => (isCurr ? formatIDR(ctx.parsed.x) : `${formatNum(ctx.parsed.x)} unit`),
          },
        },
      },
      scales: {
        x: {
          beginAtZero: true,
          border: { display: false },
          grid: {},
          ticks: {
            font: { size: 10, family: 'JetBrains Mono, Inter, monospace' },
            maxTicksLimit: isNarrow ? 4 : 6,
            callback: (v) => (isCurr ? formatCompactIDR(v) : formatNum(v)),
          },
        },
        y: {
          grid: { display: false },
          border: { display: false },
          afterFit(scale) {
            scale.width = Math.min(scale.width, isNarrow ? 124 : 190);
          },
          ticks: {
            autoSkip: false,
            crossAlign: 'far',
            padding: isNarrow ? 8 : 6,
            color: pal.labelColor,
            font: { size: isNarrow ? 10 : 11, family: 'Inter, system-ui, sans-serif' },
          },
        },
      },
    },
  });
}

export function renderContentTypeChart(data) {
  const pal = getPalette();
  const ctMap = new Map();
  let indirectCount = 0;
  let directCount = 0;
  data.forEach((r) => {
    if (!ctMap.has(r.contentType)) ctMap.set(r.contentType, { type: r.contentType, units: 0 });
    ctMap.get(r.contentType).units += r.units;
    const ind = String(r.indirectRaw || '').trim().toLowerCase();
    if (ind && !['tidak', '0', 'no', 'false', 'langsung', 'direct', '-', '/'].includes(ind)) indirectCount++;
    else directCount++;
  });
  const ctypes = Array.from(ctMap.values()).sort((a, b) => b.units - a.units);
  // Crisp monochrome tonal scale for Format Konten
  const monoPal = pal.isDark
    ? ['#f4f4f5', '#a1a1aa', '#71717a', '#52525b', '#3f3f46', '#27272a']
    : ['#09090b', '#3f3f46', '#71717a', '#a1a1aa', '#d4d4d8', '#e4e4e7'];

  setChart('contentTypeChart', {
    type: 'doughnut',
    data: {
      labels: ctypes.map((c) => c.type),
      datasets: [
        {
          data: ctypes.map((c) => c.units),
          backgroundColor: ctypes.map((_, i) => monoPal[i % monoPal.length]),
          borderWidth: 2,
          borderColor: pal.surface,
          hoverOffset: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '70%',
      animation: getReducedMotion() ? false : { animateRotate: true, duration: 560, easing: 'easeOutQuart' },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 6, boxHeight: 6, padding: 12, font: { size: 11 } },
        },
      },
    },
  });
  const box = document.getElementById('directVsIndirectBox');
  if (box) {
    box.textContent =
      state.colMap.indirect >= 0 && indirectCount > 0
        ? `Langsung: ${formatNum(directCount)} baris • Tidak Langsung: ${formatNum(indirectCount)} baris`
        : 'Kolom Pesanan Tidak Langsung kosong pada laporan ini.';
  }
}
