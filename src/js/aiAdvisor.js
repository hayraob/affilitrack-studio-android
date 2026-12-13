import {
  AI_DEFAULT_MODEL,
  AI_PRESET_MODELS,
  STORAGE_AI_CONFIG_KEY,
  STORAGE_AI_MODELS_CACHE_KEY,
} from './config.js';
import { state, resetAiStateData } from './state.js';
import {
  escapeHtml,
  formatDateTimeDisplay,
  formatNum,
  parseDateValue,
  refreshIcons,
  showToast,
  toggleModal,
} from './utils.js';
import { isIndirectOrder, isLostStatus, isPotentialStatus } from './finance.js';

export const SYSTEM_PROMPT = [
  'Kamu adalah Konsultan Strategi Affiliate TikTok Shop & Analis Keuangan berpengalaman yang sangat tajam membaca pola data penjualan, konversi konten, dan arus kas komisi affiliate.',
  'ATURAN AKURASI KETAT (WAJIB DIPATUHI 100%):',
  '1. HANYA gunakan angka, nama produk, nama toko, dan ID konten yang benar-benar ada di dalam JSON data yang diberikan. DILARANG KERAS mengarang, menebak, atau menambahkan angka di luar JSON.',
  '2. WAJIB pisahkan secara tegas antara: (a) komisi sudah cair (paidCommission), (b) estimasi komisi pending (processingEstimate + unpaidEstimate), dan (c) estimasi komisi hangus/tidak memenuhi syarat/ditahan (ineligibleLostEstimate). Dilarang mencampuradukkan ketiga kategori tersebut.',
  '3. Selalu format nilai Rupiah dengan rapi menggunakan titik pemisah ribuan (contoh: Rp 1.027.084).',
  '4. Jika ada metrik bernilai 0 atau null (misalnya median/rata-rata hari pencairan belum tersedia karena tanggal pencairan kosong), sampaikan apa adanya secara jujur.',
  '5. Tulis dalam Bahasa Indonesia yang jernih, mengalir, konkret, dan tidak bertele-tele. Gunakan struktur Markdown ringan (heading ###, **bold**, dan bullet list -) tanpa tabel kompleks.',
].join('\n');

export function buildAiSystemPrompt(tone) {
  const toneInstruction =
    tone === 'profesional'
      ? 'GAYA BAHASA: Profesional, ringkas, objektif, dan terstruktur seperti laporan eksekutif (sapaan: "Anda"). Langsung ke poin inti dan rekomendasi strategis.'
      : 'GAYA BAHASA: Santai, ramah, mudah dipahami kreator affiliate, tapi tetap tajam berbasis angka (sapaan: "kamu"). Hindari jargon keuangan yang berbelit.';
  return `${SYSTEM_PROMPT}\n\n${toneInstruction}`;
}

export function sanitizeAiModelName(raw) {
  return String(raw || '').trim().replace(/^models\//i, '') || AI_DEFAULT_MODEL;
}

export function loadAiConfig() {
  const fallback = { apiKey: '', model: AI_DEFAULT_MODEL, tone: 'santai' };
  try {
    const raw = localStorage.getItem(STORAGE_AI_CONFIG_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: sanitizeAiModelName(parsed.model),
      tone: parsed.tone === 'profesional' ? 'profesional' : 'santai',
    };
  } catch (_) {
    return fallback;
  }
}

export function saveAiConfig(cfg) {
  const payload = {
    apiKey: String(cfg.apiKey || '').trim(),
    model: sanitizeAiModelName(cfg.model),
    tone: cfg.tone === 'profesional' ? 'profesional' : 'santai',
  };
  try {
    localStorage.setItem(STORAGE_AI_CONFIG_KEY, JSON.stringify(payload));
  } catch (_) {}
  return payload;
}

function getAiFormConfig() {
  const apiKey = (document.getElementById('aiApiKeyInput')?.value || '').trim();
  const selVal = document.getElementById('aiModelSelect')?.value || AI_DEFAULT_MODEL;
  const customVal = (document.getElementById('aiCustomModelInput')?.value || '').trim();
  const model = selVal === '__custom__' ? sanitizeAiModelName(customVal) : sanitizeAiModelName(selVal);
  const toneEl = document.querySelector('input[name="aiTone"]:checked');
  const tone = toneEl && toneEl.value === 'profesional' ? 'profesional' : 'santai';
  return { apiKey, model, tone, isCustomEmpty: selVal === '__custom__' && !customVal };
}

function setAiTestStatus(msg, variant) {
  const box = document.getElementById('aiTestStatus');
  if (!box) return;
  if (!msg) {
    box.classList.add('hidden');
    box.textContent = '';
    return;
  }
  box.classList.remove('hidden');
  const cls =
    variant === 'success'
      ? 'p-3 rounded-2xl text-xs font-medium leading-relaxed border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : variant === 'error'
        ? 'p-3 rounded-2xl text-xs font-medium leading-relaxed border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
        : 'p-3 rounded-2xl text-xs font-medium leading-relaxed subtle muted';
  box.className = cls;
  box.textContent = msg;
}

const DEFAULT_MODEL_OPTIONS = [
  { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' },
  { id: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro' },
];

const EXCLUDED_MODEL_PATTERNS = ['embedding', 'imagen', 'veo', 'aqa'];

function extractModelVersion(id) {
  const m = String(id || '').match(/gemini-(\d+(?:\.\d+)?)/i);
  return m ? parseFloat(m[1]) : 0;
}

function getModelSortPriority(id) {
  const lower = String(id || '').toLowerCase();
  const isSpecialized = /(tts|image|audio|vision|robotics|computer-use|live)/.test(lower);
  const isExperimental = /(exp|preview|thinking|-\d{3,4}$)/.test(lower);
  const isLite = lower.includes('lite');
  const isFlash = lower.includes('flash');
  const isPro = lower.includes('pro');

  if (isFlash && !isSpecialized && !isExperimental && !isLite) return 1;
  if (isFlash && !isSpecialized && !isExperimental) return 2;
  if (isFlash && !isSpecialized) return 3;
  if (isPro && !isSpecialized && !isExperimental) return 4;
  if (isPro && !isSpecialized) return 5;
  if (!isSpecialized) return 6;
  return 7;
}

export function filterAndSortGeminiModels(rawModels) {
  if (!Array.isArray(rawModels)) return [];
  const seen = new Set();
  const filtered = [];

  for (const m of rawModels) {
    if (!m || typeof m.name !== 'string') continue;
    const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
    if (!methods.includes('generateContent')) continue;

    const id = m.name.trim().replace(/^models\//i, '');
    const lower = id.toLowerCase();
    if (!id || !lower.includes('gemini')) continue;
    if (EXCLUDED_MODEL_PATTERNS.some((pat) => lower.includes(pat))) continue;
    if (seen.has(id)) continue;
    seen.add(id);

    const displayName = String(m.displayName || id).trim();
    filtered.push({ id, displayName });
  }

  return filtered.sort((a, b) => {
    const pa = getModelSortPriority(a.id);
    const pb = getModelSortPriority(b.id);
    if (pa !== pb) return pa - pb;
    const va = extractModelVersion(a.id);
    const vb = extractModelVersion(b.id);
    if (va !== vb) return vb - va;
    if (a.id.length !== b.id.length) return a.id.length - b.id.length;
    return a.id.localeCompare(b.id);
  });
}

export function loadCachedGeminiModels() {
  try {
    const raw = localStorage.getItem(STORAGE_AI_MODELS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && typeof m.id === 'string' && m.id.trim())
      .map((m) => ({
        id: m.id.trim().replace(/^models\//i, ''),
        displayName: String(m.displayName || m.id).trim(),
      }));
  } catch (_) {
    return [];
  }
}

export function saveCachedGeminiModels(models) {
  try {
    localStorage.setItem(STORAGE_AI_MODELS_CACHE_KEY, JSON.stringify(models || []));
  } catch (_) {}
}

export function populateAiModelSelect(models, preferredModel, { autoFallbackToFirst = false, fromCache = false } = {}) {
  const modelSel = document.getElementById('aiModelSelect');
  const customWrap = document.getElementById('aiCustomModelWrap');
  const customInp = document.getElementById('aiCustomModelInput');
  const hintEl = document.getElementById('aiModelsMetaHint');
  if (!modelSel) return preferredModel || AI_DEFAULT_MODEL;

  const list = Array.isArray(models) && models.length > 0 ? models : DEFAULT_MODEL_OPTIONS;
  const optionHtml = list
    .map((m) => {
      const id = sanitizeAiModelName(m.id);
      const disp = String(m.displayName || id).trim();
      const label = disp.toLowerCase() === id.toLowerCase() ? id : `${disp} (${id})`;
      return `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`;
    })
    .join('');

  modelSel.innerHTML = `${optionHtml}<option value="__custom__">Custom Model (Ketik Manual)</option>`;

  const availableIds = list.map((m) => sanitizeAiModelName(m.id));
  const cleanPreferred = sanitizeAiModelName(preferredModel);
  let selectedId = cleanPreferred;

  if (availableIds.includes(cleanPreferred)) {
    modelSel.value = cleanPreferred;
    if (customWrap) customWrap.classList.add('hidden');
    if (customInp) customInp.value = '';
  } else if (autoFallbackToFirst && availableIds.length > 0) {
    selectedId = availableIds[0];
    modelSel.value = selectedId;
    if (customWrap) customWrap.classList.add('hidden');
    if (customInp) customInp.value = '';
  } else if (!AI_PRESET_MODELS.includes(cleanPreferred)) {
    modelSel.value = '__custom__';
    if (customWrap) customWrap.classList.remove('hidden');
    if (customInp) customInp.value = cleanPreferred;
  } else {
    selectedId = availableIds[0] || AI_DEFAULT_MODEL;
    modelSel.value = selectedId;
    if (customWrap) customWrap.classList.add('hidden');
    if (customInp) customInp.value = '';
  }

  if (hintEl) {
    if (Array.isArray(models) && models.length > 0) {
      hintEl.classList.remove('hidden');
      hintEl.textContent = fromCache
        ? `${models.length} model aktif dimuat dari cache lokal. Klik "Muat Model" untuk menyegarkan.`
        : `${models.length} model Gemini tersedia untuk API key kamu (varian Flash & Pro diprioritaskan di atas).`;
    } else {
      hintEl.classList.add('hidden');
      hintEl.textContent = '';
    }
  }

  return selectedId;
}

/**
 * Direct client-side REST fetch of available Gemini models for the user's BYOK API key.
 */
export async function fetchAvailableGeminiModels(apiKey) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    const e = new Error('Masukkan Gemini API Key terlebih dahulu untuk memuat daftar model.');
    e.status = 400;
    e.needsSettings = true;
    throw e;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`;
  let resp;
  try {
    resp = await fetch(url, { method: 'GET' });
  } catch (netErr) {
    const errInfo = formatGeminiError(0, netErr?.message || '', 'models');
    const e = new Error(errInfo.text);
    e.status = 0;
    e.needsSettings = errInfo.needsSettings;
    throw e;
  }

  let json = null;
  try {
    json = await resp.json();
  } catch (_) {}

  if (!resp.ok) {
    const apiMsg = json?.error?.message || resp.statusText || '';
    const errInfo = formatGeminiError(resp.status, apiMsg, 'models');
    const e = new Error(errInfo.text);
    e.status = resp.status;
    e.needsSettings = errInfo.needsSettings;
    throw e;
  }

  const models = filterAndSortGeminiModels(json?.models || []);
  if (!models.length) {
    const e = new Error('Tidak ditemukan model Gemini yang mendukung generateContent pada API key ini.');
    e.status = 404;
    e.needsSettings = true;
    throw e;
  }

  saveCachedGeminiModels(models);
  return models;
}

export async function handleRefreshAiModels() {
  const apiKey = (document.getElementById('aiApiKeyInput')?.value || '').trim();
  if (!apiKey) {
    setAiTestStatus('Masukkan Gemini API Key terlebih dahulu sebelum memuat daftar model.', 'error');
    return;
  }

  const btn = document.getElementById('btnRefreshAiModels');
  const lbl = document.getElementById('btnRefreshAiModelsLabel');
  const icon = document.getElementById('btnRefreshAiModelsIcon');
  const prevModel = getAiFormConfig().model;

  if (btn) btn.disabled = true;
  if (lbl) lbl.textContent = 'Memuat...';
  if (icon) icon.classList.add('spin-ring');
  setAiTestStatus('Mengambil daftar model Gemini yang aktif untuk API key kamu...', 'info');

  try {
    const models = await fetchAvailableGeminiModels(apiKey);
    const chosen = populateAiModelSelect(models, prevModel, { autoFallbackToFirst: true, fromCache: false });
    const switchedNote = chosen !== prevModel ? ` Otomatis dipilih: ${chosen}.` : '';
    setAiTestStatus(`Berhasil memuat ${models.length} model Gemini.${switchedNote}`, 'success');
    showToast(`${models.length} model Gemini berhasil dimuat.`, 'success');
  } catch (err) {
    setAiTestStatus(err.message || 'Gagal memuat daftar model Gemini.', 'error');
    showToast(err.message || 'Gagal memuat model.', 'error');
  } finally {
    if (btn) btn.disabled = false;
    if (lbl) lbl.textContent = 'Muat Model';
    if (icon) icon.classList.remove('spin-ring');
  }
}

export function openAiSettingsModal() {
  const cfg = loadAiConfig();
  const keyInp = document.getElementById('aiApiKeyInput');
  const visBtn = document.getElementById('btnToggleAiKeyVis');

  if (keyInp) {
    keyInp.value = cfg.apiKey;
    keyInp.type = 'password';
  }
  if (visBtn) {
    visBtn.innerHTML = '<i data-lucide="eye" class="w-4 h-4"></i>';
  }

  const cachedModels = loadCachedGeminiModels();
  populateAiModelSelect(cachedModels, cfg.model, { autoFallbackToFirst: false, fromCache: cachedModels.length > 0 });

  document.querySelectorAll('input[name="aiTone"]').forEach((r) => {
    r.checked = r.value === cfg.tone;
  });

  setAiTestStatus('', '');
  toggleModal('aiSettingsModal', true);
  refreshIcons();
}

export function updateAiConnectionUi() {
  const cfg = loadAiConfig();
  const hasKey = Boolean(cfg.apiKey);

  const hDot = document.getElementById('aiHeaderDot');
  const mDot = document.getElementById('aiMobDot');
  if (hDot) hDot.className = `w-2 h-2 rounded-full ${hasKey ? 'bg-emerald-500' : 'bg-amber-400'}`;
  if (mDot) mDot.className = `w-1.5 h-1.5 rounded-full ${hasKey ? 'bg-emerald-500' : 'bg-amber-400'}`;

  const badge = document.getElementById('aiConnectionBadge');
  const dot = document.getElementById('aiConnectionDot');
  const label = document.getElementById('aiConnectionLabel');
  if (badge && dot && label) {
    if (hasKey) {
      badge.className =
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:opacity-85 transition';
      dot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-500';
      label.textContent = `AI Siap • ${cfg.model}`;
    } else {
      badge.className =
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:opacity-85 transition';
      dot.className = 'w-1.5 h-1.5 rounded-full bg-amber-500';
      label.textContent = 'Belum Set API Key';
    }
  }
}

export function handleSaveAiConfig() {
  const form = getAiFormConfig();
  if (form.isCustomEmpty) {
    setAiTestStatus('Masukkan nama custom model terlebih dahulu (contoh: gemini-2.5-flash).', 'error');
    return;
  }
  saveAiConfig(form);
  updateAiConnectionUi();
  toggleModal('aiSettingsModal', false);
  showToast(
    form.apiKey ? `Pengaturan AI disimpan (${form.model}).` : 'Preferensi AI disimpan (API key belum diisi).',
    'success'
  );
}

export function handleClearAiKey() {
  try {
    localStorage.removeItem(STORAGE_AI_CONFIG_KEY);
    localStorage.removeItem(STORAGE_AI_MODELS_CACHE_KEY);
  } catch (_) {}
  const keyInp = document.getElementById('aiApiKeyInput');
  if (keyInp) {
    keyInp.value = '';
    keyInp.type = 'password';
  }
  const visBtn = document.getElementById('btnToggleAiKeyVis');
  if (visBtn) visBtn.innerHTML = '<i data-lucide="eye" class="w-4 h-4"></i>';
  populateAiModelSelect([], AI_DEFAULT_MODEL, { autoFallbackToFirst: true });
  document.querySelectorAll('input[name="aiTone"]').forEach((r) => {
    r.checked = r.value === 'santai';
  });
  setAiTestStatus('API Key berhasil dihapus dari perangkat ini.', 'info');
  updateAiConnectionUi();
  refreshIcons();
  showToast('API Key Gemini telah dihapus dari penyimpanan lokal.', 'info');
}

export function getAiFilterSignature() {
  const f = state.filters;
  return [state.fileName, f.dateFrom, f.dateTo, f.status, f.shop, f.contentType, state.filteredRecords.length].join('|');
}

export function updateAiFilterStaleState() {
  const badge = document.getElementById('aiFilterStaleBadge');
  if (!badge) return;
  const stale = Boolean(state.aiAuditMarkdown) && state.aiAuditFilterSig !== getAiFilterSignature();
  badge.classList.toggle('hidden', !stale);
  badge.classList.toggle('flex', stale);
}

export function resetAiSessionState() {
  resetAiStateData();
  renderAiAdvisorUi();
  renderAiChatUi();
}

/**
 * Layer 1: Local Context Builder.
 * Aggregates filtered records into compact, pre-calculated JSON so raw spreadsheet rows are never sent to Gemini.
 */
export function buildAiContextPayload(records) {
  const list = Array.isArray(records) ? records : state.filteredRecords;
  const allOrders = new Set();
  const validOrders = new Set();
  const ineligOrders = new Set();

  let paidCommission = 0;
  let processingEstimate = 0;
  let unpaidEstimate = 0;
  let ineligibleLostEstimate = 0;
  let frozenEstimate = 0;
  let unknownEstimate = 0;
  let validGmv = 0;
  let totalUnits = 0;
  let refundUnits = 0;
  let totalBonus = 0;
  let totalTaxes = 0;

  const settleDaysArr = [];
  const prodMap = new Map();
  const leakMap = new Map();
  const contentMap = new Map();
  const shopMap = new Map();

  const hourStats = Array.from({ length: 24 }, (_, h) => ({ hour: h, units: 0, orders: new Set() }));
  const dayNames = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  const dayStats = dayNames.map((day) => ({ day, units: 0, orders: new Set() }));

  let totalIndirectRows = 0;
  let validIndirectRows = 0;
  let failedIndirectRows = 0;
  let validIndirectComm = 0;

  const datesIso = [];

  for (const r of list) {
    const sk = String(r.statusKey || 'UNKNOWN').toUpperCase();
    const isPaid = sk === 'PAID';
    const isProcessing = sk === 'PROCESSING';
    const isUnpaid = sk === 'UNPAID';
    const isValid = isPotentialStatus(sk);
    const isLost = isLostStatus(sk);

    const oid = r.orderId || '';
    const units = Number(r.units) || 0;
    const refunds = Number(r.refunds) || 0;
    const gmv = Number(r.gmv) || 0;
    const finalEarned = Number(r.finalEarned) || 0;
    const estComm = Number(r.estComm) || 0;
    const actBonus = Number(r.actBonus) || 0;
    const estBonus = Number(r.estBonus) || 0;
    const taxes = Number(r.taxes) || 0;

    if (oid) allOrders.add(oid);
    totalUnits += units;
    refundUnits += refunds;
    totalTaxes += taxes;
    totalBonus += isPaid ? actBonus : isValid ? estBonus : 0;

    const rowValidComm = isPaid ? finalEarned : isValid ? estComm : 0;

    if (isPaid) {
      paidCommission += finalEarned;
      if (r.orderDate && r.settleDate) {
        const od = r.orderDate instanceof Date ? r.orderDate : parseDateValue(r.orderDate);
        const sd = r.settleDate instanceof Date ? r.settleDate : parseDateValue(r.settleDate);
        if (od && sd && !isNaN(od.getTime()) && !isNaN(sd.getTime())) {
          const diffDays = (sd.getTime() - od.getTime()) / 86400000;
          if (diffDays >= 0 && diffDays <= 365) settleDaysArr.push(diffDays);
        }
      }
    } else if (isProcessing) {
      processingEstimate += estComm;
    } else if (isUnpaid) {
      unpaidEstimate += estComm;
    } else {
      ineligibleLostEstimate += estComm;
      if (sk === 'FROZEN') frozenEstimate += estComm;
      if (sk === 'UNKNOWN') unknownEstimate += estComm;
    }

    if (isValid) {
      if (oid) validOrders.add(oid);
      validGmv += gmv;
    } else if (isLost) {
      if (oid) ineligOrders.add(oid);
    }

    if (r.orderDateIso) datesIso.push(r.orderDateIso);

    const pKey = r.productId || r.productName || 'Produk Tanpa Nama';
    const pName = String(r.productName || 'Produk Tanpa Nama').trim();
    const shopName = String(r.shopName || 'Toko Tidak Diketahui').trim();
    if (!prodMap.has(pKey)) {
      prodMap.set(pKey, {
        name: pName.length > 70 ? `${pName.slice(0, 70)}…` : pName,
        shop: shopName,
        validUnits: 0,
        validComm: 0,
        allOrders: new Set(),
        lostOrders: new Set(),
      });
    }
    const prod = prodMap.get(pKey);
    if (oid) prod.allOrders.add(oid);
    if (isValid) {
      prod.validUnits += units;
      prod.validComm += rowValidComm;
    } else {
      if (oid) prod.lostOrders.add(oid);
      if (!leakMap.has(pKey)) {
        leakMap.set(pKey, {
          name: pName.length > 70 ? `${pName.slice(0, 70)}…` : pName,
          shop: shopName,
          lostEstimate: 0,
          failedCount: 0,
          lostGmv: 0,
        });
      }
      const lk = leakMap.get(pKey);
      lk.lostEstimate += estComm;
      lk.failedCount += 1;
      lk.lostGmv += gmv;
    }

    const cid = String(r.contentId || '').trim();
    if (cid && cid !== '-') {
      if (!contentMap.has(cid)) {
        contentMap.set(cid, {
          contentId: cid,
          contentType: String(r.contentType || 'Tidak Tercatat').trim(),
          uploadDate: r.uploadDateInfo?.label || null,
          units: 0,
          validComm: 0,
        });
      }
      const c = contentMap.get(cid);
      if ((!c.uploadDate || c.uploadDate === 'Upload date unavailable') && r.uploadDateInfo?.valid) {
        c.uploadDate = r.uploadDateInfo.label;
      }
      c.units += units;
      if (isValid) c.validComm += rowValidComm;
    }

    if (!shopMap.has(shopName)) {
      shopMap.set(shopName, { shopName, transactionCount: 0, validComm: 0, failedRowCount: 0 });
    }
    const sh = shopMap.get(shopName);
    sh.transactionCount += 1;
    if (isValid) sh.validComm += rowValidComm;
    else sh.failedRowCount += 1;

    const od = r.orderDate instanceof Date ? r.orderDate : parseDateValue(r.orderDate);
    if (od && !isNaN(od.getTime())) {
      const h = od.getHours();
      hourStats[h].units += units;
      if (oid) hourStats[h].orders.add(oid);
      const dIdx = (od.getDay() + 6) % 7;
      dayStats[dIdx].units += units;
      if (oid) dayStats[dIdx].orders.add(oid);
    }

    if (isIndirectOrder(r)) {
      totalIndirectRows += 1;
      if (isValid) {
        validIndirectRows += 1;
        validIndirectComm += rowValidComm;
      } else {
        failedIndirectRows += 1;
      }
    }
  }

  const totalValidPotential = paidCommission + processingEstimate + unpaidEstimate;
  const paidRatePct = totalValidPotential > 0 ? Number(((paidCommission / totalValidPotential) * 100).toFixed(1)) : 0;
  const pendingRatePct =
    totalValidPotential > 0 ? Number((((processingEstimate + unpaidEstimate) / totalValidPotential) * 100).toFixed(1)) : 0;
  const ineligibleOrderRatePct = allOrders.size > 0 ? Number(((ineligOrders.size / allOrders.size) * 100).toFixed(1)) : 0;
  const netUnits = Math.max(0, totalUnits - refundUnits);
  const aov = validOrders.size > 0 ? Math.round(validGmv / validOrders.size) : 0;

  let avgSettlementDays = null;
  let medianSettlementDays = null;
  if (settleDaysArr.length > 0) {
    const sorted = [...settleDaysArr].sort((a, b) => a - b);
    const avg = sorted.reduce((s, v) => s + v, 0) / sorted.length;
    const mid = Math.floor(sorted.length / 2);
    const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    avgSettlementDays = Number(avg.toFixed(1));
    medianSettlementDays = Number(med.toFixed(1));
  }

  const topProductsByValidComm = Array.from(prodMap.values())
    .sort((a, b) => b.validComm - a.validComm)
    .slice(0, 8)
    .map((p) => ({
      name: p.name,
      validUnits: p.validUnits,
      validComm: Math.round(p.validComm),
      avgCommPerUnit: p.validUnits > 0 ? Math.round(p.validComm / p.validUnits) : 0,
      ineligibleRatePct: p.allOrders.size > 0 ? Number(((p.lostOrders.size / p.allOrders.size) * 100).toFixed(1)) : 0,
      shop: p.shop,
    }));

  const topIneligibleLeakage = Array.from(leakMap.values())
    .filter((x) => x.lostEstimate > 0 || x.failedCount > 0)
    .sort((a, b) => b.lostEstimate - a.lostEstimate || b.failedCount - a.failedCount)
    .slice(0, 5)
    .map((x) => ({
      name: x.name,
      shop: x.shop,
      lostEstimate: Math.round(x.lostEstimate),
      failedCount: x.failedCount,
      lostGmv: Math.round(x.lostGmv),
    }));

  const topContentIds = Array.from(contentMap.values())
    .sort((a, b) => b.validComm - a.validComm)
    .slice(0, 5)
    .map((c) => ({
      contentId: c.contentId,
      contentType: c.contentType,
      uploadDate: c.uploadDate || 'Tidak tersedia',
      units: c.units,
      validComm: Math.round(c.validComm),
      contributionPct: totalValidPotential > 0 ? Number(((c.validComm / totalValidPotential) * 100).toFixed(1)) : 0,
    }));

  const topShops = Array.from(shopMap.values())
    .sort((a, b) => b.validComm - a.validComm)
    .slice(0, 5)
    .map((s) => ({
      shopName: s.shopName,
      transactionCount: s.transactionCount,
      validComm: Math.round(s.validComm),
      failedRowCount: s.failedRowCount,
    }));

  const topHours = hourStats
    .filter((h) => h.units > 0 || h.orders.size > 0)
    .sort((a, b) => b.units - a.units || b.orders.size - a.orders.size)
    .slice(0, 3)
    .map((h) => ({
      hour: `${String(h.hour).padStart(2, '0')}:00-${String(h.hour).padStart(2, '0')}:59`,
      units: h.units,
      orders: h.orders.size,
    }));

  const topDays = dayStats
    .filter((d) => d.units > 0 || d.orders.size > 0)
    .sort((a, b) => b.units - a.units || b.orders.size - a.orders.size)
    .slice(0, 2)
    .map((d) => ({
      day: d.day,
      units: d.units,
      orders: d.orders.size,
    }));

  datesIso.sort();
  const dateFrom = state.filters.dateFrom || datesIso[0] || '-';
  const dateTo = state.filters.dateTo || datesIso[datesIso.length - 1] || '-';

  return {
    meta: {
      fileName: state.fileName || '-',
      dateRange: `${dateFrom} s/d ${dateTo}`,
      rowCount: list.length,
      uniqueOrderCount: allOrders.size,
      activeFilters: {
        status: state.filters.status,
        shop: state.filters.shop,
        contentType: state.filters.contentType,
      },
    },
    financials: {
      paidCommission: Math.round(paidCommission),
      processingEstimate: Math.round(processingEstimate),
      unpaidEstimate: Math.round(unpaidEstimate),
      totalValidPotential: Math.round(totalValidPotential),
      paidRatePct,
      pendingRatePct,
      ineligibleLostEstimate: Math.round(ineligibleLostEstimate),
      frozenEstimate: Math.round(frozenEstimate),
      unknownEstimate: Math.round(unknownEstimate),
      ineligibleOrderCount: ineligOrders.size,
      ineligibleOrderRatePct,
      validGmv: Math.round(validGmv),
      netUnits,
      refundUnits,
      aov,
      totalBonus: Math.round(totalBonus),
      totalTaxes: Math.round(totalTaxes),
    },
    cashflow: {
      paidWithBothDatesCount: settleDaysArr.length,
      avgSettlementDays,
      medianSettlementDays,
    },
    topProductsByValidComm,
    topIneligibleLeakage,
    topContentIds,
    topShops,
    timePatterns: {
      topHours,
      topDays,
    },
    indirectStats: {
      totalIndirectRows,
      validIndirectRows,
      failedIndirectRows,
      validIndirectComm: Math.round(validIndirectComm),
    },
  };
}

function formatInlineSafeMarkdown(escapedLine) {
  return escapedLine
    .replace(/`([^`]+)`/g, '<code class="num px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[11px]">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-[var(--text-ink)]">$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em>$2</em>');
}

/**
 * XSS-proof Markdown renderer: escapes all HTML first before applying safe heading/bold/list tags.
 */
export function renderSafeAiMarkdown(text) {
  const safe = escapeHtml(String(text || '')).replace(/\r\n?/g, '\n').trim();
  if (!safe) return '';
  const lines = safe.split('\n');
  const out = [];
  let listType = null;

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      closeList();
      const level = headingMatch[1].length <= 2 ? 'h3' : 'h4';
      out.push(`<${level}>${formatInlineSafeMarkdown(headingMatch[2])}</${level}>`);
      continue;
    }

    const ulMatch = line.match(/^(?:[-*•])\s+(.+)$/);
    if (ulMatch) {
      if (listType !== 'ul') {
        closeList();
        out.push('<ul>');
        listType = 'ul';
      }
      out.push(`<li>${formatInlineSafeMarkdown(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        closeList();
        out.push('<ol>');
        listType = 'ol';
      }
      out.push(`<li>${formatInlineSafeMarkdown(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    out.push(`<p>${formatInlineSafeMarkdown(line)}</p>`);
  }

  closeList();
  return out.join('');
}

export function formatGeminiError(status, apiMsg, model) {
  const msgLower = String(apiMsg || '').toLowerCase();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      text: 'Kamu sedang offline. Periksa koneksi internet (Business Insights lokal tetap berjalan normal).',
      needsSettings: false,
    };
  }
  if (status === 401 || status === 403 || msgLower.includes('api key') || msgLower.includes('api_key')) {
    return {
      text: `API Key Gemini tidak valid atau ditolak (HTTP ${status || 400}). Periksa kembali key di Pengaturan AI.`,
      needsSettings: true,
    };
  }
  if (status === 404 || msgLower.includes('not found')) {
    return {
      text: `Model "${model}" tidak ditemukan (HTTP 404). Pilih model lain seperti gemini-2.5-flash di Pengaturan AI.`,
      needsSettings: true,
    };
  }
  if (status === 429 || msgLower.includes('quota') || msgLower.includes('rate limit')) {
    return {
      text: 'Batas kuota permintaan Gemini API tercapai (HTTP 429). Tunggu beberapa saat lalu coba lagi.',
      needsSettings: false,
    };
  }
  if (status >= 500) {
    return {
      text: `Server Gemini sedang sibuk atau mengalami gangguan sementara (HTTP ${status}). Coba ulangi beberapa detik lagi.`,
      needsSettings: false,
    };
  }
  if (status === 0) {
    return {
      text: 'Gagal terhubung ke server Gemini API. Pastikan koneksi internet aktif dan tidak diblokir firewall/VPN.',
      needsSettings: false,
    };
  }
  return {
    text: apiMsg
      ? `Permintaan ke Gemini gagal: ${apiMsg}`
      : `Terjadi kesalahan saat menghubungi Gemini API (HTTP ${status}).`,
    needsSettings: status === 400,
  };
}

/**
 * Direct client-side BYOK REST call to Gemini API (Capacitor Android APK compatible, zero backend proxy).
 */
export async function callGeminiApi({ apiKey, model, systemPrompt, contents, maxOutputTokens = 2048, temperature = 0.4 }) {
  const cleanModel = sanitizeAiModelName(model);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    contents,
    generationConfig: { temperature, maxOutputTokens },
  };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }

  let resp;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (netErr) {
    const errInfo = formatGeminiError(0, netErr?.message || '', cleanModel);
    const e = new Error(errInfo.text);
    e.status = 0;
    e.needsSettings = errInfo.needsSettings;
    throw e;
  }

  let json = null;
  try {
    json = await resp.json();
  } catch (_) {}

  if (!resp.ok) {
    const apiMsg = json?.error?.message || resp.statusText || '';
    const errInfo = formatGeminiError(resp.status, apiMsg, cleanModel);
    const e = new Error(errInfo.text);
    e.status = resp.status;
    e.needsSettings = errInfo.needsSettings;
    throw e;
  }

  const parts = json?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts) ? parts.map((p) => p.text || '').join('').trim() : '';
  if (!text) {
    const e = new Error('Gemini tidak mengembalikan teks jawaban. Coba ulangi beberapa saat lagi.');
    e.status = 200;
    e.needsSettings = false;
    throw e;
  }
  return text;
}

export async function testAiConnection() {
  const form = getAiFormConfig();
  if (!form.apiKey) {
    setAiTestStatus('Masukkan Gemini API Key terlebih dahulu sebelum tes koneksi.', 'error');
    return;
  }
  if (form.isCustomEmpty) {
    setAiTestStatus('Masukkan nama custom model terlebih dahulu.', 'error');
    return;
  }
  const btn = document.getElementById('btnTestAiConn');
  const lbl = document.getElementById('btnTestAiConnLabel');
  if (btn) btn.disabled = true;
  if (lbl) lbl.textContent = 'Menguji...';
  setAiTestStatus(`Menghubungi model ${form.model}...`, 'info');

  const pingModel = (modelId) =>
    callGeminiApi({
      apiKey: form.apiKey,
      model: modelId,
      contents: [{ role: 'user', parts: [{ text: 'Balas hanya satu kata: OK' }] }],
      maxOutputTokens: 16,
      temperature: 0,
    });

  try {
    await pingModel(form.model);
    setAiTestStatus(`Koneksi berhasil! Model "${form.model}" siap digunakan.`, 'success');
    showToast('Koneksi Gemini API berhasil!', 'success');
  } catch (err) {
    if (err.status === 404) {
      setAiTestStatus(
        `Model "${form.model}" tidak tersedia (HTTP 404). Memuat daftar model aktif untuk API key kamu...`,
        'info'
      );
      try {
        const models = await fetchAvailableGeminiModels(form.apiKey);
        // Pick top recommended flash variant (or first available)
        const preferredFlash = models.find((m) => m.id.toLowerCase().includes('flash')) || models[0];
        const fallbackModel = populateAiModelSelect(models, preferredFlash.id, {
          autoFallbackToFirst: true,
          fromCache: false,
        });
        setAiTestStatus(`Mencoba ulang koneksi dengan model "${fallbackModel}"...`, 'info');
        await pingModel(fallbackModel);
        setAiTestStatus(
          `Model "${form.model}" tidak tersedia, otomatis beralih ke "${fallbackModel}" dan koneksi berhasil! Klik Simpan untuk menyimpan pilihan.`,
          'success'
        );
        showToast(`Terhubung otomatis dengan model ${fallbackModel}!`, 'success');
        return;
      } catch (retryErr) {
        setAiTestStatus(retryErr.message || 'Gagal memuat model alternatif dari Gemini API.', 'error');
        showToast(retryErr.message || 'Tes koneksi gagal.', 'error');
        return;
      }
    }
    setAiTestStatus(err.message || 'Gagal menguji koneksi Gemini API.', 'error');
    showToast(err.message || 'Tes koneksi gagal.', 'error');
  } finally {
    if (btn) btn.disabled = false;
    if (lbl) lbl.textContent = 'Tes Koneksi';
  }
}

export function renderAiAdvisorUi() {
  const loadEl = document.getElementById('aiAuditLoading');
  const errEl = document.getElementById('aiAuditError');
  const errTxt = document.getElementById('aiAuditErrorText');
  const errBtn = document.getElementById('btnAiErrorOpenSettings');
  const emptyEl = document.getElementById('aiAuditEmpty');
  const resWrap = document.getElementById('aiAuditResultWrap');
  const resEl = document.getElementById('aiAuditResult');
  const metaTxt = document.getElementById('aiAuditMetaText');
  const tsEl = document.getElementById('aiAuditTimestamp');
  const runBtn = document.getElementById('btnRunAiAudit');
  const runLbl = document.getElementById('btnRunAiAuditLabel');

  if (!loadEl) return;

  loadEl.classList.toggle('hidden', !state.aiLoading);
  if (runBtn) runBtn.disabled = state.aiLoading;
  if (runLbl) {
    runLbl.textContent = state.aiLoading
      ? 'Menganalisa...'
      : state.aiAuditMarkdown
        ? 'Analisa Ulang'
        : 'Analisa Data dengan AI';
  }

  if (state.aiError) {
    errEl.classList.remove('hidden');
    errEl.classList.add('flex');
    errTxt.textContent = state.aiError;
    if (errBtn) errBtn.classList.toggle('hidden', !state.aiErrorNeedsSettings);
  } else {
    errEl.classList.add('hidden');
    errEl.classList.remove('flex');
  }

  const hasResult = Boolean(state.aiAuditMarkdown);
  emptyEl.classList.toggle('hidden', state.aiLoading || hasResult);
  resWrap.classList.toggle('hidden', !hasResult);

  if (hasResult) {
    resEl.innerHTML = renderSafeAiMarkdown(state.aiAuditMarkdown);
    if (state.aiAuditMeta) {
      const toneLbl = state.aiAuditMeta.tone === 'profesional' ? 'Profesional' : 'Santai';
      metaTxt.textContent = `Audit AI • ${state.aiAuditMeta.model} • Gaya ${toneLbl}`;
      tsEl.textContent = state.aiAuditMeta.timestamp;
    }
  } else {
    resEl.innerHTML = '';
  }

  updateAiFilterStaleState();
  refreshIcons();
}

export async function runAiFullAudit() {
  if (state.aiLoading) return;
  if (!state.hasData || !state.filteredRecords.length) {
    showToast('Tidak ada data terfilter untuk dianalisa AI.', 'error');
    return;
  }
  const cfg = loadAiConfig();
  if (!cfg.apiKey) {
    showToast('Set API Key Gemini terlebih dahulu di Pengaturan AI.', 'info');
    openAiSettingsModal();
    return;
  }

  const payload = buildAiContextPayload(state.filteredRecords);
  const auditPrompt = [
    'Lakukan AUDIT LENGKAP terhadap data ringkasan affiliate berikut (format JSON matang):',
    '```json',
    JSON.stringify(payload),
    '```',
    '',
    'WAJIB susun jawaban dalam tepat 4 bagian ringkas menggunakan heading ###:',
    '### 1. Ringkasan Kondisi & Arus Kas',
    '(Bahaskan komisi sudah cair vs estimasi pending secara terpisah, rasio pencairan, serta estimasi waktu cair dari median/rata-rata hari settlement.)',
    '### 2. Temuan Penting & Kebocoran Komisi',
    '(Bongkar penyebab utama komisi hangus/ineligible/ditahan beserta produk/toko terbesarnya, deteksi risiko ketergantungan 1 konten jika contributionPct > 40%, dan soroti pesanan tidak langsung bila ada.)',
    '### 3. Efisiensi Produk & Pola Pembeli',
    '(Bandingkan produk margin/komisi per unit tinggi vs volume besar margin tipis, serta manfaatkan jam puncak & hari puncak checkout.)',
    '### 4. 3 Langkah Konkret Minggu Ini',
    '(Berikan tepat 3 poin aksi praktis yang spesifik menyebut nama produk, nama toko, atau ID konten dari data.)',
  ].join('\n');

  state.aiLoading = true;
  state.aiError = '';
  state.aiErrorNeedsSettings = false;
  const loadSub = document.getElementById('aiLoadingSubtext');
  if (loadSub) loadSub.textContent = `Memproses ${formatNum(payload.meta.rowCount)} baris teragregasi via ${cfg.model}...`;
  renderAiAdvisorUi();

  try {
    const reply = await callGeminiApi({
      apiKey: cfg.apiKey,
      model: cfg.model,
      systemPrompt: buildAiSystemPrompt(cfg.tone),
      contents: [{ role: 'user', parts: [{ text: auditPrompt }] }],
      maxOutputTokens: 2048,
      temperature: 0.4,
    });
    state.aiAuditMarkdown = reply;
    state.aiAuditFilterSig = getAiFilterSignature();
    state.aiAuditMeta = {
      model: cfg.model,
      tone: cfg.tone,
      timestamp: formatDateTimeDisplay(new Date()),
    };
    showToast('Audit AI selesai!', 'success');
  } catch (err) {
    state.aiError = err.message || 'Gagal menjalankan audit AI.';
    state.aiErrorNeedsSettings = Boolean(err.needsSettings);
    showToast(state.aiError, 'error');
  } finally {
    state.aiLoading = false;
    renderAiAdvisorUi();
  }
}

export function renderAiChatUi() {
  const box = document.getElementById('aiChatMessages');
  const sendBtn = document.getElementById('btnSendAiChat');
  const inp = document.getElementById('aiChatInput');
  if (!box) return;

  if (sendBtn) sendBtn.disabled = state.aiChatLoading;
  if (inp) inp.disabled = state.aiChatLoading;

  if (!state.aiChatHistory.length && !state.aiChatLoading) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }

  box.classList.remove('hidden');
  const bubbles = state.aiChatHistory.map((msg) => {
    if (msg.role === 'user') {
      return `
        <div class="flex justify-end">
          <div class="max-w-[85%] sm:max-w-[78%] px-3.5 py-2.5 rounded-2xl rounded-br-md btn-primary text-xs sm:text-sm leading-relaxed">
            <p class="whitespace-pre-wrap break-words">${escapeHtml(msg.text)}</p>
            <p class="text-[10px] opacity-65 mt-1 text-right num">${escapeHtml(msg.time || '')}</p>
          </div>
        </div>
      `;
    }
    return `
      <div class="flex justify-start">
        <div class="max-w-[92%] sm:max-w-[85%] px-4 py-3 rounded-2xl rounded-bl-md card text-xs sm:text-sm">
          <div class="flex items-center gap-1.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <i data-lucide="sparkles" class="w-3 h-3"></i>
            <span>AI Advisor</span>
            <span class="muted font-normal num ml-auto">${escapeHtml(msg.time || '')}</span>
          </div>
          <div class="ai-markdown-body">${renderSafeAiMarkdown(msg.text)}</div>
        </div>
      </div>
    `;
  });

  if (state.aiChatLoading) {
    bubbles.push(`
      <div class="flex justify-start">
        <div class="px-4 py-3 rounded-2xl rounded-bl-md card text-xs flex items-center gap-2.5">
          <span class="w-4 h-4 rounded-full border-2 border-emerald-500/30 border-t-emerald-500 spin-ring shrink-0"></span>
          <span class="muted font-medium">AI sedang menyiapkan jawaban berbasis data aktif...</span>
        </div>
      </div>
    `);
  }

  box.innerHTML = bubbles.join('');
  box.scrollTop = box.scrollHeight;
  refreshIcons();
}

export async function sendAiChatMessage(promptText) {
  const question = String(promptText || '').trim();
  if (!question || state.aiChatLoading) return;
  if (!state.hasData || !state.filteredRecords.length) {
    showToast('Tidak ada data terfilter untuk ditanyakan ke AI.', 'error');
    return;
  }
  const cfg = loadAiConfig();
  if (!cfg.apiKey) {
    showToast('Set API Key Gemini terlebih dahulu di Pengaturan AI.', 'info');
    openAiSettingsModal();
    return;
  }

  const nowStamp = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const nowTime = nowStamp();

  const recentHistory = state.aiChatHistory.slice(-12);
  const payload = buildAiContextPayload(state.filteredRecords);

  state.aiChatHistory.push({ role: 'user', text: question, time: nowTime });
  state.aiChatLoading = true;
  renderAiChatUi();

  const contents = [
    {
      role: 'user',
      parts: [
        {
          text: `Berikut adalah data agregasi laporan affiliate terbaru (filter aktif saat ini). Gunakan HANYA data JSON ini sebagai sumber fakta untuk seluruh percakapan:\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\``,
        },
      ],
    },
    {
      role: 'model',
      parts: [
        {
          text: 'Siap, saya sudah memahami ringkasan data affiliate terfilter tersebut dan akan menjawab secara akurat berdasarkan angka di dalam JSON.',
        },
      ],
    },
    ...recentHistory.map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    })),
    {
      role: 'user',
      parts: [{ text: question }],
    },
  ];

  try {
    const reply = await callGeminiApi({
      apiKey: cfg.apiKey,
      model: cfg.model,
      systemPrompt: buildAiSystemPrompt(cfg.tone),
      contents,
      maxOutputTokens: 1536,
      temperature: 0.4,
    });
    state.aiChatHistory.push({ role: 'model', text: reply, time: nowStamp() });
  } catch (err) {
    const errMsg = err.message || 'Gagal mendapatkan jawaban dari Gemini API.';
    state.aiChatHistory.push({
      role: 'model',
      text: `**Kendala Koneksi AI:** ${errMsg}`,
      time: nowTime,
    });
    showToast(errMsg, 'error');
  } finally {
    state.aiChatLoading = false;
    renderAiChatUi();
  }
}

export function bindAiEvents() {
  ['btnOpenAiSettings', 'btnOpenAiSettingsMob', 'aiConnectionBadge', 'btnAiAdvisorSettings', 'btnAiErrorOpenSettings'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', openAiSettingsModal);
  });

  document.getElementById('btnCloseAiSettings')?.addEventListener('click', () => toggleModal('aiSettingsModal', false));
  document.getElementById('aiSettingsModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'aiSettingsModal') toggleModal('aiSettingsModal', false);
  });

  document.getElementById('btnToggleAiKeyVis')?.addEventListener('click', () => {
    const inp = document.getElementById('aiApiKeyInput');
    const visBtn = document.getElementById('btnToggleAiKeyVis');
    if (!inp) return;
    const showing = inp.type === 'text';
    inp.type = showing ? 'password' : 'text';
    if (visBtn) {
      visBtn.innerHTML = `<i data-lucide="${showing ? 'eye' : 'eye-off'}" class="w-4 h-4"></i>`;
      refreshIcons();
    }
  });

  document.getElementById('aiModelSelect')?.addEventListener('change', (e) => {
    const wrap = document.getElementById('aiCustomModelWrap');
    if (wrap) wrap.classList.toggle('hidden', e.target.value !== '__custom__');
  });

  document.getElementById('btnRefreshAiModels')?.addEventListener('click', handleRefreshAiModels);
  document.getElementById('btnTestAiConn')?.addEventListener('click', testAiConnection);
  document.getElementById('btnSaveAiConfig')?.addEventListener('click', handleSaveAiConfig);
  document.getElementById('btnClearAiKey')?.addEventListener('click', handleClearAiKey);

  document.getElementById('btnRunAiAudit')?.addEventListener('click', runAiFullAudit);
  document.getElementById('btnRerunAiFromBadge')?.addEventListener('click', runAiFullAudit);
  document.getElementById('btnResetAiChat')?.addEventListener('click', () => {
    state.aiChatHistory = [];
    renderAiChatUi();
    showToast('Riwayat chat AI telah direset.', 'info');
  });

  document.getElementById('aiQuickChips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.ai-quick-chip');
    if (!btn || state.aiChatLoading) return;
    const prompt = btn.dataset.prompt || btn.textContent.trim();
    if (prompt) sendAiChatMessage(prompt);
  });

  document.getElementById('aiChatForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = document.getElementById('aiChatInput');
    const q = inp ? inp.value.trim() : '';
    if (!q || state.aiChatLoading) return;
    inp.value = '';
    sendAiChatMessage(q);
  });
}
