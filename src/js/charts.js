import Chart from 'chart.js/auto';
import { STATUS_META } from './config.js';
import { state } from './state.js';
import { escapeHtml, formatCompactIDR, formatIDR, formatNum, parseDateValue, toIsoDate } from './utils.js';
import { getStatusAmount, isPotentialStatus } from './finance.js';

function getPalette() {
  const isDark = document.documentElement.classList.contains('dark');
  return {
    isDark,
    gridColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
    tickColor: '#71717a',
    labelColor: isDark ? '#a1a1aa' : '#52525b',
    accent: isDark ? '#f4f4f5' : '#18181b',
    barHighlight: isDark ? 'rgba(244,244,245,0.85)' : 'rgba(9,9,11,0.85)',
    dimBar: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(9,9,11,0.14)',
    dimBarMid: isDark ? 'rgba(255,255,255,0.24)' : 'rgba(9,9,11,0.24)',
    surface: isDark ? '#111114' : '#ffffff',
    tooltipBg: isDark ? '#18181c' : '#ffffff',
    tooltipBorder: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(9,9,11,0.12)',
    tooltipText: isDark ? '#f4f4f5' : '#09090b',
    tooltipMuted: isDark ? '#a1a1aa' : '#71717a',
    crosshair: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(9,9,11,0.18)',
    pointHoverBg: isDark ? '#ffffff' : '#09090b',
    pointHoverBorder: isDark ? 'rgba(255,255,255,0.35)' : 'rgba(9,9,11,0.28)',
    areaTop: isDark ? 'rgba(244,244,245,0.14)' : 'rgba(24,24,27,0.10)',
    areaTopSoft: isDark ? 'rgba(244,244,245,0.12)' : 'rgba(24,24,27,0.08)',
    areaBot: isDark ? 'rgba(244,244,245,0)' : 'rgba(24,24,27,0)',
  };
}

function ensureTrendPillEl(canvas) {
  const wrap = canvas?.parentElement;
  if (!wrap) return null;
  let pill = wrap.querySelector(':scope > .trend-x-pill');
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'trend-x-pill';
    pill.setAttribute('aria-hidden', 'true');
    pill.style.opacity = '0';
    wrap.appendChild(pill);
  }
  return pill;
}

// Minimal, safe crosshair plugin: 1px vertical stroke ONLY (zero fill/fillRect/polygon fills).
// The active X-axis white date pill is rendered as a positioned HTML <span> overlay so the
// canvas can never turn solid white.
const trendCrosshairPlugin = {
  id: 'trendCrosshairOverlay',
  afterDatasetsDraw(chart) {
    const { ctx, chartArea, scales, canvas, tooltip } = chart;
    const pill = ensureTrendPillEl(canvas);
    const activeEls = chart.getActiveElements?.() || [];
    if (!activeEls.length || !chartArea || !scales?.x) {
      if (pill) pill.style.opacity = '0';
      return;
    }

    const idx = activeEls[0].index;
    const label = String(chart.data?.labels?.[idx] || '');
    const rawX = Number.isFinite(tooltip?.caretX) ? tooltip.caretX : scales.x.getPixelForValue(idx);
    if (!Number.isFinite(rawX) || !label) {
      if (pill) pill.style.opacity = '0';
      return;
    }

    const pal = getPalette();
    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = pal.crosshair;
    ctx.lineWidth = 1;
    ctx.moveTo(rawX, chartArea.top);
    ctx.lineTo(rawX, chartArea.bottom);
    ctx.stroke();
    ctx.restore();

    if (pill) {
      pill.textContent = label;
      const wrapW = canvas.parentElement?.clientWidth || chart.width;
      const halfW = Math.max(18, (pill.offsetWidth || 44) / 2);
      const clampedLeft = Math.max(halfW + 2, Math.min(wrapW - halfW - 2, rawX));
      pill.style.left = `${clampedLeft}px`;
      pill.style.top = `${chartArea.bottom + 4}px`;
      pill.style.opacity = '1';
    }
  },
};

function getReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const MIN_ZOOM_WINDOW = 4;
const chartZoomStore = {
  trendChart: { sig: '', startIdx: 0, endIdx: 0, total: 0, full: null, applyFn: null, pinch: null, pan: null },
  timePatternChart: { sig: '', startIdx: 0, endIdx: 0, total: 0, full: null, applyFn: null, pinch: null, pan: null },
};

function isChartZoomed(st) {
  return Boolean(st && st.total > MIN_ZOOM_WINDOW && (st.startIdx > 0 || st.endIdx < st.total - 1));
}

function getTouchDist(t1, t2) {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

function ensureZoomResetBtn(canvasId) {
  const canvas = document.getElementById(canvasId);
  const wrap = canvas?.parentElement;
  if (!wrap) return null;
  let btn = wrap.querySelector(':scope > .chart-zoom-reset');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chart-zoom-reset is-hidden';
    btn.textContent = 'Reset 1×';
    btn.setAttribute('aria-label', 'Reset zoom grafik');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = chartZoomStore[canvasId];
      if (!st || !st.applyFn) return;
      st.startIdx = 0;
      st.endIdx = Math.max(0, st.total - 1);
      st.applyFn(false);
    });
    wrap.appendChild(btn);
  }
  return btn;
}

function syncZoomResetBtn(canvasId) {
  const btn = ensureZoomResetBtn(canvasId);
  if (!btn) return;
  const zoomed = isChartZoomed(chartZoomStore[canvasId]);
  btn.classList.toggle('is-hidden', !zoomed);
}

function hideTrendPill(canvasId) {
  if (canvasId !== 'trendChart') return;
  const existingPill = document.getElementById('trendChart')?.parentElement?.querySelector(':scope > .trend-x-pill');
  if (existingPill) existingPill.style.opacity = '0';
}

function attachChartZoom(canvasId) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || canvas.dataset.zoomBound === '1') return;
  canvas.dataset.zoomBound = '1';
  canvas.dataset.chartZoom = 'true';
  canvas.style.touchAction = 'pan-y';

  const st = chartZoomStore[canvasId];
  if (!st) return;

  const hideActiveTooltip = () => {
    const ch = state.charts[canvasId];
    if (ch?.tooltip?.setActiveElements) {
      ch.setActiveElements([]);
      ch.tooltip.setActiveElements([], { x: 0, y: 0 });
    }
    hideTrendPill(canvasId);
  };

  canvas.addEventListener(
    'touchstart',
    (e) => {
      if (st.total <= MIN_ZOOM_WINDOW) return;
      if (e.touches.length === 2) {
        const rect = canvas.getBoundingClientRect();
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
        const chartArea = state.charts[canvasId]?.chartArea;
        const areaLeft = chartArea ? chartArea.left : 0;
        const areaW = chartArea ? Math.max(1, chartArea.width) : Math.max(1, rect.width);
        const centerRatio = Math.max(0, Math.min(1, (midX - areaLeft) / areaW));
        st.pinch = {
          startDist: Math.max(14, getTouchDist(e.touches[0], e.touches[1])),
          startIdx: st.startIdx,
          endIdx: st.endIdx,
          centerRatio,
        };
        st.pan = null;
        hideActiveTooltip();
      } else if (e.touches.length === 1 && isChartZoomed(st)) {
        st.pan = {
          startX: e.touches[0].clientX,
          startY: e.touches[0].clientY,
          startIdx: st.startIdx,
          endIdx: st.endIdx,
          lockedAxis: null,
        };
      }
    },
    { passive: true }
  );

  canvas.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length === 2 && st.pinch && st.total > MIN_ZOOM_WINDOW && st.applyFn) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const scale = dist / st.pinch.startDist;
        const origLen = st.pinch.endIdx - st.pinch.startIdx + 1;
        const newLen = Math.max(MIN_ZOOM_WINDOW, Math.min(st.total, Math.round(origLen / scale)));
        const centerIdx = st.pinch.startIdx + origLen * st.pinch.centerRatio;
        let nextStart = Math.round(centerIdx - newLen * st.pinch.centerRatio);
        nextStart = Math.max(0, Math.min(st.total - newLen, nextStart));
        const nextEnd = nextStart + newLen - 1;
        if (nextStart !== st.startIdx || nextEnd !== st.endIdx) {
          st.startIdx = nextStart;
          st.endIdx = nextEnd;
          hideActiveTooltip();
          st.applyFn(true);
        }
        return;
      }

      if (e.touches.length === 1 && st.pan && isChartZoomed(st) && st.applyFn) {
        const dx = e.touches[0].clientX - st.pan.startX;
        const dy = e.touches[0].clientY - st.pan.startY;
        if (!st.pan.lockedAxis && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
          st.pan.lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.1 ? 'x' : 'y';
        }
        if (st.pan.lockedAxis === 'x') {
          e.preventDefault();
          const winLen = st.pan.endIdx - st.pan.startIdx + 1;
          const ch = state.charts[canvasId];
          const chartW = Math.max(120, ch?.chartArea?.width || canvas.clientWidth || 300);
          const pxPerIdx = chartW / Math.max(1, winLen - 1);
          const shift = Math.round(-dx / pxPerIdx);
          const nextStart = Math.max(0, Math.min(st.total - winLen, st.pan.startIdx + shift));
          const nextEnd = nextStart + winLen - 1;
          if (nextStart !== st.startIdx || nextEnd !== st.endIdx) {
            st.startIdx = nextStart;
            st.endIdx = nextEnd;
            hideActiveTooltip();
            st.applyFn(true);
          }
        }
      }
    },
    { passive: false }
  );

  const endTouch = (e) => {
    if (!e.touches || e.touches.length < 2) st.pinch = null;
    if (!e.touches || e.touches.length === 0) st.pan = null;
  };
  canvas.addEventListener('touchend', endTouch, { passive: true });
  canvas.addEventListener('touchcancel', endTouch, { passive: true });
}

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
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;

  const makeGradientFill = (topColor) => (ctx) => {
    const { ctx: c, chartArea } = ctx.chart;
    if (!chartArea) return topColor;
    const grad = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    grad.addColorStop(0, topColor);
    grad.addColorStop(1, pal.areaBot);
    return grad;
  };

  const basePointOpts = {
    tension: 0.32,
    pointRadius: isSinglePoint ? 5 : 0,
    pointHoverRadius: 4.5,
    pointHitRadius: 18,
    pointBackgroundColor: pal.accent,
    pointBorderColor: pal.surface,
    pointBorderWidth: isSinglePoint ? 2 : 0,
    pointHoverBackgroundColor: pal.pointHoverBg,
    pointHoverBorderColor: pal.pointHoverBorder,
    pointHoverBorderWidth: 4,
    clip: true,
  };

  let datasets = [];
  let legendItems = [];
  let isCurr = false;

  if (state.trendMetric === 'commission') {
    isCurr = true;
    const cPaid = pal.accent;
    const cPend = pal.isDark ? 'rgba(96, 165, 250, 0.7)' : 'rgba(37, 99, 235, 0.68)';
    const cLost = pal.isDark ? 'rgba(244, 63, 94, 0.55)' : 'rgba(225, 29, 72, 0.55)';

    legendItems = [
      { label: 'Sudah Dibayar', color: cPaid, dashed: false },
      { label: 'Proses / Belum', color: cPend, dashed: false },
      { label: 'Batal / Ditahan', color: cLost, dashed: true },
    ];

    datasets = [
      {
        label: 'Sudah Dibayar',
        data: keys.map((k) => Math.round(buckets.get(k).paid)),
        borderColor: cPaid,
        borderWidth: 1.75,
        fill: !isSinglePoint,
        backgroundColor: makeGradientFill(pal.areaTopSoft),
        ...basePointOpts,
        pointBackgroundColor: cPaid,
      },
      {
        label: 'Proses / Belum',
        data: keys.map((k) => Math.round(buckets.get(k).pending)),
        borderColor: cPend,
        borderWidth: 1.25,
        fill: false,
        ...basePointOpts,
        pointBackgroundColor: cPend,
        pointHoverBackgroundColor: cPend,
        pointHoverBorderColor: pal.isDark ? 'rgba(96, 165, 250, 0.30)' : 'rgba(37, 99, 235, 0.28)',
      },
      {
        label: 'Batal / Ditahan',
        data: keys.map((k) => Math.round(buckets.get(k).lost)),
        borderColor: cLost,
        borderWidth: 1.25,
        borderDash: [4, 4],
        fill: false,
        ...basePointOpts,
        pointBackgroundColor: cLost,
        pointHoverBackgroundColor: cLost,
        pointHoverBorderColor: pal.isDark ? 'rgba(244, 63, 94, 0.28)' : 'rgba(225, 29, 72, 0.25)',
      },
    ];
  } else {
    let label = 'Pesanan Unik';
    let seriesData = keys.map((k) => buckets.get(k).orders.size);
    if (state.trendMetric === 'settlement') {
      isCurr = true;
      label = 'Komisi Cair';
      seriesData = keys.map((k) => Math.round(buckets.get(k).paid));
    } else if (state.trendMetric === 'gmv') {
      isCurr = true;
      label = 'GMV';
      seriesData = keys.map((k) => Math.round(buckets.get(k).gmv));
    } else if (state.trendMetric === 'units') {
      isCurr = false;
      label = 'Unit Terjual';
      seriesData = keys.map((k) => buckets.get(k).units);
    }

    legendItems = [{ label, color: pal.accent, dashed: false }];
    datasets = [
      {
        label,
        data: seriesData,
        borderColor: pal.accent,
        borderWidth: 1.75,
        fill: !isSinglePoint,
        backgroundColor: makeGradientFill(pal.areaTop),
        ...basePointOpts,
      },
    ];
  }

  // Render crisp HTML legend OUTSIDE/ABOVE the canvas so shapes can never overlap or clip it
  const legendEl = document.getElementById('trendLegend');
  if (legendEl) {
    legendEl.innerHTML = legendItems
      .map((it) =>
        it.dashed
          ? `<span class="inline-flex items-center gap-1.5 whitespace-nowrap"><span class="w-3 border-t-[1.5px] border-dashed shrink-0" style="border-color:${it.color}"></span><span>${escapeHtml(it.label)}</span></span>`
          : `<span class="inline-flex items-center gap-1.5 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${it.color}"></span><span>${escapeHtml(it.label)}</span></span>`
      )
      .join('');
  }

  // Reset HTML pill overlay on re-render so switching granularity never leaves a stale pill
  hideTrendPill('trendChart');

  const f = state.filters || {};
  const sig = `${state.trendMetric}|${state.trendGranularity}|${f.dateFrom || ''}|${f.dateTo || ''}|${f.status || ''}|${f.shop || ''}|${f.contentType || ''}|${labels.length}|${keys[0] || ''}|${keys[keys.length - 1] || ''}`;
  const st = chartZoomStore.trendChart;
  if (st.sig !== sig) {
    st.sig = sig;
    st.total = labels.length;
    st.startIdx = 0;
    st.endIdx = Math.max(0, labels.length - 1);
  } else {
    st.total = labels.length;
    st.startIdx = Math.max(0, Math.min(st.startIdx, Math.max(0, st.total - 1)));
    st.endIdx = Math.max(st.startIdx, Math.min(st.endIdx, Math.max(0, st.total - 1)));
  }
  st.full = { labels, datasets, isCurr };

  const applyTrendSlice = (isGesture) => {
    const s = st.startIdx;
    const e = st.endIdx;
    const sliceLabels = st.full.labels.slice(s, e + 1);
    const sliceSingle = sliceLabels.length <= 1;
    const sliceDatasets = st.full.datasets.map((ds) => ({
      ...ds,
      data: ds.data.slice(s, e + 1),
      pointRadius: sliceSingle ? 5 : 0,
      pointBorderWidth: sliceSingle ? 2 : 0,
      fill: sliceSingle ? false : ds.fill,
    }));
    syncZoomResetBtn('trendChart');

    const existing = state.charts.trendChart;
    if (isGesture && existing) {
      existing.data.labels = sliceLabels;
      existing.data.datasets.forEach((ds, i) => {
        if (!sliceDatasets[i]) return;
        ds.data = sliceDatasets[i].data;
        ds.pointRadius = sliceDatasets[i].pointRadius;
        ds.pointBorderWidth = sliceDatasets[i].pointBorderWidth;
        ds.fill = sliceDatasets[i].fill;
      });
      existing.update('none');
      return;
    }

    setChart('trendChart', {
      type: 'line',
      data: { labels: sliceLabels, datasets: sliceDatasets },
      plugins: [trendCrosshairPlugin],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        clip: true,
        layout: { padding: { top: 10, right: 10, bottom: 8, left: 4 } },
        interaction: { mode: 'index', intersect: false },
        animation: reduced
          ? false
          : {
              duration: 520,
              easing: 'easeOutQuart',
            },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: pal.tooltipBg,
            borderColor: pal.tooltipBorder,
            borderWidth: 1,
            titleColor: pal.tooltipMuted,
            bodyColor: pal.tooltipText,
            padding: 10,
            cornerRadius: 10,
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${st.full.isCurr ? formatIDR(ctx.parsed.y) : formatNum(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: pal.tickColor,
              font: { size: 11, family: 'Inter, system-ui, sans-serif' },
              maxRotation: 0,
              autoSkip: true,
              autoSkipPadding: 14,
              maxTicksLimit: isMobile ? 6 : 7,
              padding: 8,
            },
          },
          y: {
            beginAtZero: true,
            grace: '12%',
            border: { display: false },
            grid: { color: pal.gridColor },
            ticks: {
              color: pal.tickColor,
              padding: 8,
              font: { size: 11, family: 'JetBrains Mono, Inter, monospace' },
              maxTicksLimit: 5,
              callback: (v) => (st.full.isCurr ? formatCompactIDR(v) : formatNum(v)),
            },
          },
        },
      },
    });
  };

  st.applyFn = applyTrendSlice;
  attachChartZoom('trendChart');
  applyTrendSlice(false);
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
  const isHour = state.timePatternMode === 'hour';

  let labels;
  let values;
  let maxV = 0;
  if (isHour) {
    values = new Array(24).fill(0);
    data.forEach((r) => {
      if (r.orderDate) values[r.orderDate.getHours()] += r.units;
    });
    labels = values.map((_, h) => `${String(h).padStart(2, '0')}`);
    maxV = Math.max(...values);
    const peak = values.indexOf(maxV);
    if (badge) badge.textContent = maxV > 0 ? `Pukul ${String(peak).padStart(2, '0')}:00 (${formatNum(maxV)} unit)` : '-';
  } else {
    values = new Array(7).fill(0);
    labels = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    data.forEach((r) => {
      if (r.orderDate) values[(r.orderDate.getDay() + 6) % 7] += r.units;
    });
    maxV = Math.max(...values);
    const peak = values.indexOf(maxV);
    if (badge) badge.textContent = maxV > 0 ? `Hari ${labels[peak]} (${formatNum(maxV)} unit)` : '-';
  }

  const bgColors = values.map((v) => (v === maxV && v > 0 ? pal.accent : pal.dimBar));
  const f = state.filters || {};
  const sig = `${state.timePatternMode}|${f.dateFrom || ''}|${f.dateTo || ''}|${f.status || ''}|${f.shop || ''}|${f.contentType || ''}|${data.length}`;
  const st = chartZoomStore.timePatternChart;
  if (st.sig !== sig) {
    st.sig = sig;
    st.total = labels.length;
    st.startIdx = 0;
    st.endIdx = Math.max(0, labels.length - 1);
  } else {
    st.total = labels.length;
    st.startIdx = Math.max(0, Math.min(st.startIdx, Math.max(0, st.total - 1)));
    st.endIdx = Math.max(st.startIdx, Math.min(st.endIdx, Math.max(0, st.total - 1)));
  }
  st.full = { labels, values, bgColors, isHour };

  const applyTimeSlice = (isGesture) => {
    const s = st.startIdx;
    const e = st.endIdx;
    const sLabels = st.full.labels.slice(s, e + 1);
    const sValues = st.full.values.slice(s, e + 1);
    const sColors = st.full.bgColors.slice(s, e + 1);
    syncZoomResetBtn('timePatternChart');

    const existing = state.charts.timePatternChart;
    if (isGesture && existing) {
      existing.data.labels = sLabels;
      existing.data.datasets[0].data = sValues;
      existing.data.datasets[0].backgroundColor = sColors;
      existing.update('none');
      return;
    }

    setChart('timePatternChart', {
      type: 'bar',
      data: {
        labels: sLabels,
        datasets: [
          {
            label: 'Unit',
            data: sValues,
            backgroundColor: sColors,
            hoverBackgroundColor: pal.accent,
            borderRadius: st.full.isHour ? 3 : 5,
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
              delay: (ctx) =>
                ctx.type === 'data' && ctx.mode === 'default'
                  ? Math.min(st.full.isHour ? 280 : 260, ctx.dataIndex * (st.full.isHour ? 12 : 28))
                  : 0,
            },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: st.full.isHour
              ? { title: (it) => `Pukul ${it[0].label}:00`, label: (ctx) => `${formatNum(ctx.parsed.y)} unit` }
              : { label: (ctx) => `${formatNum(ctx.parsed.y)} unit` },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: st.full.isHour ? { font: { size: 10 }, maxTicksLimit: 12 } : { font: { size: 10 } },
          },
          y: { beginAtZero: true, border: { display: false }, grid: {}, ticks: { font: { size: 10 }, maxTicksLimit: 5 } },
        },
      },
    });
  };

  st.applyFn = applyTimeSlice;
  attachChartZoom('timePatternChart');
  applyTimeSlice(false);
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
