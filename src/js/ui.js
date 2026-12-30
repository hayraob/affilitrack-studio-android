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
  initScrollReveals,
  parseDateValue,
  refreshIcons,
  resolveContentUploadDate,
  showToast,
  syncAllSlidingIndicators,
  syncMobileDockIndicator,
  syncSidebarIndicator,
  toggleModal,
  toIsoDate,
  triggerStaggerIn,
} from './utils.js';
import {
  aggregateProducts,
  computePeriodComparison,
  computeSettlementAnalytics,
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

const TAB_TITLES = {
  overview: 'Ringkasan',
  products: 'Produk & Toko',
  insights: 'Business Insights',
  orders: 'Data Pesanan',
  radar: 'Radar Promo',
};

function setHeaderSubtitleText(text) {
  const m = document.getElementById('headerSubtitle');
  const d = document.getElementById('headerSubtitleDesk');
  if (m) m.textContent = text;
  if (d) d.textContent = text;
}

function lockMobileIndicator(tab) {
  const ind = document.getElementById('mobActiveIndicator');
  const activeBtn = document.querySelector(`.mob-tab[data-tab="${tab}"]`);
  const wrap = ind?.parentElement;
  if (!ind || !activeBtn || !wrap) return;
  const wRect = wrap.getBoundingClientRect();
  const bRect = activeBtn.getBoundingClientRect();
  if (wRect.width > 0 && bRect.width > 0) {
    ind.style.width = `${bRect.width}px`;
    ind.style.transform = `translateX(${bRect.left - wRect.left}px)`;
    return;
  }
  const order = ['overview', 'products', 'insights', 'orders', 'radar'];
  const idx = Math.max(0, order.indexOf(tab));
  ind.style.width = '20%';
  ind.style.transform = `translateX(${idx * 100}%)`;
}

function setUploadCtaTone(hasData) {
  const btn = document.getElementById('btnUploadTrigger');
  if (!btn) return;
  btn.className = hasData
    ? 'inline-flex items-center justify-center w-[34px] h-[34px] md:w-auto md:px-3 md:gap-1.5 rounded-lg text-xs font-semibold btn-upload-header shrink-0'
    : 'hidden items-center justify-center w-[34px] h-[34px] md:w-auto md:px-3 md:gap-1.5 rounded-lg text-xs font-semibold btn-upload-header shrink-0';
}

function syncMobileMenuSheetState() {
  const repActions = document.getElementById('mSheetReportActions');
  const resetWrap = document.getElementById('mSheetResetWrap');
  const srcDot = document.getElementById('aiMobDot');
  const dstDot = document.getElementById('mSheetAiDot');
  if (repActions) repActions.classList.toggle('hidden', !state.hasData);
  if (resetWrap) resetWrap.classList.toggle('hidden', !state.hasData);
  if (srcDot && dstDot) dstDot.className = `${srcDot.className} shrink-0`;
}

function formatCompactMobileRange(fromIso, toIso) {
  const d1 = parseDateValue(fromIso);
  const d2 = parseDateValue(toIso);
  if (!d1 || !d2) return `${formatDateDisplay(d1)} – ${formatDateDisplay(d2)}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const p1 = String(d1.getDate()).padStart(2, '0');
  const p2 = String(d2.getDate()).padStart(2, '0');
  if (d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth()) {
    return `${p1}–${p2} ${months[d1.getMonth()]}`;
  }
  return `${p1} ${months[d1.getMonth()]} – ${p2} ${months[d2.getMonth()]}`;
}

function copyTextToClipboard(text, label = 'Teks') {
  const value = String(text ?? '').trim();
  if (!value || value === '-') return;
  const done = () => showToast(`${label} disalin!`, 'success');
  const fallbackCopy = () => {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (_) {}
    ta.remove();
    done();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(value).then(done).catch(fallbackCopy);
  } else {
    fallbackCopy();
  }
}

const COPY_ICON_SVG = `<svg class="w-3 h-3 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>`;

let uploadPillTimer = null;
let dropzoneFlashTimer = null;

function flashEmptyDropzone() {
  const ez = document.getElementById('emptyDropZone');
  if (!ez) return;
  ez.classList.remove('is-flash');
  void ez.offsetWidth;
  ez.classList.add('is-flash');
  clearTimeout(dropzoneFlashTimer);
  dropzoneFlashTimer = setTimeout(() => ez.classList.remove('is-flash'), 700);
}

function showUploadFirstPill() {
  const c = document.getElementById('toastContainer');
  if (!c) {
    showToast('Upload laporan dulu.', 'info');
    return;
  }
  flashEmptyDropzone();

  // Reuse & pulse existing upload pill on rapid taps instead of stacking
  const existing = c.querySelector('.toast-item[data-pill="upload-first"]');
  if (existing) {
    existing.classList.remove('is-leaving', 'is-pulsing');
    void existing.offsetWidth;
    existing.classList.add('is-shown', 'is-pulsing');
    const oldTimer = existing.querySelector('.toast-timer');
    if (oldTimer) {
      oldTimer.style.animation = 'none';
      void oldTimer.offsetWidth;
      oldTimer.style.animation = '';
    }
    clearTimeout(uploadPillTimer);
    uploadPillTimer = setTimeout(() => {
      existing.classList.remove('is-shown');
      existing.classList.add('is-leaving');
      setTimeout(() => existing.remove(), 220);
    }, 3200);
    return;
  }

  c.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'toast-item pointer-events-auto flex items-center gap-2';
  el.dataset.pill = 'upload-first';

  const icon = document.createElement('span');
  icon.className = 'w-3.5 h-3.5 shrink-0 inline-flex items-center justify-center text-amber-600 dark:text-amber-400';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';

  const txt = document.createElement('span');
  txt.textContent = 'Upload laporan dulu.';

  const act = document.createElement('button');
  act.type = 'button';
  act.className = 'toast-item-action text-[12px] leading-none shrink-0';
  act.textContent = 'Upload';
  act.addEventListener('click', () => {
    const fi = document.getElementById('fileInput');
    if (fi) fi.click();
    el.classList.remove('is-shown');
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 220);
  });

  const timer = document.createElement('span');
  timer.className = 'toast-timer bg-amber-400';

  el.appendChild(icon);
  el.appendChild(txt);
  el.appendChild(act);
  el.appendChild(timer);
  c.appendChild(el);

  requestAnimationFrame(() => el.classList.add('is-shown'));
  clearTimeout(uploadPillTimer);
  uploadPillTimer = setTimeout(() => {
    el.classList.remove('is-shown');
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

export function updatePresetButtons(active) {
  document.querySelectorAll('.preset-btn').forEach((b) => {
    const isActive = b.dataset.preset === active;
    b.className = isActive
      ? 'preset-btn is-seg-active px-2.5 py-1 rounded-md font-medium'
      : 'preset-btn px-2.5 py-1 rounded-md font-medium muted';
  });
  requestAnimationFrame(syncAllSlidingIndicators);
}

export function switchTab(tab) {
  if (!state.hasData && tab !== 'radar' && tab !== 'overview') {
    showUploadFirstPill();
    tab = 'overview';
  }
  state.activeTab = tab;
  document.querySelectorAll('.desk-tab, .mob-tab').forEach((b) => {
    b.setAttribute('aria-selected', b.dataset.tab === tab ? 'true' : 'false');
  });
  const topTitle = document.getElementById('desktopTopbarTitle');
  if (topTitle) topTitle.textContent = TAB_TITLES[tab] || 'AffiliTrack';

  syncSidebarIndicator(tab);
  syncMobileDockIndicator(tab);
  lockMobileIndicator(tab);

  if (!state.hasData) {
    document.getElementById('emptyStateView')?.classList.toggle('hidden', tab === 'radar');
    document.getElementById('tab-radar')?.classList.toggle('hidden', tab !== 'radar');
  } else {
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tab}`));
    const activePanel = document.getElementById(`tab-${tab}`);
    if (activePanel) {
      triggerStaggerIn(activePanel);
      initScrollReveals();
    }
    requestAnimationFrame(() => {
      syncAllSlidingIndicators();
      Object.values(state.charts).forEach((ch) => ch && ch.resize());
    });
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function applyTheme(dark) {
  const oldIcon = document.getElementById('themeIcon');
  if (oldIcon) oldIcon.classList.add('is-rotating');
  document.documentElement.classList.toggle('dark', dark);
  setTimeout(() => {
    const btn = document.getElementById('btnThemeToggle');
    if (btn) {
      btn.innerHTML = `<i id="themeIcon" data-lucide="${dark ? 'sun' : 'moon'}" class="w-4 h-4 theme-swap"></i>`;
      refreshIcons();
    }
  }, 80);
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
  const ticker = document.getElementById('procTicker');
  const title = document.getElementById('procTitle');
  const iconWrap = document.getElementById('procIconWrap');
  const idleIcon = document.getElementById('procIdleIcon');
  const checkSvg = document.getElementById('procCheckSvg');
  const steps = document.querySelectorAll('#procSteps li');

  if (!overlay || !bar || !steps.length) {
    if (typeof onComplete === 'function') onComplete();
    return;
  }

  if (label) label.textContent = fileName || 'Membaca file...';
  if (title) title.textContent = 'Memproses Laporan Affiliate';
  if (iconWrap) iconWrap.classList.remove('is-done');
  if (idleIcon) idleIcon.classList.remove('hidden');
  if (checkSvg) checkSvg.classList.add('hidden');

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    if (typeof onComplete === 'function') onComplete();
    return;
  }

  const tickerLabels = [
    'Membaca workbook…',
    'Mendeteksi kolom…',
    'Deduplikasi multi-SKU…',
    'Menghitung metrik…',
  ];

  const swapTicker = (text) => {
    if (!ticker) return;
    ticker.classList.add('is-swapping');
    const t = setTimeout(() => {
      ticker.textContent = text;
      ticker.classList.remove('is-swapping');
    }, 110);
    activeProcTimers.push(t);
  };

  if (ticker) ticker.textContent = tickerLabels[0];

  steps.forEach((li, idx) => {
    li.className = 'flex items-center gap-2.5 subtle-txt';
    const d = li.querySelector('.step-dot');
    if (d) {
      d.className = 'step-dot w-4 h-4 rounded-full border border-[var(--border-strong)] flex items-center justify-center text-[9px] shrink-0';
      d.textContent = String(idx + 1);
    }
  });

  bar.style.transform = 'scaleX(0)';
  overlay.classList.remove('hidden', 'is-open');
  overlay.classList.add('flex');
  requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add('is-open')));

  const stepDelays = [90, 290, 490, 690];
  const stepCount = steps.length;

  stepDelays.forEach((delay, idx) => {
    const timer = setTimeout(() => {
      bar.style.transform = `scaleX(${Math.min(1, (idx + 1) / stepCount)})`;
      if (tickerLabels[idx]) swapTicker(tickerLabels[idx]);
      steps.forEach((li, si) => {
        const d = li.querySelector('.step-dot');
        if (!d) return;
        if (si < idx) {
          li.className = 'flex items-center gap-2.5 muted';
          d.className = 'step-dot w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[9px] shrink-0';
          d.textContent = '✓';
        } else if (si === idx) {
          li.className = 'flex items-center gap-2.5 font-medium text-[var(--text-ink)]';
          d.className = 'step-dot w-4 h-4 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] flex items-center justify-center text-[9px] shrink-0';
        }
      });
    }, delay);
    activeProcTimers.push(timer);
  });

  const finishTimer = setTimeout(() => {
    bar.style.transform = 'scaleX(1)';
    swapTicker('Selesai!');
    if (title) title.textContent = 'Laporan Siap Dianalisis';
    if (idleIcon) idleIcon.classList.add('hidden');
    if (checkSvg) checkSvg.classList.remove('hidden');
    if (iconWrap) iconWrap.classList.add('is-done');
    const lastStep = steps[steps.length - 1];
    if (lastStep) {
      lastStep.className = 'flex items-center gap-2.5 muted';
      const lastDot = lastStep.querySelector('.step-dot');
      if (lastDot) {
        lastDot.className = 'step-dot w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-[9px] shrink-0';
        lastDot.textContent = '✓';
      }
    }

    const fadeTimer = setTimeout(() => {
      overlay.classList.remove('is-open');
      const hideTimer = setTimeout(() => {
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
        activeProcTimers = [];
        if (typeof onComplete === 'function') onComplete();
      }, 240);
      activeProcTimers.push(hideTimer);
    }, 340);
    activeProcTimers.push(fadeTimer);
  }, 880);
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

  document.getElementById('kpiValidPotentialSub').textContent = `Potensi Valid: ${formatIDR(totalValidPot)}`;
  document.getElementById('kpiPaidRatePill').textContent = `${paidPct.toFixed(1)}% Cair`;
  document.getElementById('kpiHeroOrdersText').textContent = `${formatNum(validOrders.size)} / ${formatNum(allOrders.size)} valid`;

  // GPU-composited scaleX proportion & KPI tick bars (no width animation)
  const bp = document.getElementById('barPaid');
  const bpr = document.getElementById('barProcessing');
  const bu = document.getElementById('barUnpaid');
  const setHeroBar = (el, pct, offsetPct) => {
    if (!el) return;
    el.style.position = 'absolute';
    el.style.top = '0';
    el.style.bottom = '0';
    el.style.left = `${offsetPct}%`;
    el.style.width = `${pct}%`;
    el.style.transformOrigin = 'left center';
    el.style.transform = `scaleX(${pct > 0 ? 1 : 0})`;
  };
  if (bp?.parentElement) bp.parentElement.style.position = 'relative';
  setHeroBar(bp, paidPct, 0);
  setHeroBar(bpr, procPct, paidPct);
  setHeroBar(bu, unpPct, paidPct + procPct);

  const setTick = (id, pct) => {
    const el = document.getElementById(id);
    if (el) el.style.transform = `scaleX(${Math.max(0, Math.min(1, pct / 100)).toFixed(3)})`;
  };
  setTick('tickBarPaid', paidPct);
  setTick('tickBarProcessing', procPct);
  setTick('tickBarUnpaid', unpPct);
  const lostOrderPct = allOrders.size > 0 ? (lostOrders.size / allOrders.size) * 100 : 0;
  setTick('tickBarLost', lostOrderPct);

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
    popEl.className = `num text-sm sm:text-base font-semibold mt-1 truncate ${pop.commPct >= 0 ? 'text-[var(--sem-paid)]' : 'text-[var(--sem-lost)]'}`;
    popSub.textContent = `${pop.halfDays}H akhir vs ${pop.halfDays}H awal`;
  } else {
    popEl.textContent = 'Belum cukup';
    popEl.className = 'num text-sm sm:text-base font-semibold mt-1 truncate muted';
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

let activeSettlementTab = 'daily';
let showAllDisbursedDays = false;

function formatSettlementOrderRow(o, rightBadgeText, amountCls = '') {
  const skuNote = o.extraSkuCount > 0 ? ` • +${o.extraSkuCount} SKU` : '';
  const ordDateStr = o.orderDate ? formatDateDisplay(o.orderDate) : '-';
  return `
    <div class="py-2.5 first:pt-1 last:pb-1 flex items-start justify-between gap-3">
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="num selectable text-xs font-medium truncate">${escapeHtml(o.orderId)}</span>
          <button type="button" data-copy-text="${escapeHtml(o.orderId)}" data-copy-label="ID Pesanan" aria-label="Salin ID Pesanan ${escapeHtml(o.orderId)}" title="Salin ID Pesanan" class="copy-id-btn w-5 h-5 rounded hover:bg-[var(--accent-soft)] inline-flex items-center justify-center subtle-txt hover:text-[var(--text-ink)] shrink-0">${COPY_ICON_SVG}</button>
        </div>
        <p class="text-[11px] subtle-txt mt-0.5 truncate">${escapeHtml(o.shopName)} • <span class="num">${ordDateStr}</span>${skuNote}</p>
      </div>
      <div class="text-right shrink-0">
        <p class="num idr-nowrap text-xs font-semibold ${amountCls}">${formatIDR(o.amount)}</p>
        ${rightBadgeText ? `<p class="num text-[10px] subtle-txt mt-0.5 whitespace-nowrap">${escapeHtml(rightBadgeText)}</p>` : ''}
      </div>
    </div>
  `;
}

function syncSettlementSubTabs() {
  document.querySelectorAll('.settle-tab-btn').forEach((btn) => {
    const active = btn.dataset.settleTab === activeSettlementTab;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.className = active
      ? 'settle-tab-btn is-seg-active px-2.5 py-1 rounded-md font-semibold whitespace-nowrap'
      : 'settle-tab-btn px-2.5 py-1 rounded-md font-medium whitespace-nowrap';
  });
  document.getElementById('settlePanelDaily')?.classList.toggle('hidden', activeSettlementTab !== 'daily');
  document.getElementById('settlePanelToday')?.classList.toggle('hidden', activeSettlementTab !== 'today');
  document.getElementById('settlePanelProjection')?.classList.toggle('hidden', activeSettlementTab !== 'projection');
  requestAnimationFrame(syncAllSlidingIndicators);
}

export function renderSettlementSection(data) {
  const card = document.getElementById('settlementCard');
  if (!card) return;

  const s = computeSettlementAnalytics(data);
  const metaSub = document.getElementById('settlementMetaSub');
  const reconBadge = document.getElementById('settlementReconBadge');
  const staleNote = document.getElementById('settlementStaleNote');

  if (metaSub) {
    metaSub.textContent = s.usedOrderDateFallback
      ? 'Fallback: tanggal pesanan (kolom Commission settlement date kosong)'
      : 'Basis: Commission settlement date (unik per ID pesanan)';
  }
  if (reconBadge) {
    reconBadge.textContent = s.reconciliation.reconciled
      ? `Rekonsiliasi OK • ${formatNum(s.reconciliation.totalPaidOrders)} pesanan cair`
      : `Selisih ${formatIDR(s.reconciliation.diff)}`;
  }
  if (staleNote) {
    if (s.isStaleFile && s.maxReportIso) {
      staleNote.classList.remove('hidden');
      staleNote.textContent = `File terakhir tercatat ${formatDateDisplay(parseDateValue(s.maxReportIso))}. Hari ini (${formatDateDisplay(parseDateValue(s.todayIso))}) belum tercakup — nilai cair hari ini ditampilkan jujur Rp 0.`;
    } else {
      staleNote.classList.add('hidden');
      staleNote.textContent = '';
    }
  }

  // Summary strip — Rp 0 is strictly valid
  const paidValEl = document.getElementById('settleTodayPaidVal');
  const paidSubEl = document.getElementById('settleTodayPaidSub');
  const projValEl = document.getElementById('settleTodayProjVal');
  const projSubEl = document.getElementById('settleTodayProjSub');

  if (paidValEl) paidValEl.textContent = formatIDR(s.todayDisbursed.amount);
  if (paidSubEl) {
    if (s.isStaleFile && s.maxReportIso) {
      paidSubEl.textContent = `Data maks. ${formatDateDisplay(parseDateValue(s.maxReportIso))} • 0 pesanan hari ini`;
    } else if (s.todayDisbursed.orderCount > 0) {
      const lastTxt = s.todayDisbursed.lastSettleTime ? ` • Terakhir ${s.todayDisbursed.lastSettleTime}` : '';
      paidSubEl.textContent = `${formatNum(s.todayDisbursed.orderCount)} pesanan • ${formatNum(s.todayDisbursed.units)} unit${lastTxt}`;
    } else {
      paidSubEl.textContent = `0 pesanan cair pada ${formatDateDisplay(parseDateValue(s.todayIso))}`;
    }
  }

  if (projValEl) projValEl.textContent = formatIDR(s.projection.todayExactAmount);
  if (projSubEl) {
    const winTxt = `P25–P75: ${formatIDR(s.projection.todayWindowAmount)}`;
    const avgTxt = s.trailing7dDays > 0 ? ` • Avg ${s.trailing7dDays}H: ${formatCompactIDR(s.trailing7dAvg)}/hr` : '';
    projSubEl.textContent = `${winTxt}${avgTxt}`;
  }

  const lagSumEl = document.getElementById('settleLagSummary');
  if (lagSumEl) {
    const g = s.lagModel.global;
    lagSumEl.textContent = g.hasEnoughData
      ? `Lag median: ${g.medianDays} hr (P25–P75: ${g.p25Days}–${g.p75Days} hr)`
      : 'Lag cair: data belum cukup';
  }

  // Sub-tab 1: Per Hari
  const dailyListEl = document.getElementById('settleDailyList');
  const toggleBtn = document.getElementById('btnToggleSettleAllDays');
  const reconTextEl = document.getElementById('settleDailyReconText');
  if (dailyListEl) {
    if (!s.dailyDisbursed.length) {
      dailyListEl.innerHTML = `<p class="py-5 text-center text-xs muted">Belum ada transaksi berstatus Sudah dibayar (PAID).</p>`;
      toggleBtn?.classList.add('hidden');
    } else {
      const visible = showAllDisbursedDays ? s.dailyDisbursed : s.dailyDisbursed.slice(0, 7);
      dailyListEl.innerHTML = visible
        .map((d) => {
          const ratio = s.maxDailyAmount > 0 ? Math.max(0.02, Math.min(1, d.amount / s.maxDailyAmount)) : 0;
          const fbMark = d.fallbackRows > 0 ? ' • tgl pesanan' : '';
          return `
            <div class="py-2.5 first:pt-1 last:pb-1 space-y-1.5">
              <div class="flex items-baseline justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="num text-xs font-medium whitespace-nowrap">${escapeHtml(d.label)}${d.isToday ? ' · Hari ini' : ''}</span>
                  <span class="num text-[10px] subtle-txt truncate">${formatNum(d.orderCount)} psn • ${formatNum(d.units)} unit${fbMark}</span>
                </div>
                <span class="num idr-nowrap text-xs font-semibold shrink-0">${formatIDR(d.amount)}</span>
              </div>
              <div class="settle-bar-track">
                <div class="settle-bar-fill ${d.isToday ? 'is-today' : ''}" style="transform: scaleX(${d.amount > 0 ? ratio.toFixed(3) : 0})"></div>
              </div>
            </div>
          `;
        })
        .join('');

      if (toggleBtn) {
        if (s.dailyDisbursed.length > 7) {
          toggleBtn.classList.remove('hidden');
          toggleBtn.textContent = showAllDisbursedDays ? 'Ringkas (7 hari)' : `Lihat semua (${formatNum(s.dailyDisbursed.length)} hari)`;
        } else {
          toggleBtn.classList.add('hidden');
        }
      }
    }
  }
  if (reconTextEl) {
    const undatedNote = s.reconciliation.undatedPaidRows > 0 ? ` • Tanpa tgl: ${formatIDR(s.reconciliation.undatedPaidAmount)}` : '';
    reconTextEl.textContent = `Total harian: ${formatIDR(s.reconciliation.dailyDisbursedSum)} / Sudah dibayar: ${formatIDR(s.reconciliation.totalPaidCommission)}${undatedNote}`;
  }

  // Sub-tab 2: Cair Hari Ini
  const todayListEl = document.getElementById('settleTodayOrdersList');
  if (todayListEl) {
    if (!s.todayDisbursed.orders.length) {
      const reason = s.isStaleFile && s.maxReportIso
        ? `File terakhir memuat data hingga ${formatDateDisplay(parseDateValue(s.maxReportIso))}.`
        : s.usedOrderDateFallback
          ? 'Kolom Commission settlement date tidak tersedia pada file ini.'
          : `Belum ada pesanan yang cair pada ${formatDateDisplay(parseDateValue(s.todayIso))}.`;
      todayListEl.innerHTML = `<p class="py-5 text-center text-xs muted">${escapeHtml(reason)}</p>`;
    } else {
      todayListEl.innerHTML = s.todayDisbursed.orders
        .map((o) => {
          const lagStr = o.lagDays !== null ? `${o.lagDays} hr` : '—';
          return formatSettlementOrderRow(o, lagStr, 'text-[var(--sem-paid)]');
        })
        .join('');
    }
  }

  // Sub-tab 3: Proyeksi (PROCESSING / Pending ONLY, mutually exclusive buckets)
  const projListEl = document.getElementById('settleProjectionList');
  const projFootEl = document.getElementById('settleProjectionFootnote');
  if (projListEl) {
    const { buckets, upcomingDays } = s.projection;
    const renderGroup = (title, sub, bucket, defaultOpen = false, badgeFn = null) => {
      if (!bucket.orderCount) return '';
      const rows = bucket.orders
        .slice(0, 40)
        .map((o) => formatSettlementOrderRow(o, badgeFn ? badgeFn(o) : `Est. ${o.expectedLabel || '-'}`, ''))
        .join('');
      const moreNote = bucket.orderCount > 40 ? `<p class="pt-2 text-[10px] subtle-txt">Menampilkan 40 dari ${formatNum(bucket.orderCount)} pesanan.</p>` : '';
      return `
        <details class="rounded-lg border border-[var(--border-hairline)] px-3 py-2.5"${defaultOpen ? ' open' : ''}>
          <summary class="flex items-center justify-between gap-2 select-none list-none">
            <div class="min-w-0">
              <p class="text-xs font-medium truncate">${escapeHtml(title)}</p>
              <p class="text-[10px] subtle-txt truncate">${escapeHtml(sub)} • ${formatNum(bucket.orderCount)} psn</p>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="num idr-nowrap text-xs font-semibold">${formatIDR(bucket.amount)}</span>
              <i data-lucide="chevron-down" class="w-3.5 h-3.5 subtle-txt acc-chevron"></i>
            </div>
          </summary>
          <div class="mt-2 pt-2 border-t border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">${rows}${moreNote}</div>
        </details>
      `;
    };

    const upcomingHtml = upcomingDays.length
      ? `
        <details class="rounded-lg border border-[var(--border-hairline)] px-3 py-2.5"${buckets.TODAY_EXACT.orderCount === 0 && buckets.TODAY_WINDOW.orderCount === 0 ? ' open' : ''}>
          <summary class="flex items-center justify-between gap-2 select-none list-none">
            <div class="min-w-0">
              <p class="text-xs font-medium truncate">7 Hari Mendatang</p>
              <p class="text-[10px] subtle-txt truncate">${escapeHtml(upcomingDays[0].label)}–${escapeHtml(upcomingDays[upcomingDays.length - 1].label)} • ${formatNum(buckets.NEXT_7D.orderCount)} psn</p>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <span class="num idr-nowrap text-xs font-semibold">${formatIDR(buckets.NEXT_7D.amount)}</span>
              <i data-lucide="chevron-down" class="w-3.5 h-3.5 subtle-txt acc-chevron"></i>
            </div>
          </summary>
          <div class="mt-2 pt-2 border-t border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
            ${upcomingDays
              .map(
                (day) => `
                <details class="py-2 first:pt-0.5 last:pb-0.5">
                  <summary class="flex items-center justify-between gap-2 select-none list-none text-xs">
                    <span class="num font-medium">${escapeHtml(day.label)} <span class="subtle-txt font-normal text-[10px]">• ${formatNum(day.orderCount)} psn</span></span>
                    <span class="num idr-nowrap font-semibold">${formatIDR(day.amount)}</span>
                  </summary>
                  <div class="mt-1.5 pl-2 border-l border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
                    ${day.orders.slice(0, 25).map((o) => formatSettlementOrderRow(o, `lag ${o.lagMedianDays}h${o.lagSource === 'store' ? ' toko' : ''}`, '')).join('')}
                  </div>
                </details>
              `
              )
              .join('')}
          </div>
        </details>
      `
      : '';

    const parts = [
      renderGroup('Jatuh Tempo Hari Ini', 'orderDate + median = hari ini', buckets.TODAY_EXACT, true, (o) => `median ${o.lagMedianDays} hr`),
      renderGroup('Masuk Rentang P25–P75', 'median > hari ini, P25 ≤ hari ini', buckets.TODAY_WINDOW, buckets.TODAY_EXACT.orderCount === 0, (o) => `est. ${o.expectedLabel}`),
      renderGroup('Overdue (> median)', 'melewati median historis', buckets.OVERDUE, false, (o) => `+${Math.abs(o.daysFromToday)} hr`),
      upcomingHtml,
    ].filter(Boolean);

    if (!parts.length) {
      const msg = !s.lagModel.global.hasEnoughData
        ? 'Belum cukup riwayat pesanan PAID bertanggal cair untuk memproyeksikan pipeline Pending.'
        : s.projection.totalPendingOrders === 0
          ? 'Tidak ada pesanan Dalam proses (Pending) pada filter aktif.'
          : 'Tidak ada pesanan Pending yang jatuh tempo dalam 7 hari ke depan.';
      projListEl.innerHTML = `<p class="py-5 text-center text-xs muted">${escapeHtml(msg)}</p>`;
    } else {
      projListEl.innerHTML = parts.join('');
    }
  }
  if (projFootEl) {
    const bits = [];
    if (s.lagModel.global.hasEnoughData) {
      bits.push(`Model lag: global n=${formatNum(s.lagModel.global.count)} (${s.lagModel.global.medianRaw} hr, P25–P75 ${s.lagModel.global.p25Raw}–${s.lagModel.global.p75Raw} hr)${s.lagModel.storeCountWithModel > 0 ? `, ${s.lagModel.storeCountWithModel} toko memakai lag spesifik (n≥3)` : ''}.`);
    }
    if (s.projection.buckets.BEYOND_7D.orderCount > 0) {
      bits.push(`>7 hari: ${formatNum(s.projection.buckets.BEYOND_7D.orderCount)} psn (${formatIDR(s.projection.buckets.BEYOND_7D.amount)}).`);
    }
    bits.push(`Belum dibayar (AwaitingPayment) dipisahkan dari proyeksi Pending: ${formatNum(s.unpaidExcluded.orderCount)} psn (${formatIDR(s.unpaidExcluded.amount)}).`);
    projFootEl.textContent = bits.join(' ');
  }

  syncSettlementSubTabs();
  refreshIcons();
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

  document.getElementById('productCountLabel').textContent = `${formatNum(list.length)} produk unik — ketuk untuk detail`;

  const desktopRows = list
    .map((p) => {
      const pct = p.orders.size > 0 ? Math.round((p.validOrders.size / p.orders.size) * 100) : 0;
      const pctCls = pct >= 75 ? 'pill-paid' : pct >= 50 ? 'pill-unpaid' : 'pill-lost';
      return `
        <tr data-prod-key="${escapeHtml(p.key)}" class="prod-row cursor-pointer hover:bg-[var(--accent-soft)] transition-colors">
          <td class="py-3 pr-3 max-w-xs"><p class="font-medium line-clamp-2 leading-snug">${escapeHtml(p.name)}</p><p class="text-[11px] subtle-txt mt-0.5">${escapeHtml(p.shop)}</p></td>
          <td class="py-3 px-2 text-right num muted whitespace-nowrap">${escapeHtml(p.rateStr)}</td>
          <td class="py-3 px-2 text-right num muted">${formatNum(p.orders.size)}</td>
          <td class="py-3 px-2 text-right num font-semibold">${formatNum(p.units)}</td>
          <td class="py-3 px-2 text-right num ${p.refunds > 0 ? 'text-[var(--sem-lost)] font-semibold' : 'subtle-txt'}">${formatNum(p.refunds)}</td>
          <td class="py-3 px-2 text-right num idr-nowrap muted">${formatIDR(p.gmv)}</td>
          <td class="py-3 px-2 text-right num idr-nowrap font-semibold text-[var(--sem-paid)]">${formatIDR(p.paidComm)}</td>
          <td class="py-3 px-2 text-right num idr-nowrap text-[var(--sem-proc)]">${formatIDR(p.pendingComm)}</td>
          <td class="py-3 pl-2 text-right"><span class="num inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${pctCls}">${pct}%</span></td>
        </tr>
      `;
    })
    .join('');

  document.getElementById('productTableBody').innerHTML =
    desktopRows || `<tr><td colspan="9" class="py-8 text-center muted">Tidak ada produk yang cocok.</td></tr>`;

  // Mobile vertical stacked card-rows (ZERO horizontal scroll trap, ZERO flicker)
  const prodMob = document.getElementById('productMobileList');
  if (prodMob) {
    prodMob.innerHTML =
      list
        .map((p) => {
          const pct = p.orders.size > 0 ? Math.round((p.validOrders.size / p.orders.size) * 100) : 0;
          const pctCls = pct >= 75 ? 'pill-paid' : pct >= 50 ? 'pill-unpaid' : 'pill-lost';
          return `
            <div data-prod-key="${escapeHtml(p.key)}" class="prod-row py-3.5 first:pt-1 last:pb-1 cursor-pointer active:opacity-75 space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-semibold leading-snug break-words">${escapeHtml(p.name)}</p>
                  <p class="text-[11px] subtle-txt mt-0.5 truncate">${escapeHtml(p.shop)}</p>
                </div>
                <span class="num shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium pill-neutral whitespace-nowrap">${escapeHtml(p.rateStr || '-')}</span>
              </div>
              <div class="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                <div class="min-w-0">
                  <span class="block text-[10px] subtle-txt">GMV</span>
                  <span class="num idr-nowrap font-medium">${formatIDR(p.gmv)}</span>
                </div>
                <div class="min-w-0">
                  <span class="block text-[10px] subtle-txt">Komisi Cair</span>
                  <span class="num idr-nowrap font-semibold text-[var(--sem-paid)]">${formatIDR(p.paidComm)}</span>
                </div>
                <div class="min-w-0">
                  <span class="block text-[10px] subtle-txt">Pending</span>
                  <span class="num idr-nowrap font-medium text-[var(--sem-proc)]">${formatIDR(p.pendingComm)}</span>
                </div>
                <div class="min-w-0 flex items-end justify-between gap-1.5">
                  <div>
                    <span class="block text-[10px] subtle-txt">Pesanan / Unit</span>
                    <span class="num font-medium whitespace-nowrap">${formatNum(p.orders.size)} / ${formatNum(p.units)}${p.refunds > 0 ? ` <span class="text-[var(--sem-lost)]">(-${formatNum(p.refunds)})</span>` : ''}</span>
                  </div>
                  <span class="num px-1.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${pctCls}">${pct}%</span>
                </div>
              </div>
            </div>
          `;
        })
        .join('') || `<p class="py-6 text-center text-xs muted">Tidak ada produk yang cocok.</p>`;
  }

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

  const sortedShops = Array.from(shopMap.values()).sort((a, b) => b.paid + b.pending - (a.paid + a.pending));
  document.getElementById('shopTableBody').innerHTML =
    sortedShops
      .map((s) => {
        const bPct = s.orders.size > 0 ? Math.round((s.lost.size / s.orders.size) * 100) : 0;
        return `<tr class="hover:bg-[var(--accent-soft)] transition-colors"><td class="py-2.5 pr-2"><button type="button" data-shop-jump="${escapeHtml(s.name)}" class="shop-jump-btn text-left font-medium hover:underline underline-offset-4 decoration-[var(--border-strong)]">${escapeHtml(s.name)}</button></td><td class="py-2.5 px-2 text-right num font-medium">${formatNum(s.units)}</td><td class="py-2.5 px-2 text-right num idr-nowrap muted">${formatCompactIDR(s.gmv)}</td><td class="py-2.5 px-2 text-right num idr-nowrap font-semibold text-[var(--sem-paid)]">${formatIDR(s.paid)}</td><td class="py-2.5 pl-2 text-right num muted">${bPct}%</td></tr>`;
      })
      .join('') || `<tr><td colspan="5" class="py-6 text-center muted">Tidak ada toko.</td></tr>`;

  const shopMob = document.getElementById('shopMobileList');
  if (shopMob) {
    shopMob.innerHTML =
      sortedShops
        .map((s) => {
          const bPct = s.orders.size > 0 ? Math.round((s.lost.size / s.orders.size) * 100) : 0;
          return `
            <div class="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
              <div class="min-w-0 flex-1">
                <button type="button" data-shop-jump="${escapeHtml(s.name)}" class="shop-jump-btn text-left text-xs font-semibold truncate block max-w-full hover:underline">${escapeHtml(s.name)}</button>
                <p class="text-[11px] subtle-txt mt-0.5 num">${formatNum(s.units)} unit • GMV <span class="idr-nowrap">${formatCompactIDR(s.gmv)}</span> • Batal ${bPct}%</p>
              </div>
              <span class="num idr-nowrap text-xs font-semibold text-[var(--sem-paid)] shrink-0">${formatIDR(s.paid)}</span>
            </div>
          `;
        })
        .join('') || `<p class="py-5 text-center text-xs muted">Tidak ada toko.</p>`;
  }

  const sortedContents = Array.from(cidMap.values())
    .sort((a, b) => b.paid + b.pending - (a.paid + a.pending))
    .slice(0, 20);

  document.getElementById('contentTableBody').innerHTML =
    sortedContents
      .map(
        (c) => `
          <tr data-cid-detail="${escapeHtml(c.id)}" class="cid-row cursor-pointer hover:bg-[var(--accent-soft)] transition-colors">
            <td class="py-2.5 pr-2 num whitespace-nowrap">
              <div class="inline-flex items-center gap-1.5">
                <span class="selectable font-medium">${escapeHtml(c.id)}</span>
                ${c.id && c.id !== '-' ? `<button type="button" data-copy-text="${escapeHtml(c.id)}" data-copy-label="ID Konten" aria-label="Salin ID Konten ${escapeHtml(c.id)}" title="Salin ID Konten" class="copy-id-btn w-5 h-5 rounded hover:bg-[var(--accent-soft)] inline-flex items-center justify-center subtle-txt hover:text-[var(--text-ink)] shrink-0">${COPY_ICON_SVG}</button>` : ''}
              </div>
            </td>
            <td class="py-2.5 px-2 whitespace-nowrap text-[11px] ${c.uploadInfo.valid ? 'muted' : 'subtle-txt italic'}">${escapeHtml(c.uploadInfo.label)}</td>
            <td class="py-2.5 px-2"><span class="px-2 py-0.5 rounded-full text-[10px] font-medium pill-neutral whitespace-nowrap">${escapeHtml(c.type)}</span></td>
            <td class="py-2.5 px-2 text-right num font-medium">${formatNum(c.units)}</td>
            <td class="py-2.5 px-2 text-right num idr-nowrap font-semibold text-[var(--sem-paid)]">${formatIDR(c.paid)}</td>
            <td class="py-2.5 pl-2 text-right num idr-nowrap text-[var(--sem-proc)]">${formatIDR(c.pending)}</td>
          </tr>
        `
      )
      .join('') || `<tr><td colspan="6" class="py-6 text-center muted">Tidak ada ID konten.</td></tr>`;

  const cidMob = document.getElementById('contentMobileList');
  if (cidMob) {
    cidMob.innerHTML =
      sortedContents
        .map(
          (c) => `
            <div data-cid-detail="${escapeHtml(c.id)}" class="cid-row py-3 first:pt-1 last:pb-1 cursor-pointer active:opacity-75 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="num selectable text-xs font-semibold truncate">${escapeHtml(c.id)}</span>
                  ${c.id && c.id !== '-' ? `<button type="button" data-copy-text="${escapeHtml(c.id)}" data-copy-label="ID Konten" aria-label="Salin ID Konten ${escapeHtml(c.id)}" title="Salin ID Konten" class="copy-id-btn w-6 h-6 rounded-md subtle btn-glass inline-flex items-center justify-center muted shrink-0">${COPY_ICON_SVG}</button>` : ''}
                </div>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-medium pill-neutral shrink-0 whitespace-nowrap">${escapeHtml(c.type)}</span>
              </div>
              <p class="text-[10px] subtle-txt truncate">${escapeHtml(c.uploadInfo.label)}</p>
              <div class="flex items-center justify-between gap-2 text-[11px]">
                <span class="num muted">${formatNum(c.units)} unit</span>
                <div class="flex items-center gap-3">
                  <span class="num idr-nowrap font-semibold text-[var(--sem-paid)]">${formatIDR(c.paid)}</span>
                  <span class="num idr-nowrap text-[var(--sem-proc)]">${formatIDR(c.pending)}</span>
                </div>
              </div>
            </div>
          `
        )
        .join('') || `<p class="py-5 text-center text-xs muted">Tidak ada ID konten.</p>`;
  }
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
            <p class="num idr-nowrap font-semibold text-[var(--sem-paid)]">${formatIDR(r.finalEarned)}</p>
            <p class="text-[10px] text-[var(--sem-paid)] opacity-80">Cair</p>
          `;
        } else if (r.statusKey === 'PROCESSING' || r.statusKey === 'UNPAID') {
          const colorCls = r.statusKey === 'PROCESSING' ? 'text-[var(--sem-proc)]' : 'text-[var(--sem-unpaid)]';
          commCellHtml = `
            <p class="num idr-nowrap font-semibold ${colorCls}">${formatIDR(r.estComm)}</p>
            <p class="text-[10px] ${colorCls} opacity-80">Estimasi</p>
          `;
        } else {
          const lostTag = r.statusKey === 'FROZEN' ? 'Ditahan' : r.statusKey === 'UNKNOWN' ? 'Lainnya' : 'Hangus';
          commCellHtml = `
            <p class="num idr-nowrap font-medium subtle-txt">${formatIDR(0)}</p>
            <p class="text-[10px] subtle-txt">${lostTag}${r.estComm > 0 ? ` • Est. ${formatCompactIDR(r.estComm)}` : ''}</p>
          `;
        }

        return `
          <tr class="hover:bg-[var(--accent-soft)] transition-colors">
            <td class="py-3 pr-3 whitespace-nowrap"><p class="font-medium">${formatDateTimeDisplay(r.orderDate)}</p><div class="inline-flex items-center gap-1 mt-0.5"><p class="num selectable text-[11px] subtle-txt">${escapeHtml(r.orderId)}</p><button type="button" data-copy-text="${escapeHtml(r.orderId)}" data-copy-label="ID Pesanan" aria-label="Salin ID Pesanan ${escapeHtml(r.orderId)}" title="Salin ID Pesanan" class="copy-id-btn w-4 h-4 rounded hover:bg-[var(--accent-soft)] inline-flex items-center justify-center subtle-txt hover:text-[var(--text-ink)] shrink-0">${COPY_ICON_SVG}</button></div></td>
            <td class="py-3 px-2 max-w-xs"><p class="font-medium line-clamp-1">${escapeHtml(r.productName)}</p><p class="text-[11px] subtle-txt">${escapeHtml(r.shopName)} • ${escapeHtml(r.rateStr || '-')}</p></td>
            <td class="py-3 px-2 whitespace-nowrap"><span class="inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium border ${meta.badge}">${escapeHtml(r.statusRaw)}</span></td>
            <td class="py-3 px-2 text-right num font-medium">${formatNum(r.units)}</td>
            <td class="py-3 px-2 text-right num idr-nowrap muted">${formatIDR(r.gmv)}</td>
            <td class="py-3 px-2 text-right whitespace-nowrap">${commCellHtml}</td>
            <td class="py-3 pl-2 text-right"><button type="button" data-row-num="${r.rowNum}" class="order-detail-btn h-7 px-2.5 rounded-md text-[11px] font-medium subtle btn-glass">Detail</button></td>
          </tr>
        `;
      })
      .join('') || `<tr><td colspan="7" class="py-8 text-center muted">Tidak ada pesanan yang cocok.</td></tr>`;

  // Mobile vertical card-rows so status pills render completely untruncated
  const orderMob = document.getElementById('orderMobileList');
  if (orderMob) {
    orderMob.innerHTML =
      pageItems
        .map((r) => {
          const meta = STATUS_META[r.statusKey] || STATUS_META.UNKNOWN;
          let commLabel = '';
          let commVal = '';
          let commCls = 'subtle-txt';
          if (r.statusKey === 'PAID') {
            commVal = formatIDR(r.finalEarned);
            commLabel = 'Cair';
            commCls = 'text-[var(--sem-paid)]';
          } else if (r.statusKey === 'PROCESSING' || r.statusKey === 'UNPAID') {
            commVal = formatIDR(r.estComm);
            commLabel = 'Estimasi';
            commCls = r.statusKey === 'PROCESSING' ? 'text-[var(--sem-proc)]' : 'text-[var(--sem-unpaid)]';
          } else {
            commVal = formatIDR(0);
            commLabel = r.statusKey === 'FROZEN' ? 'Ditahan' : r.statusKey === 'UNKNOWN' ? 'Lainnya' : 'Hangus';
          }
          return `
            <div class="py-3.5 first:pt-1 last:pb-1 space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-semibold leading-snug line-clamp-2">${escapeHtml(r.productName)}</p>
                  <p class="text-[11px] subtle-txt mt-0.5 truncate">${escapeHtml(r.shopName)} • <span class="num">${formatDateTimeDisplay(r.orderDate)}</span></p>
                </div>
                <button type="button" data-row-num="${r.rowNum}" class="order-detail-btn shrink-0 h-7 px-2.5 rounded-md text-[11px] font-medium subtle btn-glass">Detail</button>
              </div>
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium border whitespace-normal ${meta.badge}">${escapeHtml(r.statusRaw)}</span>
                <div class="inline-flex items-center gap-1.5 min-w-0">
                  <span class="num selectable text-[10px] subtle-txt">#${escapeHtml(r.orderId)}</span>
                  <button type="button" data-copy-text="${escapeHtml(r.orderId)}" data-copy-label="ID Pesanan" aria-label="Salin ID Pesanan ${escapeHtml(r.orderId)}" title="Salin ID Pesanan" class="copy-id-btn w-5 h-5 rounded subtle inline-flex items-center justify-center muted shrink-0">${COPY_ICON_SVG}</button>
                </div>
              </div>
              <div class="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                <div class="min-w-0">
                  <span class="block text-[10px] subtle-txt">Unit</span>
                  <span class="num font-medium">${formatNum(r.units)}</span>
                </div>
                <div class="min-w-0">
                  <span class="block text-[10px] subtle-txt">GMV</span>
                  <span class="num idr-nowrap font-medium">${formatIDR(r.gmv)}</span>
                </div>
                <div class="min-w-0 text-right">
                  <span class="block text-[10px] subtle-txt">${commLabel}</span>
                  <span class="num idr-nowrap font-semibold ${commCls}">${commVal}</span>
                </div>
              </div>
            </div>
          `;
        })
        .join('') || `<p class="py-6 text-center text-xs muted">Tidak ada pesanan yang cocok.</p>`;
  }
}

export function renderDashboard() {
  const data = state.filteredRecords;
  const pop = computePeriodComparison(data);
  renderKPIs(data, pop);
  renderFormulaAudit();
  renderTrendChart(data);
  renderStatusBreakdown(data);
  renderTimePatternChart(data);
  renderSettlementSection(data);
  renderProductsAndShops(data);
  renderBusinessInsights(data, pop);
  renderOrdersTab(data);
  requestAnimationFrame(() => {
    syncAllSlidingIndicators();
    initScrollReveals();
  });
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
    const countTxt = `${formatNum(state.filteredRecords.length)} baris`;
    mText.textContent = parts.length
      ? `${parts.join(' • ')} • ${countTxt}`
      : `${formatCompactMobileRange(f.dateFrom, f.dateTo)} • ${countTxt}`;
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
        b.classList.add('flex');
      }
    });
    const mas = document.getElementById('mobileActionStrip');
    if (mas) {
      mas.classList.add('hidden');
      mas.classList.remove('block', 'md:hidden');
    }
    syncMobileMenuSheetState();

    const period =
      state.filters.dateFrom && state.filters.dateTo
        ? `${formatDateDisplay(parseDateValue(state.filters.dateFrom))} – ${formatDateDisplay(parseDateValue(state.filters.dateTo))}`
        : 'Tanggal tidak terdeteksi';
    setHeaderSubtitleText(`${fileName} • ${period}`);
    setUploadCtaTone(true);
    document.getElementById('headerStatusBadge').textContent = `${formatNum(records.length)} baris • ${formatNum(quality.uniqueOrderCount)} pesanan`;
    document.getElementById('dropReplaceNote').textContent = 'Mengunggah file baru akan menggantikan laporan aktif (tidak digabung otomatis).';

    if (state.activeTab === 'radar') switchTab('overview');
    resetAiSessionState();
    applyFiltersAndRender();
    requestAnimationFrame(() => {
      syncSidebarIndicator(state.activeTab);
      syncMobileDockIndicator(state.activeTab);
      syncAllSlidingIndicators();
      triggerStaggerIn(document.getElementById(`tab-${state.activeTab}`));
    });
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
      b.classList.remove('flex', 'md:inline-flex', 'inline-flex');
    }
  });
  const mas = document.getElementById('mobileActionStrip');
  if (mas) {
    mas.classList.add('hidden');
    mas.classList.remove('block', 'md:hidden');
  }
  syncMobileMenuSheetState();
  setHeaderSubtitleText('Belum ada laporan aktif');
  setUploadCtaTone(false);
  document.getElementById('headerStatusBadge').textContent = 'Mode Kosong • Siap Upload';
  document.getElementById('dropReplaceNote').textContent = 'Mendukung .xlsx, .xls, dan .csv — diproses 100% lokal di perangkat Anda.';
  const ps = document.getElementById('productSearch');
  if (ps) ps.value = '';
  const os = document.getElementById('orderSearch');
  if (os) os.value = '';
  document.getElementById('btnClearProductSearch')?.classList.remove('is-visible');
  document.getElementById('btnClearOrderSearch')?.classList.remove('is-visible');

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
    ez?.classList.add('is-dragover');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragCnt--;
    if (dragCnt <= 0) {
      dragCnt = 0;
      ov?.classList.add('hidden');
      ov?.classList.remove('flex');
      ez?.classList.remove('is-dragover');
    }
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragCnt = 0;
    ov?.classList.add('hidden');
    ov?.classList.remove('flex');
    ez?.classList.remove('is-dragover');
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
  requestAnimationFrame(() => lockMobileIndicator(state.activeTab));
  window.addEventListener('resize', () => lockMobileIndicator(state.activeTab));
  document.getElementById('btnEmptyGoRadar')?.addEventListener('click', () => switchTab('radar'));
  document.getElementById('btnJumpToInsights')?.addEventListener('click', () => switchTab('insights'));
  document.getElementById('overviewRecentVideosChip')?.addEventListener('click', () => {
    switchTab('insights');
    setTimeout(() => {
      document.getElementById('recentVideosCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  });

  // Delegated one-tap Copy button handler (ID Video, ID Konten, ID Pesanan)
  document.addEventListener('click', (e) => {
    const copyBtn = e.target.closest('[data-copy-text]');
    if (!copyBtn) return;
    e.stopPropagation();
    copyTextToClipboard(copyBtn.dataset.copyText, copyBtn.dataset.copyLabel || 'Teks');
  });

  document.getElementById('btnResetData')?.addEventListener('click', () => toggleModal('resetModal', true));
  document.getElementById('btnMobReset')?.addEventListener('click', () => toggleModal('resetModal', true));
  document.getElementById('btnMobMapping')?.addEventListener('click', openMappingModal);
  document.getElementById('btnMobExport')?.addEventListener('click', () => {
    document.getElementById('exportScopeText').textContent = `${formatNum(state.filteredRecords.length)} baris • ${state.filters.dateFrom || '-'} s/d ${state.filters.dateTo || '-'}`;
    toggleModal('exportModal', true);
  });

  // Mobile overflow menu bottom sheet (proxies straight to original IDs, zero duplicates)
  document.getElementById('btnMobMore')?.addEventListener('click', () => {
    syncMobileMenuSheetState();
    toggleModal('mobileMenuModal', true);
  });
  document.getElementById('btnCloseMobileMenu')?.addEventListener('click', () => toggleModal('mobileMenuModal', false));
  document.getElementById('mobileMenuModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'mobileMenuModal') toggleModal('mobileMenuModal', false);
  });
  const bindSheetProxy = (proxyId, targetId) => {
    document.getElementById(proxyId)?.addEventListener('click', () => {
      toggleModal('mobileMenuModal', false);
      setTimeout(() => document.getElementById(targetId)?.click(), 80);
    });
  };
  bindSheetProxy('mSheetAi', 'btnOpenAiSettingsMob');
  bindSheetProxy('mSheetMapping', 'btnMobMapping');
  bindSheetProxy('mSheetExport', 'btnMobExport');
  bindSheetProxy('mSheetReset', 'btnMobReset');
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
            ? 'gran-btn is-seg-active px-2.5 py-1 rounded-md font-medium'
            : 'gran-btn px-2.5 py-1 rounded-md font-medium muted';
      });
      syncAllSlidingIndicators();
      renderTrendChart(state.filteredRecords);
    })
  );
  document.querySelectorAll('.time-btn').forEach((b) =>
    b.addEventListener('click', () => {
      state.timePatternMode = b.dataset.timemode;
      document.querySelectorAll('.time-btn').forEach((x) => {
        x.className =
          x.dataset.timemode === state.timePatternMode
            ? 'time-btn is-seg-active px-2.5 py-1 rounded-md font-medium'
            : 'time-btn px-2.5 py-1 rounded-md font-medium muted';
      });
      syncAllSlidingIndicators();
      renderTimePatternChart(state.filteredRecords);
    })
  );
  document.getElementById('productChartMetric')?.addEventListener('change', (e) => {
    state.productChartMetric = e.target.value;
    renderProductsAndShops(state.filteredRecords);
  });

  document.querySelectorAll('.settle-tab-btn').forEach((btn) =>
    btn.addEventListener('click', () => {
      activeSettlementTab = btn.dataset.settleTab || 'daily';
      syncSettlementSubTabs();
    })
  );
  document.getElementById('btnToggleSettleAllDays')?.addEventListener('click', () => {
    showAllDisbursedDays = !showAllDisbursedDays;
    renderSettlementSection(state.filteredRecords);
  });

  const prodSearchEl = document.getElementById('productSearch');
  const clearProdBtn = document.getElementById('btnClearProductSearch');
  prodSearchEl?.addEventListener('input', (e) => {
    state.productSearch = e.target.value;
    clearProdBtn?.classList.toggle('is-visible', Boolean(e.target.value));
    renderProductsAndShops(state.filteredRecords);
  });
  clearProdBtn?.addEventListener('click', () => {
    if (prodSearchEl) prodSearchEl.value = '';
    state.productSearch = '';
    clearProdBtn.classList.remove('is-visible');
    renderProductsAndShops(state.filteredRecords);
  });

  const orderSearchEl = document.getElementById('orderSearch');
  const clearOrderBtn = document.getElementById('btnClearOrderSearch');
  orderSearchEl?.addEventListener('input', (e) => {
    state.orderSearch = e.target.value;
    clearOrderBtn?.classList.toggle('is-visible', Boolean(e.target.value));
    state.orderPage = 1;
    renderOrdersTab(state.filteredRecords);
  });
  clearOrderBtn?.addEventListener('click', () => {
    if (orderSearchEl) orderSearchEl.value = '';
    state.orderSearch = '';
    clearOrderBtn.classList.remove('is-visible');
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
          ? 'radar-filter-btn is-seg-active flex-1 sm:flex-initial h-8 px-2.5 sm:px-3.5 rounded-lg text-[11px] sm:text-xs font-medium btn-primary whitespace-nowrap'
          : 'radar-filter-btn flex-1 sm:flex-initial h-8 px-2.5 sm:px-3.5 rounded-lg text-[11px] sm:text-xs font-medium subtle muted whitespace-nowrap';
      });
      renderRadarCampaigns();
    })
  );

  // Drilldown handlers for both desktop tables & mobile vertical card lists
  const openOrderDetail = (e) => {
    const btn = e.target.closest('.order-detail-btn');
    if (!btn) return;
    const rec = state.records.find((r) => r.rowNum === parseInt(btn.dataset.rowNum, 10));
    if (!rec) return;
    document.getElementById('modalTitle').textContent = `Pesanan #${rec.orderId}`;
    document.getElementById('modalSubtitle').textContent = `${rec.shopName} • ${formatDateTimeDisplay(rec.orderDate)} • ${rec.statusRaw}`;
    document.getElementById('modalBody').innerHTML =
      `<div class="p-3 rounded-lg subtle flex items-center justify-between gap-2 mb-2.5">
         <div class="min-w-0">
           <p class="text-[10px] font-medium uppercase subtle-txt">ID Pesanan</p>
           <p class="num selectable text-xs font-semibold truncate mt-0.5">${escapeHtml(rec.orderId)}</p>
         </div>
         <button type="button" data-copy-text="${escapeHtml(rec.orderId)}" data-copy-label="ID Pesanan" class="shrink-0 h-7 px-2.5 rounded-md btn-primary text-[11px] font-semibold inline-flex items-center gap-1">${COPY_ICON_SVG}<span>Salin</span></button>
       </div>
       <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">${Object.entries(rec.raw)
         .map(
           ([k, v]) =>
             `<div class="p-3 rounded-lg subtle"><p class="text-[10px] font-medium uppercase subtle-txt">${escapeHtml(k)}</p><p class="selectable font-medium mt-0.5 break-words">${escapeHtml(v)}</p></div>`
         )
         .join('')}</div>`;
    toggleModal('detailModal', true);
  };
  document.getElementById('orderTableBody')?.addEventListener('click', openOrderDetail);
  document.getElementById('orderMobileList')?.addEventListener('click', openOrderDetail);

  const openProductDetail = (e) => {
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
        const cCls = r.statusKey === 'PAID' ? 'text-[var(--sem-paid)]' : isPotentialStatus(r.statusKey) ? 'text-[var(--sem-proc)]' : 'subtle-txt';
        return `<div class="p-3 rounded-lg subtle flex items-center justify-between gap-2"><div class="min-w-0"><p class="font-medium">${formatDateTimeDisplay(r.orderDate)} • <span class="num">${escapeHtml(r.orderId)}</span></p><p class="text-[11px] muted">${escapeHtml(r.statusRaw)} • ${formatNum(r.units)} unit</p></div><div class="text-right shrink-0"><p class="num idr-nowrap font-semibold ${cCls}">${formatIDR(amt)}</p><p class="text-[10px] subtle-txt">${lbl}</p></div></div>`;
      })
      .join('');
    toggleModal('detailModal', true);
  };
  document.getElementById('productTableBody')?.addEventListener('click', openProductDetail);
  document.getElementById('productMobileList')?.addEventListener('click', openProductDetail);

  const handleShopJump = (e) => {
    const btn = e.target.closest('.shop-jump-btn');
    if (!btn) return;
    state.filters.shop = btn.dataset.shopJump;
    applyFiltersAndRender();
    showToast(`Difilter ke toko: ${btn.dataset.shopJump}`, 'info');
  };
  document.getElementById('shopTableBody')?.addEventListener('click', handleShopJump);
  document.getElementById('shopMobileList')?.addEventListener('click', handleShopJump);

  const openCidDetail = (e) => {
    if (e.target.closest('[data-copy-text]')) return;
    const row = e.target.closest('.cid-row');
    if (!row) return;
    const cid = row.dataset.cidDetail;
    const matches = state.filteredRecords.filter((r) => r.contentId === cid);
    const prods = aggregateProducts(matches).sort((a, b) => b.validComm - a.validComm);
    const upInfo = matches.find((m) => m.uploadDateInfo?.valid)?.uploadDateInfo || resolveContentUploadDate(cid);
    document.getElementById('modalTitle').textContent = `ID Konten: ${cid}`;
    document.getElementById('modalSubtitle').textContent = `Upload Date: ${upInfo.label} • ${matches.length} baris • ${prods.length} produk terkait`;
    document.getElementById('modalBody').innerHTML =
      `<div class="p-3 rounded-lg subtle flex items-center justify-between gap-2 mb-1">
         <div class="min-w-0">
           <p class="text-[10px] font-medium uppercase subtle-txt">ID Konten / Video</p>
           <p class="num selectable text-xs font-semibold truncate mt-0.5">${escapeHtml(cid)}</p>
         </div>
         <button type="button" data-copy-text="${escapeHtml(cid)}" data-copy-label="ID Konten" class="shrink-0 h-7 px-2.5 rounded-md btn-primary text-[11px] font-semibold inline-flex items-center gap-1">${COPY_ICON_SVG}<span>Salin</span></button>
       </div>` +
      prods
        .map(
          (p) =>
            `<div class="p-3 rounded-lg subtle flex items-center justify-between gap-3"><div class="min-w-0"><p class="selectable font-medium line-clamp-2">${escapeHtml(p.name)}</p><p class="selectable text-[11px] muted">${escapeHtml(p.shop)} • ${formatNum(p.units)} unit</p></div><p class="num idr-nowrap font-semibold text-[var(--sem-paid)] shrink-0">${formatIDR(p.validComm)}</p></div>`
        )
        .join('');
    toggleModal('detailModal', true);
  };
  document.getElementById('contentTableBody')?.addEventListener('click', openCidDetail);
  document.getElementById('contentMobileList')?.addEventListener('click', openCidDetail);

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
    copyTextToClipboard('Hayframe', 'Username Discord "Hayframe"');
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
