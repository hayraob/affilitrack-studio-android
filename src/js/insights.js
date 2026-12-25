import { state } from './state.js';
import { escapeHtml, formatCompactIDR, formatIDR, formatNum, resolveContentUploadDate } from './utils.js';
import { aggregateProducts, getPotentialCommission, isLostStatus, isPotentialStatus } from './finance.js';

const MONTHS_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function toWibDayInfo(tsMs) {
  if (!Number.isFinite(tsMs)) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(tsMs));
    const y = Number(parts.find((p) => p.type === 'year')?.value);
    const m = Number(parts.find((p) => p.type === 'month')?.value);
    const d = Number(parts.find((p) => p.type === 'day')?.value);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
    return {
      dayIndex: Math.floor(Date.UTC(y, m - 1, d) / 86400000),
      label: `${d} ${MONTHS_SHORT_ID[m - 1]} ${y}`,
      iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    };
  } catch (_) {
    const wib = new Date(tsMs + 7 * 3600000);
    const y = wib.getUTCFullYear();
    const m = wib.getUTCMonth();
    const d = wib.getUTCDate();
    return {
      dayIndex: Math.floor(Date.UTC(y, m, d) / 86400000),
      label: `${d} ${MONTHS_SHORT_ID[m]} ${y}`,
      iso: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    };
  }
}

function getOrderDayInfo(record) {
  if (record?.orderDate instanceof Date && !isNaN(record.orderDate.getTime())) {
    return toWibDayInfo(record.orderDate.getTime());
  }
  if (record?.orderDateIso && /^\d{4}-\d{2}-\d{2}$/.test(record.orderDateIso)) {
    const [y, m, d] = record.orderDateIso.split('-').map(Number);
    return {
      dayIndex: Math.floor(Date.UTC(y, m - 1, d) / 86400000),
      label: `${d} ${MONTHS_SHORT_ID[m - 1]} ${y}`,
      iso: record.orderDateIso,
    };
  }
  return null;
}

/**
 * Purely client-side calculation for videos uploaded within 0–7 days prior to
 * the latest order date (`maxOrderDate`) in the active filtered dataset that
 * have generated >= 1 valid (non-INELIGIBLE / non-FROZEN / non-UNKNOWN) sale.
 */
export function computeRecentVideosWithin7Days(data) {
  const rows = Array.isArray(data) ? data : [];
  let maxOrderTs = -Infinity;
  let maxOrderDay = null;
  let hasAnyUploadDate = false;

  for (const r of rows) {
    const dInfo = getOrderDayInfo(r);
    if (dInfo) {
      const ts = r.orderDate instanceof Date && !isNaN(r.orderDate.getTime()) ? r.orderDate.getTime() : dInfo.dayIndex * 86400000;
      if (!maxOrderDay || dInfo.dayIndex > maxOrderDay.dayIndex || (dInfo.dayIndex === maxOrderDay.dayIndex && ts > maxOrderTs)) {
        maxOrderDay = dInfo;
        maxOrderTs = ts;
      }
    }
    const cid = String(r?.contentId || '').trim();
    if (cid && cid !== '-' && cid !== '/') {
      const up = r.uploadDateInfo?.valid ? r.uploadDateInfo : resolveContentUploadDate(cid);
      if (up?.valid && Number.isFinite(up.timestampMs)) hasAnyUploadDate = true;
    }
  }

  if (!maxOrderDay || !hasAnyUploadDate) {
    return {
      anchorLabel: maxOrderDay ? maxOrderDay.label : null,
      hasAnyUploadDate,
      hasAnchorDate: Boolean(maxOrderDay),
      items: [],
    };
  }

  const videoMap = new Map();
  for (const r of rows) {
    const cid = String(r?.contentId || '').trim();
    if (!cid || cid === '-' || cid === '/') continue;

    const up = r.uploadDateInfo?.valid ? r.uploadDateInfo : resolveContentUploadDate(cid);
    if (!up?.valid || !Number.isFinite(up.timestampMs)) continue;

    const upDay = toWibDayInfo(up.timestampMs);
    if (!upDay) continue;

    const ageDays = maxOrderDay.dayIndex - upDay.dayIndex;
    if (ageDays < 0 || ageDays > 7) continue;

    if (!videoMap.has(cid)) {
      videoMap.set(cid, {
        id: cid,
        type: r.contentType && r.contentType !== 'Tidak Tercatat' ? r.contentType : 'Video',
        uploadTimestampMs: up.timestampMs,
        uploadDayIndex: upDay.dayIndex,
        uploadDateLabel: upDay.label,
        uploadSource: up.source || 'bigint',
        ageDays,
        validOrders: new Set(),
        lostOrders: new Set(),
        validUnits: 0,
        validGmv: 0,
        validComm: 0,
        firstValidOrderDayIndex: Infinity,
      });
    }

    const v = videoMap.get(cid);
    if ((!v.type || v.type === 'Tidak Tercatat') && r.contentType && r.contentType !== 'Tidak Tercatat') {
      v.type = r.contentType;
    }
    if (up.timestampMs < v.uploadTimestampMs) {
      v.uploadTimestampMs = up.timestampMs;
      v.uploadDayIndex = upDay.dayIndex;
      v.uploadDateLabel = upDay.label;
      v.ageDays = maxOrderDay.dayIndex - upDay.dayIndex;
    }

    if (isPotentialStatus(r.statusKey)) {
      v.validOrders.add(r.orderId);
      v.validUnits += Number(r.units) || 0;
      v.validGmv += Number(r.gmv) || 0;
      v.validComm += getPotentialCommission(r);
      const ordDay = getOrderDayInfo(r);
      if (ordDay && ordDay.dayIndex < v.firstValidOrderDayIndex) {
        v.firstValidOrderDayIndex = ordDay.dayIndex;
      }
    } else if (isLostStatus(r.statusKey)) {
      v.lostOrders.add(r.orderId);
    }
  }

  const items = Array.from(videoMap.values())
    .filter((v) => v.validOrders.size >= 1)
    .map((v) => {
      const diff = Number.isFinite(v.firstValidOrderDayIndex) ? Math.max(0, v.firstValidOrderDayIndex - v.uploadDayIndex) : 0;
      const speedLabel = diff === 0 ? 'Hari sama' : `H+${diff}`;
      const ageLabel = v.ageDays === 0 ? 'Hari ini' : `${v.ageDays} hari lalu`;
      return {
        id: v.id,
        type: v.type || 'Video',
        uploadTimestampMs: v.uploadTimestampMs,
        uploadDateLabel: v.uploadDateLabel,
        ageDays: v.ageDays,
        ageLabel,
        firstSaleDays: diff,
        speedLabel,
        validOrderCount: v.validOrders.size,
        lostOrderCount: v.lostOrders.size,
        validUnits: v.validUnits,
        validGmv: v.validGmv,
        validComm: v.validComm,
      };
    })
    .sort((a, b) => b.uploadTimestampMs - a.uploadTimestampMs || b.validComm - a.validComm);

  return {
    anchorLabel: maxOrderDay.label,
    hasAnyUploadDate: true,
    hasAnchorDate: true,
    items,
  };
}

function renderRecentVideosSection(data) {
  const result = computeRecentVideosWithin7Days(data);
  const countPill = document.getElementById('recentVideosCountPill');
  const anchorNote = document.getElementById('recentVideosAnchorNote');
  const listEl = document.getElementById('recentVideosList');
  const overviewChip = document.getElementById('overviewRecentVideosChip');
  const overviewChipText = document.getElementById('overviewRecentVideosText');

  if (countPill) {
    countPill.textContent = `${formatNum(result.items.length)} video`;
  }
  if (anchorNote) {
    anchorNote.textContent = result.hasAnchorDate
      ? `Upload ≤ 7 hari dari ${result.anchorLabel}`
      : 'Menunggu tanggal pesanan valid';
  }
  if (overviewChip && overviewChipText) {
    if (result.items.length > 0) {
      overviewChip.classList.remove('hidden');
      overviewChip.classList.add('inline-flex');
      overviewChipText.textContent = `${formatNum(result.items.length)} video baru ≤ 7 hari`;
    } else {
      overviewChip.classList.add('hidden');
      overviewChip.classList.remove('inline-flex');
    }
  }
  if (!listEl) return;

  if (!result.hasAnchorDate) {
    listEl.innerHTML = `<p class="py-4 text-xs muted">Tanggal pesanan valid tidak ditemukan pada filter aktif.</p>`;
    return;
  }
  if (!result.hasAnyUploadDate) {
    listEl.innerHTML = `<p class="py-4 text-xs muted">Kolom tanggal upload konten atau ID Video TikTok yang dapat didekode tidak tersedia dalam laporan ini.</p>`;
    return;
  }
  if (!result.items.length) {
    listEl.innerHTML = `<p class="py-4 text-xs muted">Belum ada video yang diunggah ≤ 7 hari dari <span class="font-medium text-[var(--text-ink)]">${escapeHtml(result.anchorLabel)}</span> dengan penjualan valid pada filter aktif.</p>`;
    return;
  }

  listEl.innerHTML = result.items
    .map((v) => {
      const speedCls = v.firstSaleDays === 0 ? 'pill-paid' : v.firstSaleDays <= 2 ? 'pill-proc' : 'pill-neutral';
      const lostBadge =
        v.lostOrderCount > 0
          ? `<span class="subtle-txt">•</span><span class="text-[var(--sem-lost)] whitespace-nowrap">${formatNum(v.lostOrderCount)} batal</span>`
          : '';
      return `
        <div class="py-3.5 first:pt-1 last:pb-1 flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="num selectable text-xs font-semibold tracking-tight truncate">${escapeHtml(v.id)}</span>
              <button type="button" data-copy-text="${escapeHtml(v.id)}" data-copy-label="ID Video" aria-label="Salin ID Video ${escapeHtml(v.id)}" title="Salin ID Video"
                class="copy-id-btn w-6 h-6 rounded-md subtle btn-glass inline-flex items-center justify-center muted hover:text-[var(--text-ink)] shrink-0">
                <svg class="w-3 h-3 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                  <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                </svg>
              </button>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-medium pill-neutral whitespace-nowrap shrink-0">${escapeHtml(v.type)}</span>
            </div>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap shrink-0 ${speedCls}">Terjual ${escapeHtml(v.speedLabel)}</span>
          </div>
          <p class="text-[11px] subtle-txt">
            Upload <span class="text-[var(--text-secondary)] font-medium">${escapeHtml(v.uploadDateLabel)}</span> • ${escapeHtml(v.ageLabel)}
          </p>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] muted">
            <span class="num whitespace-nowrap"><strong class="text-[var(--text-ink)] font-semibold">${formatNum(v.validOrderCount)}</strong> pesanan</span>
            <span class="subtle-txt">•</span>
            <span class="num whitespace-nowrap"><strong class="text-[var(--text-ink)] font-semibold">${formatNum(v.validUnits)}</strong> unit</span>
            <span class="subtle-txt">•</span>
            <span class="num idr-nowrap whitespace-nowrap">GMV <strong class="text-[var(--text-ink)] font-semibold">${formatIDR(v.validGmv)}</strong></span>
            <span class="subtle-txt">•</span>
            <span class="num idr-nowrap whitespace-nowrap">Komisi <strong class="text-[var(--sem-paid)] font-semibold">${formatIDR(v.validComm)}</strong></span>
            ${lostBadge}
          </div>
        </div>
      `;
    })
    .join('');
}

export function renderBusinessInsights(data, pop) {
  const prods = aggregateProducts(data);
  const totalUnits = data.reduce((s, r) => s + r.units, 0);
  const totalGmv = data.reduce((s, r) => s + r.gmv, 0);
  const paidTotal = data.reduce((s, r) => s + (r.statusKey === 'PAID' ? r.finalEarned : 0), 0);
  const pendingTotal = data
    .filter((r) => r.statusKey === 'PROCESSING' || r.statusKey === 'UNPAID')
    .reduce((s, r) => s + r.estComm, 0);
  const lostTotal = data.filter((r) => isLostStatus(r.statusKey)).reduce((s, r) => s + r.estComm, 0);
  const validTotal = paidTotal + pendingTotal;
  const uniqueOrders = new Set(data.map((r) => r.orderId)).size;
  const lostOrders = new Set(data.filter((r) => isLostStatus(r.statusKey)).map((r) => r.orderId)).size;
  const cancelRate = uniqueOrders > 0 ? (lostOrders / uniqueOrders) * 100 : 0;

  const topByUnits = [...prods].sort((a, b) => b.units - a.units)[0];
  const topByComm = [...prods].sort((a, b) => b.validComm - a.validComm)[0];

  const cidMap = new Map();
  data.forEach((r) => {
    if (!r.contentId || r.contentId === '-') return;
    if (!cidMap.has(r.contentId)) {
      cidMap.set(r.contentId, {
        id: r.contentId,
        type: r.contentType,
        units: 0,
        gmv: 0,
        validComm: 0,
        days: new Set(),
        products: new Set(),
      });
    }
    const c = cidMap.get(r.contentId);
    c.units += r.units;
    c.gmv += r.gmv;
    if (isPotentialStatus(r.statusKey)) c.validComm += getPotentialCommission(r);
    if (r.orderDateIso) c.days.add(r.orderDateIso);
    c.products.add(r.productName);
  });
  const topContents = Array.from(cidMap.values()).sort((a, b) => b.validComm - a.validComm);
  const topContent = topContents[0];
  const concPct = topContent && validTotal > 0 ? (topContent.validComm / validTotal) * 100 : 0;

  const recs = [];
  if (pop.comparable && pop.commPct !== null && Math.abs(pop.commPct) >= 10) {
    const up = pop.commPct > 0;
    recs.push({
      priority: up ? 'Sedang' : 'Tinggi',
      title: up ? 'Momentum Pertumbuhan Positif Terdeteksi' : 'Penurunan Komisi Dibanding Periode Sebelumnya',
      detected: `Komisi valid ${up ? 'naik +' : 'turun '}${Math.abs(pop.commPct).toFixed(1)}% pada ${pop.halfDays} hari terakhir (${formatIDR(pop.curr.comm)}) dibanding sebelumnya (${formatIDR(pop.prev.comm)}).`,
      why: up ? 'Momentum positif ideal untuk menggandakan format konten pemenang.' : 'Tren turun dapat menandakan konten utama mulai melambat.',
      action: up
        ? 'Buat variasi konten baru dengan hook serupa dari konten penyumbang terbesar.'
        : 'Tinjau konten utama & fokus unggah variasi baru untuk produk berkonversi stabil.',
      benefit: up ? 'Berpotensi menjaga akselerasi penjualan.' : 'Berpotensi memulihkan ritme pesanan harian.',
      confidence: pop.halfDays >= 7 ? 'Tinggi' : 'Sedang',
      evidence: `Periode 1 (${pop.prevRange}): ${formatIDR(pop.prev.comm)} | Periode 2 (${pop.currRange}): ${formatIDR(pop.curr.comm)}.`,
    });
  }
  if (topContent && concPct >= 45 && topContents.length > 1) {
    recs.push({
      priority: 'Tinggi',
      title: 'Ketergantungan Tinggi pada Satu ID Konten',
      detected: `ID Konten ${topContent.id} (${topContent.type}) menyumbang ${concPct.toFixed(1)}% (${formatIDR(topContent.validComm)}) komisi valid.`,
      why: 'Jika jangkauan 1 konten ini turun, pendapatan affiliate langsung terdampak.',
      action: 'Buat 3–5 konten baru dengan sudut berbeda untuk produk sejenis agar trafik terdiversifikasi.',
      benefit: 'Mengurangi risiko penurunan pendapatan mendadak.',
      confidence: 'Tinggi',
      evidence: `ID ${topContent.id}: ${formatNum(topContent.units)} unit, ${topContent.days.size} hari aktif, GMV ${formatIDR(topContent.gmv)}.`,
    });
  }
  if (cancelRate >= 15) {
    recs.push({
      priority: 'Tinggi',
      title: 'Rasio Pesanan Tidak Memenuhi Syarat / Ditahan Tinggi',
      detected: `${cancelRate.toFixed(1)}% pesanan (${formatNum(lostOrders)} dari ${formatNum(uniqueOrders)}) tidak memenuhi syarat atau ditahan, potensi komisi hilang ${formatIDR(lostTotal)}.`,
      why: 'Pembatalan atau penahanan tinggi menggerus hasil konversi dari trafik yang sudah Anda bangun.',
      action: 'Evaluasi toko & produk dengan tingkat batal tertinggi, dan jelaskan spesifikasi produk secara jelas di konten.',
      benefit: 'Berpotensi menaikkan realisasi komisi cair dari volume klik yang sama.',
      confidence: uniqueOrders >= 20 ? 'Tinggi' : 'Sedang',
      evidence: `Pesanan batal/ditahan: ${formatNum(lostOrders)} | Est. komisi hilang: ${formatIDR(lostTotal)}.`,
    });
  }
  const lowCommProd = prods
    .filter((p) => p.units >= 15 && p.validComm > 0 && p.validComm / p.units < 1200)
    .sort((a, b) => b.units - a.units)[0];
  if (lowCommProd) {
    recs.push({
      priority: 'Sedang',
      title: 'Volume Tinggi dengan Komisi per Unit Kecil',
      detected: `"${lowCommProd.name.slice(0, 48)}…" terjual ${formatNum(lowCommProd.units)} unit namun komisi rata-rata hanya ${formatIDR(lowCommProd.validComm / lowCommProd.units)}/unit.`,
      why: 'Minat audiens terbukti tinggi, tetapi nilai rupiah per unit bisa dioptimalkan.',
      action: 'Uji produk sejenis dengan harga/rate komisi lebih baik sambil mempertahankan produk ini sebagai pemancing keranjang.',
      benefit: 'Berpotensi meningkatkan pendapatan per pesanan.',
      confidence: 'Tinggi',
      evidence: `Toko: ${lowCommProd.shop} | Unit: ${formatNum(lowCommProd.units)} | Komisi Valid: ${formatIDR(lowCommProd.validComm)}.`,
    });
  }
  if (pendingTotal > 0 && validTotal > 0 && (pendingTotal / validTotal) * 100 >= 20) {
    recs.push({
      priority: 'Sedang',
      title: 'Pantau Akumulasi Komisi Belum Cair',
      detected: `${formatIDR(pendingTotal)} (${((pendingTotal / validTotal) * 100).toFixed(1)}% dari komisi valid) masih berstatus Dalam Proses / Belum Dibayar.`,
      why: 'Pesanan yang tertahan terlalu lama perlu dipantau agar arus kas terukur.',
      action: 'Bandingkan dengan laporan minggu berikutnya untuk memastikan pencairan berjalan normal.',
      benefit: 'Membantu menjaga ketepatan estimasi pemasukan.',
      confidence: 'Tinggi',
      evidence: `Komisi Cair: ${formatIDR(paidTotal)} | Proses & Belum Dibayar: ${formatIDR(pendingTotal)}.`,
    });
  }
  if (topByComm && validTotal > 0) {
    recs.push({
      priority: 'Rendah',
      title: 'Skalakan Produk Penyumbang Komisi Terbesar',
      detected: `"${topByComm.name.slice(0, 48)}…" menghasilkan ${formatIDR(topByComm.validComm)} (${((topByComm.validComm / validTotal) * 100).toFixed(1)}% total komisi valid).`,
      why: 'Produk ini sudah terbukti cocok dengan audiens Anda.',
      action: 'Buat konten lanjutan (review pemakaian, perbandingan varian, atau Q&A komentar).',
      benefit: 'Berpotensi memperpanjang siklus penjualan produk unggulan.',
      confidence: 'Tinggi',
      evidence: `Toko: ${topByComm.shop} | Unit: ${formatNum(topByComm.units)} | GMV: ${formatIDR(topByComm.gmv)}.`,
    });
  }

  state.recommendations = recs;
  const topIns = document.getElementById('topInsightText');
  if (topIns) {
    topIns.textContent = recs.length
      ? `${recs[0].title}: ${recs[0].detected}`
      : 'Analisis selesai. Buka tab Business Insights untuk detail lengkap.';
  }
  const scopeBadge = document.getElementById('insightsScopeBadge');
  if (scopeBadge) scopeBadge.textContent = `${formatNum(data.length)} baris • ${formatNum(uniqueOrders)} pesanan`;

  const execGrid = document.getElementById('execSummaryGrid');
  if (execGrid) {
    execGrid.innerHTML = `
      <div class="py-1.5"><p class="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">Performa Keseluruhan</p><p class="mt-1 leading-relaxed">Total GMV <strong class="idr-nowrap text-white">${formatIDR(totalGmv)}</strong> dari <strong class="text-white">${formatNum(totalUnits)} unit</strong> (${formatNum(uniqueOrders)} pesanan), komisi cair <strong class="idr-nowrap text-white">${formatIDR(paidTotal)}</strong> dan pending <strong class="idr-nowrap text-white">${formatIDR(pendingTotal)}</strong>.</p></div>
      <div class="py-1.5"><p class="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">Berjalan Baik</p><p class="mt-1 leading-relaxed">${topByComm ? `<strong class="text-white">${escapeHtml(topByComm.name.slice(0, 40))}…</strong> memimpin komisi (<span class="idr-nowrap">${formatIDR(topByComm.validComm)}</span>)` : 'Penjualan berjalan stabil'}${topByUnits ? ` dan <strong class="text-white">${escapeHtml(topByUnits.name.slice(0, 35))}…</strong> memimpin volume (${formatNum(topByUnits.units)} unit).` : '.'}</p></div>
      <div class="py-1.5"><p class="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">Perlu Perhatian</p><p class="mt-1 leading-relaxed">Tingkat batal/ditahan tercatat <strong class="text-white">${cancelRate.toFixed(1)}%</strong> (<span class="idr-nowrap">${formatIDR(lostTotal)}</span>)${concPct >= 45 ? ` dan <strong class="text-white">${concPct.toFixed(1)}%</strong> komisi bertumpu pada 1 konten.` : '.'}</p></div>
      <div class="py-1.5"><p class="text-[10px] uppercase tracking-wider text-emerald-400 font-medium">Prioritas Strategis Utama</p><p class="mt-1 leading-relaxed text-zinc-200">${recs[0] ? escapeHtml(recs[0].action) : 'Pertahankan ritme konten pada produk unggulan Anda.'}</p></div>
    `;
  }

  const pCls = (p) =>
    p === 'Tinggi'
      ? 'pill-lost'
      : p === 'Sedang'
        ? 'pill-unpaid'
        : 'pill-paid';

  const recList = document.getElementById('recommendationsList');
  if (recList) {
    recList.innerHTML =
      recs
        .map(
          (r, i) => `
          <div class="card card-lift rounded-xl p-4 flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between gap-2 mb-2">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-medium ${pCls(r.priority)}">Prioritas ${r.priority}</span>
                <span class="text-[10px] font-medium subtle-txt">Kepercayaan: ${r.confidence}</span>
              </div>
              <h4 class="text-sm font-semibold leading-snug">${escapeHtml(r.title)}</h4>
              <p class="text-xs muted mt-1.5 leading-relaxed">${escapeHtml(r.detected)}</p>
              <p class="text-xs mt-2 leading-relaxed"><strong class="font-medium">Aksi:</strong> <span class="muted">${escapeHtml(r.action)}</span></p>
            </div>
            <div class="mt-3.5 pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs">
              <span class="text-[10px] subtle-txt">Mesin Lokal</span>
              <button type="button" data-rec-idx="${i}" class="rec-evidence-btn action-link font-medium text-[var(--text-ink)] hover:underline">Lihat Bukti <span class="action-arrow">→</span></button>
            </div>
          </div>
        `
        )
        .join('') || `<div class="col-span-2 card rounded-xl p-4 text-xs muted">Belum ada rekomendasi khusus.</div>`;
  }

  const oppsList = document.getElementById('contentOppsList');
  if (oppsList) {
    oppsList.className = 'divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)] grid grid-cols-1 md:grid-cols-3';
    oppsList.innerHTML =
      topContents
        .slice(0, 3)
        .map(
          (c, idx) => `
          <div class="py-3.5 first:pt-0 last:pb-0 md:py-0 md:px-4 md:first:pl-0 md:last:pr-0 flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between gap-2">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-medium pill-neutral">#${idx + 1}</span>
                <span class="text-[10px] subtle-txt">${escapeHtml(c.type)} • ${c.days.size}H</span>
              </div>
              <p class="num selectable text-xs font-medium mt-2 truncate">ID: ${escapeHtml(c.id)}</p>
              <p class="text-[10px] subtle-txt mt-0.5 truncate">Upload: ${escapeHtml(resolveContentUploadDate(c.id).label)}</p>
              <p class="num idr-nowrap text-base font-bold mt-1.5">${formatIDR(c.validComm)}</p>
              <p class="text-[11px] muted">${formatNum(c.units)} unit • GMV <span class="idr-nowrap">${formatCompactIDR(c.gmv)}</span></p>
            </div>
            <p class="text-[10px] subtle-txt mt-2.5 leading-relaxed">Buat variasi konten dengan format serupa; evaluasi iklan secara hati-hati.</p>
          </div>
        `
        )
        .join('') || `<p class="text-xs muted col-span-3">Data ID Konten tidak tersedia.</p>`;
  }

  renderRecentVideosSection(data);

  const actionPlan = document.getElementById('actionPlanList');
  if (actionPlan) {
    actionPlan.innerHTML = [
      {
        h: 'Hari Ini',
        t: topContent
          ? `Review ID Konten ${topContent.id} (${formatIDR(topContent.validComm)}) & pantau ${formatIDR(pendingTotal)} komisi pending.`
          : `Pantau ${formatIDR(pendingTotal)} komisi dalam proses.`,
      },
      {
        h: 'Minggu Ini',
        t: topByComm
          ? `Buat 2–3 variasi konten untuk "${topByComm.name.slice(0, 44)}…" dan uji produk dengan rate lebih optimal.`
          : 'Uji variasi konten pada produk dengan rasio sukses terbaik.',
      },
      {
        h: 'Jangka Panjang',
        t: 'Diversifikasi produk dan konten agar tidak bergantung pada satu sumber penjualan, serta evaluasi tren bulanan.',
      },
    ]
      .map(
        (a) =>
          `<div class="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-3"><span class="self-start px-2.5 py-0.5 rounded-full pill-neutral text-[10px] font-medium uppercase tracking-wide shrink-0 whitespace-nowrap">${a.h}</span><p class="text-xs muted leading-relaxed">${escapeHtml(a.t)}</p></div>`
      )
      .join('');
  }

  const dailyMap = new Map();
  data.forEach((r) => {
    if (!r.orderDateIso) return;
    if (!dailyMap.has(r.orderDateIso)) dailyMap.set(r.orderDateIso, { gmv: 0, units: 0, comm: 0, orders: new Set() });
    const d = dailyMap.get(r.orderDateIso);
    d.gmv += r.gmv;
    d.units += r.units;
    d.orders.add(r.orderId);
    d.comm += getPotentialCommission(r);
  });
  const sDays = Array.from(dailyMap.keys()).sort();
  const fBox = document.getElementById('forecastBox');
  const fNote = document.getElementById('forecastMethodNote');
  if (fBox && fNote) {
    if (sDays.length < 7) {
      fBox.innerHTML = `<p class="py-3 border-t border-[var(--border-hairline)] text-xs muted">Histori hanya ${sDays.length} hari. Minimal 7 hari diperlukan untuk proyeksi yang wajar.</p>`;
      fNote.textContent = 'Proyeksi tidak ditampilkan karena histori belum memadai.';
    } else {
      const n = sDays.length;
      const avg = (fn) => sDays.reduce((s, k) => s + fn(dailyMap.get(k)), 0) / n;
      fBox.innerHTML = `
        <div class="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] text-xs">
          <div class="py-2.5 flex items-center justify-between gap-2"><span class="subtle-txt">Est. Komisi 7H</span><span class="num idr-nowrap text-sm font-bold">${formatIDR(avg((d) => d.comm) * 7)}</span></div>
          <div class="py-2.5 flex items-center justify-between gap-2"><span class="subtle-txt">Est. GMV 7H</span><span class="num idr-nowrap text-sm font-bold">${formatCompactIDR(avg((d) => d.gmv) * 7)}</span></div>
          <div class="py-2.5 flex items-center justify-between gap-2"><span class="subtle-txt">Est. Unit 7H</span><span class="num text-sm font-bold whitespace-nowrap">${formatNum(avg((d) => d.units) * 7)} unit</span></div>
          <div class="py-2.5 flex items-center justify-between gap-2"><span class="subtle-txt">Est. Pesanan 7H</span><span class="num text-sm font-bold whitespace-nowrap">${formatNum(avg((d) => d.orders.size) * 7)}</span></div>
        </div>`;
      fNote.textContent = `Metode: rata-rata harian historis (${n} hari aktif) × 7 hari. Ini adalah estimasi, bukan jaminan.`;
    }
  }
}
