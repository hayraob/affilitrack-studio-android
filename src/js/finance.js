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
