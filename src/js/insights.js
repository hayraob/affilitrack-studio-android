import { state } from './state.js';
import { escapeHtml, formatCompactIDR, formatIDR, formatNum, resolveContentUploadDate } from './utils.js';
import { aggregateProducts, getPotentialCommission, isLostStatus, isPotentialStatus } from './finance.js';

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
      <div class="p-3.5 rounded-2xl bg-white/5 border border-white/10"><p class="text-[10px] uppercase tracking-wider text-white/50 font-semibold">Performa Keseluruhan</p><p class="mt-1 leading-relaxed">Total GMV <strong>${formatIDR(totalGmv)}</strong> dari <strong>${formatNum(totalUnits)} unit</strong> (${formatNum(uniqueOrders)} pesanan), komisi cair <strong>${formatIDR(paidTotal)}</strong> dan pending <strong>${formatIDR(pendingTotal)}</strong>.</p></div>
      <div class="p-3.5 rounded-2xl bg-white/5 border border-white/10"><p class="text-[10px] uppercase tracking-wider text-white/50 font-semibold">Hal yang Berjalan Baik</p><p class="mt-1 leading-relaxed">${topByComm ? `<strong>${escapeHtml(topByComm.name.slice(0, 40))}…</strong> memimpin komisi (${formatIDR(topByComm.validComm)})` : 'Penjualan berjalan stabil'}${topByUnits ? ` dan <strong>${escapeHtml(topByUnits.name.slice(0, 35))}…</strong> memimpin volume (${formatNum(topByUnits.units)} unit).` : '.'}</p></div>
      <div class="p-3.5 rounded-2xl bg-white/5 border border-white/10"><p class="text-[10px] uppercase tracking-wider text-white/50 font-semibold">Perlu Perhatian</p><p class="mt-1 leading-relaxed">Tingkat batal/ditahan tercatat <strong>${cancelRate.toFixed(1)}%</strong> (${formatIDR(lostTotal)})${concPct >= 45 ? ` dan <strong>${concPct.toFixed(1)}%</strong> komisi bertumpu pada 1 konten.` : '.'}</p></div>
      <div class="p-3.5 rounded-2xl bg-white/5 border border-white/10"><p class="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">Prioritas Strategis Utama</p><p class="mt-1 leading-relaxed">${recs[0] ? escapeHtml(recs[0].action) : 'Pertahankan ritme konten pada produk unggulan Anda.'}</p></div>
    `;
  }

  const pCls = (p) =>
    p === 'Tinggi'
      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
      : p === 'Sedang'
        ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';

  const recList = document.getElementById('recommendationsList');
  if (recList) {
    recList.innerHTML =
      recs
        .map(
          (r, i) => `
          <div class="card rounded-2xl p-5 flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between gap-2 mb-2">
                <span class="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${pCls(r.priority)}">Prioritas ${r.priority}</span>
                <span class="text-[10px] font-semibold muted">Kepercayaan: ${r.confidence}</span>
              </div>
              <h4 class="text-sm font-bold leading-snug">${escapeHtml(r.title)}</h4>
              <p class="text-xs muted mt-1.5 leading-relaxed">${escapeHtml(r.detected)}</p>
              <p class="text-xs mt-2.5 leading-relaxed"><strong>Aksi:</strong> ${escapeHtml(r.action)}</p>
            </div>
            <div class="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs">
              <span class="text-[11px] muted">Mesin Lokal</span>
              <button type="button" data-rec-idx="${i}" class="rec-evidence-btn font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">Lihat Bukti →</button>
            </div>
          </div>
        `
        )
        .join('') || `<div class="col-span-2 card rounded-2xl p-5 text-xs muted">Belum ada rekomendasi khusus.</div>`;
  }

  const oppsList = document.getElementById('contentOppsList');
  if (oppsList) {
    oppsList.innerHTML =
      topContents
        .slice(0, 3)
        .map(
          (c, idx) => `
          <div class="p-4 rounded-2xl subtle flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between gap-2"><span class="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">Peringkat #${idx + 1}</span><span class="text-[11px] muted">${escapeHtml(c.type)} • ${c.days.size}H</span></div>
              <p class="num text-xs font-bold mt-2 truncate">ID: ${escapeHtml(c.id)}</p>
              <p class="text-[10px] muted mt-0.5 truncate">Upload: ${escapeHtml(resolveContentUploadDate(c.id).label)}</p>
              <p class="num text-lg font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">${formatIDR(c.validComm)}</p>
              <p class="text-[11px] muted">${formatNum(c.units)} unit • GMV ${formatCompactIDR(c.gmv)}</p>
            </div>
            <p class="text-[11px] muted mt-3 pt-2.5 border-t border-[var(--border-hairline)]">Buat variasi konten dengan format serupa; evaluasi iklan secara hati-hati bila ada budget.</p>
          </div>
        `
        )
        .join('') || `<p class="text-xs muted col-span-3">Data ID Konten tidak tersedia.</p>`;
  }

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
          `<div class="p-3.5 rounded-2xl subtle flex items-start gap-3"><span class="px-2.5 py-1 rounded-lg bg-[#111214] dark:bg-white text-white dark:text-[#111214] text-[10px] font-bold uppercase shrink-0">${a.h}</span><p class="text-xs leading-relaxed">${escapeHtml(a.t)}</p></div>`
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
      fBox.innerHTML = `<div class="p-4 rounded-2xl subtle text-xs muted">Histori hanya ${sDays.length} hari. Minimal 7 hari diperlukan untuk proyeksi yang wajar.</div>`;
      fNote.textContent = 'Proyeksi tidak ditampilkan karena histori belum memadai.';
    } else {
      const n = sDays.length;
      const avg = (fn) => sDays.reduce((s, k) => s + fn(dailyMap.get(k)), 0) / n;
      fBox.innerHTML = `
        <div class="grid grid-cols-2 gap-2.5 text-xs">
          <div class="p-3 rounded-xl subtle"><p class="muted text-[10px] uppercase">Est. Komisi 7H</p><p class="num text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">${formatIDR(avg((d) => d.comm) * 7)}</p></div>
          <div class="p-3 rounded-xl subtle"><p class="muted text-[10px] uppercase">Est. GMV 7H</p><p class="num text-base font-bold mt-0.5">${formatCompactIDR(avg((d) => d.gmv) * 7)}</p></div>
          <div class="p-3 rounded-xl subtle"><p class="muted text-[10px] uppercase">Est. Unit 7H</p><p class="num text-base font-bold mt-0.5">${formatNum(avg((d) => d.units) * 7)} unit</p></div>
          <div class="p-3 rounded-xl subtle"><p class="muted text-[10px] uppercase">Est. Pesanan 7H</p><p class="num text-base font-bold mt-0.5">${formatNum(avg((d) => d.orders.size) * 7)}</p></div>
        </div>`;
      fNote.textContent = `Metode: rata-rata harian historis (${n} hari aktif) × 7 hari. Ini adalah estimasi, bukan jaminan.`;
    }
  }
}
