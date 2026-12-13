import * as XLSX from 'xlsx';
import { state } from './state.js';
import { resolveContentUploadDate, showToast, toggleModal, toIsoDate } from './utils.js';
import { aggregateProducts, isPotentialStatus } from './finance.js';

export function exportWorkbookXlsx() {
  if (!state.hasData) return;
  const wb = XLSX.utils.book_new();
  const data = state.filteredRecords;
  const prods = aggregateProducts(data).sort((a, b) => b.units - a.units);

  const paid = data.reduce((s, r) => s + (r.statusKey === 'PAID' ? r.finalEarned : 0), 0);
  const proc = data.filter((r) => r.statusKey === 'PROCESSING').reduce((s, r) => s + r.estComm, 0);
  const unp = data.filter((r) => r.statusKey === 'UNPAID').reduce((s, r) => s + r.estComm, 0);
  const inel = data.filter((r) => r.statusKey === 'INELIGIBLE').reduce((s, r) => s + r.estComm, 0);
  const frozen = data.filter((r) => r.statusKey === 'FROZEN').reduce((s, r) => s + r.estComm, 0);
  const unknown = data.filter((r) => r.statusKey === 'UNKNOWN').reduce((s, r) => s + r.estComm, 0);
  const gmv = data.reduce((s, r) => s + r.gmv, 0);
  const units = data.reduce((s, r) => s + r.units, 0);

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['AffiliTrack Studio — by Sailent.dt'],
      ['File', state.fileName],
      ['Periode', `${state.filters.dateFrom || '-'} s/d ${state.filters.dateTo || '-'}`],
      [],
      ['Metrik', 'Nilai'],
      ['Total GMV', Math.round(gmv)],
      ['Komisi Cair (PAID)', Math.round(paid)],
      ['Estimasi Dalam Proses (PROCESSING)', Math.round(proc)],
      ['Estimasi Belum Dibayar (UNPAID)', Math.round(unp)],
      ['Estimasi Tidak Memenuhi Syarat (INELIGIBLE)', Math.round(inel)],
      ['Estimasi Dibekukan / Ditahan (FROZEN)', Math.round(frozen)],
      ['Estimasi Status Lainnya (UNKNOWN)', Math.round(unknown)],
      ['Total Unit', units],
    ]),
    'Ringkasan'
  );

  const pRows = [['Produk', 'Toko', 'Rate', 'Pesanan', 'Unit', 'Refund', 'GMV', 'Komisi Cair', 'Pending', 'Total Valid']];
  prods.forEach((p) =>
    pRows.push([
      p.name,
      p.shop,
      p.rateStr,
      p.orders.size,
      p.units,
      p.refunds,
      Math.round(p.gmv),
      Math.round(p.paidComm),
      Math.round(p.pendingComm),
      Math.round(p.validComm),
    ])
  );
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pRows), 'Produk');

  const rRows = [['Prioritas', 'Judul', 'Temuan', 'Saran Aksi', 'Bukti']];
  state.recommendations.forEach((r) => rRows.push([r.priority, r.title, r.detected, r.action, r.evidence]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rRows), 'Business Insights');

  const cMap = new Map();
  data.forEach((r) => {
    const ck = `${r.contentType}||${r.contentId}`;
    if (!cMap.has(ck)) {
      cMap.set(ck, {
        id: r.contentId,
        up: (r.uploadDateInfo || resolveContentUploadDate(r.contentId)).label,
        type: r.contentType,
        units: 0,
        paid: 0,
        pending: 0,
      });
    }
    const c = cMap.get(ck);
    c.units += r.units;
    if (r.statusKey === 'PAID') c.paid += r.finalEarned;
    else if (isPotentialStatus(r.statusKey)) c.pending += r.estComm;
  });
  const cRows = [['ID Konten', 'Upload Date (WIB)', 'Tipe Konten', 'Unit Terjual', 'Komisi Cair', 'Komisi Pending']];
  Array.from(cMap.values())
    .sort((a, b) => b.paid + b.pending - (a.paid + a.pending))
    .forEach((c) => cRows.push([c.id, c.up, c.type, c.units, Math.round(c.paid), Math.round(c.pending)]));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cRows), 'Konten');

  XLSX.writeFile(wb, `analisis_affiliate_${toIsoDate(new Date())}.xlsx`);
  toggleModal('exportModal', false);
  showToast('Workbook Excel (.xlsx) berhasil diunduh.', 'success');
}

export function exportCsv() {
  if (!state.hasData) return;
  const prods = aggregateProducts(state.filteredRecords).sort((a, b) => b.units - a.units);
  const lines = [
    `"File","${state.fileName.replace(/"/g, '""')}"`,
    `"Periode","${state.filters.dateFrom || '-'} s/d ${state.filters.dateTo || '-'}"`,
    '',
    'Nama Produk,Toko,Rate,Pesanan,Unit,Refund,GMV,Komisi Cair,Pending,Total Valid',
  ];
  prods.forEach((p) =>
    lines.push(
      [
        `"${p.name.replace(/"/g, '""')}"`,
        `"${p.shop.replace(/"/g, '""')}"`,
        `"${p.rateStr}"`,
        p.orders.size,
        p.units,
        p.refunds,
        Math.round(p.gmv),
        Math.round(p.paidComm),
        Math.round(p.pendingComm),
        Math.round(p.validComm),
      ].join(',')
    )
  );
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ringkasan_affiliate_${toIsoDate(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toggleModal('exportModal', false);
  showToast('File CSV berhasil diunduh.', 'success');
}

export function exportPdf() {
  toggleModal('exportModal', false);
  setTimeout(() => window.print(), 150);
}
