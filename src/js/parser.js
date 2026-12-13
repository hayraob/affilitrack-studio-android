import * as XLSX from 'xlsx';
import { SCHEMA_FIELDS } from './config.js';
import { parseDateValue, parseIdNumber, resolveContentUploadDate, showToast, toIsoDate } from './utils.js';

/**
 * Normalizes raw affiliate settlement status into 6 categories (V1.3):
 * PAID, PROCESSING, UNPAID, INELIGIBLE, FROZEN, UNKNOWN
 */
export function normalizeStatus(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  const compact = s.replace(/[\s_-]+/g, '');
  if (!s || s === '-' || s === '/') return 'UNKNOWN';

  // Check FROZEN first
  if (
    s.includes('frozen') ||
    s.includes('beku') ||
    s.includes('dibekukan') ||
    s.includes('ditahan') ||
    s.includes('suspended') ||
    s.includes('dispute') ||
    s.includes('sengketa') ||
    compact === 'onhold' ||
    compact === 'hold'
  ) {
    return 'FROZEN';
  }

  // Check INELIGIBLE / cancelled / refunded
  if (
    s.includes('tidak memenuhi') ||
    s.includes('ineligible') ||
    s.includes('cancel') ||
    s.includes('batal') ||
    s.includes('refund') ||
    s.includes('dikembalikan') ||
    s.includes('invalid') ||
    s.includes('rejected') ||
    s.includes('ditolak') ||
    s.includes('gagal') ||
    compact === 'failed' ||
    compact === 'void'
  ) {
    return 'INELIGIBLE';
  }

  // Check UNPAID before PAID so "belum dibayar" never matches "dibayar"
  if (
    s.includes('belum dibayar') ||
    s.includes('awaiting') ||
    compact.includes('awaitingpayment') ||
    s.includes('menunggu') ||
    compact === 'unpaid'
  ) {
    return 'UNPAID';
  }

  // Check PAID / settled
  if (
    s.includes('sudah dibayar') ||
    compact === 'settled' ||
    compact === 'completed' ||
    compact === 'paid' ||
    s.includes('selesai') ||
    s.includes('terbayar') ||
    s.includes('cair')
  ) {
    return 'PAID';
  }

  // Check PROCESSING / pending
  if (
    s.includes('dalam proses') ||
    compact === 'pending' ||
    compact === 'processing' ||
    s.includes('diproses') ||
    s.includes('in progress') ||
    s.includes('to settle')
  ) {
    return 'PROCESSING';
  }

  return 'UNKNOWN';
}

export function detectColumns(headers) {
  const norm = headers.map((h) => String(h || '').trim().toLowerCase());
  const map = {};
  for (const f of SCHEMA_FIELDS) {
    let found = -1;
    for (const a of f.aliases) {
      const i = norm.indexOf(a.toLowerCase());
      if (i !== -1) {
        found = i;
        break;
      }
    }
    if (found === -1) {
      for (const a of f.aliases) {
        const i = norm.findIndex((h) => h && h.includes(a.toLowerCase()));
        if (i !== -1) {
          found = i;
          break;
        }
      }
    }
    map[f.key] = found;
  }
  return map;
}

/**
 * Generates an exact full-row fingerprint across every cell of the row.
 * Multi-SKU rows under the same orderId are preserved; only truly identical rows are removed.
 */
export function buildExactRowFingerprint(row, colCount) {
  const len = Math.max(row.length, colCount || 0);
  const parts = new Array(len);
  for (let c = 0; c < len; c++) {
    const val = c < row.length ? row[c] : '';
    if (val instanceof Date && !isNaN(val.getTime())) {
      parts[c] = val.toISOString();
    } else {
      parts[c] = String(val ?? '').trim();
    }
  }
  return parts.join('\x1F');
}

export function processMatrixWithMap(headers, matrix, colMap) {
  const seen = new Set();
  const records = [];
  let emptyRows = 0;
  let exactDuplicates = 0;
  const colCount = Array.isArray(headers) ? headers.length : 0;

  for (let i = 0; i < matrix.length; i++) {
    const r = matrix[i];
    if (!r || r.every((c) => c === null || c === undefined || String(c).trim() === '')) {
      emptyRows++;
      continue;
    }

    const rowFingerprint = buildExactRowFingerprint(r, colCount);
    if (seen.has(rowFingerprint)) {
      exactDuplicates++;
      continue;
    }
    seen.add(rowFingerprint);

    const get = (key) => {
      const idx = colMap[key];
      return idx >= 0 && idx < r.length && r[idx] !== null && r[idx] !== undefined ? r[idx] : '';
    };

    const orderId = String(get('orderId') || `ROW-${i + 1}`).trim();
    const skuId = String(get('skuId') || '').trim();
    const productName = String(get('productName') || 'Produk Tanpa Nama').trim();
    const productId = String(get('productId') || '').trim();
    const contentId = String(get('contentId') || '').trim();
    const orderDateRaw = String(get('orderDate') || '').trim();
    const priceNum = parseIdNumber(get('price'));
    const unitsNum = parseIdNumber(get('units'));
    const gmvNum = parseIdNumber(get('gmv'));
    const estStdNum = parseIdNumber(get('estStd'));

    const orderDateObj = parseDateValue(get('orderDate'));
    const settleDateObj = parseDateValue(get('settleDate'));
    const statusRaw = String(get('status') || '').trim();
    const statusKey = normalizeStatus(statusRaw);

    const units = unitsNum ?? 0;
    const refunds = parseIdNumber(get('refunds')) ?? 0;
    const price = priceNum ?? 0;
    const gmv = gmvNum ?? (price * units);

    const estStd = estStdNum ?? 0;
    const estShopAds = parseIdNumber(get('estShopAds')) ?? 0;
    const estBonus = (parseIdNumber(get('estBonus')) ?? 0) + (parseIdNumber(get('estPartnerBonus')) ?? 0);
    const estComm = estStd + estShopAds + estBonus;

    const actStd = parseIdNumber(get('actStd')) ?? 0;
    const actShopAds = parseIdNumber(get('actShopAds')) ?? 0;
    const actBonus = (parseIdNumber(get('actBonus')) ?? 0) + (parseIdNumber(get('actPartnerBonus')) ?? 0);
    const taxes =
      (parseIdNumber(get('taxIsr')) ?? 0) +
      (parseIdNumber(get('taxIva')) ?? 0) +
      (parseIdNumber(get('taxCedular')) ?? 0) +
      (parseIdNumber(get('taxPit')) ?? 0);
    const partnerShare = parseIdNumber(get('partnerShare')) ?? 0;

    const totalFinalRaw = parseIdNumber(get('totalFinal'));
    const finalEarned =
      statusKey === 'PAID'
        ? (totalFinalRaw !== null ? totalFinalRaw : Math.max(0, actStd + actShopAds + actBonus - taxes - partnerShare))
        : 0;

    const rawObj = {};
    headers.forEach((h, hi) => {
      const v = r[hi];
      if (h && v !== null && v !== undefined && String(v).trim() !== '' && String(v).trim() !== '/') {
        rawObj[String(h).trim()] = String(v).trim();
      }
    });

    records.push({
      rowNum: i + 2,
      orderId,
      skuId,
      productName,
      productId,
      price,
      units,
      refunds,
      shopName: String(get('shopName') || 'Toko Tidak Diketahui').trim(),
      statusRaw: statusRaw || '(Kosong)',
      statusKey,
      indirectRaw: String(get('indirect') || '').trim(),
      contentType: String(get('contentType') || 'Tidak Tercatat').trim(),
      contentId: contentId || '-',
      uploadDateInfo: resolveContentUploadDate(contentId, String(get('uploadDate') || '').trim()),
      rateStr: String(get('rateStd') || '').trim(),
      gmv,
      estComm,
      actBonus,
      estBonus,
      taxes,
      partnerShare,
      finalEarned,
      orderDate: orderDateObj,
      orderDateIso: toIsoDate(orderDateObj),
      settleDate: settleDateObj,
      orderDateRaw,
      raw: rawObj,
    });
  }

  return {
    records,
    quality: {
      rawRowCount: matrix.length,
      validRowCount: records.length,
      emptyRows,
      exactDuplicates,
      uniqueOrderCount: new Set(records.map((r) => r.orderId)).size,
    },
  };
}

export function handleFileUpload(file, onReportParsed) {
  if (!file) return;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!['xlsx', 'xls', 'csv'].includes(ext)) {
    showToast('Format tidak didukung. Pilih .xlsx, .xls, atau .csv.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const isCsv = ext === 'csv';
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array', raw: isCsv, cellDates: !isCsv });
      let best = null;
      for (const sheetName of wb.SheetNames) {
        const ws = wb.Sheets[sheetName];
        if (!ws) continue;
        const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
        const scanLimit = Math.min(matrix.length, 20);
        for (let headerRow = 0; headerRow < scanLimit; headerRow++) {
          const headers = (matrix[headerRow] || []).map((v) => String(v ?? '').trim());
          const colMap = detectColumns(headers);
          const mapped = Object.values(colMap).filter((idx) => idx >= 0).length;
          const hasStatus = colMap.status >= 0;
          const hasCommission = colMap.estStd >= 0;
          if (!hasStatus || !hasCommission || matrix.length <= headerRow + 1) continue;
          const dataRows = matrix.slice(headerRow + 1).filter((row) => row && row.some((cell) => String(cell ?? '').trim() !== '')).length;
          const score = mapped * 1000 + Math.min(dataRows, 999);
          if (!best || score > best.score) {
            best = { score, sheetName, headers, matrix: matrix.slice(headerRow + 1), colMap, dataRows };
          }
        }
      }
      if (!best || !best.dataRows) {
        showToast('Header laporan tidak ditemukan. Pastikan file berisi kolom Status Pembayaran dan Perkiraan komisi standar.', 'error');
        return;
      }
      if (typeof onReportParsed === 'function') {
        onReportParsed(best.headers, best.matrix, `${file.name} • ${best.sheetName}`, best.colMap, true);
      }
    } catch (err) {
      console.error('Import error:', err);
      showToast('Gagal membaca file Excel/CSV. Periksa format file.', 'error');
    }
  };
  reader.readAsArrayBuffer(file);
}
