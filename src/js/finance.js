import { LOST_STATUSES, POTENTIAL_STATUSES } from './config.js';
import { formatDateDisplay, parseDateValue } from './utils.js';

export function isPotentialStatus(statusKey) {
  return POTENTIAL_STATUSES.has(String(statusKey || '').toUpperCase());
}

export function isLostStatus(statusKey) {
  const key = String(statusKey || 'UNKNOWN').toUpperCase();
  return LOST_STATUSES.has(key) || !POTENTIAL_STATUSES.has(key);
}

/**
 * Returns settled actual commission for PAID, pending estimate for PROCESSING/UNPAID,
 * and 0 for INELIGIBLE / FROZEN / UNKNOWN.
 */
export function getPotentialCommission(record) {
  const sk = String(record?.statusKey || 'UNKNOWN').toUpperCase();
  if (sk === 'PAID') return Number(record?.finalEarned) || 0;
  if (sk === 'PROCESSING' || sk === 'UNPAID') return Number(record?.estComm) || 0;
  return 0;
}

/**
 * Returns display amount per status: settled finalEarned for PAID,
 * estComm for all other statuses (pending estimate or lost estimate).
 */
export function getStatusAmount(record) {
  const sk = String(record?.statusKey || 'UNKNOWN').toUpperCase();
  return sk === 'PAID' ? (Number(record?.finalEarned) || 0) : (Number(record?.estComm) || 0);
}

export function isIndirectOrder(record) {
  const indRaw = String(record?.indirectRaw || '').trim().toLowerCase();
  return Boolean(indRaw) && !['tidak', '0', 'no', 'false', 'langsung', 'direct', '-', '/'].includes(indRaw);
}

export function computePeriodComparison(data) {
  const dated = data.filter((r) => r.orderDateIso).sort((a, b) => a.orderDateIso.localeCompare(b.orderDateIso));
  const uniqueDays = Array.from(new Set(dated.map((r) => r.orderDateIso)));
  if (uniqueDays.length < 4) {
    return { comparable: false, note: `Rentang ${uniqueDays.length} hari — belum cukup untuk perbandingan.` };
  }
  const half = Math.floor(uniqueDays.length / 2);
  const prevDays = new Set(uniqueDays.slice(0, half));
  const currDays = new Set(uniqueDays.slice(uniqueDays.length - half));
  const sum = (set) => {
    let units = 0;
    let comm = 0;
    dated.forEach((r) => {
      if (!set.has(r.orderDateIso)) return;
      units += r.units;
      comm += getPotentialCommission(r);
    });
    return { units, comm };
  };
  const prev = sum(prevDays);
  const curr = sum(currDays);
  return {
    comparable: true,
    halfDays: half,
    prevRange: `${formatDateDisplay(parseDateValue(uniqueDays[0]))}–${formatDateDisplay(parseDateValue(uniqueDays[half - 1]))}`,
    currRange: `${formatDateDisplay(parseDateValue(uniqueDays[uniqueDays.length - half]))}–${formatDateDisplay(parseDateValue(uniqueDays[uniqueDays.length - 1]))}`,
    prev,
    curr,
    commPct: prev.comm > 0 ? ((curr.comm - prev.comm) / prev.comm) * 100 : null,
  };
}

export function aggregateProducts(data) {
  const map = new Map();
  for (const r of data) {
    const k = r.productId || r.productName;
    if (!map.has(k)) {
      map.set(k, {
        key: k,
        name: r.productName,
        shop: r.shopName,
        rateStr: r.rateStr || '-',
        orders: new Set(),
        validOrders: new Set(),
        units: 0,
        refunds: 0,
        gmv: 0,
        paidComm: 0,
        pendingComm: 0,
        validComm: 0,
        lostComm: 0,
      });
    }
    const p = map.get(k);
    p.orders.add(r.orderId);
    if (isPotentialStatus(r.statusKey)) p.validOrders.add(r.orderId);
    p.units += r.units;
    p.refunds += r.refunds;
    p.gmv += r.gmv;
    if (r.statusKey === 'PAID') {
      p.paidComm += r.finalEarned;
      p.validComm += r.finalEarned;
    } else if (isPotentialStatus(r.statusKey)) {
      p.pendingComm += r.estComm;
      p.validComm += r.estComm;
    } else {
      p.lostComm += r.estComm;
    }
  }
  return Array.from(map.values());
}

function isValidLocalDate(val) {
  return val instanceof Date && !isNaN(val.getTime()) && val.getFullYear() >= 2016;
}

function toLocalDayIndex(d) {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

function toLocalDayIso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayIndexToIso(dayIndex) {
  const dt = new Date(dayIndex * 86400000);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function formatShortDayMonthFromIso(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function formatClockHm(d) {
  if (!isValidLocalDate(d)) return null;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function quantileSorted(sorted, q) {
  if (!sorted.length) return null;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const base = sorted[lo];
  return base + (sorted[hi] - base) * (pos - lo);
}

function summarizeLagList(lags) {
  if (!lags.length) {
    return { count: 0, hasEnoughData: false, medianDays: null, p25Days: null, p75Days: null, medianRaw: null, p25Raw: null, p75Raw: null };
  }
  const sorted = [...lags].sort((a, b) => a - b);
  const p25Raw = quantileSorted(sorted, 0.25);
  const medianRaw = quantileSorted(sorted, 0.5);
  const p75Raw = quantileSorted(sorted, 0.75);
  return {
    count: sorted.length,
    hasEnoughData: true,
    medianDays: Math.round(medianRaw),
    p25Days: Math.round(p25Raw),
    p75Days: Math.round(p75Raw),
    medianRaw: Number(medianRaw.toFixed(1)),
    p25Raw: Number(p25Raw.toFixed(1)),
    p75Raw: Number(p75Raw.toFixed(1)),
  };
}

/**
 * Pure offline settlement analytics:
 * 1. Daily Disbursed (PAID grouped by settleDate, fallback to orderDate only if settleDate is wholly absent)
 * 2. Today Disbursed (local timezone today; Rp 0 strictly valid, stale-file aware)
 * 3. Payout Projection for PROCESSING ("Pending") orders ONLY (separated from UNPAID / AwaitingPayment)
 *
 * Order-level lag (settleDay - orderDay) is strictly deduplicated per unique Order ID so multi-SKU orders never skew quantiles.
 */
export function computeSettlementAnalytics(records, options = {}) {
  const list = Array.isArray(records) ? records : [];
  const todayDate = isValidLocalDate(options.todayDate) ? options.todayDate : new Date();
  const todayDayIndex = toLocalDayIndex(todayDate);
  const todayIso = toLocalDayIso(todayDate);

  let hasAnySettleDate = false;
  let maxReportDayIndex = null;
  let maxReportIso = null;
  const trackMaxDay = (d) => {
    if (!isValidLocalDate(d)) return;
    const idx = toLocalDayIndex(d);
    if (maxReportDayIndex === null || idx > maxReportDayIndex) {
      maxReportDayIndex = idx;
      maxReportIso = toLocalDayIso(d);
    }
  };

  for (const r of list) {
    if (isValidLocalDate(r?.settleDate)) {
      hasAnySettleDate = true;
      trackMaxDay(r.settleDate);
    }
    if (isValidLocalDate(r?.orderDate)) {
      trackMaxDay(r.orderDate);
    }
  }

  const usedOrderDateFallback = !hasAnySettleDate;
  const isStaleFile = maxReportDayIndex !== null && maxReportDayIndex < todayDayIndex;

  // 1. Deduplicate PAID orders for order-level lag calculation (settleDay - orderDay)
  const paidOrderLagMap = new Map();
  for (const r of list) {
    if (String(r?.statusKey || '').toUpperCase() !== 'PAID') continue;
    const oid = String(r?.orderId || '').trim();
    if (!oid) continue;
    const od = isValidLocalDate(r?.orderDate) ? r.orderDate : null;
    const sd = isValidLocalDate(r?.settleDate) ? r.settleDate : null;
    if (!od || !sd) continue;
    const shop = String(r?.shopName || 'Toko Tidak Diketahui').trim();
    if (!paidOrderLagMap.has(oid)) {
      paidOrderLagMap.set(oid, { orderId: oid, shopName: shop, orderMs: od.getTime(), settleMs: sd.getTime(), orderDay: toLocalDayIndex(od), settleDay: toLocalDayIndex(sd) });
    } else {
      const o = paidOrderLagMap.get(oid);
      if (od.getTime() < o.orderMs) {
        o.orderMs = od.getTime();
        o.orderDay = toLocalDayIndex(od);
      }
      if (sd.getTime() > o.settleMs) {
        o.settleMs = sd.getTime();
        o.settleDay = toLocalDayIndex(sd);
      }
    }
  }

  const globalLags = [];
  const storeLagsMap = new Map();
  for (const o of paidOrderLagMap.values()) {
    const lag = o.settleDay - o.orderDay;
    if (!Number.isFinite(lag) || lag < 0 || lag > 365) continue;
    globalLags.push(lag);
    if (!storeLagsMap.has(o.shopName)) storeLagsMap.set(o.shopName, []);
    storeLagsMap.get(o.shopName).push(lag);
  }

  const globalLagModel = summarizeLagList(globalLags);
  const storeLagModels = new Map();
  for (const [shop, lags] of storeLagsMap.entries()) {
    if (lags.length >= 3) {
      storeLagModels.set(shop, { ...summarizeLagList(lags), source: 'store' });
    }
  }

  const getLagModel = (shopName) => {
    const st = storeLagModels.get(shopName);
    if (st) return st;
    return { ...globalLagModel, source: globalLagModel.hasEnoughData ? 'global' : 'none' };
  };

  // 2. Daily Disbursed (strict reconciliation: sum === totalPaidCommission)
  let totalPaidCommission = 0;
  let totalPaidRows = 0;
  let undatedPaidAmount = 0;
  let undatedPaidRows = 0;
  const allPaidOrders = new Set();
  const dailyMap = new Map();
  const todayOrderMap = new Map();

  for (const r of list) {
    if (String(r?.statusKey || '').toUpperCase() !== 'PAID') continue;
    const amt = Number(r?.finalEarned) || 0;
    const units = Number(r?.units) || 0;
    const oid = String(r?.orderId || '').trim();
    const shop = String(r?.shopName || 'Toko Tidak Diketahui').trim();
    const prod = String(r?.productName || 'Produk Tanpa Nama').trim();
    const sd = isValidLocalDate(r?.settleDate) ? r.settleDate : null;
    const od = isValidLocalDate(r?.orderDate) ? r.orderDate : null;

    totalPaidCommission += amt;
    totalPaidRows += 1;
    if (oid) allPaidOrders.add(oid);

    const effectiveDate = sd || od;
    const isRowFallback = !sd && Boolean(od);
    if (!effectiveDate) {
      undatedPaidAmount += amt;
      undatedPaidRows += 1;
      continue;
    }

    const dayIso = toLocalDayIso(effectiveDate);
    const dayIdx = toLocalDayIndex(effectiveDate);
    if (!dailyMap.has(dayIso)) {
      dailyMap.set(dayIso, {
        dateIso: dayIso,
        dayIndex: dayIdx,
        label: formatShortDayMonthFromIso(dayIso),
        amount: 0,
        orders: new Set(),
        skuRows: 0,
        units: 0,
        lastSettleMs: null,
        fallbackRows: 0,
      });
    }
    const bucket = dailyMap.get(dayIso);
    bucket.amount += amt;
    if (oid) bucket.orders.add(oid);
    bucket.skuRows += 1;
    bucket.units += units;
    if (isRowFallback) bucket.fallbackRows += 1;
    if (sd && (bucket.lastSettleMs === null || sd.getTime() > bucket.lastSettleMs)) {
      bucket.lastSettleMs = sd.getTime();
    }

    // Collect today's disbursed orders (local timezone today)
    if (!isStaleFile && dayIso === todayIso && !usedOrderDateFallback) {
      const key = oid || `ROW-${r.rowNum}`;
      if (!todayOrderMap.has(key)) {
        todayOrderMap.set(key, {
          orderId: oid || key,
          shopName: shop,
          productName: prod,
          extraSkuCount: 0,
          skuRows: 0,
          units: 0,
          amount: 0,
          orderDate: od,
          settleDate: sd,
          settleTimeMs: sd ? sd.getTime() : effectiveDate.getTime(),
          lagDays: od && sd ? Math.max(0, toLocalDayIndex(sd) - toLocalDayIndex(od)) : null,
        });
      } else {
        const to = todayOrderMap.get(key);
        to.extraSkuCount += 1;
        if (od && (!to.orderDate || od.getTime() < to.orderDate.getTime())) to.orderDate = od;
        if (sd && (!to.settleDate || sd.getTime() > to.settleDate.getTime())) {
          to.settleDate = sd;
          to.settleTimeMs = sd.getTime();
        }
        if (to.orderDate && to.settleDate) {
          to.lagDays = Math.max(0, toLocalDayIndex(to.settleDate) - toLocalDayIndex(to.orderDate));
        }
      }
      const to = todayOrderMap.get(key);
      to.skuRows += 1;
      to.units += units;
      to.amount += amt;
    }
  }

  const dailyDisbursed = Array.from(dailyMap.values())
    .sort((a, b) => b.dayIndex - a.dayIndex)
    .map((d) => ({
      dateIso: d.dateIso,
      dayIndex: d.dayIndex,
      label: d.label,
      amount: d.amount,
      orderCount: d.orders.size,
      skuRows: d.skuRows,
      units: d.units,
      lastSettleTime: d.lastSettleMs !== null ? formatClockHm(new Date(d.lastSettleMs)) : null,
      fallbackRows: d.fallbackRows,
      isToday: d.dateIso === todayIso,
    }));

  const dailyDisbursedSum = dailyDisbursed.reduce((s, d) => s + d.amount, 0);
  const reconciled = Math.abs(dailyDisbursedSum + undatedPaidAmount - totalPaidCommission) < 0.01;
  const maxDailyAmount = dailyDisbursed.reduce((m, d) => Math.max(m, d.amount), 0);

  // Trailing 7-day completed daily average (excluding todayIso so mid-day settlements never drag the avg)
  const completedDays = dailyDisbursed.filter((d) => d.dateIso < todayIso);
  let trailing7dAvg = 0;
  let trailing7dDays = 0;
  let trailing7dTotal = 0;
  if (completedDays.length > 0) {
    const endIdx = completedDays[0].dayIndex;
    const earliestIdx = completedDays[completedDays.length - 1].dayIndex;
    const spanDays = Math.min(7, Math.max(1, endIdx - earliestIdx + 1));
    const startIdx = endIdx - spanDays + 1;
    for (const d of completedDays) {
      if (d.dayIndex >= startIdx && d.dayIndex <= endIdx) {
        trailing7dTotal += d.amount;
      }
    }
    trailing7dDays = spanDays;
    trailing7dAvg = trailing7dTotal / spanDays;
  }

  const todayOrders = Array.from(todayOrderMap.values()).sort(
    (a, b) => (b.settleTimeMs || 0) - (a.settleTimeMs || 0) || b.amount - a.amount
  );
  const todayLastMs = todayOrders.reduce((m, o) => (o.settleDate && (m === null || o.settleDate.getTime() > m) ? o.settleDate.getTime() : m), null);
  const todayDisbursed = {
    dateIso: todayIso,
    amount: todayOrders.reduce((s, o) => s + o.amount, 0),
    orderCount: todayOrders.length,
    skuRows: todayOrders.reduce((s, o) => s + o.skuRows, 0),
    units: todayOrders.reduce((s, o) => s + o.units, 0),
    lastSettleTime: todayLastMs !== null ? formatClockHm(new Date(todayLastMs)) : null,
    orders: todayOrders,
    isStaleFile,
  };

  // 3. Payout Projection for PROCESSING ("Pending") orders ONLY (separate from UNPAID / AwaitingPayment)
  const pendingOrderMap = new Map();
  const unpaidOrders = new Set();
  let unpaidSkuRows = 0;
  let unpaidAmount = 0;

  for (const r of list) {
    const sk = String(r?.statusKey || '').toUpperCase();
    const oid = String(r?.orderId || '').trim();
    const amt = Number(r?.estComm) || 0;
    const units = Number(r?.units) || 0;

    if (sk === 'UNPAID') {
      if (oid) unpaidOrders.add(oid);
      unpaidSkuRows += 1;
      unpaidAmount += amt;
      continue;
    }
    if (sk !== 'PROCESSING') continue;

    const shop = String(r?.shopName || 'Toko Tidak Diketahui').trim();
    const prod = String(r?.productName || 'Produk Tanpa Nama').trim();
    const od = isValidLocalDate(r?.orderDate) ? r.orderDate : null;
    const key = oid || `ROW-${r.rowNum}`;

    if (!pendingOrderMap.has(key)) {
      pendingOrderMap.set(key, {
        orderId: oid || key,
        shopName: shop,
        productName: prod,
        extraSkuCount: 0,
        skuRows: 0,
        units: 0,
        amount: 0,
        orderDate: od,
        orderDayIndex: od ? toLocalDayIndex(od) : null,
        orderDateIso: od ? toLocalDayIso(od) : null,
      });
    } else {
      const po = pendingOrderMap.get(key);
      po.extraSkuCount += 1;
      if (od && (!po.orderDate || od.getTime() < po.orderDate.getTime())) {
        po.orderDate = od;
        po.orderDayIndex = toLocalDayIndex(od);
        po.orderDateIso = toLocalDayIso(od);
      }
    }
    const po = pendingOrderMap.get(key);
    po.skuRows += 1;
    po.units += units;
    po.amount += amt;
  }

  const makeProjBucket = () => ({ amount: 0, orderCount: 0, skuRows: 0, units: 0, orders: [] });
  const buckets = {
    OVERDUE: makeProjBucket(),
    TODAY_EXACT: makeProjBucket(),
    TODAY_WINDOW: makeProjBucket(),
    NEXT_7D: makeProjBucket(),
    BEYOND_7D: makeProjBucket(),
    UNPROJECTED: makeProjBucket(),
  };

  const addToBucket = (name, item) => {
    const b = buckets[name];
    b.amount += item.amount;
    b.orderCount += 1;
    b.skuRows += item.skuRows;
    b.units += item.units;
    b.orders.push(item);
  };

  const next7dDayMap = new Map();

  for (const po of pendingOrderMap.values()) {
    const model = getLagModel(po.shopName);
    if (!model.hasEnoughData || po.orderDayIndex === null) {
      addToBucket('UNPROJECTED', { ...po, bucket: 'UNPROJECTED', lagSource: model.source, expectedIso: null, p25Iso: null, p75Iso: null });
      continue;
    }

    const expectedDay = po.orderDayIndex + model.medianDays;
    const p25Day = po.orderDayIndex + model.p25Days;
    const p75Day = po.orderDayIndex + model.p75Days;
    const item = {
      ...po,
      lagSource: model.source,
      lagMedianDays: model.medianDays,
      lagP25Days: model.p25Days,
      lagP75Days: model.p75Days,
      expectedDay,
      expectedIso: dayIndexToIso(expectedDay),
      expectedLabel: formatShortDayMonthFromIso(dayIndexToIso(expectedDay)),
      p25Iso: dayIndexToIso(p25Day),
      p75Iso: dayIndexToIso(p75Day),
      daysFromToday: expectedDay - todayDayIndex,
    };

    if (expectedDay < todayDayIndex) {
      item.bucket = 'OVERDUE';
      addToBucket('OVERDUE', item);
    } else if (expectedDay === todayDayIndex) {
      item.bucket = 'TODAY_EXACT';
      addToBucket('TODAY_EXACT', item);
    } else if (p25Day <= todayDayIndex) {
      item.bucket = 'TODAY_WINDOW';
      addToBucket('TODAY_WINDOW', item);
    } else if (expectedDay <= todayDayIndex + 7) {
      item.bucket = 'NEXT_7D';
      addToBucket('NEXT_7D', item);
      if (!next7dDayMap.has(item.expectedIso)) {
        next7dDayMap.set(item.expectedIso, {
          dateIso: item.expectedIso,
          dayIndex: expectedDay,
          label: item.expectedLabel,
          amount: 0,
          orderCount: 0,
          skuRows: 0,
          units: 0,
          orders: [],
        });
      }
      const dm = next7dDayMap.get(item.expectedIso);
      dm.amount += item.amount;
      dm.orderCount += 1;
      dm.skuRows += item.skuRows;
      dm.units += item.units;
      dm.orders.push(item);
    } else {
      item.bucket = 'BEYOND_7D';
      addToBucket('BEYOND_7D', item);
    }
  }

  buckets.OVERDUE.orders.sort((a, b) => a.expectedDay - b.expectedDay || b.amount - a.amount);
  buckets.TODAY_EXACT.orders.sort((a, b) => b.amount - a.amount);
  buckets.TODAY_WINDOW.orders.sort((a, b) => a.expectedDay - b.expectedDay || b.amount - a.amount);
  buckets.NEXT_7D.orders.sort((a, b) => a.expectedDay - b.expectedDay || b.amount - a.amount);

  const upcomingDays = Array.from(next7dDayMap.values())
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map((d) => ({
      ...d,
      orders: d.orders.sort((a, b) => b.amount - a.amount),
    }));

  return {
    todayIso,
    maxReportIso,
    isStaleFile,
    hasAnySettleDate,
    usedOrderDateFallback,
    lagModel: {
      global: globalLagModel,
      storeCountWithModel: storeLagModels.size,
    },
    reconciliation: {
      totalPaidCommission,
      totalPaidOrders: allPaidOrders.size,
      totalPaidRows,
      dailyDisbursedSum,
      undatedPaidAmount,
      undatedPaidRows,
      diff: totalPaidCommission - (dailyDisbursedSum + undatedPaidAmount),
      reconciled,
    },
    dailyDisbursed,
    maxDailyAmount,
    trailing7dAvg,
    trailing7dDays,
    trailing7dTotal,
    todayDisbursed,
    projection: {
      buckets,
      upcomingDays,
      todayExactAmount: buckets.TODAY_EXACT.amount,
      todayWindowAmount: buckets.TODAY_WINDOW.amount,
      totalPendingOrders: pendingOrderMap.size,
      totalPendingAmount: Array.from(pendingOrderMap.values()).reduce((s, o) => s + o.amount, 0),
    },
    unpaidExcluded: {
      orderCount: unpaidOrders.size,
      skuRows: unpaidSkuRows,
      amount: unpaidAmount,
    },
  };
}
