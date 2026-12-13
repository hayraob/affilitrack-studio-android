import { createIcons, icons } from 'lucide';
import { state } from './state.js';

export function refreshIcons() {
  if (typeof document === 'undefined') return;
  try {
    createIcons({ icons });
  } catch (_) {}
}

export function parseIdNumber(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  let s = String(val).trim();
  if (!s || s === '/' || s === '-') return null;
  s = s.replace(/[RpIDR\s%]/gi, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    const p = s.split(',');
    s = (p.length > 1 && p.slice(1).every((x) => x.length === 3)) ? p.join('') : s.replace(',', '.');
  } else if (s.includes('.')) {
    const p = s.split('.');
    if (p.length > 1 && p.slice(1).every((x) => x.length === 3)) s = p.join('');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

export function parseDateValue(val) {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val.getTime())) return val;
  if (typeof val === 'number' && val > 25000 && val < 80000) {
    const utcDays = Math.floor(val - 25569);
    const frac = val - Math.floor(val);
    return new Date((utcDays * 86400 + Math.round(frac * 86400)) * 1000);
  }
  const s = String(val).trim();
  if (!s || s === '/' || s === '-') return null;
  let m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  m = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function toIsoDate(d) {
  return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
}

export function formatDateDisplay(d) {
  return d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '-';
}

export function formatLongDateId(d) {
  if (!d) return '-';
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${d.getDate()} ${m[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTimeDisplay(d) {
  return d ? `${formatDateDisplay(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '-';
}

export function formatIDR(n) {
  return 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
}

export function formatCompactIDR(n) {
  const a = Math.abs(n || 0);
  if (a >= 1e9) return 'Rp ' + (n / 1e9).toFixed(1).replace('.', ',') + 'M';
  if (a >= 1e6) return 'Rp ' + (n / 1e6).toFixed(1).replace('.', ',') + 'jt';
  if (a >= 1e3) return 'Rp ' + Math.round(n / 1e3) + 'rb';
  return 'Rp ' + Math.round(n || 0);
}

export function formatNum(n) {
  return Math.round(n || 0).toLocaleString('id-ID');
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatWibUploadStamp(dateObj) {
  if (!dateObj || isNaN(dateObj.getTime())) return null;
  try {
    const datePart = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(dateObj);
    const timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(dateObj);
    return `${datePart} • ${timePart} WIB`;
  } catch (_) {
    const wib = new Date(dateObj.getTime() + 7 * 3600000);
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    let h = wib.getUTCHours();
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${months[wib.getUTCMonth()]} ${wib.getUTCDate()}, ${wib.getUTCFullYear()} • ${h}:${String(wib.getUTCMinutes()).padStart(2, '0')} ${ap} WIB`;
  }
}

export function resolveContentUploadDate(rawId, verifiedMetaRaw = '') {
  if (verifiedMetaRaw) {
    const verifiedDate = parseDateValue(verifiedMetaRaw);
    if (verifiedDate) {
      return { valid: true, source: 'metadata', label: formatWibUploadStamp(verifiedDate), timestampMs: verifiedDate.getTime() };
    }
  }
  const clean = String(rawId || '').trim();
  if (!clean || clean === '-' || clean === '/') {
    return { valid: false, source: 'none', label: 'Upload date unavailable', timestampMs: null };
  }
  if (!/^\d{15,20}$/.test(clean)) {
    return { valid: false, source: 'invalid', label: 'Invalid ID', timestampMs: null };
  }
  try {
    const unixSec = Number(BigInt(clean) >> 32n);
    const minValid = 1451606400; // 2016-01-01 UTC
    const maxValid = Math.floor(Date.now() / 1000) + 86400;
    if (!Number.isFinite(unixSec) || unixSec < minValid || unixSec > maxValid) {
      return { valid: false, source: 'unsupported', label: 'Upload date unavailable', timestampMs: null };
    }
    const dt = new Date(unixSec * 1000);
    const formatted = formatWibUploadStamp(dt);
    if (!formatted) return { valid: false, source: 'unsupported', label: 'Upload date unavailable', timestampMs: null };
    return { valid: true, source: 'bigint', label: formatted, timestampMs: dt.getTime() };
  } catch (_) {
    return { valid: false, source: 'invalid', label: 'Invalid ID', timestampMs: null };
  }
}

export function showToast(msg, type = 'info') {
  if (typeof document === 'undefined') return;
  const c = document.getElementById('toastContainer');
  if (!c) return;
  const border = type === 'success' ? 'border-emerald-400' : type === 'error' ? 'border-rose-400' : 'border-white/50';
  const el = document.createElement('div');
  el.className = `pointer-events-auto px-4 py-3 rounded-2xl bg-[#111214] text-white shadow-lg text-xs font-medium border-l-4 ${border} anim-in`;
  el.textContent = msg;
  c.appendChild(el);
  setTimeout(() => {
    el.classList.add('opacity-0');
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

export function animateCounter(elId, target, fmt) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(elId);
  if (!el) return;
  if (state.animFrames[elId]) cancelAnimationFrame(state.animFrames[elId]);
  const start = Number(el.dataset.val || 0);
  el.dataset.val = String(target);
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    el.textContent = fmt(target);
    return;
  }
  const t0 = performance.now();
  function tick(now) {
    const p = Math.min(1, (now - t0) / 460);
    el.textContent = fmt(start + (target - start) * (1 - Math.pow(1 - p, 3)));
    if (p < 1) state.animFrames[elId] = requestAnimationFrame(tick);
    else el.textContent = fmt(target);
  }
  state.animFrames[elId] = requestAnimationFrame(tick);
}

export function toggleModal(id, open) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle('hidden', !open);
  el.classList.toggle('flex', open);
}

