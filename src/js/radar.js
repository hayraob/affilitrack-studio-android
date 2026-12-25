import { CAMPAIGN_PREP_CONFIG, CAMPAIGN_STATUS_META, FALLBACK_HOLIDAYS } from './config.js';
import { state } from './state.js';
import { escapeHtml, formatDateTimeDisplay, formatLongDateId, parseDateValue } from './utils.js';

export function shiftDays(dateObj, days, hh = 0, mm = 0, ss = 0) {
  return new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate() + days, hh, mm, ss);
}

export function formatCampaignStamp(d) {
  if (!d) return '-';
  const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()} — ${hh}:${mm}`;
}

export function formatDurationHuman(ms, includeMinutes = true) {
  const totalMins = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(totalMins / 1440);
  const hrs = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  const parts = [];
  if (days > 0) parts.push(`${days} hari`);
  if (hrs > 0 || days > 0) parts.push(`${hrs} jam`);
  if (includeMinutes && (days === 0 || mins > 0)) parts.push(`${mins} menit`);
  return parts.length ? parts.join(', ') : 'Kurang dari 1 menit';
}

export function evaluateCampaignState(ev, now) {
  const t = now.getTime();
  const prepMs = ev.prepStart.getTime();
  const peakMs = ev.peakStart.getTime();
  const endMs = ev.campaignEnd.getTime();
  const endingMs = endMs - ev.endingHours * 3600000;

  let statusKey = 'UPCOMING';
  let countdownLabel = '';
  let recommendation = '';
  let progressPct = 0;

  if (t > endMs) {
    statusKey = 'EXPIRED';
    countdownLabel = 'Kampanye telah berakhir.';
    recommendation = 'Evaluasi performa video & produk dari kampanye ini, lalu fokuskan jadwal upload ke kampanye aktif berikutnya.';
    progressPct = 100;
  } else if (t >= endingMs) {
    statusKey = 'ENDING_SOON';
    countdownLabel = `Promo berakhir dalam ${formatDurationHuman(endMs - t, true)}.`;
    recommendation = 'Momentum terakhir! Unggah pengingat last-call, sematkan keranjang kuning di komentar, dan dorong checkout sebelum 23:59.';
    progressPct = Math.min(99, Math.max(82, ((t - prepMs) / Math.max(1, endMs - prepMs)) * 100));
  } else if (t >= peakMs) {
    statusKey = 'PEAK_PERIOD';
    countdownLabel = `Promo berakhir dalam ${formatDurationHuman(endMs - t, true)}.`;
    recommendation = ev.peakRec || 'Periode puncak sedang berlangsung! Tingkatkan frekuensi upload/live dan tekankan klaim voucher serta gratis ongkir.';
    progressPct = Math.min(90, Math.max(60, ((t - prepMs) / Math.max(1, endMs - prepMs)) * 100));
  } else if (t >= prepMs) {
    statusKey = 'START_PROMOTING';
    countdownLabel = `Sisa waktu kampanye: ${formatDurationHuman(endMs - t, true)}.`;
    recommendation = ev.prepRec || 'Mulai upload konten promosi hari ini. Bangun awareness & simpan keranjang sebelum puncak belanja dimulai.';
    progressPct = Math.min(60, Math.max(6, ((t - prepMs) / Math.max(1, endMs - prepMs)) * 100));
  } else {
    statusKey = 'UPCOMING';
    countdownLabel = `Persiapan dimulai dalam ${formatDurationHuman(prepMs - t, false)}.`;
    recommendation = ev.upcomingRec || 'Siapkan riset produk, sampel, dan daftar skrip video agar siap tayang tepat saat jendela promosi dibuka.';
    progressPct = 0;
  }

  return { statusKey, countdownLabel, recommendation, progressPct };
}

export function buildUpcomingCampaigns(now) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const rawList = [];

  // 1. Payday Sale (25th - 27th each month)
  let paydayPeak = new Date(y, m, 25, 0, 0, 0);
  let paydayEnd = new Date(y, m, 27, 23, 59, 59);
  if (now.getTime() > paydayEnd.getTime()) {
    paydayPeak = new Date(y, m + 1, 25, 0, 0, 0);
    paydayEnd = new Date(y, m + 1, 27, 23, 59, 59);
  }
  const cfgPayday = CAMPAIGN_PREP_CONFIG.payday;
  rawList.push({
    id: 'payday',
    name: 'Promo Gajian (Payday Sale)',
    category: cfgPayday.categoryLabel,
    platform: 'TikTok Shop & Shopee ID',
    prepStart: shiftDays(paydayPeak, -cfgPayday.prepDays, 0, 0, 0),
    peakStart: paydayPeak,
    campaignEnd: paydayEnd,
    endingHours: cfgPayday.endingHours,
    verification: 'Perkiraan Berdasarkan Pola Tahunan',
    basis: `Persiapan H-${cfgPayday.prepDays} sebelum jadwal rutin gajian tanggal 25.`,
    prepRec: 'Mulai unggah konten rekomendasi produk harga menengah–tinggi agar masuk wishlist sebelum gajian cair.',
    peakRec: 'Gajian sedang cair! Fokuskan video review jujur & bundling produk dengan CTA checkout hari ini.',
  });

  // 2. Black Friday & Cyber Weekend
  const nov1 = new Date(y, 10, 1);
  const firstFri = 1 + ((5 - nov1.getDay() + 7) % 7);
  const bfPeak = new Date(y, 10, firstFri + 21, 0, 0, 0);
  const bfEnd = shiftDays(bfPeak, 3, 23, 59, 59);
  const cfgFlash = CAMPAIGN_PREP_CONFIG.flash;
  if (now.getTime() <= bfEnd.getTime() && now.getTime() >= shiftDays(bfPeak, -25).getTime()) {
    rawList.push({
      id: 'blackfriday',
      name: 'Black Friday & Cyber Weekend',
      category: cfgFlash.categoryLabel,
      platform: 'Marketplace Global & Indonesia',
      prepStart: shiftDays(bfPeak, -cfgFlash.prepDays, 0, 0, 0),
      peakStart: bfPeak,
      campaignEnd: bfEnd,
      endingHours: cfgFlash.endingHours,
      verification: 'Perkiraan Berdasarkan Pola Tahunan',
      basis: `Persiapan singkat H-${cfgFlash.prepDays} menjelang Jumat ke-4 November.`,
      prepRec: 'Mulai tayangkan teaser promo gadget, lampu LED, dan aksesori rumah tangga sebelum Jumat dimulai.',
      peakRec: 'Diskon akhir pekan aktif! Dorong produk flash deal dan perbandingan harga hemat.',
    });
  }

  // 3. Nearest Double-Date Campaign (1.1 – 12.12)
  for (let off = 0; off <= 12; off++) {
    const tm = (m + off) % 12;
    const ty = y + Math.floor((m + off) / 12);
    const num = tm + 1;
    const peak = new Date(ty, tm, num, 0, 0, 0);
    const end = new Date(ty, tm, num, 23, 59, 59);
    if (end.getTime() >= now.getTime()) {
      const isMajor = num === 12 || num === 11;
      const cfg = isMajor ? CAMPAIGN_PREP_CONFIG.major : CAMPAIGN_PREP_CONFIG.double;
      rawList.push({
        id: `double_${num}`,
        name: num === 12 ? `12.12 Mega Sale (Harbolnas ${ty})` : num === 11 ? `11.11 Big Sale (${ty})` : `Promo Tanggal Kembar ${num}.${num} (${ty})`,
        category: cfg.categoryLabel,
        platform: 'TikTok Shop, Tokopedia & Shopee',
        prepStart: shiftDays(peak, -cfg.prepDays, 0, 0, 0),
        peakStart: peak,
        campaignEnd: end,
        endingHours: cfg.endingHours,
        verification: 'Perkiraan Berdasarkan Pola Tahunan',
        basis: `Jendela persiapan H-${cfg.prepDays} untuk ${cfg.categoryLabel.toLowerCase()} agar konten sempat masuk FYP.`,
        prepRec: isMajor
          ? 'Mulai upload konten promosi hari ini. Bangun awareness, review mendalam & kumpulkan keranjang sebelum puncak belanja.'
          : 'Mulai publikasikan konten produk terlaris Anda agar algoritma mendorong jangkauan sebelum tanggal kembar.',
        peakRec: 'Puncak tanggal kembar sedang berlangsung! Fokus pada CTA klaim voucher, live shopping, dan produk terlaris.',
      });
      break;
    }
  }

  // 4. Year-End / New Year 1.1 Seasonal Campaign
  const nyYear = m === 0 && d <= 2 ? y : y + 1;
  const nyPeak = new Date(nyYear, 0, 1, 0, 0, 0);
  const nyEnd = new Date(nyYear, 0, 2, 23, 59, 59);
  const cfgSeas = CAMPAIGN_PREP_CONFIG.seasonal;
  if (!rawList.some((x) => x.id === 'double_1')) {
    rawList.push({
      id: 'newyear_11',
      name: `Promo Akhir Tahun & 1.1 Sale (${nyYear})`,
      category: cfgSeas.categoryLabel,
      platform: 'Marketplace Indonesia',
      prepStart: shiftDays(nyPeak, -cfgSeas.prepDays, 0, 0, 0),
      peakStart: nyPeak,
      campaignEnd: nyEnd,
      endingHours: cfgSeas.endingHours,
      verification: 'Perkiraan Berdasarkan Pola Tahunan',
      basis: `Persiapan musiman lebih awal (H-${cfgSeas.prepDays}) untuk momentum liburan & awal tahun.`,
      prepRec: 'Mulai buat konten bertema dekorasi kamar, hadiah akhir tahun, dan perlengkapan resolusi tahun baru.',
      peakRec: 'Promo Tahun Baru aktif! Dorong produk upgrade rumah & perlengkapan harian.',
    });
  }

  const rank = { ENDING_SOON: 0, PEAK_PERIOD: 1, START_PROMOTING: 2, UPCOMING: 3, EXPIRED: 4 };
  return rawList.sort((a, b) => {
    const sa = evaluateCampaignState(a, now).statusKey;
    const sb = evaluateCampaignState(b, now).statusKey;
    if (rank[sa] !== rank[sb]) return rank[sa] - rank[sb];
    return a.campaignEnd.getTime() - b.campaignEnd.getTime();
  });
}

export function renderHolidayList() {
  const now = new Date();
  const listEl = document.getElementById('holidayList');
  if (!listEl) return;
  listEl.innerHTML = state.holidays
    .map((h) => {
      const dt = parseDateValue(h.date);
      const days = dt ? Math.ceil((dt.getTime() - now.getTime()) / 86400000) : 0;
      const badgeCls = h.verified ? 'pill-paid' : 'pill-unpaid';
      const badgeText = h.verified ? 'Terkonfirmasi Resmi' : 'Perkiraan';
      return `
        <div class="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
          <div class="min-w-0 flex-1">
            <p class="text-xs sm:text-[13px] font-semibold leading-snug">${escapeHtml(h.localName)}</p>
            <div class="flex items-center gap-2 mt-1">
              <span class="text-[11px] muted truncate">${formatLongDateId(dt)}</span>
              <span class="inline-flex items-center shrink-0 px-1.5 py-0.5 rounded-full text-[9px] font-medium whitespace-nowrap ${badgeCls}">${badgeText}</span>
            </div>
          </div>
          <span class="num shrink-0 px-2 py-0.5 rounded-md text-[11px] font-medium subtle whitespace-nowrap">${days <= 0 ? 'Hari Ini' : `H-${days}`}</span>
        </div>
      `;
    })
    .join('');
}

export async function fetchLiveHolidays() {
  const statusEl = document.getElementById('radarApiStatus');
  const srcEl = document.getElementById('holidaySourceText');
  const updEl = document.getElementById('radarLastUpdated');
  const iconEl = document.getElementById('refreshHolidaysIcon');
  if (iconEl) iconEl.classList.add('is-spinning');
  try {
    const resp = await fetch('https://date.nager.at/api/v3/NextPublicHolidays/ID');
    if (!resp.ok) throw new Error();
    const json = await resp.json();
    if (Array.isArray(json) && json.length) {
      state.holidays = json.slice(0, 6).map((h) => ({ date: h.date, localName: h.localName || h.name, verified: true }));
      if (statusEl) statusEl.textContent = 'Terhubung Live • Nager.Date API';
      if (srcEl) srcEl.textContent = 'Sumber: Live API date.nager.at (Resmi)';
      if (updEl) updEl.textContent = `Terakhir diperbarui: ${formatDateTimeDisplay(new Date())}`;
      renderHolidayList();
      return;
    }
    throw new Error();
  } catch (_) {
    state.holidays = FALLBACK_HOLIDAYS;
    if (statusEl) statusEl.textContent = 'Mode Kalender Cadangan (Offline)';
    if (srcEl) srcEl.textContent = 'Kalender cadangan lokal (API tidak terjangkau)';
    if (updEl) updEl.textContent = `Diperbarui (lokal): ${formatDateTimeDisplay(new Date())}`;
    renderHolidayList();
  } finally {
    if (iconEl) setTimeout(() => iconEl.classList.remove('is-spinning'), 350);
  }
}

export function renderRadarCampaigns() {
  const now = new Date();
  state.promoEvents = buildUpcomingCampaigns(now);
  const evaluated = state.promoEvents.map((ev) => ({ ev, info: evaluateCampaignState(ev, now) }));

  const activeCount = evaluated.filter((x) => ['START_PROMOTING', 'PEAK_PERIOD', 'ENDING_SOON'].includes(x.info.statusKey)).length;
  const cntEl = document.getElementById('radarActiveCountText');
  if (cntEl) cntEl.textContent = `${activeCount} aktif • ${evaluated.length} total`;

  const filtered = evaluated.filter(({ info }) => {
    if (state.radarFilter === 'ACTIVE') return ['START_PROMOTING', 'PEAK_PERIOD', 'ENDING_SOON'].includes(info.statusKey);
    if (state.radarFilter === 'UPCOMING') return info.statusKey === 'UPCOMING';
    return true;
  });

  const grid = document.getElementById('radarPromoGrid');
  if (!grid) return;
  grid.innerHTML =
    filtered
      .map(({ ev, info }) => {
        const meta = CAMPAIGN_STATUS_META[info.statusKey];
        const statusBadgeCls = info.statusKey === 'PEAK_PERIOD' ? 'pill-peak' : meta.badge;
        const isPulse = info.statusKey === 'PEAK_PERIOD' || info.statusKey === 'ENDING_SOON';
        const pctScale = Math.max(0, Math.min(1, info.progressPct / 100));
        return `
          <article data-camp-card="${ev.id}" data-status="${info.statusKey}" class="card card-lift rounded-xl p-4 flex flex-col justify-between gap-3">
            <div class="space-y-3">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10px] font-medium uppercase tracking-wider subtle-txt truncate">${escapeHtml(ev.category)}</span>
                <span data-status-pill="${ev.id}" class="inline-flex items-center gap-1.5 shrink-0 px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wide border whitespace-nowrap ${statusBadgeCls}">
                  ${isPulse ? '<span class="w-1.5 h-1.5 rounded-full bg-current live-dot"></span>' : ''}
                  ${meta.label}
                </span>
              </div>
              <div>
                <h3 class="text-sm font-semibold leading-snug">${escapeHtml(ev.name)}</h3>
                <p class="text-[11px] muted mt-0.5">${escapeHtml(ev.platform)}</p>
                <span class="inline-flex items-center mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium pill-neutral">${escapeHtml(ev.verification)}</span>
              </div>
              <div class="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] text-[11px]">
                <div class="py-2 flex items-center justify-between gap-2">
                  <span class="subtle-txt">Mulai Promosi</span>
                  <span class="num font-medium whitespace-nowrap">${escapeHtml(formatCampaignStamp(ev.prepStart))}</span>
                </div>
                <div class="py-2 flex items-center justify-between gap-2">
                  <span class="subtle-txt">Akhir Kampanye</span>
                  <span class="num font-medium whitespace-nowrap">${escapeHtml(formatCampaignStamp(ev.campaignEnd))}</span>
                </div>
                <div class="py-2 flex items-center justify-between gap-2">
                  <span class="subtle-txt">Durasi</span>
                  <span data-cd="${ev.id}" class="num font-semibold text-right">${escapeHtml(info.countdownLabel)}</span>
                </div>
              </div>
              <div class="h-1 w-full rounded-full bg-[var(--border-hairline)] overflow-hidden">
                <div data-prog="${ev.id}" class="h-full w-full origin-left ${meta.bar} transition-transform duration-500" style="transform:scaleX(${pctScale.toFixed(3)})"></div>
              </div>
            </div>
            <div>
              <p class="text-[10px] uppercase tracking-wider font-medium subtle-txt">Rekomendasi Aksi</p>
              <p data-rec="${ev.id}" class="text-[11px] muted mt-1 leading-relaxed">${escapeHtml(info.recommendation)}</p>
              <p class="text-[10px] subtle-txt mt-1.5">${escapeHtml(ev.basis)}</p>
            </div>
          </article>
        `;
      })
      .join('') ||
    `<div class="col-span-full card rounded-xl p-6 text-center text-xs muted">Tidak ada kampanye pada kategori filter ini.</div>`;
  tickClock();
}

export function tickClock() {
  const now = new Date();
  const el = document.getElementById('radarLiveClock');
  if (el) {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    el.innerHTML = `${formatLongDateId(now)} • ${hh}<span class="clock-colon">:</span>${mm}<span class="clock-colon">:</span>${ss}`;
  }
  let needsRerender = false;
  state.promoEvents.forEach((ev) => {
    const info = evaluateCampaignState(ev, now);
    const card = document.querySelector(`[data-camp-card="${ev.id}"]`);
    if (card && card.dataset.status !== info.statusKey) {
      needsRerender = true;
      return;
    }
    const cd = document.querySelector(`[data-cd="${ev.id}"]`);
    if (cd) cd.textContent = info.countdownLabel;
    const prog = document.querySelector(`[data-prog="${ev.id}"]`);
    if (prog) prog.style.transform = `scaleX(${Math.max(0, Math.min(1, info.progressPct / 100)).toFixed(3)})`;
  });
  if (needsRerender) renderRadarCampaigns();
}
