import Chart from 'chart.js/auto';
import { STATUS_META } from './config.js';
import { state } from './state.js';
import { escapeHtml, formatCompactIDR, formatIDR, formatNum, parseDateValue, toIsoDate } from './utils.js';
import { getStatusAmount, isPotentialStatus } from './finance.js';

export function setChart(id, config) {
  if (state.charts[id]) {
    state.charts[id].destroy();
    delete state.charts[id];
  }
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const isDark = document.documentElement.classList.contains('dark');
  const gridColor = isDark ? '#262930' : '#EFEFEB';
  const tickColor = isDark ? '#9CA1AC' : '#666A73';
  if (config.options?.scales) {
    Object.values(config.options.scales).forEach((sc) => {
      if (sc.grid && sc.grid.display !== false) sc.grid.color = gridColor;
      if (sc.ticks) sc.ticks.color = tickColor;
    });
  }
  if (config.options?.plugins?.legend?.labels) {
    config.options.plugins.legend.labels.color = tickColor;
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

  let datasets = [];
  let isCurr = false;
  let type = 'bar';
  let stacked = false;

  if (state.trendMetric === 'commission') {
    isCurr = true;
    stacked = true;
    datasets = [
      { label: 'Sudah Dibayar', data: keys.map((k) => Math.round(buckets.get(k).paid)), backgroundColor: '#059669', borderRadius: 4 },
      { label: 'Proses / Belum', data: keys.map((k) => Math.round(buckets.get(k).pending)), backgroundColor: '#0284c7', borderRadius: 4 },
      { label: 'Batal / Ditahan', data: keys.map((k) => Math.round(buckets.get(k).lost)), backgroundColor: '#fda4af', borderRadius: 4 },
    ];
  } else if (state.trendMetric === 'settlement') {
    isCurr = true;
    datasets = [
      { label: 'Komisi Cair', data: keys.map((k) => Math.round(buckets.get(k).paid)), backgroundColor: '#059669', borderRadius: 5 },
    ];
  } else if (state.trendMetric === 'gmv') {
    isCurr = true;
    type = 'line';
    datasets = [
      {
        label: 'GMV',
        data: keys.map((k) => Math.round(buckets.get(k).gmv)),
        borderColor: '#059669',
        backgroundColor: 'rgba(5,150,105,0.1)',
        fill: true,
        tension: 0.3,
        pointRadius: 3,
      },
    ];
  } else if (state.trendMetric === 'units') {
    type = 'line';
    datasets = [
      {
        label: 'Unit',
        data: keys.map((k) => buckets.get(k).units),
        borderColor: '#0284c7',
        backgroundColor: 'rgba(2,132,199,0.1)',
        fill: true,
        tension: 0.3,
        pointRadius: 3,
      },
    ];
  } else {
    datasets = [
      { label: 'Pesanan Unik', data: keys.map((k) => buckets.get(k).orders.size), backgroundColor: '#111214', borderRadius: 5 },
    ];
  }

  setChart('trendChart', {
    type,
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7, font: { size: 11 } } },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${isCurr ? formatIDR(ctx.parsed.y) : formatNum(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        x: { stacked, grid: { display: false }, ticks: { font: { size: 11 } } },
        y: {
          stacked,
          beginAtZero: true,
          grid: {},
          ticks: { font: { size: 11 }, callback: (v) => (isCurr ? formatCompactIDR(v) : formatNum(v)) },
        },
      },
    },
  });
}

export function renderStatusBreakdown(data) {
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
          borderColor: document.documentElement.classList.contains('dark') ? '#16181C' : '#FFFFFF',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '66%',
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
                <span class="inline-flex items-center gap-1.5 font-semibold">
                  <span class="w-2 h-2 rounded-full" style="background:${meta.color}"></span>${escapeHtml(i.raw)}
                </span>
                <span class="block text-[10px] muted">${escapeHtml(meta.label)}</span>
              </td>
              <td class="py-2 px-2 text-right num">${formatNum(i.orders.size)}</td>
              <td class="py-2 px-2 text-right num">${formatNum(i.units)}</td>
              <td class="py-2 pl-2 text-right num font-bold">${formatIDR(i.val)}</td>
            </tr>
          `;
        })
        .join('') || `<tr><td colspan="4" class="py-4 text-center muted">Tidak ada data.</td></tr>`;
  }
}

export function renderTimePatternChart(data) {
  const badge = document.getElementById('peakTimeBadge');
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
        labels: hours.map((_, h) => `${String(h).padStart(2, '0')}:00`),
        datasets: [
          {
            label: 'Unit',
            data: hours,
            backgroundColor: hours.map((v) => (v === maxV && v > 0 ? '#059669' : '#9498A1')),
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { font: { size: 10 }, maxTicksLimit: 12 } },
          y: { beginAtZero: true, grid: {}, ticks: { font: { size: 11 } } },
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
            backgroundColor: days.map((v) => (v === maxV && v > 0 ? '#059669' : '#9498A1')),
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { font: { size: 11 } } },
          y: { beginAtZero: true, grid: {}, ticks: { font: { size: 11 } } },
        },
      },
    });
  }
}

export function renderTopProductsChart(prods, metric) {
  const top10 = [...prods].sort((a, b) => b[metric] - a[metric]).slice(0, 10);
  const isCurr = metric !== 'units';
  setChart('topProductsChart', {
    type: 'bar',
    data: {
      labels: top10.map((p) => (p.name.length > 32 ? `${p.name.slice(0, 32)}…` : p.name)),
      datasets: [{ label: isCurr ? 'Rp' : 'Unit', data: top10.map((p) => Math.round(p[metric])), backgroundColor: '#059669', borderRadius: 5 }],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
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
          grid: {},
          ticks: { font: { size: 11 }, callback: (v) => (isCurr ? formatCompactIDR(v) : formatNum(v)) },
        },
        y: { grid: { display: false }, ticks: { font: { size: 11 } } },
      },
    },
  });
}

export function renderContentTypeChart(data) {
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
  const pal = ['#059669', '#0284c7', '#d97706', '#e11d48', '#7c3aed', '#666A73'];
  setChart('contentTypeChart', {
    type: 'doughnut',
    data: {
      labels: ctypes.map((c) => c.type),
      datasets: [
        {
          data: ctypes.map((c) => c.units),
          backgroundColor: ctypes.map((_, i) => pal[i % pal.length]),
          borderWidth: 2,
          borderColor: document.documentElement.classList.contains('dark') ? '#16181C' : '#FFFFFF',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '65%',
      plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 7, font: { size: 11 } } } },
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
