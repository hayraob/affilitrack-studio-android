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
  const idMonths = {
    jan: 0, januari: 0, january: 0,
    feb: 1, februari: 1, february: 1,
    mar: 2, maret: 2, march: 2,
    apr: 3, april: 3,
    mei: 4, may: 4,
    jun: 5, juni: 5, june: 5,
    jul: 6, juli: 6, july: 6,
    agu: 7, agust: 7, agustus: 7, aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    okt: 9, oktober: 9, oct: 9, october: 9,
    nov: 10, november: 10,
    des: 11, desember: 11, dec: 11, december: 11,
  };
  m = s.match(/^(\d{1,2})\s+([A-Za-zÀ-ÿ.]+)\s+(\d{4})(?:[\s,•T]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?/i);
  if (m) {
    const mon = idMonths[m[2].replace(/\./g, '').toLowerCase()];
    if (mon !== undefined) {
      let hr = +(m[4] || 0);
      if (m[7]) {
        const ap = m[7].toUpperCase();
        if (ap === 'PM' && hr < 12) hr += 12;
        if (ap === 'AM' && hr === 12) hr = 0;
      }
      return new Date(+m[3], mon, +m[1], hr, +(m[5] || 0), +(m[6] || 0));
    }
  }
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
  const barCls =
    type === 'success'
      ? 'bg-emerald-400'
      : type === 'error'
        ? 'bg-rose-400'
        : 'bg-[var(--accent-primary)]';
  const dotCls =
    type === 'success'
      ? 'bg-emerald-400'
      : type === 'error'
        ? 'bg-rose-400'
        : 'bg-[var(--accent-primary)]';
  const el = document.createElement('div');
  el.className = 'toast-item pointer-events-auto px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5';
  const dot = document.createElement('span');
  dot.className = `w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`;
  const txt = document.createElement('span');
  txt.textContent = msg;
  const timer = document.createElement('span');
  timer.className = `toast-timer ${barCls}`;
  el.appendChild(dot);
  el.appendChild(txt);
  el.appendChild(timer);
  c.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-shown'));
  setTimeout(() => {
    el.classList.remove('is-shown');
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

export function animateCounter(elId, target, fmt) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(elId);
  if (!el) return;
  if (state.animFrames[elId]) {
    cancelAnimationFrame(state.animFrames[elId]);
    delete state.animFrames[elId];
  }
  const safeTarget = Number.isFinite(target) ? target : 0;
  const start = Number(el.dataset.val || 0);
  el.dataset.val = String(safeTarget);
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || safeTarget === 0 || Math.abs(safeTarget - start) < 0.01) {
    el.textContent = fmt(safeTarget);
    return;
  }
  const t0 = performance.now();
  const duration = 480;
  function tick(now) {
    const p = Math.min(1, (now - t0) / duration);
    const eased = p === 1 ? 1 : 1 - Math.pow(2, -10 * p); // easeOutExpo
    el.textContent = fmt(start + (safeTarget - start) * eased);
    if (p < 1) {
      state.animFrames[elId] = requestAnimationFrame(tick);
    } else {
      el.textContent = fmt(safeTarget);
      delete state.animFrames[elId];
    }
  }
  state.animFrames[elId] = requestAnimationFrame(tick);
}

const modalCloseTimers = new Map();

export function toggleModal(id, open) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  if (!el) return;
  if (modalCloseTimers.has(id)) {
    clearTimeout(modalCloseTimers.get(id));
    modalCloseTimers.delete(id);
  }
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (open) {
    el.classList.remove('hidden');
    el.classList.add('flex');
    if (reduced) {
      el.classList.add('is-open');
    } else {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => el.classList.add('is-open'));
      });
    }
  } else {
    el.classList.remove('is-open');
    if (reduced) {
      el.classList.add('hidden');
      el.classList.remove('flex');
    } else {
      const t = setTimeout(() => {
        el.classList.add('hidden');
        el.classList.remove('flex');
        modalCloseTimers.delete(id);
      }, 240);
      modalCloseTimers.set(id, t);
    }
  }
}

export function syncSidebarIndicator(tab) {
  if (typeof document === 'undefined') return;
  const nav = document.getElementById('desktopSidebarNav');
  const pill = document.getElementById('sidebarActivePill');
  if (!nav || !pill) return;
  const activeBtn = nav.querySelector(`.desk-tab[data-tab="${tab}"]`);
  if (!activeBtn) {
    pill.style.opacity = '0';
    return;
  }
  const navRect = nav.getBoundingClientRect();
  const btnRect = activeBtn.getBoundingClientRect();
  if (btnRect.height === 0) return;
  pill.style.opacity = '1';
  pill.style.height = `${btnRect.height}px`;
  pill.style.transform = `translateY(${btnRect.top - navRect.top}px)`;
}

export function syncMobileDockIndicator(tab) {
  if (typeof document === 'undefined') return;
  const ind = document.getElementById('mobActiveIndicator');
  if (!ind) return;
  const order = ['overview', 'products', 'insights', 'orders', 'radar'];
  const idx = Math.max(0, order.indexOf(tab));
  ind.style.transform = `translateX(${idx * 100}%)`;
}

export function syncSegThumb(trackEl, activeSelector) {
  if (!trackEl) return;
  let thumb = trackEl.querySelector(':scope > .seg-thumb');
  const activeBtn = trackEl.querySelector(activeSelector);
  if (!activeBtn) {
    if (thumb) thumb.style.opacity = '0';
    return;
  }
  if (!thumb) {
    thumb = document.createElement('span');
    thumb.className = 'seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    trackEl.insertBefore(thumb, trackEl.firstChild);
  }
  const tRect = trackEl.getBoundingClientRect();
  const bRect = activeBtn.getBoundingClientRect();
  if (bRect.width === 0 || tRect.width === 0) {
    thumb.style.opacity = '0';
    return;
  }
  thumb.style.opacity = '1';
  thumb.style.width = `${bRect.width}px`;
  thumb.style.transform = `translateX(${bRect.left - tRect.left}px)`;
}

export function syncAllSlidingIndicators() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.seg-track').forEach((track) => {
    syncSegThumb(track, '.is-seg-active');
  });
}

let revealObserver = null;

export function initScrollReveals() {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const targets = document.querySelectorAll('.reveal-card:not(.is-revealed)');
  if (reduced) {
    targets.forEach((el) => el.classList.add('is-revealed'));
    return;
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 }
    );
  }
  targets.forEach((el) => revealObserver.observe(el));
}

export function triggerStaggerIn(containerEl) {
  if (!containerEl) return;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const items = containerEl.querySelectorAll('.stagger-item');
  items.forEach((el, idx) => {
    if (reduced) {
      el.style.opacity = '1';
      el.style.transform = 'none';
      return;
    }
    const delay = Math.min(280, idx * 40);
    el.style.animation = 'none';
    el.style.animationDelay = `${delay}ms`;
    void el.offsetWidth;
    el.style.animation = '';
  });
}


