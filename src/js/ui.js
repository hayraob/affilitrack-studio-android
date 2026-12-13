import {
  SCHEMA_FIELDS,
  STATUS_META,
  STORAGE_LAST_REPORT_KEY,
  STORAGE_REMEMBER_KEY,
  STORAGE_THEME_KEY,
} from './config.js';
import { createDefaultFilters, resetReportStateData, state } from './state.js';
import {
  animateCounter,
  escapeHtml,
  formatCompactIDR,
  formatDateDisplay,
  formatDateTimeDisplay,
  formatIDR,
  formatNum,
  parseDateValue,
  refreshIcons,
  resolveContentUploadDate,
  showToast,
  toggleModal,
  toIsoDate,
} from './utils.js';
import {
  aggregateProducts,
  computePeriodComparison,
  getPotentialCommission,
  isLostStatus,
  isPotentialStatus,
} from './finance.js';
import { detectColumns, handleFileUpload, processMatrixWithMap } from './parser.js';
import {
  renderContentTypeChart,
  renderStatusBreakdown,
  renderTimePatternChart,
  renderTopProductsChart,
  renderTrendChart,
} from './charts.js';
import { renderBusinessInsights } from './insights.js';
import { resetAiSessionState, updateAiFilterStaleState } from './aiAdvisor.js';
import { fetchLiveHolidays, renderRadarCampaigns } from './radar.js';
import { exportCsv, exportPdf, exportWorkbookXlsx } from './export.js';

export { toggleModal };

export function updatePresetButtons(active) {
  document.querySelectorAll('.preset-btn').forEach((b) => {
    b.className =
      b.dataset.preset === active
        ? 'preset-btn px-3 py-1 rounded-lg font-semibold bg-[var(--bg-surface)]'
        : 'preset-btn px-3 py-1 rounded-lg font-medium muted';
  });
}

export function switchTab(tab) {
  if (!state.hasData && tab !== 'radar' && tab !== 'overview') {
    showToast('Upload laporan affiliate terlebih dahulu.', 'info');
    tab = 'overview';
  }
  state.activeTab = tab;
  document.querySelectorAll('.desk-tab, .mob-tab').forEach((b) => {
    b.setAttribute('aria-selected', b.dataset.tab === tab ? 'true' : 'false');
  });
  if (!state.hasData) {
    document.getElementById('emptyStateView')?.classList.toggle('hidden', tab === 'radar');
    document.getElementById('tab-radar')?.classList.toggle('hidden', tab !== 'radar');
  } else {
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tab}`));
    Object.values(state.charts).forEach((ch) => ch && ch.resize());
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function applyTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  const btn = document.getElementById('btnThemeToggle');
  if (btn) {
    btn.innerHTML = `<i id="themeIcon" data-lucide="${dark ? 'sun' : 'moon'}" class="w-4 h-4"></i>`;
    refreshIcons();
  }
  try {
    localStorage.setItem(STORAGE_THEME_KEY, dark ? 'dark' : 'light');
  } catch (_) {}
  if (state.hasData) renderDashboard();
}

let activeProcTimers = [];

export function runProcessingAnimation(fileName, onComplete) {
  activeProcTimers.forEach((id) => clearTimeout(id));
  activeProcTimers = [];

  const overlay = document.getElementById('processingOverlay');
  const bar = document.getElementById('procProgressBar');
  const label = document.getElementById('procFileLabel');
  const steps = document.querySelectorAll('#procSteps li');

  if (!overlay || !bar || !steps.length) {
    if (typeof onComplete === 'function') onComplete();
    return;
  }

  if (label) label.textContent = fileName || 'Membaca file...';

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (typeof onComplete === 'function') onComplete();
    return;
  }

  steps.forEach((li, idx) => {
    li.className = 'flex items-center gap-2.5 subtle-txt';
    const d = li.querySelector('.step-dot');
    if (d) {
      d.className = 'step-dot w-5 h-5 rounded-full border border-[#D2D2CB] dark:border-white/20 flex items-center justify-center text-[10px] shrink-0';
      d.textContent = String(idx + 1);
    }
  });

  bar.style.width = '0%';
  overlay.classList.remove('hidden', 'opacity-100');
  overlay.classList.add('flex', 'opacity-0');
  // Force reflow so opacity-0 -> opacity-100 transitions smoothly
  void overlay.offsetWidth;
  overlay.classList.remove('opacity-0');
  overlay.classList.add('opacity-100');

  const stepDelays = [90, 300, 520, 740];
  const stepCount = steps.length;

  stepDelays.forEach((delay, idx) => {
    const timer = setTimeout(() => {
      const pct = Math.min(100, Math.round(((idx + 1) / stepCount) * 100));
      bar.style.width = `${pct}%`;
      steps.forEach((li, si) => {
        const d = li.querySelector('.step-dot');
        if (!d) return;
        if (si < idx) {
          li.className = 'flex items-center gap-2.5 font-medium';
          d.className = 'step-dot w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] shrink-0';
          d.textContent = '✓';
        } else if (si === idx) {
          li.className = 'flex items-center gap-2.5 font-bold';
          d.className = 'step-dot w-5 h-5 rounded-full bg-[#111214] dark:bg-white text-white dark:text-[#111214] flex items-center justify-center text-[10px] shrink-0';
        }
      });
    }, delay);
    activeProcTimers.push(timer);
  });

  const finishTimer = setTimeout(() => {
    bar.style.width = '100%';
    const lastStep = steps[steps.length - 1];
    if (lastStep) {
      lastStep.className = 'flex items-center gap-2.5 font-medium';
      const lastDot = lastStep.querySelector('.step-dot');
      if (lastDot) {
        lastDot.className = 'step-dot w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] shrink-0';
        lastDot.textContent = '✓';
      }
    }

    const fadeTimer = setTimeout(() => {
      overlay.classList.remove('opacity-100');
      overlay.classList.add('opacity-0');

      const hideTimer = setTimeout(() => {
        overlay.classList.add('hidden');
        overlay.classList.remove('flex', 'opacity-0');
        activeProcTimers = [];
        if (typeof onComplete === 'function') onComplete();
      }, 200);
      activeProcTimers.push(hideTimer);
    }, 180);
    activeProcTimers.push(fadeTimer);
  }, 940);
  activeProcTimers.push(finishTimer);
}

export function renderKPIs(data, pop) {
  const makeBucket = () => ({ orders: new Set(), units: 0, est: 0, act: 0 });
  const grp = {
    PAID: makeBucket(),
    PROCESSING: makeBucket(),
    UNPAID: makeBucket(),
    INELIGIBLE: makeBucket(),
    FROZEN: makeBucket(),
    UNKNOWN: makeBucket(),
  };

  const allOrders = new Set();
  const validOrders = new Set();
  const lostOrders = new Set();
  let totalGmv = 0;
  let validGmv = 0;
  let units = 0;
  let refunds = 0;
  let totalEst = 0;
  let totalBonus = 0;
  let totalTax = 0;
  let totalShare = 0;

  for (const r of data) {
    const sk = grp[r.statusKey] ? r.statusKey : 'UNKNOWN';
    const g = grp[sk];
    g.orders.add(r.orderId);
    g.units += r.units;
    g.est += r.estComm;
    g.act += r.finalEarned;

    allOrders.add(r.orderId);
    totalGmv += r.gmv;
    units += r.units;
    refunds += r.refunds;
    totalEst += r.estComm;
    totalBonus += sk === 'PAID' ? r.actBonus : isPotentialStatus(sk) ? r.estBonus : 0;
    totalTax += r.taxes;
    totalShare += r.partnerShare;

    if (isPotentialStatus(sk)) {
      validOrders.add(r.orderId);
      validGmv += r.gmv;
    } else {
      lostOrders.add(r.orderId);
    }
  }

  const totalValidPot = grp.PAID.act + grp.PROCESSING.est + grp.UNPAID.est;
  const totalLostEst = grp.INELIGIBLE.est + grp.FROZEN.est + grp.UNKNOWN.est;
  const paidPct = totalValidPot > 0 ? (grp.PAID.act / totalValidPot) * 100 : 0;
  const procPct = totalValidPot > 0 ? (grp.PROCESSING.est / totalValidPot) * 100 : 0;
  const unpPct = totalValidPot > 0 ? (grp.UNPAID.est / totalValidPot) * 100 : 0;
  const lostPct = allOrders.size > 0 ? ((lostOrders.size / allOrders.size) * 100).toFixed(1) : '0.0';
  const netUnits = Math.max(0, units - refunds);
  const aov = validOrders.size > 0 ? validGmv / validOrders.size : 0;
  const refPct = units > 0 ? ((refunds / units) * 100).toFixed(1) : '0.0';

  animateCounter('kpiFinalEarnings', grp.PAID.act, formatIDR);
  animateCounter('kpiPaidComm', grp.PAID.act, formatIDR);
  animateCounter('kpiProcessingComm', grp.PROCESSING.est, formatIDR);
  animateCounter('kpiUnpaidComm', grp.UNPAID.est, formatIDR);
  animateCounter('kpiIneligibleComm', totalLostEst, formatIDR);
  animateCounter('kpiTotalGmv', totalGmv, formatCompactIDR);
  animateCounter('kpiNetUnits', netUnits, (v) => `${formatNum(v)} unit`);
  animateCounter('kpiAov', aov, formatCompactIDR);

  document.getElementById('kpiValidPotentialSub').textContent = `Total Potensi Valid: ${formatIDR(totalValidPot)}`;
  document.getElementById('kpiPaidRatePill').textContent = `${paidPct.toFixed(1)}% Cair`;
  document.getElementById('kpiHeroOrdersText').textContent = `${formatNum(validOrders.size)} / ${formatNum(allOrders.size)} valid`;
  document.getElementById('barPaid').style.width = `${paidPct}%`;
  document.getElementById('barProcessing').style.width = `${procPct}%`;
  document.getElementById('barUnpaid').style.width = `${unpPct}%`;

  document.getElementById('kpiPaidSub').textContent = `${formatNum(grp.PAID.orders.size)} pesanan • ${formatNum(grp.PAID.units)} unit`;
  document.getElementById('kpiProcessingSub').textContent = `${formatNum(grp.PROCESSING.orders.size)} pesanan • ${formatNum(grp.PROCESSING.units)} unit`;
  document.getElementById('kpiUnpaidSub').textContent = `${formatNum(grp.UNPAID.orders.size)} pesanan • ${formatNum(grp.UNPAID.units)} unit`;

  const extraLost = [];
  if (grp.FROZEN.orders.size > 0) extraLost.push(`${formatNum(grp.FROZEN.orders.size)} ditahan`);
  if (grp.UNKNOWN.orders.size > 0) extraLost.push(`${formatNum(grp.UNKNOWN.orders.size)} lainnya`);
  document.getElementById('kpiIneligibleSub').textContent = extraLost.length
    ? `${formatNum(lostOrders.size)} pesanan • ${lostPct}% (${extraLost.join(', ')})`
    : `${formatNum(lostOrders.size)} pesanan • ${lostPct}% batal`;

  document.getElementById('kpiEstTotal').textContent = formatIDR(totalEst);
  document.getElementById('kpiEstVsActSub').textContent = `Aktual cair: ${formatIDR(grp.PAID.act)}`;
  document.getElementById('kpiBonusTotal').textContent = formatIDR(totalBonus);
  document.getElementById('kpiTaxTotalSub').textContent = `Pajak & bagi hasil: ${formatIDR(totalTax + totalShare)}`;
  document.getElementById('kpiUnitsGross').textContent = `${formatNum(units)} unit`;
  document.getElementById('kpiRefundSub').textContent = `Refund: ${formatNum(refunds)} unit (${refPct}%)`;

  const popEl = document.getElementById('kpiPopDelta');
  const popSub = document.getElementById('kpiPopSub');
  if (pop.comparable && pop.commPct !== null) {
    popEl.textContent = `${pop.commPct >= 0 ? '+' : ''}${pop.commPct.toFixed(1)}%`;
    popEl.className = `num text-base font-bold mt-1 truncate ${pop.commPct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`;
    popSub.textContent = `${pop.halfDays}H akhir vs ${pop.halfDays}H awal`;
  } else {
    popEl.textContent = 'Belum cukup';
    popEl.className = 'num text-base font-bold mt-1 truncate muted';
    popSub.textContent = pop.note || 'Butuh minimal 4 hari';
  }
}

export function renderFormulaAudit() {
  const cn = (k) => (state.colMap[k] >= 0 ? `"${state.rawHeaders[state.colMap[k]]}"` : '(Tidak tersedia)');
  const body = document.getElementById('formulaAuditBody');
  if (!body) return;
  body.innerHTML = `
    <div><strong>Penghasilan Akhir (Cair):</strong> Dari ${escapeHtml(cn('totalFinal'))} khusus baris berstatus sudah dibayar (PAID).</div>
    <div><strong>Estimasi Komisi Pending:</strong> ${escapeHtml(cn('estStd'))} + ${escapeHtml(cn('estShopAds'))} + ${escapeHtml(cn('estBonus'))} khusus status Dalam Proses (PROCESSING) &amp; Belum Dibayar (UNPAID), dipisah tegas dari komisi cair dan status Batal/Ditahan (INELIGIBLE / FROZEN / UNKNOWN).</div>
    <div><strong>Total GMV:</strong> Nilai transaksi kotor dari ${escapeHtml(cn('gmv'))}, terpisah dari komisi affiliate.</div>
    <div><strong>Anti-Duplikat Fingerprint Penuh:</strong> Menyaring duplikat eksak berbasis fingerprint seluruh sel dalam baris, sehingga multi-SKU dalam 1 ID pesanan tetap utuh 100%.</div>
  `;
}

export function renderProductsAndShops(data) {
  const prods = aggregateProducts(data);
  const metric = state.productChartMetric;
  renderTopProductsChart(prods, metric);
  renderContentTypeChart(data);

  const q = state.productSearch.trim().toLowerCase();
  const list = prods
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.shop.toLowerCase().includes(q))
    .sort((a, b) => b[metric] - a[metric]);

  document.getElementById('productCountLabel').textContent = `${formatNum(list.length)} produk unik — klik baris untuk detail`;
  document.getElementById('productTableBody').innerHTML =
    list
      .map((p) => {
        const pct = p.orders.size > 0 ? Math.round((p.validOrders.size / p.orders.size) * 100) : 0;
        return `
          <tr data-prod-key="${escapeHtml(p.key)}" class="prod-row cursor-pointer hover:bg-[var(--bg-subtle)]">
            <td class="py-3 pr-3 max-w-xs"><p class="font-semibold line-clamp-2 leading-snug">${escapeHtml(p.name)}</p><p class="text-[11px] muted mt-0.5">${escapeHtml(p.shop)}</p></td>
            <td class="py-3 px-2 text-right num muted">${escapeHtml(p.rateStr)}</td>
            <td class="py-3 px-2 text-right num">${formatNum(p.orders.size)}</td>
            <td class="py-3 px-2 text-right num font-bold">${formatNum(p.units)}</td>
            <td class="py-3 px-2 text-right num ${p.refunds > 0 ? 'text-rose-600 font-bold' : 'subtle-txt'}">${formatNum(p.refunds)}</td>
            <td class="py-3 px-2 text-right num muted">${formatIDR(p.gmv)}</td>
            <td class="py-3 px-2 text-right num font-bold text-emerald-700 dark:text-emerald-400">${formatIDR(p.paidComm)}</td>
            <td class="py-3 px-2 text-right num text-sky-700 dark:text-sky-400">${formatIDR(p.pendingComm)}</td>
            <td class="py-3 pl-2 text-right"><span class="num inline-flex px-2 py-0.5 rounded-md text-[11px] font-bold ${pct >= 75 ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : pct >= 50 ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-rose-500/10 text-rose-700 dark:text-rose-400'}">${pct}%</span></td>
          </tr>
        `;
      })
      .join('') || `<tr><td colspan="9" class="py-8 text-center muted">Tidak ada produk yang cocok.</td></tr>`;

  const shopMap = new Map();
  const cidMap = new Map();
  data.forEach((r) => {
    if (!shopMap.has(r.shopName)) {
      shopMap.set(r.shopName, { name: r.shopName, orders: new Set(), lost: new Set(), units: 0, gmv: 0, paid: 0, pending: 0 });
    }
    const sh = shopMap.get(r.shopName);
    sh.orders.add(r.orderId);
    if (isLostStatus(r.statusKey)) sh.lost.add(r.orderId);
    sh.units += r.units;
    sh.gmv += r.gmv;
    if (r.statusKey === 'PAID') sh.paid += r.finalEarned;
    else if (isPotentialStatus(r.statusKey)) sh.pending += r.estComm;

    const ck = `${r.contentType}||${r.contentId}`;
    if (!cidMap.has(ck)) {
      cidMap.set(ck, {
        id: r.contentId,
        type: r.contentType,
        uploadInfo: r.uploadDateInfo || resolveContentUploadDate(r.contentId),
        units: 0,
        paid: 0,
        pending: 0,
      });
    }
    const c = cidMap.get(ck);
    if (!c.uploadInfo.valid && r.uploadDateInfo?.valid) c.uploadInfo = r.uploadDateInfo;
    c.units += r.units;
    if (r.statusKey === 'PAID') c.paid += r.finalEarned;
    else if (isPotentialStatus(r.statusKey)) c.pending += r.estComm;
  });

  document.getElementById('shopTableBody').innerHTML =
    Array.from(shopMap.values())
      .sort((a, b) => b.paid + b.pending - (a.paid + a.pending))
      .map((s) => {
        const bPct = s.orders.size > 0 ? Math.round((s.lost.size / s.orders.size) * 100) : 0;
        return `<tr class="hover:bg-[var(--bg-subtle)]"><td class="py-2.5 pr-2"><button type="button" data-shop-jump="${escapeHtml(s.name)}" class="shop-jump-btn text-left font-bold hover:text-emerald-600 underline decoration-[var(--border-strong)] underline-offset-4">${escapeHtml(s.name)}</button></td><td class="py-2.5 px-2 text-right num font-bold">${formatNum(s.units)}</td><td class="py-2.5 px-2 text-right num muted">${formatCompactIDR(s.gmv)}</td><td class="py-2.5 px-2 text-right num font-bold text-emerald-700 dark:text-emerald-400">${formatIDR(s.paid)}</td><td class="py-2.5 pl-2 text-right num muted">${bPct}%</td></tr>`;
      })
      .join('') || `<tr><td colspan="5" class="py-6 text-center muted">Tidak ada toko.</td></tr>`;

  document.getElementById('contentTableBody').innerHTML =
    Array.from(cidMap.values())
      .sort((a, b) => b.paid + b.pending - (a.paid + a.pending))
      .slice(0, 20)
      .map(
        (c) => `
          <tr data-cid-detail="${escapeHtml(c.id)}" class="cid-row cursor-pointer hover:bg-[var(--bg-subtle)]">
            <td class="py-2.5 pr-2 num font-semibold whitespace-nowrap">${escapeHtml(c.id)}</td>
            <td class="py-2.5 px-2 whitespace-nowrap text-[11px] ${c.uploadInfo.valid ? 'font-medium' : 'subtle-txt italic'}">${escapeHtml(c.uploadInfo.label)}</td>
            <td class="py-2.5 px-2"><span class="px-2 py-0.5 rounded-md text-[10px] font-semibold subtle">${escapeHtml(c.type)}</span></td>
            <td class="py-2.5 px-2 text-right num font-bold">${formatNum(c.units)}</td>
            <td class="py-2.5 px-2 text-right num font-bold text-emerald-700 dark:text-emerald-400">${formatIDR(c.paid)}</td>
            <td class="py-2.5 pl-2 text-right num text-sky-700 dark:text-sky-400">${formatIDR(c.pending)}</td>
          </tr>
        `
      )
      .join('') || `<tr><td colspan="6" class="py-6 text-center muted">Tidak ada ID konten.</td></tr>`;
}

export function renderOrdersTab(data) {
  const q = state.orderSearch.trim().toLowerCase();
  let list = data.filter(
    (r) =>
      !q ||
      r.orderId.toLowerCase().includes(q) ||
      r.skuId.toLowerCase().includes(q) ||
      r.productName.toLowerCase().includes(q) ||
      r.shopName.toLowerCase().includes(q)
  );
  const s = state.orderSort;
  list = [...list].sort((a, b) => {
    if (s === 'date_desc') return (b.orderDate?.getTime() || 0) - (a.orderDate?.getTime() || 0);
    if (s === 'date_asc') return (a.orderDate?.getTime() || 0) - (b.orderDate?.getTime() || 0);
    if (s === 'comm_desc') return getPotentialCommission(b) - getPotentialCommission(a);
    if (s === 'gmv_desc') return b.gmv - a.gmv;
    if (s === 'units_desc') return b.units - a.units;
    return 0;
  });

  const totalPages = Math.max(1, Math.ceil(list.length / state.orderPageSize));
  if (state.orderPage > totalPages) state.orderPage = totalPages;
  const pageItems = list.slice((state.orderPage - 1) * state.orderPageSize, state.orderPage * state.orderPageSize);

  document.getElementById('orderCountLabel').textContent = `${formatNum(list.length)} baris pesanan`;
  document.getElementById('paginationInfo').textContent = `Halaman ${state.orderPage} / ${totalPages}`;
  document.getElementById('btnPrevPage').disabled = state.orderPage <= 1;
  document.getElementById('btnNextPage').disabled = state.orderPage >= totalPages;

  document.getElementById('orderTableBody').innerHTML =
    pageItems
      .map((r) => {
        const meta = STATUS_META[r.statusKey] || STATUS_META.UNKNOWN;
        let commCellHtml = '';
        if (r.statusKey === 'PAID') {
          commCellHtml = `
            <p class="num font-bold text-emerald-700 dark:text-emerald-400">${formatIDR(r.finalEarned)}</p>
            <p class="text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-400/80">Cair</p>
          `;
        } else if (r.statusKey === 'PROCESSING' || r.statusKey === 'UNPAID') {
          const colorCls =
            r.statusKey === 'PROCESSING'
              ? 'text-sky-700 dark:text-sky-400'
              : 'text-amber-700 dark:text-amber-400';
          commCellHtml = `
            <p class="num font-bold ${colorCls}">${formatIDR(r.estComm)}</p>
            <p class="text-[10px] font-semibold ${colorCls} opacity-85">Estimasi</p>
          `;
        } else {
          const lostTag = r.statusKey === 'FROZEN' ? 'Ditahan' : r.statusKey === 'UNKNOWN' ? 'Lainnya' : 'Hangus';
          commCellHtml = `
            <p class="num font-semibold subtle-txt">${formatIDR(0)}</p>
            <p class="text-[10px] muted">${lostTag}${r.estComm > 0 ? ` • Est. ${formatCompactIDR(r.estComm)}` : ''}</p>
          `;
        }

        return `
          <tr class="hover:bg-[var(--bg-subtle)]">
            <td class="py-3 pr-3 whitespace-nowrap"><p class="font-semibold">${formatDateTimeDisplay(r.orderDate)}</p><p class="num text-[11px] subtle-txt">${escapeHtml(r.orderId)}</p></td>
            <td class="py-3 px-2 max-w-xs"><p class="font-medium line-clamp-1">${escapeHtml(r.productName)}</p><p class="text-[11px] muted">${escapeHtml(r.shopName)} • ${escapeHtml(r.rateStr || '-')}</p></td>
            <td class="py-3 px-2 whitespace-nowrap"><span class="inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold border ${meta.badge}">${escapeHtml(r.statusRaw)}</span></td>
            <td class="py-3 px-2 text-right num font-bold">${formatNum(r.units)}</td>
            <td class="py-3 px-2 text-right num muted whitespace-nowrap">${formatIDR(r.gmv)}</td>
            <td class="py-3 px-2 text-right whitespace-nowrap">${commCellHtml}</td>
            <td class="py-3 pl-2 text-right"><button type="button" data-row-num="${r.rowNum}" class="order-detail-btn h-8 px-3 rounded-lg text-xs font-semibold subtle hover:opacity-80">Detail</button></td>
          </tr>
        `;
      })
      .join('') || `<tr><td colspan="7" class="py-8 text-center muted">Tidak ada pesanan yang cocok.</td></tr>`;
}

export function renderDashboard() {
  const data = state.filteredRecords;
  const pop = computePeriodComparison(data);
  renderKPIs(data, pop);
  renderFormulaAudit();
  renderTrendChart(data);
  renderStatusBreakdown(data);
  renderTimePatternChart(data);
  renderProductsAndShops(data);
  renderBusinessInsights(data, pop);
  renderOrdersTab(data);
}

export function syncFilterInputs() {
  const f = state.filters;
  ['filterDateFrom', 'mFilterDateFrom'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = f.dateFrom;
  });
  ['filterDateTo', 'mFilterDateTo'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = f.dateTo;
  });
  ['filterStatus', 'mFilterStatus'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = f.status;
  });
  ['filterShop', 'mFilterShop'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = f.shop;
  });
  ['filterContentType', 'mFilterContentType'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = f.contentType;
  });

  const active = f.status !== 'ALL' || f.shop !== 'ALL' || f.contentType !== 'ALL' || f.preset !== 'ALL';
  document.getElementById('btnMobileReset')?.classList.toggle('hidden', !active);
  const parts = [];
  if (f.status !== 'ALL') parts.push(f.status);
  if (f.shop !== 'ALL') parts.push(f.shop);
  if (f.contentType !== 'ALL') parts.push(f.contentType);
  const mText = document.getElementById('mobileFilterText');
  if (mText) {
    mText.textContent = parts.length
      ? parts.join(' • ')
      : `${formatNum(state.filteredRecords.length)} baris • ${formatDateDisplay(parseDateValue(f.dateFrom))} – ${formatDateDisplay(parseDateValue(f.dateTo))}`;
  }
}

export function applyFiltersAndRender() {
  if (!state.hasData) return;
  const f = state.filters;
  state.filteredRecords = state.records.filter((r) => {
    if (f.dateFrom && r.orderDateIso && r.orderDateIso < f.dateFrom) return false;
    if (f.dateTo && r.orderDateIso && r.orderDateIso > f.dateTo) return false;
    if (f.status !== 'ALL' && r.statusRaw !== f.status) return false;
    if (f.shop !== 'ALL' && r.shopName !== f.shop) return false;
    if (f.contentType !== 'ALL' && r.contentType !== f.contentType) return false;
    return true;
  });
  state.orderPage = 1;
  syncFilterInputs();
  renderDashboard();
  updateAiFilterStaleState();
}

export function openMappingModal() {
  if (!state.hasData) return;
  const q = state.quality;
  document.getElementById('qualityAuditBox').innerHTML = [
    { l: 'Baris Mentah', v: formatNum(q.rawRowCount) },
    { l: 'Baris Valid', v: formatNum(q.validRowCount) },
    { l: 'Duplikat Eksak', v: formatNum(q.exactDuplicates) },
    { l: 'Pesanan Unik', v: formatNum(q.uniqueOrderCount) },
  ]
    .map((x) => `<div class="p-3 rounded-xl subtle"><p class="text-[10px] uppercase muted">${x.l}</p><p class="num text-base font-bold mt-0.5">${x.v}</p></div>`)
    .join('');

  document.getElementById('dedupNoteBox').innerHTML = `<strong>Logika Anti-Duplikat Fingerprint Penuh:</strong> ${formatNum(q.validRowCount)} baris item dari ${formatNum(q.uniqueOrderCount)} ID pesanan unik. Multi-SKU dalam 1 pesanan dipertahankan; hanya baris duplikat eksak (seluruh sel identik) yang disaring (${formatNum(q.exactDuplicates)} baris).`;

  const opts =
    '<option value="-1">— Tidak Dipetakan —</option>' +
    state.rawHeaders.map((h, i) => `<option value="${i}">${escapeHtml(h || `Kolom ${i + 1}`)}</option>`).join('');

  // Render ALL schema fields (do NOT slice to 18)
  document.getElementById('mappingFieldsGrid').innerHTML = SCHEMA_FIELDS.map(
    (f) =>
      `<div><label class="block text-[11px] font-semibold muted mb-1">${escapeHtml(f.label)}</label><select data-map-key="${f.key}" class="map-select w-full h-9 rounded-xl subtle px-2.5 text-xs">${opts}</select></div>`
  ).join('');
  document.querySelectorAll('.map-select').forEach((s) => {
    s.value = String(state.colMap[s.dataset.mapKey] ?? -1);
  });
  toggleModal('mappingModal', true);
}

export function activateReport(headers, matrix, fileName, colMapOverride = null, animate = true) {
  const colMap = colMapOverride || detectColumns(headers);
  const { records, quality } = processMatrixWithMap(headers, matrix, colMap);
  if (!records.length) {
    showToast('File tidak memiliki baris data yang valid.', 'error');
    return;
  }

  const commit = () => {
    state.hasData = true;
    state.fileName = fileName;
    state.rawHeaders = headers;
    state.rawMatrix = matrix;
    state.colMap = colMap;
    state.quality = quality;
    state.records = records;
    state.orderPage = 1;

    try {
      if (localStorage.getItem(STORAGE_REMEMBER_KEY) === 'true' && matrix.length <= 2500) {
        localStorage.setItem(STORAGE_LAST_REPORT_KEY, JSON.stringify({ fileName, headers, matrix }));
      }
    } catch (_) {}

    const fillSel = (ids, label, arr) => {
      const html =
        `<option value="ALL">${label} (${arr.length})</option>` +
        arr.map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
      ids.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = html;
      });
    };
    fillSel(['filterStatus', 'mFilterStatus'], 'Semua Status', Array.from(new Set(records.map((r) => r.statusRaw))).sort());
    fillSel(['filterShop', 'mFilterShop'], 'Semua Toko', Array.from(new Set(records.map((r) => r.shopName))).sort());
    fillSel(['filterContentType', 'mFilterContentType'], 'Semua Konten', Array.from(new Set(records.map((r) => r.contentType))).sort());

    const validDates = records.map((r) => r.orderDateIso).filter(Boolean).sort();
    state.filters = {
      ...createDefaultFilters(),
      dateFrom: validDates[0] || '',
      dateTo: validDates[validDates.length - 1] || '',
    };
    updatePresetButtons('ALL');

    document.getElementById('emptyStateView')?.classList.add('hidden');
    document.getElementById('activeDashboard')?.classList.remove('hidden');
    ['btnOpenMapping', 'btnOpenExport', 'btnResetData'].forEach((id) => {
      const b = document.getElementById(id);
      if (b) {
        b.classList.remove('hidden');
        b.classList.add('hidden', 'md:inline-flex');
      }
    });
    const mas = document.getElementById('mobileActionStrip');
    if (mas) {
      mas.classList.remove('hidden');
      mas.classList.add('block', 'md:hidden');
    }

    const period =
      state.filters.dateFrom && state.filters.dateTo
        ? `${formatDateDisplay(parseDateValue(state.filters.dateFrom))} – ${formatDateDisplay(parseDateValue(state.filters.dateTo))}`
        : 'Tanggal tidak terdeteksi';
    document.getElementById('headerSubtitle').textContent = `${fileName} • ${period}`;
    document.getElementById('headerStatusBadge').textContent = `${formatNum(records.length)} baris • ${formatNum(quality.uniqueOrderCount)} pesanan`;
    document.getElementById('dropReplaceNote').textContent = 'Mengunggah file baru akan menggantikan laporan aktif (tidak digabung otomatis).';

    if (state.activeTab === 'radar') switchTab('overview');
    resetAiSessionState();
    applyFiltersAndRender();
    showToast(`Berhasil memproses ${formatNum(records.length)} baris dari ${fileName}`, 'success');
  };

  if (animate) runProcessingAnimation(fileName, commit);
  else commit();
}

export function executeFullReset() {
  resetReportStateData();
  resetAiSessionState();
  // IMPORTANT: Never delete affilitrack_ai_config_v3 so user API key stays intact!
  try {
    localStorage.removeItem(STORAGE_LAST_REPORT_KEY);
  } catch (_) {}

  document.getElementById('activeDashboard')?.classList.add('hidden');
  document.getElementById('emptyStateView')?.classList.remove('hidden');
  ['btnOpenMapping', 'btnOpenExport', 'btnResetData'].forEach((id) => {
    const b = document.getElementById(id);
    if (b) {
      b.classList.add('hidden');
      b.classList.remove('md:inline-flex', 'inline-flex');
    }
  });
  const mas = document.getElementById('mobileActionStrip');
  if (mas) {
    mas.classList.add('hidden');
    mas.classList.remove('block', 'md:hidden');
  }
  document.getElementById('headerSubtitle').textContent = 'Belum ada laporan aktif';
  document.getElementById('headerStatusBadge').textContent = 'Mode Kosong • Siap Upload';
  document.getElementById('dropReplaceNote').textContent = 'Mendukung .xlsx, .xls, dan .csv — diproses 100% lokal di perangkat Anda.';
  const ps = document.getElementById('productSearch');
  if (ps) ps.value = '';
  const os = document.getElementById('orderSearch');
  if (os) os.value = '';

  switchTab('overview');
  toggleModal('resetModal', false);
  showToast('Seluruh data analisis telah dihapus.', 'info');
}

export function bindEvents() {
  const fi = document.getElementById('fileInput');
  const onParsed = (headers, matrix, fileName, colMap, animate) => activateReport(headers, matrix, fileName, colMap, animate);

  fi?.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleFileUpload(e.target.files[0], onParsed);
    e.target.value = '';
  });
  document.getElementById('btnUploadTrigger')?.addEventListener('click', () => fi?.click());
  const ez = document.getElementById('emptyDropZone');
  ez?.addEventListener('click', () => fi?.click());
  ez?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fi?.click();
    }
  });

  let dragCnt = 0;
  const ov = document.getElementById('globalDropOverlay');
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragCnt++;
    ov?.classList.remove('hidden');
    ov?.classList.add('flex');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragCnt--;
    if (dragCnt <= 0) {
      dragCnt = 0;
      ov?.classList.add('hidden');
      ov?.classList.remove('flex');
    }
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragCnt = 0;
    ov?.classList.add('hidden');
    ov?.classList.remove('flex');
    if (e.dataTransfer?.files?.[0]) handleFileUpload(e.dataTransfer.files[0], onParsed);
  });

  document.getElementById('btnThemeToggle')?.addEventListener('click', () => {
    applyTheme(!document.documentElement.classList.contains('dark'));
  });

  const chk = document.getElementById('chkRememberLast');
  if (chk) {
    try {
      chk.checked = localStorage.getItem(STORAGE_REMEMBER_KEY) === 'true';
    } catch (_) {}
    chk.addEventListener('change', (e) => {
      try {
        localStorage.setItem(STORAGE_REMEMBER_KEY, e.target.checked ? 'true' : 'false');
        if (!e.target.checked) localStorage.removeItem(STORAGE_LAST_REPORT_KEY);
      } catch (_) {}
    });
  }

  document.querySelectorAll('.desk-tab, .mob-tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  document.getElementById('btnEmptyGoRadar')?.addEventListener('click', () => switchTab('radar'));
  document.getElementById('btnJumpToInsights')?.addEventListener('click', () => switchTab('insights'));

  document.getElementById('btnResetData')?.addEventListener('click', () => toggleModal('resetModal', true));
  document.getElementById('btnMobReset')?.addEventListener('click', () => toggleModal('resetModal', true));
  document.getElementById('btnMobMapping')?.addEventListener('click', openMappingModal);
  document.getElementById('btnMobExport')?.addEventListener('click', () => {
    document.getElementById('exportScopeText').textContent = `${formatNum(state.filteredRecords.length)} baris • ${state.filters.dateFrom || '-'} s/d ${state.filters.dateTo || '-'}`;
    toggleModal('exportModal', true);
  });
  document.getElementById('btnCancelReset')?.addEventListener('click', () => toggleModal('resetModal', false));
  document.getElementById('btnConfirmReset')?.addEventListener('click', executeFullReset);
  document.getElementById('resetModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'resetModal') toggleModal('resetModal', false);
  });

  document.getElementById('btnOpenMapping')?.addEventListener('click', openMappingModal);
  document.getElementById('btnCloseMapping')?.addEventListener('click', () => toggleModal('mappingModal', false));
  document.getElementById('btnCancelMapping')?.addEventListener('click', () => toggleModal('mappingModal', false));
  document.getElementById('mappingModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'mappingModal') toggleModal('mappingModal', false);
  });
  document.getElementById('btnApplyMapping')?.addEventListener('click', () => {
    const nm = { ...state.colMap };
    document.querySelectorAll('.map-select').forEach((s) => {
      nm[s.dataset.mapKey] = parseInt(s.value, 10);
    });
    toggleModal('mappingModal', false);
    activateReport(state.rawHeaders, state.rawMatrix, state.fileName, nm, false);
  });

  document.getElementById('btnOpenExport')?.addEventListener('click', () => {
    document.getElementById('exportScopeText').textContent = `${formatNum(state.filteredRecords.length)} baris • ${state.filters.dateFrom || '-'} s/d ${state.filters.dateTo || '-'}`;
    toggleModal('exportModal', true);
  });
  document.getElementById('btnCloseExport')?.addEventListener('click', () => toggleModal('exportModal', false));
  document.getElementById('exportModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'exportModal') toggleModal('exportModal', false);
  });
  document.getElementById('btnDoExportXlsx')?.addEventListener('click', exportWorkbookXlsx);
  document.getElementById('btnDoExportCsv')?.addEventListener('click', exportCsv);
  document.getElementById('btnDoExportPdf')?.addEventListener('click', exportPdf);

  const resetFilters = () => {
    const ds = state.records.map((r) => r.orderDateIso).filter(Boolean).sort();
    state.filters = {
      ...createDefaultFilters(),
      dateFrom: ds[0] || '',
      dateTo: ds[ds.length - 1] || '',
    };
    updatePresetButtons('ALL');
    applyFiltersAndRender();
  };

  document.getElementById('filterDateFrom')?.addEventListener('change', (e) => {
    state.filters.dateFrom = e.target.value;
    state.filters.preset = '';
    updatePresetButtons('');
    applyFiltersAndRender();
  });
  document.getElementById('filterDateTo')?.addEventListener('change', (e) => {
    state.filters.dateTo = e.target.value;
    state.filters.preset = '';
    updatePresetButtons('');
    applyFiltersAndRender();
  });
  document.getElementById('filterStatus')?.addEventListener('change', (e) => {
    state.filters.status = e.target.value;
    applyFiltersAndRender();
  });
  document.getElementById('filterShop')?.addEventListener('change', (e) => {
    state.filters.shop = e.target.value;
    applyFiltersAndRender();
  });
  document.getElementById('filterContentType')?.addEventListener('change', (e) => {
    state.filters.contentType = e.target.value;
    applyFiltersAndRender();
  });
  document.getElementById('btnResetFilters')?.addEventListener('click', resetFilters);
  document.getElementById('btnMobileReset')?.addEventListener('click', resetFilters);

  document.querySelectorAll('.preset-btn').forEach((btn) =>
    btn.addEventListener('click', () => {
      const p = btn.dataset.preset;
      const ds = state.records.map((r) => r.orderDateIso).filter(Boolean).sort();
      const minD = ds[0] || '';
      const maxD = ds[ds.length - 1] || '';
      if (p === 'ALL' || !maxD) {
        state.filters.dateFrom = minD;
        state.filters.dateTo = maxD;
      } else {
        const days = p === '7D' ? 6 : p === '14D' ? 13 : 29;
        state.filters.dateFrom = toIsoDate(new Date(parseDateValue(maxD).getTime() - days * 86400000));
        state.filters.dateTo = maxD;
      }
      state.filters.preset = p;
      updatePresetButtons(p);
      applyFiltersAndRender();
    })
  );

  document.getElementById('btnOpenFilterSheet')?.addEventListener('click', () => toggleModal('mobileFilterModal', true));
  document.getElementById('btnCloseFilterSheet')?.addEventListener('click', () => toggleModal('mobileFilterModal', false));
  document.getElementById('mobileFilterModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'mobileFilterModal') toggleModal('mobileFilterModal', false);
  });
  document.getElementById('btnMobileSheetReset')?.addEventListener('click', () => {
    resetFilters();
    toggleModal('mobileFilterModal', false);
  });
  document.getElementById('btnMobileSheetApply')?.addEventListener('click', () => {
    state.filters.dateFrom = document.getElementById('mFilterDateFrom').value;
    state.filters.dateTo = document.getElementById('mFilterDateTo').value;
    state.filters.status = document.getElementById('mFilterStatus').value;
    state.filters.shop = document.getElementById('mFilterShop').value;
    state.filters.contentType = document.getElementById('mFilterContentType').value;
    state.filters.preset = '';
    toggleModal('mobileFilterModal', false);
    applyFiltersAndRender();
  });

  document.getElementById('trendMetric')?.addEventListener('change', (e) => {
    state.trendMetric = e.target.value;
    renderTrendChart(state.filteredRecords);
  });
  document.querySelectorAll('.gran-btn').forEach((b) =>
    b.addEventListener('click', () => {
      state.trendGranularity = b.dataset.gran;
      document.querySelectorAll('.gran-btn').forEach((x) => {
        x.className =
          x.dataset.gran === state.trendGranularity
            ? 'gran-btn px-2.5 py-1 rounded-lg font-semibold bg-[var(--bg-surface)]'
            : 'gran-btn px-2.5 py-1 rounded-lg font-medium muted';
      });
      renderTrendChart(state.filteredRecords);
    })
  );
  document.querySelectorAll('.time-btn').forEach((b) =>
    b.addEventListener('click', () => {
      state.timePatternMode = b.dataset.timemode;
      document.querySelectorAll('.time-btn').forEach((x) => {
        x.className =
          x.dataset.timemode === state.timePatternMode
            ? 'time-btn px-3 py-1 rounded-lg font-semibold bg-[var(--bg-surface)]'
            : 'time-btn px-3 py-1 rounded-lg font-medium muted';
      });
      renderTimePatternChart(state.filteredRecords);
    })
  );
  document.getElementById('productChartMetric')?.addEventListener('change', (e) => {
    state.productChartMetric = e.target.value;
    renderProductsAndShops(state.filteredRecords);
  });
  document.getElementById('productSearch')?.addEventListener('input', (e) => {
    state.productSearch = e.target.value;
    renderProductsAndShops(state.filteredRecords);
  });
  document.getElementById('orderSearch')?.addEventListener('input', (e) => {
    state.orderSearch = e.target.value;
    state.orderPage = 1;
    renderOrdersTab(state.filteredRecords);
  });
  document.getElementById('orderSort')?.addEventListener('change', (e) => {
    state.orderSort = e.target.value;
    state.orderPage = 1;
    renderOrdersTab(state.filteredRecords);
  });
  document.getElementById('btnPrevPage')?.addEventListener('click', () => {
    if (state.orderPage > 1) {
      state.orderPage--;
      renderOrdersTab(state.filteredRecords);
    }
  });
  document.getElementById('btnNextPage')?.addEventListener('click', () => {
    state.orderPage++;
    renderOrdersTab(state.filteredRecords);
  });
  document.getElementById('btnRefreshHolidays')?.addEventListener('click', () => {
    showToast('Menyegarkan data hari libur...', 'info');
    fetchLiveHolidays();
  });
  document.querySelectorAll('.radar-filter-btn').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.radarFilter = btn.dataset.radarFilter;
      document.querySelectorAll('.radar-filter-btn').forEach((b) => {
        const act = b.dataset.radarFilter === state.radarFilter;
        b.className = act
          ? 'radar-filter-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#111214] dark:bg-white text-white dark:text-[#111214] transition'
          : 'radar-filter-btn px-3 py-1.5 rounded-xl text-xs font-semibold subtle muted transition';
      });
      renderRadarCampaigns();
    })
  );

  document.getElementById('orderTableBody')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.order-detail-btn');
    if (!btn) return;
    const rec = state.records.find((r) => r.rowNum === parseInt(btn.dataset.rowNum, 10));
    if (!rec) return;
    document.getElementById('modalTitle').textContent = `Pesanan #${rec.orderId}`;
    document.getElementById('modalSubtitle').textContent = `${rec.shopName} • ${formatDateTimeDisplay(rec.orderDate)} • ${rec.statusRaw}`;
    document.getElementById('modalBody').innerHTML = `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${Object.entries(rec.raw)
      .map(
        ([k, v]) =>
          `<div class="p-3 rounded-xl subtle"><p class="text-[10px] font-bold uppercase subtle-txt">${escapeHtml(k)}</p><p class="font-semibold mt-0.5 break-words">${escapeHtml(v)}</p></div>`
      )
      .join('')}</div>`;
    toggleModal('detailModal', true);
  });

  document.getElementById('productTableBody')?.addEventListener('click', (e) => {
    const row = e.target.closest('.prod-row');
    if (!row) return;
    const matches = state.filteredRecords.filter((r) => (r.productId || r.productName) === row.dataset.prodKey);
    if (!matches.length) return;
    document.getElementById('modalTitle').textContent = matches[0].productName;
    document.getElementById('modalSubtitle').textContent = `${matches[0].shopName} • ${formatNum(matches.length)} transaksi`;
    document.getElementById('modalBody').innerHTML = matches
      .slice(0, 30)
      .map((r) => {
        const amt = r.statusKey === 'PAID' ? r.finalEarned : isPotentialStatus(r.statusKey) ? r.estComm : 0;
        const lbl = r.statusKey === 'PAID' ? 'Cair' : isPotentialStatus(r.statusKey) ? 'Estimasi' : 'Batal/Ditahan';
        return `<div class="p-3 rounded-xl subtle flex items-center justify-between gap-2"><div class="min-w-0"><p class="font-semibold">${formatDateTimeDisplay(r.orderDate)} • <span class="num">${escapeHtml(r.orderId)}</span></p><p class="text-[11px] muted">${escapeHtml(r.statusRaw)} • ${formatNum(r.units)} unit</p></div><div class="text-right shrink-0"><p class="num font-bold ${r.statusKey === 'PAID' ? 'text-emerald-700 dark:text-emerald-400' : isPotentialStatus(r.statusKey) ? 'text-sky-700 dark:text-sky-400' : 'subtle-txt'}">${formatIDR(amt)}</p><p class="text-[10px] muted">${lbl}</p></div></div>`;
      })
      .join('');
    toggleModal('detailModal', true);
  });

  document.getElementById('shopTableBody')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.shop-jump-btn');
    if (!btn) return;
    state.filters.shop = btn.dataset.shopJump;
    applyFiltersAndRender();
    showToast(`Difilter ke toko: ${btn.dataset.shopJump}`, 'info');
  });

  document.getElementById('contentTableBody')?.addEventListener('click', (e) => {
    const row = e.target.closest('.cid-row');
    if (!row) return;
    const cid = row.dataset.cidDetail;
    const matches = state.filteredRecords.filter((r) => r.contentId === cid);
    const prods = aggregateProducts(matches).sort((a, b) => b.validComm - a.validComm);
    const upInfo = matches.find((m) => m.uploadDateInfo?.valid)?.uploadDateInfo || resolveContentUploadDate(cid);
    document.getElementById('modalTitle').textContent = `ID Konten: ${cid}`;
    document.getElementById('modalSubtitle').textContent = `Upload Date: ${upInfo.label} • ${matches.length} baris • ${prods.length} produk terkait`;
    document.getElementById('modalBody').innerHTML = prods
      .map(
        (p) =>
          `<div class="p-3 rounded-xl subtle flex items-center justify-between gap-3"><div class="min-w-0"><p class="font-semibold line-clamp-2">${escapeHtml(p.name)}</p><p class="text-[11px] muted">${escapeHtml(p.shop)} • ${formatNum(p.units)} unit</p></div><p class="num font-bold text-emerald-700 dark:text-emerald-400 shrink-0">${formatIDR(p.validComm)}</p></div>`
      )
      .join('');
    toggleModal('detailModal', true);
  });

  document.getElementById('recommendationsList')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.rec-evidence-btn');
    if (!btn) return;
    const r = state.recommendations[parseInt(btn.dataset.recIdx, 10)];
    if (!r) return;
    document.getElementById('modalTitle').textContent = r.title;
    document.getElementById('modalSubtitle').textContent = `Prioritas ${r.priority} • Kepercayaan: ${r.confidence}`;
    document.getElementById('modalBody').innerHTML = `
      <div class="p-3.5 rounded-2xl subtle"><p class="text-[10px] font-bold uppercase subtle-txt">Temuan</p><p class="mt-1">${escapeHtml(r.detected)}</p></div>
      <div class="p-3.5 rounded-2xl subtle"><p class="text-[10px] font-bold uppercase subtle-txt">Bukti &amp; Perhitungan</p><p class="num text-xs mt-1">${escapeHtml(r.evidence)}</p></div>
      <div class="p-3.5 rounded-2xl subtle"><p class="text-[10px] font-bold uppercase subtle-txt">Alasan</p><p class="mt-1">${escapeHtml(r.why)}</p></div>
      <div class="p-3.5 rounded-2xl subtle"><p class="text-[10px] font-bold uppercase subtle-txt">Langkah &amp; Potensi Manfaat</p><p class="mt-1"><strong>Aksi:</strong> ${escapeHtml(r.action)}<br/><strong>Potensi:</strong> ${escapeHtml(r.benefit)}</p></div>`;
    toggleModal('detailModal', true);
  });

  const runTiktokIdCheck = () => {
    const inp = document.getElementById('tiktokIdCheckInput');
    const out = document.getElementById('tiktokIdCheckResult');
    if (!inp || !out) return;
    const val = inp.value.trim();
    if (!val) {
      out.classList.add('hidden');
      return;
    }
    const res = resolveContentUploadDate(val);
    out.classList.remove('hidden');
    if (res.valid) {
      out.className = 'text-[11px] font-semibold px-1 text-emerald-700 dark:text-emerald-400';
      out.textContent = `Upload Date: ${res.label}`;
    } else {
      out.className = 'text-[11px] font-semibold px-1 text-rose-700 dark:text-rose-400';
      out.textContent = `${res.label} — pastikan ID video TikTok berupa angka 15–20 digit yang valid.`;
    }
  };
  document.getElementById('btnCheckTiktokId')?.addEventListener('click', runTiktokIdCheck);
  document.getElementById('tiktokIdCheckInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runTiktokIdCheck();
    }
  });

  document.getElementById('btnCopyDiscord')?.addEventListener('click', () => {
    const text = 'Hayframe';
    const done = () => showToast('Username Discord "Hayframe" disalin!', 'success');
    const fallbackCopy = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch (_) {}
      ta.remove();
      done();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  });

  document.getElementById('btnCloseModal')?.addEventListener('click', () => toggleModal('detailModal', false));
  document.getElementById('detailModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'detailModal') toggleModal('detailModal', false);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      ['detailModal', 'resetModal', 'mappingModal', 'exportModal', 'mobileFilterModal', 'aiSettingsModal'].forEach((id) =>
        toggleModal(id, false)
      );
    }
  });
}
