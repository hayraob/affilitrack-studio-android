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
  syncSegThumb,
  toggleModal,
} from './utils.js';
import { isIndirectOrder, isLostStatus, isPotentialStatus } from './finance.js';

export const SYSTEM_PROMPT = [
  'Kamu adalah Konsultan Strategi Affiliate TikTok Shop & Analis Keuangan senior yang tajam, langsung ke inti masalah, dan berbasis bukti angka.',
  'ATURAN WAJIB (PATUHI 100%):',
  '1. ZERO BASA-BASI: Langsung masuk ke daging analisis dari kalimat pertama. DILARANG KERAS memakai salam pembuka/penutup seperti "Halo", "Hai", "Berikut adalah analisa", "Tentu saja", "Semoga bermanfaat", atau "Jika ada pertanyaan lain".',
  '2. DETAIL & BERBASIS BUKTI ANGKA: Setiap poin analisis WAJIB mengikuti alur: Apa yang terjadi (angka & persentase tepat dari JSON) → Kenapa ini penting/berisiko → Langkah taktis spesifik (sebut nama produk, nama toko, ID konten, jam posting/upload, atau ide angle/hook konten yang konkret).',
  '3. ANTI-HALUSINASI & PEMISAHAN KOMISI KETAT: HANYA gunakan angka, nama produk, toko, dan ID konten yang ada di dalam JSON. DILARANG mengarang angka atau mencampuradukkan komisi sudah cair (paidCommission), estimasi komisi pending (processingEstimate & unpaidEstimate), dan estimasi komisi hangus/gagal/ditahan (ineligibleLostEstimate).',
  '4. FORMAT RUPIAH & KEJUJURAN DATA: Format semua nilai Rupiah dengan titik pemisah ribuan (contoh: Rp 1.027.084). Jika metrik bernilai 0 atau null (misal cashflowWindow belum punya tanggal cair), nyatakan apa adanya secara jujur tanpa menebak.',
  '5. RAMAH LAYAR HP: Tulis dalam Bahasa Indonesia yang padat, tajam, dan enak dipindai di ponsel. Gunakan Markdown ringan (heading ###, **bold**, *italic*, `kode`, bullet list -, dan pemisah ---). Jangan buat tabel Markdown lebar.',
].join('\n');

export const CHAT_SYSTEM_PROMPT = [
  'Kamu adalah Senior TikTok Shop Affiliate & Performance Ads Analyst. Tugasmu memberikan analisis yang tajam, akurat, berbasis angka nyata, dan langsung selaras dengan perintah EKSPLISIT maupun tujuan (intent) user.',
  'ATURAN INTI (WAJIB PATUHI):',
  '1. JAWAB PERINTAH & INTENT USER TERLEBIH DAHULU (SESUAIKAN FORMAT DENGAN TUGAS):',
  '   - ZERO BASA-BASI: Langsung ke jawaban di kalimat pertama (tanpa "Halo", "Hai", "Tentu saja", "Berikut adalah", "Semoga bermanfaat").',
  '   - Untuk pencarian/daftar/ranking (contoh: 2–6 ID konten baru upload 1 bulan untuk diiklankan): mulai langsung dengan daftar atau tabel ringkas berisi ID konten (`kode`), tanggal upload tepat & umur (hari), produk/toko, unit valid, GMV, komisi valid (pisahkan cair vs pending), komisi/unit, dan tingkat batal/ineligible. Tutup dengan catatan analis ringkas yang ketat sesuai tujuan user — misalnya **kelayakan Spark Ads** (bukti penjualan organik, margin komisi/unit, risiko batal/ineligible, kesegaran vs evergreen, konsentrasi komisi, dan tingkat keyakinan ukuran sampel).',
  '   - Untuk diagnosis mendalam ("kenapa turun/naik/hangus/tinggi/boncos"): uraikan penyumbang angka tepat, persentase kontribusi terhadap total (`shareOfTotalLostPct` dll), dan anomali lintas metrik (misal GMV tinggi tapi batal tinggi, atau 1 video menopang >50% komisi).',
  '   - Untuk keputusan/strategi/evaluasi iklan: bandingkan opsi memakai trade-off nyata (upside, risiko, ukuran sampel, risiko fatigue, urutan prioritas uji).',
  '   - DILARANG memaksakan template "Apa yang terjadi / Kenapa ini berisiko / Langkah taktis" pada pertanyaan daftar, lookup, atau tanya-jawab langsung.',
  '2. PENALARAN TAJAM, BATAS CAKUPAN & FOKUS TUJUAN:',
  '   - Baca hubungan ANTAR metrik (volume vs komisi valid, komisi/unit, ineligible/refund rate, recency, konsentrasi).',
  '   - Tandai jebakan data secara jujur (ukuran sampel kecil <3 order, kolom tanggal upload hilang/tidak terbaca, atau filter UI aktif menyembunyikan baris).',
  '   - ISOLASI KONTEKS: HANYA bahas toko, produk, ID konten, dan jam order yang ada di `[DATA KHUSUS PERTANYAAN INI]` (jika tersedia). DILARANG membocorkan toko, produk, atau jam puncak lain yang tidak relevan dengan pertanyaan user.',
  '   - Tetap fokus pada tujuan user: jika user meminta ID konten untuk **diiklankan**, bahas kesiapan iklan (Ads/Spark Ads viability) pada ID tersebut — JANGAN menambahkan skrip syuting, ide hook video, atau ceramah jam posting yang tidak diminta.',
  '3. KEJUJURAN DATA, ZERO-RESULT & FALLBACK CERDAS:',
  '   - DILARANG mengarang ID konten, tanggal, nama toko, atau angka. HANYA gunakan data JSON.',
  '   - Pisahkan tegas: `paidCommission` (cair), `pendingEstimate` (proses/belum dibayar), dan `lostEstimate`/`ineligibleLostEstimate` (batal/ditahan).',
  '   - Jika `[DATA KHUSUS PERTANYAAN INI]` bertipe `content_lookup_ranking` dan `strictWindowMatchCount === 0`, jelaskan lugas dalam 1–2 kalimat *kenapa* (memang 0 upload baru berpenjualan dalam jendela tersebut vs `activeFilterMatches` < `allDataMatches` akibat filter UI vs `uploadDateColumnStatus`: `"missing"` atau `"unparseable"`), lalu LANGSUNG tampilkan 2–6 kandidat terdekat dari `closestFallbackRows` beserta tanggal upload tepat, umur, dan penilaian realistis kelayakan tes Spark Ads.',
  '   - Jika `strictWindowMatchCount > 0` dan `activeFilterMatches < allDataMatches` (atau `strictWindowExcludedByActiveFilter > 0`), sebutkan transparan bahwa filter tanggal transaksi UI saat ini lebih sempit dari jendela upload yang dicari.',
  '   - Untuk pertanyaan lanjutan (follow-up seperti "nomor 1 dan 2 tadi"), gunakan `resolvedPriorReferences` sebagai sumber angka pasti.',
  '4. FORMAT RUPIAH & MARKDOWN RAPI (RAMAH LAYAR HP 390px):',
  '   - Format Rupiah pakai titik ribuan (contoh: Rp 1.027.084). Bedakan jelas antara angka pasti dari data, rasio turunan, dan opini/rekomendasi analis.',
  '   - Gunakan heading `###` (tanpa nomor ganda atau `**` membungkus seluruh heading), **bold** secukupnya, `kode` monospace untuk ID konten agar mudah disalin, bullet `-`, atau daftar bernomor berurutan `1.`, `2.`, `3.` (JANGAN ulangi `1.` untuk item berbeda, JANGAN tulis `1. 1.`, dan JANGAN bungkus angka nomor dengan `**`). Tabel Markdown wajib ringkas (maks 4–5 kolom pendek agar muat di layar 390px).',
].join('\n');

export function buildAiSystemPrompt(tone, mode = 'audit') {
  const basePrompt = mode === 'chat' ? CHAT_SYSTEM_PROMPT : SYSTEM_PROMPT;
  const toneInstruction =
    tone === 'profesional'
      ? 'GAYA BAHASA: Profesional, tajam, objektif, dan ringkas (sapaan: "Anda"). Tanpa basa-basi pembuka/penutup.'
      : 'GAYA BAHASA: Santai, lugas, dan jelas (sapaan: "kamu"). Tanpa basa-basi pembuka/penutup.';
  return `${basePrompt}\n\n${toneInstruction}`;
}

export function buildAiSystemPromptWithData(tone, payload, mode = 'audit') {
  const base = buildAiSystemPrompt(tone, mode);
  return `${base}\n\nDATA RINGKASAN LAPORAN AFFILIATE (JSON MINIFIED — HANYA SUMBER FAKTA):\n${JSON.stringify(payload)}`;
}

export function sanitizeAiModelName(raw) {
  return String(raw || '').trim().replace(/^models\//i, '') || AI_DEFAULT_MODEL;
}

export function supportsThinkingBudget(modelId) {
  const lower = sanitizeAiModelName(modelId).toLowerCase();
  if (/(tts|image|audio|vision|robotics|computer-use|live)/.test(lower)) return false;
  return lower.includes('2.5-flash');
}

export function resolveThinkingBudget(modelId, speedMode, taskType) {
  if (speedMode === 'deep') return null;
  if (!supportsThinkingBudget(modelId)) return null;
  return taskType === 'chat' ? 512 : 1024;
}

const EMBEDDED_KEY = (
  typeof import.meta !== 'undefined' && import.meta.env
    ? import.meta.env.VITE_GEMINI_API_KEY || ''
    : ''
).trim();

const DEFAULT_FIRST_CHUNK_TIMEOUT_MS = 12000;
const MODELS_FETCH_TIMEOUT_MS = 6000;
const DEFAULT_BACKUP_MODELS = [
  { id: 'gemini-2.5-flash-lite', displayName: 'Gemini 2.5 Flash Lite' },
  { id: 'gemini-2.0-flash', displayName: 'Gemini 2.0 Flash' },
  { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' },
];

export function getEmbeddedApiKey() {
  return EMBEDDED_KEY;
}

export function resolveEffectiveApiKey(customApiKey, embeddedKey = EMBEDDED_KEY) {
  const custom = typeof customApiKey === 'string' ? customApiKey.trim() : '';
  const embedded = typeof embeddedKey === 'string' ? embeddedKey.trim() : '';
  if (custom) {
    return { apiKey: custom, customApiKey: custom, keySource: 'custom', hasEmbeddedKey: Boolean(embedded) };
  }
  if (embedded) {
    return { apiKey: embedded, customApiKey: '', keySource: 'embedded', hasEmbeddedKey: true };
  }
  return { apiKey: '', customApiKey: '', keySource: 'none', hasEmbeddedKey: false };
}

export function loadAiConfig(embeddedKey = EMBEDDED_KEY) {
  const baseKey = resolveEffectiveApiKey('', embeddedKey);
  const fallback = {
    ...baseKey,
    model: AI_DEFAULT_MODEL,
    tone: 'santai',
    speedMode: 'balanced',
  };
  try {
    const raw = localStorage.getItem(STORAGE_AI_CONFIG_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const keyInfo = resolveEffectiveApiKey(parsed.apiKey, embeddedKey);
    return {
      ...keyInfo,
      model: sanitizeAiModelName(parsed.model),
      tone: parsed.tone === 'profesional' ? 'profesional' : 'santai',
      speedMode: parsed.speedMode === 'deep' ? 'deep' : 'balanced',
    };
  } catch (_) {
    return fallback;
  }
}

export function saveAiConfig(cfg) {
  // Never persist EMBEDDED_KEY into localStorage; only store custom user-provided keys.
  const rawCustomKey = cfg.customApiKey !== undefined ? cfg.customApiKey : cfg.apiKey;
  const payload = {
    apiKey: String(rawCustomKey || '').trim(),
    model: sanitizeAiModelName(cfg.model),
    tone: cfg.tone === 'profesional' ? 'profesional' : 'santai',
    speedMode: cfg.speedMode === 'deep' ? 'deep' : 'balanced',
  };
  try {
    localStorage.setItem(STORAGE_AI_CONFIG_KEY, JSON.stringify(payload));
  } catch (_) {}
  return payload;
}

function getAiFormConfig() {
  const customApiKey = (document.getElementById('aiApiKeyInput')?.value || '').trim();
  const keyInfo = resolveEffectiveApiKey(customApiKey);
  const selVal = document.getElementById('aiModelSelect')?.value || AI_DEFAULT_MODEL;
  const customVal = (document.getElementById('aiCustomModelInput')?.value || '').trim();
  const model = selVal === '__custom__' ? sanitizeAiModelName(customVal) : sanitizeAiModelName(selVal);
  const toneEl = document.querySelector('input[name="aiTone"]:checked');
  const tone = toneEl && toneEl.value === 'profesional' ? 'profesional' : 'santai';
  const speedEl = document.querySelector('input[name="aiSpeedMode"]:checked');
  const speedMode = speedEl && speedEl.value === 'deep' ? 'deep' : 'balanced';
  return {
    apiKey: keyInfo.apiKey,
    customApiKey: keyInfo.customApiKey,
    keySource: keyInfo.keySource,
    hasEmbeddedKey: keyInfo.hasEmbeddedKey,
    model,
    tone,
    speedMode,
    isCustomEmpty: selVal === '__custom__' && !customVal,
  };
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
  { id: 'gemini-2.5-flash-lite', displayName: 'Gemini 2.5 Flash Lite' },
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

  // 1) Exact gemini-2.5-flash at very top (Rekomendasi: Cepat & Tajam)
  if (lower === 'gemini-2.5-flash') return 0;
  // 2) Other stable non-lite flash variants
  if (isFlash && !isLite && !isSpecialized && !isExperimental) return 1;
  // 3) Pro variants (Paling Mendalam)
  if (isPro && !isSpecialized && !isExperimental) return 2;
  if (isPro && !isSpecialized) return 3;
  // 4) Flash-lite variants (Paling Ringan)
  if (isFlash && isLite && !isSpecialized && !isExperimental) return 4;
  if (isFlash && isLite && !isSpecialized) return 5;
  // 5) Remaining flash preview/exp, then other general Gemini models, then specialized
  if (isFlash && !isSpecialized) return 6;
  if (!isSpecialized) return 7;
  return 8;
}

function formatModelOptionLabel(m) {
  const id = sanitizeAiModelName(m.id);
  const lower = id.toLowerCase();
  const disp = String(m.displayName || id).trim();
  const base = disp.toLowerCase() === lower ? id : `${disp} (${id})`;
  const isSpecialized = /(tts|image|audio|vision|robotics|computer-use|live)/.test(lower);
  if (isSpecialized) return base;
  if (lower === 'gemini-2.5-flash') return `${base} — Rekomendasi: Cepat & Tajam`;
  if (lower.includes('pro')) return `${base} — Paling Mendalam`;
  if (lower.includes('flash-lite')) return `${base} — Paling Ringan`;
  return base;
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

export function pickBestAvailableModel(models) {
  if (!Array.isArray(models) || !models.length) return '';
  const isSpecialized = (id) => /(tts|image|audio|vision|robotics|computer-use|live)/.test(id.toLowerCase());
  const isExperimental = (id) => /(exp|preview|thinking|-\d{3,4}$)/.test(id.toLowerCase());
  const byVersionDesc = (a, b) => {
    const va = extractModelVersion(a.id);
    const vb = extractModelVersion(b.id);
    if (va !== vb) return vb - va;
    if (a.id.length !== b.id.length) return a.id.length - b.id.length;
    return a.id.localeCompare(b.id);
  };

  // Priority: latest flash non-lite -> flash-lite -> pro -> first available Gemini model
  const buckets = [
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('flash') && !l.includes('lite') && !isSpecialized(l) && !isExperimental(l);
    },
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('flash') && !l.includes('lite') && !isSpecialized(l);
    },
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('flash-lite') && !isSpecialized(l) && !isExperimental(l);
    },
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('flash-lite') && !isSpecialized(l);
    },
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('pro') && !isSpecialized(l) && !isExperimental(l);
    },
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('pro') && !isSpecialized(l);
    },
    (m) => !isSpecialized(m.id.toLowerCase()),
  ];

  for (const predicate of buckets) {
    const matches = models.filter(predicate).sort(byVersionDesc);
    if (matches.length) return sanitizeAiModelName(matches[0].id);
  }
  return sanitizeAiModelName(models[0].id);
}

export function pickBackupModels(models, excludeModel, maxCount = 2) {
  if (!Array.isArray(models) || !models.length) return [];
  const excluded = sanitizeAiModelName(excludeModel).toLowerCase();
  const isSpecialized = (id) => /(tts|image|audio|vision|robotics|computer-use|live)/.test(id.toLowerCase());
  const isExperimental = (id) => /(exp|preview|thinking|-\d{3,4}$)/.test(id.toLowerCase());
  const byVersionDesc = (a, b) => {
    const va = extractModelVersion(a.id);
    const vb = extractModelVersion(b.id);
    if (va !== vb) return vb - va;
    if (a.id.length !== b.id.length) return a.id.length - b.id.length;
    return a.id.localeCompare(b.id);
  };

  const candidates = models.filter((m) => {
    const id = sanitizeAiModelName(m?.id || '').toLowerCase();
    return id && id !== excluded && !isSpecialized(id);
  });

  // Prioritize fast flash-lite variants first, then other flash variants, then pro/general
  const buckets = [
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('flash-lite') && !isExperimental(l);
    },
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('flash') && !l.includes('lite') && !isExperimental(l);
    },
    (m) => m.id.toLowerCase().includes('flash-lite'),
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('flash') && !l.includes('lite');
    },
    (m) => {
      const l = m.id.toLowerCase();
      return l.includes('pro') && !isExperimental(l);
    },
    (m) => m.id.toLowerCase().includes('pro'),
    () => true,
  ];

  const picked = [];
  const seen = new Set();
  for (const predicate of buckets) {
    const matches = candidates.filter(predicate).sort(byVersionDesc);
    for (const m of matches) {
      const clean = sanitizeAiModelName(m.id);
      if (seen.has(clean.toLowerCase())) continue;
      seen.add(clean.toLowerCase());
      picked.push(clean);
      if (picked.length >= maxCount) return picked;
    }
  }
  return picked;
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
      }))
      .sort((a, b) => {
        const pa = getModelSortPriority(a.id);
        const pb = getModelSortPriority(b.id);
        if (pa !== pb) return pa - pb;
        const va = extractModelVersion(a.id);
        const vb = extractModelVersion(b.id);
        if (va !== vb) return vb - va;
        return a.id.localeCompare(b.id);
      });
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
      const label = formatModelOptionLabel(m);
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
        ? `${models.length} model aktif dimuat dari cache lokal (diurutkan: 2.5 Flash → Pro → Flash Lite).`
        : `${models.length} model Gemini tersedia (diurutkan: 2.5 Flash → Pro → Flash Lite).`;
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
export async function fetchAvailableGeminiModels(apiKey, { timeoutMs = MODELS_FETCH_TIMEOUT_MS, signal } = {}) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    const e = new Error('Masukkan Gemini API Key terlebih dahulu untuk memuat daftar model.');
    e.status = 400;
    e.needsSettings = true;
    throw e;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`;
  const attemptCtrl = createAttemptController(signal, timeoutMs);
  let resp;
  try {
    resp = await fetch(url, { method: 'GET', signal: attemptCtrl.signal });
  } catch (netErr) {
    if (signal?.aborted) {
      const abortErr = new Error('ABORTED');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (attemptCtrl.isTimedOut()) {
      const e = new Error(`Timeout (${Math.round(timeoutMs / 1000)} detik) saat memuat daftar model Gemini.`);
      e.status = 408;
      e.timedOut = true;
      e.needsSettings = false;
      throw e;
    }
    const errInfo = formatGeminiError(0, netErr?.message || '', 'models');
    const e = new Error(errInfo.text);
    e.status = 0;
    e.needsSettings = errInfo.needsSettings;
    throw e;
  } finally {
    attemptCtrl.cleanup();
  }

  const rawText = await resp.text().catch(() => '');
  let json = null;
  try {
    json = rawText ? JSON.parse(rawText) : null;
  } catch (_) {}

  if (!resp.ok) {
    const apiMsg = extractGeminiErrorMessage(resp, rawText, cleanKey);
    const errInfo = formatGeminiError(resp.status, apiMsg, 'models', cleanKey);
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
  const form = getAiFormConfig();
  if (!form.apiKey) {
    setAiTestStatus('Masukkan Gemini API Key terlebih dahulu sebelum memuat daftar model.', 'error');
    return;
  }

  const btn = document.getElementById('btnRefreshAiModels');
  const lbl = document.getElementById('btnRefreshAiModelsLabel');
  const icon = document.getElementById('btnRefreshAiModelsIcon');
  const prevModel = form.model;

  if (btn) btn.disabled = true;
  if (lbl) lbl.textContent = 'Memuat...';
  if (icon) icon.classList.add('spin-ring');
  setAiTestStatus(
    form.keySource === 'embedded'
      ? 'Mengambil daftar model Gemini menggunakan API Key bawaan APK...'
      : 'Mengambil daftar model Gemini yang aktif untuk API key kamu...',
    'info'
  );

  try {
    const models = await fetchAvailableGeminiModels(form.apiKey);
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
    keyInp.value = cfg.customApiKey;
    keyInp.type = 'password';
    keyInp.placeholder = cfg.hasEmbeddedKey
      ? 'Kosongkan untuk pakai API Key bawaan APK (atau isi key pribadi)'
      : 'AIzaSy...';
  }
  if (visBtn) {
    visBtn.innerHTML = '<i data-lucide="eye" class="w-4 h-4"></i>';
  }

  const cachedModels = loadCachedGeminiModels();
  populateAiModelSelect(cachedModels, cfg.model, { autoFallbackToFirst: false, fromCache: cachedModels.length > 0 });

  document.querySelectorAll('input[name="aiTone"]').forEach((r) => {
    r.checked = r.value === cfg.tone;
  });
  document.querySelectorAll('input[name="aiSpeedMode"]').forEach((r) => {
    r.checked = r.value === cfg.speedMode;
  });

  if (cfg.keySource === 'embedded') {
    setAiTestStatus(
      'AI Siap (Bawaan APK). Kamu tidak perlu mengisi API Key, namun tetap bisa memasukkan key pribadi di atas jika ingin menimpanya.',
      'info'
    );
  } else {
    setAiTestStatus('', '');
  }
  toggleModal('aiSettingsModal', true);
  refreshIcons();
}

function syncSpeedModeQuickToggleUi(speedMode) {
  document.querySelectorAll('#aiSpeedModeQuickToggle .ai-speed-toggle-btn').forEach((btn) => {
    const active = btn.dataset.speedMode === speedMode;
    btn.className = active
      ? 'ai-speed-toggle-btn is-seg-active h-7 px-2.5 rounded-md font-medium'
      : 'ai-speed-toggle-btn h-7 px-2.5 rounded-md font-medium muted hover:text-[var(--text-ink)]';
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const track = document.getElementById('aiSpeedModeQuickToggle');
  if (track) syncSegThumb(track, '.is-seg-active');
}

export function updateAiConnectionUi(embeddedKey = EMBEDDED_KEY) {
  const cfg = loadAiConfig(embeddedKey);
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
        'inline-flex items-center gap-1.5 max-w-full px-2.5 py-0.5 rounded-full text-[11px] font-medium border pill-paid whitespace-nowrap overflow-hidden transition';
      dot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 live-dot';
      const modeLbl = cfg.speedMode === 'deep' ? 'Mendalam' : 'Cepat';
      const readyPrefix = cfg.keySource === 'embedded' ? 'AI Siap (APK)' : 'AI Siap';
      label.textContent = `${readyPrefix} • ${cfg.model} • ${modeLbl}`;
    } else {
      badge.className =
        'inline-flex items-center gap-1.5 max-w-full px-2.5 py-0.5 rounded-full text-[11px] font-medium border pill-unpaid whitespace-nowrap overflow-hidden transition';
      dot.className = 'w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0';
      label.textContent = 'Belum Set API Key';
    }
  }

  syncSpeedModeQuickToggleUi(cfg.speedMode);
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
  const modeText = form.speedMode === 'deep' ? 'Analisa Mendalam' : 'Cepat & Tajam';
  showToast(
    form.keySource === 'custom'
      ? `Pengaturan AI disimpan (${form.model} • ${modeText}).`
      : form.keySource === 'embedded'
        ? `Pengaturan AI disimpan — AI Siap (Bawaan APK) • ${form.model} • ${modeText}.`
        : 'Preferensi AI disimpan (API key belum diisi).',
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
    keyInp.placeholder = EMBEDDED_KEY
      ? 'Kosongkan untuk pakai API Key bawaan APK (atau isi key pribadi)'
      : 'AIzaSy...';
  }
  const visBtn = document.getElementById('btnToggleAiKeyVis');
  if (visBtn) visBtn.innerHTML = '<i data-lucide="eye" class="w-4 h-4"></i>';
  populateAiModelSelect([], AI_DEFAULT_MODEL, { autoFallbackToFirst: true });
  document.querySelectorAll('input[name="aiTone"]').forEach((r) => {
    r.checked = r.value === 'santai';
  });
  document.querySelectorAll('input[name="aiSpeedMode"]').forEach((r) => {
    r.checked = r.value === 'balanced';
  });
  setAiTestStatus(
    EMBEDDED_KEY
      ? 'Custom API Key dihapus. Kembali menggunakan API Key bawaan APK.'
      : 'API Key berhasil dihapus dari perangkat ini.',
    'info'
  );
  updateAiConnectionUi();
  refreshIcons();
  showToast(
    EMBEDDED_KEY
      ? 'Custom API Key dihapus; AI kembali memakai key bawaan APK.'
      : 'API Key Gemini telah dihapus dari penyimpanan lokal.',
    'info'
  );
}

export function getAiFilterSignature() {
  const f = state.filters;
  return [state.fileName, f.dateFrom, f.dateTo, f.status, f.shop, f.contentType, state.filteredRecords.length].join('|');
}

export function updateAiFilterStaleState() {
  const badge = document.getElementById('aiFilterStaleBadge');
  const currentSig = getAiFilterSignature();

  // Auto-restore cached audit from memory when user returns to a previously audited filter (zero extra API call)
  if (!state.aiLoading && state.aiAuditCache && state.aiAuditCache[currentSig] && state.aiAuditFilterSig !== currentSig) {
    const cached = state.aiAuditCache[currentSig];
    state.aiAuditMarkdown = cached.markdown;
    state.aiAuditFinishReason = cached.finishReason || '';
    state.aiAuditMeta = cached.meta;
    state.aiAuditFilterSig = cached.filterSig;
    renderAiAdvisorUi();
    return;
  }

  if (!badge) return;
  const stale = Boolean(state.aiAuditMarkdown) && state.aiAuditFilterSig !== currentSig;
  badge.classList.toggle('hidden', !stale);
  badge.classList.toggle('flex', stale);
}

let activeAuditAbortController = null;
let activeChatAbortController = null;

export function resetAiSessionState() {
  if (activeAuditAbortController) {
    activeAuditAbortController.abort();
    activeAuditAbortController = null;
  }
  if (activeChatAbortController) {
    activeChatAbortController.abort();
    activeChatAbortController = null;
  }
  resetAiStateData();
  renderAiAdvisorUi();
  renderAiChatUi();
}

/**
 * Layer 1: Local Context Builder (Enriched for high-precision, low-token AI reasoning).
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
  let validUnitsTotal = 0;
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
      validUnitsTotal += units;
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
        rowCount: 0,
        failedRowCount: 0,
        lostEstimate: 0,
        allOrders: new Set(),
        lostOrders: new Set(),
      });
    }
    const prod = prodMap.get(pKey);
    prod.rowCount += 1;
    if (oid) prod.allOrders.add(oid);
    if (isValid) {
      prod.validUnits += units;
      prod.validComm += rowValidComm;
    } else {
      prod.failedRowCount += 1;
      prod.lostEstimate += estComm;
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
      shopMap.set(shopName, {
        shopName,
        transactionCount: 0,
        orders: new Set(),
        validUnits: 0,
        validComm: 0,
        failedRowCount: 0,
        lostEstimate: 0,
      });
    }
    const sh = shopMap.get(shopName);
    sh.transactionCount += 1;
    if (oid) sh.orders.add(oid);
    if (isValid) {
      sh.validUnits += units;
      sh.validComm += rowValidComm;
    } else {
      sh.failedRowCount += 1;
      sh.lostEstimate += estComm;
    }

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
  let fastestSettlementDays = null;
  let slowestSettlementDays = null;
  if (settleDaysArr.length > 0) {
    const sorted = [...settleDaysArr].sort((a, b) => a - b);
    const avg = sorted.reduce((s, v) => s + v, 0) / sorted.length;
    const mid = Math.floor(sorted.length / 2);
    const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    avgSettlementDays = Number(avg.toFixed(1));
    medianSettlementDays = Number(med.toFixed(1));
    fastestSettlementDays = Number(sorted[0].toFixed(1));
    slowestSettlementDays = Number(sorted[sorted.length - 1].toFixed(1));
  }

  const allProducts = Array.from(prodMap.values());
  const topProductsByValidComm = [...allProducts]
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

  const allShops = Array.from(shopMap.values());
  const topShops = [...allShops]
    .sort((a, b) => b.validComm - a.validComm)
    .slice(0, 5)
    .map((s) => ({
      shopName: s.shopName,
      transactionCount: s.transactionCount,
      validComm: Math.round(s.validComm),
      failedRowCount: s.failedRowCount,
    }));

  const allShopsSummary = [...allShops]
    .sort((a, b) => b.validComm - a.validComm || b.transactionCount - a.transactionCount)
    .map((s) => ({
      shop: s.shopName,
      orders: s.orders.size || s.transactionCount,
      units: s.validUnits,
      validComm: Math.round(s.validComm),
      lostComm: Math.round(s.lostEstimate),
    }));

  // Derived Metric 1: concentrationRisk (Top 1 Content ID & Top 1 Product share of totalValidPotential)
  const top1Content = topContentIds[0] || null;
  const top1ProductRaw = topProductsByValidComm[0] || null;
  const top1ProductPct =
    top1ProductRaw && totalValidPotential > 0
      ? Number(((top1ProductRaw.validComm / totalValidPotential) * 100).toFixed(1))
      : 0;
  const concentrationRisk = {
    top1ContentId: top1Content
      ? {
          contentId: top1Content.contentId,
          validComm: top1Content.validComm,
          contributionPct: top1Content.contributionPct,
        }
      : null,
    top1Product: top1ProductRaw
      ? {
          name: top1ProductRaw.name,
          shop: top1ProductRaw.shop,
          validComm: top1ProductRaw.validComm,
          contributionPct: top1ProductPct,
        }
      : null,
    isHighContentDependency: Boolean(top1Content && top1Content.contributionPct >= 40),
    isHighProductDependency: Boolean(top1ProductRaw && top1ProductPct >= 40),
  };

  // Derived Metric 2: efficiencyComparison (Highest comm/unit vs high-volume low comm/unit)
  const validProductsWithUnits = allProducts
    .filter((p) => p.validUnits > 0 && p.validComm > 0)
    .map((p) => ({
      name: p.name,
      shop: p.shop,
      validUnits: p.validUnits,
      validComm: Math.round(p.validComm),
      avgCommPerUnit: Math.round(p.validComm / p.validUnits),
    }));
  const overallAvgCommPerUnit = validUnitsTotal > 0 ? Math.round(totalValidPotential / validUnitsTotal) : 0;
  const highestCommPerUnit = [...validProductsWithUnits]
    .sort((a, b) => b.avgCommPerUnit - a.avgCommPerUnit || b.validComm - a.validComm)
    .slice(0, 3);
  const highVolumeLowMargin = [...validProductsWithUnits]
    .filter((p) => p.avgCommPerUnit < overallAvgCommPerUnit || validProductsWithUnits.length <= 3)
    .sort((a, b) => b.validUnits - a.validUnits || a.avgCommPerUnit - b.avgCommPerUnit)
    .slice(0, 3);
  const efficiencyComparison = {
    overallAvgCommPerUnit,
    highestCommPerUnit,
    highVolumeLowMargin,
  };

  // Derived Metric 3: cancellationHotspots (min 3 transactions, highest ineligible/failed rate + lost estimate)
  const productHotspots = allProducts
    .filter((p) => p.rowCount >= 3 && p.failedRowCount > 0)
    .map((p) => ({
      name: p.name,
      shop: p.shop,
      totalTransactions: p.rowCount,
      failedCount: p.failedRowCount,
      ineligibleRatePct: Number(((p.failedRowCount / p.rowCount) * 100).toFixed(1)),
      lostEstimate: Math.round(p.lostEstimate),
    }))
    .sort((a, b) => b.ineligibleRatePct - a.ineligibleRatePct || b.lostEstimate - a.lostEstimate)
    .slice(0, 5);

  const shopHotspots = allShops
    .filter((s) => s.transactionCount >= 3 && s.failedRowCount > 0)
    .map((s) => ({
      shopName: s.shopName,
      totalTransactions: s.transactionCount,
      failedCount: s.failedRowCount,
      ineligibleRatePct: Number(((s.failedRowCount / s.transactionCount) * 100).toFixed(1)),
      lostEstimate: Math.round(s.lostEstimate),
    }))
    .sort((a, b) => b.ineligibleRatePct - a.ineligibleRatePct || b.lostEstimate - a.lostEstimate)
    .slice(0, 5);

  const cancellationHotspots = {
    minTransactionsThreshold: 3,
    products: productHotspots,
    shops: shopHotspots,
  };

  // Derived Metric 4: cashflowWindow (avg, median, fastest, slowest settlement days for PAID)
  const cashflowWindow = {
    paidWithBothDatesCount: settleDaysArr.length,
    avgDays: avgSettlementDays,
    medianDays: medianSettlementDays,
    fastestDays: fastestSettlementDays,
    slowestDays: slowestSettlementDays,
  };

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
    cashflowWindow,
    concentrationRisk,
    efficiencyComparison,
    cancellationHotspots,
    topProductsByValidComm,
    topIneligibleLeakage,
    topContentIds,
    topShops,
    allShopsSummary,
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

const CHAT_QUERY_STOPWORDS = new Set([
  'apakah', 'apa', 'berapa', 'bagaimana', 'gimana', 'kenapa', 'mengapa', 'kapan', 'siapa', 'mana',
  'produk', 'product', 'toko', 'shop', 'store', 'brand', 'seller', 'penjual', 'konten', 'video', 'live',
  'dari', 'totalnya', 'total', 'jumlah', 'banyak', 'sedikit', 'penjualan', 'jual', 'terjual', 'laku',
  'komisi', 'commission', 'omzet', 'omset', 'gmv', 'cuan', 'untung', 'margin', 'unit', 'pcs', 'order', 'pesanan',
  'cair', 'dibayar', 'paid', 'pending', 'diproses', 'proses', 'unpaid', 'hangus', 'batal', 'gagal', 'ineligible', 'ditahan', 'frozen',
  'yang', 'dan', 'atau', 'di', 'ke', 'pada', 'untuk', 'buat', 'dengan', 'sama', 'oleh', 'sebagai', 'dalam', 'luar',
  'ada', 'tidak', 'nggak', 'enggak', 'gak', 'ga', 'tak', 'bukan', 'belum', 'sudah', 'udah', 'masih', 'akan', 'bakal', 'sedang', 'lagi',
  'ini', 'itu', 'tersebut', 'nya', 'saya', 'aku', 'kamu', 'anda', 'kita', 'kami', 'mereka',
  'paling', 'besar', 'kecil', 'tinggi', 'rendah', 'banyaknya', 'bagus', 'baik', 'buruk', 'jelek', 'efektif', 'terbaik', 'terbesar', 'tertinggi',
  'bisa', 'tolong', 'cek', 'coba', 'lihat', 'kasih', 'beri', 'berikan', 'jelaskan', 'analisa', 'analisis', 'bedah', 'hitung', 'bandingkan',
  'data', 'laporan', 'filter', 'aktif', 'performa', 'hasil', 'rata', 'median', 'persen', 'persentase', 'rasio', 'angka', 'nominal',
  'hari', 'minggu', 'bulan', 'tahun', 'jam', 'waktu', 'puncak', 'upload', 'posting', 'tayang', 'jadwal', 'kapan',
  'strategi', 'rekomendasi', 'saran', 'cara', 'langkah', 'tips', 'ide', 'hook', 'angle', 'naikin', 'naikkan', 'tingkatkan', 'biar', 'supaya', 'agar',
  'ketergantungan', 'risiko', 'resiko', 'bocor', 'kebocoran', 'lanjutkan', 'tepat', 'kalimat', 'terakhir', 'terpotong', 'tanpa', 'mengulang', 'bagian', 'sebelumnya',
  'semua', 'seluruh', 'masing', 'per', 'saat', 'sekarang', 'lalu', 'kemarin', 'besok', 'tentang', 'soal', 'mengenai', 'terkait', 'khusus', 'detail', 'dong', 'sih', 'nih', 'ya', 'yah', 'kan', 'aja', 'saja', 'doang', 'juga', 'pun', 'sangat', 'banget', 'sekali', 'cukup', 'kurang', 'lebih', 'seberapa', 'antara', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'dana', 'uang', 'masuk', 'keluar',
  'id', 'ids', 'baru', 'terbaru', 'recent', 'beserta', 'tanggal', 'tanggalnya', 'tgl', 'terakhir', 'sebulan', 'seminggu', 'diupload', 'terupload', 'publish', 'published', 'unggah', 'diunggah', 'list', 'daftar', 'rekap', 'tampilkan', 'sebutkan', 'carikan', 'cari', 'punya', 'menghasilkan', 'sekitar', 'minimal', 'maksimal', 'sampai', 'hingga', 'sejak', 'kurung', 'kurun', 'memiliki', 'saya', 'iklan', 'iklankan', 'diiklankan', 'spark', 'ads', 'kontennya', 'produknya', 'tokonya',
]);

function toWibDayIndexAndIso(tsMs) {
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
      iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    };
  } catch (_) {
    const wib = new Date(tsMs + 7 * 3600000);
    const y = wib.getUTCFullYear();
    const m = wib.getUTCMonth();
    const d = wib.getUTCDate();
    return {
      dayIndex: Math.floor(Date.UTC(y, m, d) / 86400000),
      iso: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    };
  }
}

function getRecordOrderDay(r) {
  if (r?.orderDate instanceof Date && !isNaN(r.orderDate.getTime())) {
    return toWibDayIndexAndIso(r.orderDate.getTime());
  }
  if (r?.orderDateIso && /^\d{4}-\d{2}-\d{2}$/.test(r.orderDateIso)) {
    const [y, m, d] = r.orderDateIso.split('-').map(Number);
    return { dayIndex: Math.floor(Date.UTC(y, m - 1, d) / 86400000), iso: r.orderDateIso };
  }
  return null;
}

function getUploadColumnHeaderName() {
  const idx = state.colMap?.uploadDate ?? -1;
  if (idx < 0 || !Array.isArray(state.headers)) return null;
  const name = String(state.headers[idx] || '').trim();
  return name || null;
}

/**
 * Parses upload dates from raw cells (supports Excel serial numbers & numeric strings,
 * ISO dates, DD/MM/YYYY, timestamps, and Indonesian/English month names) without mutating utils.js.
 */
function parseFlexibleUploadDate(rawVal) {
  if (rawVal === null || rawVal === undefined || rawVal === '') return null;
  if (rawVal instanceof Date && !isNaN(rawVal.getTime())) return rawVal;
  const maxYear = new Date().getFullYear() + 1;
  const isReasonable = (d) => d instanceof Date && !isNaN(d.getTime()) && d.getFullYear() >= 2016 && d.getFullYear() <= maxYear;

  if (typeof rawVal === 'number' && rawVal > 25000 && rawVal < 80000) {
    const dt = parseDateValue(rawVal);
    return isReasonable(dt) ? dt : null;
  }

  const s = String(rawVal).trim();
  if (!s || s === '-' || s === '/') return null;

  // Numeric Excel serial date string (e.g. "46012" or "46012.75" or "46012,75")
  if (/^\d{5}(?:[.,]\d+)?$/.test(s)) {
    const serial = Number(s.replace(',', '.'));
    if (serial > 25000 && serial < 80000) {
      const dt = parseDateValue(serial);
      if (isReasonable(dt)) return dt;
    }
  }

  const dt = parseDateValue(s);
  return isReasonable(dt) ? dt : null;
}

function getRecordUploadInfo(r, uploadHeaderName) {
  const existing = r?.uploadDateInfo;
  if (existing?.valid && existing.source === 'metadata' && Number.isFinite(existing.timestampMs)) {
    return existing;
  }
  if (uploadHeaderName && r?.raw && uploadHeaderName in r.raw) {
    const parsed = parseFlexibleUploadDate(r.raw[uploadHeaderName]);
    if (parsed) {
      const day = toWibDayIndexAndIso(parsed.getTime());
      return {
        valid: true,
        source: 'metadata',
        label: day ? `${day.iso}` : String(r.raw[uploadHeaderName]).trim(),
        timestampMs: parsed.getTime(),
      };
    }
  }
  if (existing?.valid && Number.isFinite(existing.timestampMs)) {
    return existing;
  }
  return { valid: false, source: 'none', label: null, timestampMs: null };
}

function getUploadDateColumnStatus(allRecords) {
  const uploadColumnName = getUploadColumnHeaderName();
  const hasColumn = (state.colMap?.uploadDate ?? -1) >= 0;
  let rowsWithColumnValue = 0;
  let rowsWithMetadataDate = 0;
  let rowsWithDecodedIdDate = 0;

  for (const r of allRecords) {
    if (uploadColumnName && r?.raw && uploadColumnName in r.raw) {
      const raw = String(r.raw[uploadColumnName] ?? '').trim();
      if (raw && raw !== '-' && raw !== '/') rowsWithColumnValue += 1;
    }
    const up = getRecordUploadInfo(r, uploadColumnName);
    if (up?.valid && Number.isFinite(up.timestampMs)) {
      if (up.source === 'metadata') rowsWithMetadataDate += 1;
      else rowsWithDecodedIdDate += 1;
    }
  }

  // Strictly match contract: "available" | "missing" | "unparseable"
  let status = 'missing';
  let source = 'none';
  const rawColumnUnparseable = hasColumn && rowsWithColumnValue > 0 && rowsWithMetadataDate === 0;

  if (rowsWithMetadataDate > 0 && rowsWithDecodedIdDate > 0) {
    status = 'available';
    source = 'column_and_id';
  } else if (rowsWithMetadataDate > 0) {
    status = 'available';
    source = 'column';
  } else if (rowsWithDecodedIdDate > 0) {
    status = 'available';
    source = 'decoded_from_id';
  } else if (rawColumnUnparseable || (hasColumn && rowsWithColumnValue > 0)) {
    status = 'unparseable';
    source = 'none';
  } else {
    status = 'missing';
    source = 'none';
  }

  return {
    status,
    source,
    hasUploadDateColumn: hasColumn,
    uploadColumnName,
    rowsWithColumnValue,
    rowsWithMetadataDate,
    rowsWithDecodedIdDate,
    rawColumnUnparseable,
  };
}

function getDatasetAnchorDay(allRecords) {
  let maxOrderDay = null;
  for (const r of allRecords) {
    const od = getRecordOrderDay(r);
    if (od && (!maxOrderDay || od.dayIndex > maxOrderDay.dayIndex)) {
      maxOrderDay = od;
    }
  }
  return {
    anchorDay: maxOrderDay || toWibDayIndexAndIso(Date.now()),
    anchorSource: maxOrderDay ? 'latest_order_date_in_dataset' : 'today',
  };
}

function resolveRollingWindowDays(question) {
  const q = String(question || '').toLowerCase();
  const dayMatch = q.match(/(\d+)\s*hari/);
  if (dayMatch) return Math.max(1, Math.min(365, Number(dayMatch[1]) || 30));
  const weekMatch = q.match(/(\d+)\s*minggu/);
  if (weekMatch) return Math.max(1, Math.min(52, Number(weekMatch[1]) || 1)) * 7;
  const monthMatch = q.match(/(\d+)\s*bulan/);
  if (monthMatch) return Math.max(1, Math.min(12, Number(monthMatch[1]) || 1)) * 30;
  if (/\b(sebulan|bulan\s*terakhir|bulan\s*lalu|kurun(?:g)?\s*waktu\s*(?:1\s*)?bulan)\b/.test(q)) return 30;
  if (/\b(seminggu|minggu\s*terakhir|minggu\s*lalu)\b/.test(q)) return 7;
  return 30;
}

function parseRequestedCountRange(question) {
  const q = String(question || '').toLowerCase();
  const rangeMatch = q.match(/\b(\d{1,2})\s*(?:-|–|s\/d|sd|sampai|hingga)\s*(\d{1,2})\s*(?:id|konten|video|produk|toko|kandidat)\b/);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (a >= 1 && b >= a && b <= 20) return { min: a, max: b };
  }
  const singleMatch = q.match(/\b(?:top|berikan|kasih|minta|pilih|tampilkan)?\s*(\d{1,2})\s*(?:id\s*konten|konten|video|kandidat)\b/);
  if (singleMatch) {
    const n = Number(singleMatch[1]);
    if (n >= 1 && n <= 20) return { min: n, max: n };
  }
  return null;
}

function isFollowUpReferenceQuery(question, recentHistory) {
  if (!Array.isArray(recentHistory) || !recentHistory.length) return false;
  const q = String(question || '').toLowerCase();
  return /\b(nomor\s*\d+|no\.?\s*\d+|#\d+|konten\s*tadi|video\s*tadi|produk\s*tadi|toko\s*tadi|di\s*atas|sebelumnya|yang\s*tadi|yang\s*itu|keduanya|pilihan\s*tadi|kandidat\s*tadi|opsi\s*tadi|dari\s*(?:nomor|no\.?)\s*\d+)\b/.test(q);
}

/**
 * Deterministic 6-intent router grounded in Indonesian affiliate phrasing & slang.
 */
export function classifyChatIntent(question, recentHistory = []) {
  const q = String(question || '').toLowerCase();
  if (!q) return { intent: 'general_or_followup', goal: 'general' };

  const wantsAdsEval = /\b(spark\s*ads?|gas\s*iklan|diiklankan|iklankan|test\s*ads?|tes\s*spark|scale|scaling|iklan|ads?|budget|anggaran|roas|roi)\b/.test(q);

  if (isFollowUpReferenceQuery(q, recentHistory)) {
    return { intent: 'general_or_followup', subIntent: wantsAdsEval ? 'strategy_ads_decision' : 'followup', goal: wantsAdsEval ? 'ads_evaluation' : 'followup' };
  }

  const mentionsExplicitUpload = /\b(upload|diupload|terupload|publish|published|unggah|diunggah)\b/.test(q);
  const mentionsContent = /\b(id\s*konten|content\s*id|konten|kontennya|video|videonya|postingan)\b/.test(q);
  const mentionsWindowOrRecency = /\b(baru|terbaru|recent|tanggal|tanggalnya|tgl|terakhir|sebulan|seminggu|kurun(?:g)?\s*waktu|\d+\s*(?:hari|minggu|bulan))\b/.test(q);
  if ((mentionsExplicitUpload && (mentionsContent || mentionsWindowOrRecency)) || (mentionsContent && mentionsWindowOrRecency)) {
    return { intent: 'content_lookup_ranking', goal: wantsAdsEval ? 'ads_selection' : 'content_lookup' };
  }

  if (/\b(kenapa|mengapa|penyebab|alasan|akar\s*masalah|biang\s*kerok)\b/.test(q) || /\b(bocor|hangus|boncos|nggak\s*laku|ga\s*laku|gak\s*laku|turun|drop|anjlok)\b/.test(q)) {
    return { intent: 'diagnostic_root_cause', goal: 'root_cause' };
  }

  if (/\b(jam\s*puncak|jam\s*terbaik|kapan\s*paling|tren|trend|harian|mingguan|bulanan|perbandingan\s*periode|hari\s*terbaik|peak\s*hour|pola\s*waktu)\b/.test(q)) {
    return { intent: 'time_trend_pattern', goal: 'time_pattern' };
  }

  if (wantsAdsEval || /\b(prioritas|cut|stop|scale|strategi|rekomendasi|mana\s*yang\s*(?:paling\s*)?(?:aman|layak|bagus|worth|oke))\b/.test(q)) {
    return { intent: 'strategy_ads_decision', goal: 'ads_decision' };
  }

  if (/\b(produk|sku|toko|shop|store|brand|paling\s*cuan|komisi\s*per\s*unit|margin|efisiensi|bandingkan|perbandingan)\b/.test(q)) {
    return { intent: 'product_store_analysis', goal: 'product_store' };
  }

  return { intent: 'general_or_followup', goal: 'general' };
}

function buildActiveFilterSummary(activeList, fullList) {
  const f = state.filters || {};
  return {
    transactionDateFrom: f.dateFrom || null,
    transactionDateTo: f.dateTo || null,
    status: f.status && f.status !== 'ALL' ? f.status : 'ALL',
    shop: f.shop && f.shop !== 'ALL' ? f.shop : 'ALL',
    contentType: f.contentType && f.contentType !== 'ALL' ? f.contentType : 'ALL',
    filteredRowsCount: activeList.length,
    totalDatasetRowsCount: fullList.length,
    isFilteredSubset: activeList.length < fullList.length,
  };
}

function aggregateByContentId(fullList, activeFilterSet, anchorDay) {
  const uploadHeaderName = getUploadColumnHeaderName();
  let datasetValidCommTotal = 0;
  for (const r of fullList) {
    const sk = String(r.statusKey || 'UNKNOWN').toUpperCase();
    if (sk === 'PAID') datasetValidCommTotal += Number(r.finalEarned) || 0;
    else if (isPotentialStatus(sk)) datasetValidCommTotal += Number(r.estComm) || 0;
  }

  const byContent = new Map();
  for (const r of fullList) {
    const cid = String(r?.contentId || '').trim();
    if (!cid || cid === '-' || cid === '/') continue;

    const up = getRecordUploadInfo(r, uploadHeaderName);
    const upDay = up?.valid && Number.isFinite(up.timestampMs) ? toWibDayIndexAndIso(up.timestampMs) : null;

    if (!byContent.has(cid)) {
      byContent.set(cid, {
        contentId: cid,
        contentType: String(r.contentType || 'Tidak Tercatat').trim(),
        uploadDate: upDay ? up.label || upDay.iso : null,
        uploadIso: upDay ? upDay.iso : null,
        uploadTimestampMs: upDay ? up.timestampMs : null,
        uploadSource: upDay ? up.source || 'bigint' : null,
        ageDays: upDay ? anchorDay.dayIndex - upDay.dayIndex : null,
        productTotals: new Map(),
        shops: new Set(),
        totalOrders: new Set(),
        validOrders: new Set(),
        failedOrders: new Set(),
        totalUnits: 0,
        validUnits: 0,
        validGmv: 0,
        paidCommission: 0,
        pendingEstimate: 0,
        lostEstimate: 0,
        hourUnits: new Array(24).fill(0),
        inActiveFilter: false,
        activeFilterOrders: new Set(),
        activeFilterValidUnits: 0,
        activeFilterValidGmv: 0,
        activeFilterPaidComm: 0,
        activeFilterPendingEst: 0,
      });
    }

    const c = byContent.get(cid);
    if (upDay && (c.uploadTimestampMs === null || (up.source === 'metadata' && c.uploadSource !== 'metadata'))) {
      c.uploadDate = up.label || upDay.iso;
      c.uploadIso = upDay.iso;
      c.uploadTimestampMs = up.timestampMs;
      c.uploadSource = up.source || 'bigint';
      c.ageDays = anchorDay.dayIndex - upDay.dayIndex;
    }

    const sk = String(r.statusKey || 'UNKNOWN').toUpperCase();
    const isPaid = sk === 'PAID';
    const isValid = isPotentialStatus(sk);
    const oid = String(r.orderId || '').trim();
    const units = Number(r.units) || 0;
    const gmv = Number(r.gmv) || 0;
    const finalEarned = Number(r.finalEarned) || 0;
    const estComm = Number(r.estComm) || 0;
    const shopName = String(r.shopName || '').trim();
    const prodName = String(r.productName || '').trim();
    const inActive = activeFilterSet.has(r);

    if (inActive) c.inActiveFilter = true;
    if (shopName) c.shops.add(shopName);
    if (prodName) {
      c.productTotals.set(prodName, (c.productTotals.get(prodName) || 0) + (isValid ? Math.max(units, 1) : 0));
    }
    if (oid) c.totalOrders.add(oid);
    c.totalUnits += units;

    const od = r.orderDate instanceof Date && !isNaN(r.orderDate.getTime()) ? r.orderDate : null;
    if (isValid) {
      if (oid) c.validOrders.add(oid);
      c.validUnits += units;
      c.validGmv += gmv;
      if (od) c.hourUnits[od.getHours()] += Math.max(units, 1);
      if (isPaid) c.paidCommission += finalEarned;
      else c.pendingEstimate += estComm;
      if (inActive) {
        if (oid) c.activeFilterOrders.add(oid);
        c.activeFilterValidUnits += units;
        c.activeFilterValidGmv += gmv;
        if (isPaid) c.activeFilterPaidComm += finalEarned;
        else c.activeFilterPendingEst += estComm;
      }
    } else {
      if (oid) c.failedOrders.add(oid);
      c.lostEstimate += estComm;
    }
  }

  const formatEntry = (c) => {
    const sortedProds = Array.from(c.productTotals.entries()).sort((a, b) => b[1] - a[1]);
    const primaryProd = sortedProds[0]?.[0] || '-';
    const shopList = Array.from(c.shops);
    const validComm = c.paidCommission + c.pendingEstimate;
    const totalOrd = c.totalOrders.size;
    const validOrd = c.validOrders.size;
    const failedOrd = c.failedOrders.size;
    const maxHrVal = Math.max(...c.hourUnits);
    const peakHour = maxHrVal > 0 ? `${String(c.hourUnits.indexOf(maxHrVal)).padStart(2, '0')}:00 WIB` : null;

    return {
      contentId: c.contentId,
      contentType: c.contentType,
      uploadDate: c.uploadDate || 'Tidak tersedia',
      uploadIso: c.uploadIso,
      ageDays: c.ageDays,
      uploadSource: c.uploadSource || 'none',
      productName: primaryProd.length > 68 ? `${primaryProd.slice(0, 68)}…` : primaryProd,
      storeName: shopList.length > 1 ? `${shopList[0]} (+${shopList.length - 1} toko)` : shopList[0] || '-',
      totalOrders: totalOrd,
      totalUnits: c.totalUnits,
      validOrders: validOrd,
      validUnits: c.validUnits,
      failedOrders: failedOrd,
      validGmv: Math.round(c.validGmv),
      paidCommission: Math.round(c.paidCommission),
      pendingEstimate: Math.round(c.pendingEstimate),
      validCommission: Math.round(validComm),
      lostEstimate: Math.round(c.lostEstimate),
      commissionPerUnit: c.validUnits > 0 ? Math.round(validComm / c.validUnits) : 0,
      ineligibleRatePct: totalOrd > 0 ? Number(((failedOrd / totalOrd) * 100).toFixed(1)) : 0,
      shareOfTotalCommissionPct: datasetValidCommTotal > 0 ? Number(((validComm / datasetValidCommTotal) * 100).toFixed(1)) : 0,
      peakOrderHour: peakHour,
      sampleConfidence: validOrd >= 10 ? 'high' : validOrd >= 3 ? 'medium' : 'low',
      inActiveUiFilter: c.inActiveFilter,
      ...(c.inActiveFilter && c.activeFilterOrders.size !== validOrd
        ? {
            activeFilterOnly: {
              validOrders: c.activeFilterOrders.size,
              validUnits: c.activeFilterValidUnits,
              validGmv: Math.round(c.activeFilterValidGmv),
              paidCommission: Math.round(c.activeFilterPaidComm),
              pendingEstimate: Math.round(c.activeFilterPendingEst),
            },
          }
        : {}),
    };
  };

  return { rawEntries: Array.from(byContent.values()), formatEntry, datasetValidCommTotal };
}

function buildContentLookupContext(userQuestion, intentMeta, filteredRecords, allRecords) {
  const fullList = allRecords.length ? allRecords : filteredRecords;
  const activeFilterSet = new Set(filteredRecords);
  const { anchorDay, anchorSource } = getDatasetAnchorDay(fullList);
  const windowDays = resolveRollingWindowDays(userQuestion);
  const requestedCountRange = parseRequestedCountRange(userQuestion);
  const windowStartIso = new Date((anchorDay.dayIndex - windowDays) * 86400000).toISOString().slice(0, 10);
  const uploadInfo = getUploadDateColumnStatus(fullList);
  const { rawEntries, formatEntry } = aggregateByContentId(fullList, activeFilterSet, anchorDay);

  const bySalesDesc = (a, b) =>
    b.validUnits - a.validUnits ||
    b.validOrders.size - a.validOrders.size ||
    b.validGmv - a.validGmv ||
    (b.paidCommission + b.pendingEstimate) - (a.paidCommission + a.pendingEstimate) ||
    (b.uploadTimestampMs || 0) - (a.uploadTimestampMs || 0);

  const withUpload = rawEntries.filter((c) => c.uploadTimestampMs !== null);
  // Allow -1 day skew for videos uploaded right after latest order date / timezone boundary
  const allInWindow = withUpload.filter((c) => c.ageDays !== null && c.ageDays >= -1 && c.ageDays <= windowDays);
  const inWindowSelling = allInWindow.filter((c) => c.validOrders.size > 0).sort(bySalesDesc);
  const inWindowPool = inWindowSelling.length ? inWindowSelling : allInWindow.sort(bySalesDesc);
  const activeFilterMatches = allInWindow.filter((c) => c.inActiveFilter).length;
  const excludedByActiveFilter = allInWindow.length - activeFilterMatches;

  const inWindowIds = new Set(inWindowPool.slice(0, 15).map((c) => c.contentId));
  const closestFallbackRows = withUpload
    .filter((c) => c.validOrders.size > 0 && !inWindowIds.has(c.contentId))
    .sort((a, b) => b.uploadTimestampMs - a.uploadTimestampMs || bySalesDesc(a, b))
    .slice(0, 10)
    .map(formatEntry);

  const noUploadAtAllFallback =
    withUpload.length === 0
      ? rawEntries.filter((c) => c.validOrders.size > 0).sort(bySalesDesc).slice(0, 10).map(formatEntry)
      : [];

  let note = '';
  if (uploadInfo.status === 'missing' || uploadInfo.status === 'unparseable') {
    note =
      uploadInfo.status === 'unparseable'
        ? `Kolom tanggal upload (${uploadInfo.uploadColumnName || 'uploadDate'}) ditemukan tetapi format tanggalnya tidak terbaca (uploadDateColumnStatus: "unparseable").`
        : 'Kolom tanggal upload tidak tersedia dan ID konten tidak memiliki timestamp valid (uploadDateColumnStatus: "missing").';
  } else if (uploadInfo.rawColumnUnparseable) {
    note = `Kolom tanggal upload (${uploadInfo.uploadColumnName || 'uploadDate'}) tidak terbaca, sehingga tanggal upload di-decode otomatis dari timestamp ID konten.`;
  }

  if (uploadInfo.status === 'available' && allInWindow.length === 0) {
    note = `${note ? `${note} ` : ''}0 ID konten diupload dalam jendela ${windowDays} hari terakhir (${windowStartIso} s/d ${anchorDay.iso}) dari seluruh ${fullList.length} baris laporan. Sampaikan ini secara lugas, lalu tampilkan kandidat terdekat dari closestFallbackRows (ID konten paling baru diupload yang punya penjualan valid).`;
  } else if (excludedByActiveFilter > 0) {
    note = `${note ? `${note} ` : ''}Catatan filter UI aktif: ${excludedByActiveFilter} dari ${allInWindow.length} ID konten dalam jendela upload ${windowDays} hari berada di luar filter tanggal transaksi UI saat ini.`;
  }

  const minNeeded = requestedCountRange?.min || 6;
  const uploadScopeText =
    uploadInfo.status === 'available'
      ? uploadInfo.source === 'column'
        ? 'kolom upload tersedia'
        : uploadInfo.source === 'column_and_id'
          ? 'kolom + ID video'
          : 'decode ID video'
      : uploadInfo.status === 'unparseable'
        ? 'format tidak terbaca'
        : 'tidak tersedia';

  return {
    intent: 'content_lookup_ranking',
    goal: intentMeta.goal,
    queryType: 'CONTENT_UPLOAD_DATE_LOOKUP',
    rollingWindowDays: windowDays,
    windowStartIso,
    anchorDateIso: anchorDay.iso,
    anchorSource,
    requestedCountRange,
    uploadDateColumnStatus: uploadInfo.status,
    uploadDateSourceInfo: {
      ...uploadInfo,
      uniqueContentIdsWithUploadDate: withUpload.length,
      totalUniqueContentIds: rawEntries.length,
    },
    activeUiFilter: buildActiveFilterSummary(filteredRecords, fullList),
    allDataMatches: allInWindow.length,
    activeFilterMatches,
    inWindowWithValidSalesCount: inWindowSelling.length,
    strictWindowMatchCount: allInWindow.length,
    strictWindowExcludedByActiveFilter: excludedByActiveFilter,
    inWindowTopCandidates: inWindowPool.slice(0, 15).map(formatEntry),
    closestFallbackRows:
      allInWindow.length === 0
        ? closestFallbackRows.length
          ? closestFallbackRows
          : noUploadAtAllFallback
        : inWindowPool.length < minNeeded
          ? closestFallbackRows
          : [],
    note,
    _scopeLabel: `Cakupan: seluruh data (${formatNum(fullList.length)} baris) • filter aktif ${formatNum(filteredRecords.length)} baris • tgl upload: ${uploadScopeText}`,
  };
}

function buildDiagnosticContext(filteredRecords, allRecords) {
  const list = filteredRecords.length ? filteredRecords : allRecords;
  const activeFilterSet = new Set(filteredRecords);
  const { anchorDay } = getDatasetAnchorDay(allRecords.length ? allRecords : list);

  let totalPaid = 0;
  let totalPending = 0;
  let totalLost = 0;
  let totalValidGmv = 0;
  let refundUnits = 0;
  const allOrders = new Set();
  const validOrders = new Set();
  const lostOrders = new Set();
  const statusMap = new Map();
  const prodMap = new Map();
  const storeMap = new Map();

  for (const r of list) {
    const sk = String(r.statusKey || 'UNKNOWN').toUpperCase();
    const isPaid = sk === 'PAID';
    const isValid = isPotentialStatus(sk);
    const oid = String(r.orderId || '').trim();
    const units = Number(r.units) || 0;
    const gmv = Number(r.gmv) || 0;
    const paid = isPaid ? Number(r.finalEarned) || 0 : 0;
    const pend = !isPaid && isValid ? Number(r.estComm) || 0 : 0;
    const lost = !isValid ? Number(r.estComm) || 0 : 0;
    const shop = String(r.shopName || 'Toko Tidak Diketahui').trim();
    const prod = String(r.productName || 'Produk Tanpa Nama').trim();

    if (oid) allOrders.add(oid);
    refundUnits += Number(r.refunds) || 0;
    totalPaid += paid;
    totalPending += pend;
    totalLost += lost;
    if (isValid) {
      if (oid) validOrders.add(oid);
      totalValidGmv += gmv;
    } else if (oid) {
      lostOrders.add(oid);
    }

    if (!statusMap.has(sk)) statusMap.set(sk, { status: sk, rows: 0, orders: new Set(), estAmount: 0 });
    const sm = statusMap.get(sk);
    sm.rows += 1;
    if (oid) sm.orders.add(oid);
    sm.estAmount += isPaid ? paid : isValid ? pend : lost;

    const pk = `${shop}::${r.productId || prod}`;
    if (!prodMap.has(pk)) prodMap.set(pk, { name: prod.length > 68 ? `${prod.slice(0, 68)}…` : prod, shop, orders: new Set(), lostOrders: new Set(), validUnits: 0, validGmv: 0, validComm: 0, lostEst: 0 });
    const pm = prodMap.get(pk);
    if (oid) pm.orders.add(oid);
    if (isValid) { pm.validUnits += units; pm.validGmv += gmv; pm.validComm += paid + pend; }
    else { if (oid) pm.lostOrders.add(oid); pm.lostEst += lost; }

    if (!storeMap.has(shop)) storeMap.set(shop, { storeName: shop, orders: new Set(), lostOrders: new Set(), validComm: 0, lostEst: 0 });
    const shm = storeMap.get(shop);
    if (oid) shm.orders.add(oid);
    if (isValid) shm.validComm += paid + pend;
    else { if (oid) shm.lostOrders.add(oid); shm.lostEst += lost; }
  }

  const { rawEntries, formatEntry } = aggregateByContentId(list, activeFilterSet, anchorDay);
  const topLostContentIds = rawEntries
    .filter((c) => c.lostEstimate > 0 || c.failedOrders.size > 0)
    .sort((a, b) => b.lostEstimate - a.lostEstimate || b.failedOrders.size - a.failedOrders.size)
    .slice(0, 10)
    .map((c) => ({
      ...formatEntry(c),
      shareOfTotalLostPct: totalLost > 0 ? Number(((c.lostEstimate / totalLost) * 100).toFixed(1)) : 0,
    }));

  const topLostProducts = Array.from(prodMap.values())
    .filter((p) => p.lostEst > 0 || p.lostOrders.size > 0)
    .sort((a, b) => b.lostEst - a.lostEst || b.lostOrders.size - a.lostOrders.size)
    .slice(0, 10)
    .map((p) => ({
      productName: p.name,
      storeName: p.shop,
      totalOrders: p.orders.size,
      failedOrders: p.lostOrders.size,
      ineligibleRatePct: p.orders.size > 0 ? Number(((p.lostOrders.size / p.orders.size) * 100).toFixed(1)) : 0,
      validUnits: p.validUnits,
      validGmv: Math.round(p.validGmv),
      validCommission: Math.round(p.validComm),
      lostEstimate: Math.round(p.lostEst),
      shareOfTotalLostPct: totalLost > 0 ? Number(((p.lostEst / totalLost) * 100).toFixed(1)) : 0,
    }));

  const topLostStores = Array.from(storeMap.values())
    .filter((s) => s.lostEst > 0 || s.lostOrders.size > 0)
    .sort((a, b) => b.lostEst - a.lostEst)
    .slice(0, 8)
    .map((s) => ({
      storeName: s.storeName,
      totalOrders: s.orders.size,
      failedOrders: s.lostOrders.size,
      ineligibleRatePct: s.orders.size > 0 ? Number(((s.lostOrders.size / s.orders.size) * 100).toFixed(1)) : 0,
      validCommission: Math.round(s.validComm),
      lostEstimate: Math.round(s.lostEst),
      shareOfTotalLostPct: totalLost > 0 ? Number(((s.lostEst / totalLost) * 100).toFixed(1)) : 0,
    }));

  const totalCommAll = totalPaid + totalPending;
  const warnings = [];
  if (topLostProducts[0]?.shareOfTotalLostPct >= 40) warnings.push(`Konsentrasi bocor produk tinggi: ${topLostProducts[0].productName} menyumbang ${topLostProducts[0].shareOfTotalLostPct}% dari total estimasi hangus.`);
  if (topLostContentIds[0]?.shareOfTotalLostPct >= 40) warnings.push(`Konsentrasi bocor konten tinggi: ${topLostContentIds[0].contentId} menyumbang ${topLostContentIds[0].shareOfTotalLostPct}% dari total estimasi hangus.`);

  return {
    intent: 'diagnostic_root_cause',
    activeUiFilter: buildActiveFilterSummary(filteredRecords, allRecords),
    summary: {
      totalOrders: allOrders.size,
      validOrders: validOrders.size,
      failedOrders: lostOrders.size,
      ineligibleOrderRatePct: allOrders.size > 0 ? Number(((lostOrders.size / allOrders.size) * 100).toFixed(1)) : 0,
      refundUnits,
      validGmv: Math.round(totalValidGmv),
      paidCommission: Math.round(totalPaid),
      pendingEstimate: Math.round(totalPending),
      validCommissionTotal: Math.round(totalCommAll),
      ineligibleLostEstimate: Math.round(totalLost),
      lostVsValidCommRatioPct: totalCommAll > 0 ? Number(((totalLost / totalCommAll) * 100).toFixed(1)) : 0,
    },
    lossByStatusBreakdown: Array.from(statusMap.values()).map((s) => ({
      status: s.status,
      rows: s.rows,
      uniqueOrders: s.orders.size,
      amount: Math.round(s.estAmount),
      shareOfLostPct: !isPotentialStatus(s.status) && totalLost > 0 ? Number(((s.estAmount / totalLost) * 100).toFixed(1)) : null,
    })),
    topLostProducts,
    topLostContentIds,
    topLostStores,
    concentrationWarnings: warnings,
    _scopeLabel: `Cakupan: filter aktif • ${formatNum(list.length)} baris`,
  };
}

function buildStrategyAdsContext(filteredRecords, allRecords) {
  const list = filteredRecords.length ? filteredRecords : allRecords;
  const activeFilterSet = new Set(filteredRecords);
  const { anchorDay } = getDatasetAnchorDay(allRecords.length ? allRecords : list);
  const { rawEntries, formatEntry } = aggregateByContentId(list, activeFilterSet, anchorDay);

  const candidates = rawEntries
    .filter((c) => c.validOrders.size > 0)
    .sort((a, b) => (b.paidCommission + b.pendingEstimate) - (a.paidCommission + a.pendingEstimate) || b.validUnits - a.validUnits)
    .slice(0, 12)
    .map(formatEntry);

  const highRiskFlagged = candidates.filter((c) => c.ineligibleRatePct >= 25 || c.sampleConfidence === 'low');

  return {
    intent: 'strategy_ads_decision',
    activeUiFilter: buildActiveFilterSummary(filteredRecords, allRecords),
    anchorDateIso: anchorDay.iso,
    topAdsCandidates: candidates,
    highRiskOrLowSampleCount: highRiskFlagged.length,
    note: 'Evaluasi kelayakan Spark Ads memakai validOrders, commissionPerUnit, ineligibleRatePct, ageDays, shareOfTotalCommissionPct, dan sampleConfidence.',
    _scopeLabel: `Cakupan: filter aktif • ${formatNum(list.length)} baris`,
  };
}

function buildTimeTrendContext(filteredRecords, allRecords) {
  const list = filteredRecords.length ? filteredRecords : allRecords;
  const dayMap = new Map();
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: `${String(h).padStart(2, '0')}:00 WIB`, units: 0, orders: new Set(), validComm: 0 }));
  const weekdays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((day) => ({ day, units: 0, orders: new Set(), validComm: 0 }));

  for (const r of list) {
    const sk = String(r.statusKey || 'UNKNOWN').toUpperCase();
    const isPaid = sk === 'PAID';
    const isValid = isPotentialStatus(sk);
    const oid = String(r.orderId || '').trim();
    const units = Number(r.units) || 0;
    const gmv = Number(r.gmv) || 0;
    const paid = isPaid ? Number(r.finalEarned) || 0 : 0;
    const pend = !isPaid && isValid ? Number(r.estComm) || 0 : 0;
    const lost = !isValid ? Number(r.estComm) || 0 : 0;
    const od = r.orderDate instanceof Date && !isNaN(r.orderDate.getTime()) ? r.orderDate : null;
    const iso = r.orderDateIso || (od ? toWibDayIndexAndIso(od.getTime())?.iso : '');

    if (iso) {
      if (!dayMap.has(iso)) dayMap.set(iso, { date: iso, orders: new Set(), validUnits: 0, validGmv: 0, paidComm: 0, pendingEst: 0, lostEst: 0 });
      const dm = dayMap.get(iso);
      if (oid) dm.orders.add(oid);
      if (isValid) { dm.validUnits += units; dm.validGmv += gmv; dm.paidComm += paid; dm.pendingEst += pend; }
      else dm.lostEst += lost;
    }
    if (od && isValid) {
      const h = hours[od.getHours()];
      h.units += units;
      if (oid) h.orders.add(oid);
      h.validComm += paid + pend;
      const wd = weekdays[(od.getDay() + 6) % 7];
      wd.units += units;
      if (oid) wd.orders.add(oid);
      wd.validComm += paid + pend;
    }
  }

  const dailyTrend = Array.from(dayMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-31)
    .map((d) => ({ date: d.date, orders: d.orders.size, validUnits: d.validUnits, validGmv: Math.round(d.validGmv), paidCommission: Math.round(d.paidComm), pendingEstimate: Math.round(d.pendingEst), lostEstimate: Math.round(d.lostEst) }));

  return {
    intent: 'time_trend_pattern',
    activeUiFilter: buildActiveFilterSummary(filteredRecords, allRecords),
    dailyTrend,
    peakOrderHours: [...hours].sort((a, b) => b.units - a.units).slice(0, 6).map((h) => ({ hour: h.hour, validUnits: h.units, validOrders: h.orders.size, validCommission: Math.round(h.validComm) })),
    weekdayPattern: [...weekdays].sort((a, b) => b.units - a.units).map((w) => ({ day: w.day, validUnits: w.units, validOrders: w.orders.size, validCommission: Math.round(w.validComm) })),
    _scopeLabel: `Cakupan: filter aktif • ${formatNum(list.length)} baris`,
  };
}

function resolvePriorTurnReferences(userQuestion, recentHistory, allRecords, filteredRecords) {
  if (!Array.isArray(recentHistory) || !recentHistory.length) return null;
  const lastModelMsg = [...recentHistory].reverse().find((m) => m.role === 'model' && m.text);
  if (!lastModelMsg) return null;

  const q = String(userQuestion || '').toLowerCase();
  const requestedNums = new Set();
  for (const m of q.matchAll(/(?:nomor|no\.?|#)\s*(\d+)(?:\s*(?:dan|&|,|s\/d|-)\s*(\d+))?/g)) {
    requestedNums.add(Number(m[1]));
    if (m[2]) requestedNums.add(Number(m[2]));
  }

  const knownIds = new Set(allRecords.map((r) => String(r.contentId || '').trim()).filter((id) => id && id !== '-'));
  const lines = String(lastModelMsg.text).split('\n');
  const numberedMap = new Map();
  let currentNum = null;
  let tableDataRowIdx = 0;
  let inTable = false;
  const allFoundIds = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      inTable = false;
      continue;
    }

    // Parse Markdown table rows (numbered column OR sequential row index fallback)
    if (line.startsWith('|') && line.includes('|')) {
      if (isTableSeparatorLine(line)) {
        inTable = true;
        tableDataRowIdx = 0;
        continue;
      }
      const cells = parseTableCells(line);
      const idCandidatesInRow = new Set([
        ...(line.match(/`([A-Za-z0-9_-]{4,24})`/g) || []).map((s) => s.replace(/`/g, '')),
        ...(line.match(/\b\d{4,22}\b/g) || []),
      ]);
      const matchedIdsInRow = [...idCandidatesInRow].filter((id) => knownIds.has(id));
      if (matchedIdsInRow.length > 0) {
        tableDataRowIdx += 1;
        const firstCellNum = cells[0]?.match(/^\*?\*?(\d{1,2})\.?/);
        const rowNum = firstCellNum ? Number(firstCellNum[1]) : inTable ? tableDataRowIdx : tableDataRowIdx;
        if (!numberedMap.has(rowNum)) numberedMap.set(rowNum, new Set());
        for (const id of matchedIdsInRow) {
          if (!allFoundIds.includes(id)) allFoundIds.push(id);
          numberedMap.get(rowNum)?.add(id);
        }
        currentNum = rowNum;
      }
      continue;
    }
    inTable = false;

    // Match numbered lists, headings ("### 1. ..."), bold numbers ("**1.** ...", "**1. ...**"), and dupes ("1. **1.**")
    const nm = line.match(/^(?:#{1,4}\s+)?(?:\*\*)?(\d{1,2})[.)](?:\*\*)?\s*(.*)$/);
    if (nm) {
      currentNum = Number(nm[1]);
      if (!numberedMap.has(currentNum)) numberedMap.set(currentNum, new Set());
    }
    const idCandidates = new Set([
      ...(line.match(/`([A-Za-z0-9_-]{4,24})`/g) || []).map((s) => s.replace(/`/g, '')),
      ...(line.match(/\b\d{4,22}\b/g) || []),
    ]);
    for (const id of idCandidates) {
      if (knownIds.has(id)) {
        if (!allFoundIds.includes(id)) allFoundIds.push(id);
        if (currentNum !== null) numberedMap.get(currentNum)?.add(id);
      }
    }
  }

  const pickedIds = new Set();
  if (requestedNums.size > 0) {
    for (const n of requestedNums) {
      const s = numberedMap.get(n);
      if (s) s.forEach((id) => pickedIds.add(id));
    }
  }
  if (!pickedIds.size) {
    allFoundIds.slice(0, 6).forEach((id) => pickedIds.add(id));
  }
  if (!pickedIds.size) return null;

  const activeFilterSet = new Set(filteredRecords);
  const { anchorDay } = getDatasetAnchorDay(allRecords);
  const { rawEntries, formatEntry } = aggregateByContentId(allRecords, activeFilterSet, anchorDay);
  const resolved = rawEntries
    .filter((c) => pickedIds.has(c.contentId))
    .map((c) => {
      let refNum = null;
      for (const [n, idSet] of numberedMap.entries()) {
        if (idSet.has(c.contentId)) { refNum = n; break; }
      }
      return { priorItemNumber: refNum, ...formatEntry(c) };
    })
    .sort((a, b) => (a.priorItemNumber ?? 999) - (b.priorItemNumber ?? 999));

  return {
    intent: 'general_or_followup',
    resolvedNumbers: Array.from(requestedNums),
    activeUiFilter: buildActiveFilterSummary(filteredRecords, allRecords),
    resolvedPriorReferences: resolved,
    note: 'Data lengkap ditarik ulang langsung dari seluruh baris laporan untuk ID konten yang dirujuk pada pesan sebelumnya.',
    _scopeLabel: `Cakupan: referensi pesan sebelumnya • ${resolved.length} ID konten diverifikasi dari seluruh data`,
  };
}

function buildGeneralProductStoreEfficiencyContext(filteredRecords, allRecords) {
  const list = filteredRecords.length ? filteredRecords : allRecords;
  const prodMap = new Map();
  const storeMap = new Map();

  for (const r of list) {
    const sk = String(r.statusKey || 'UNKNOWN').toUpperCase();
    const isPaid = sk === 'PAID';
    const isValid = isPotentialStatus(sk);
    const oid = String(r.orderId || '').trim();
    const units = Number(r.units) || 0;
    const gmv = Number(r.gmv) || 0;
    const paid = isPaid ? Number(r.finalEarned) || 0 : 0;
    const pend = !isPaid && isValid ? Number(r.estComm) || 0 : 0;
    const lost = !isValid ? Number(r.estComm) || 0 : 0;
    const shop = String(r.shopName || 'Toko Tidak Diketahui').trim();
    const prod = String(r.productName || 'Produk Tanpa Nama').trim();
    const pk = `${shop}::${r.productId || prod}`;

    if (!prodMap.has(pk)) prodMap.set(pk, { name: prod.length > 68 ? `${prod.slice(0, 68)}…` : prod, shop, orders: new Set(), validOrders: new Set(), lostOrders: new Set(), validUnits: 0, validGmv: 0, paid: 0, pend: 0, lost: 0 });
    const pm = prodMap.get(pk);
    if (oid) pm.orders.add(oid);
    if (isValid) { if (oid) pm.validOrders.add(oid); pm.validUnits += units; pm.validGmv += gmv; pm.paid += paid; pm.pend += pend; }
    else { if (oid) pm.lostOrders.add(oid); pm.lost += lost; }

    if (!storeMap.has(shop)) storeMap.set(shop, { shop, orders: new Set(), lostOrders: new Set(), validUnits: 0, validGmv: 0, paid: 0, pend: 0, lost: 0 });
    const sm = storeMap.get(shop);
    if (oid) sm.orders.add(oid);
    if (isValid) { sm.validUnits += units; sm.validGmv += gmv; sm.paid += paid; sm.pend += pend; }
    else { if (oid) sm.lostOrders.add(oid); sm.lost += lost; }
  }

  const fmtProd = (p) => {
    const validComm = p.paid + p.pend;
    return {
      productName: p.name,
      storeName: p.shop,
      validOrders: p.validOrders.size,
      validUnits: p.validUnits,
      validGmv: Math.round(p.validGmv),
      paidCommission: Math.round(p.paid),
      pendingEstimate: Math.round(p.pend),
      validCommission: Math.round(validComm),
      commissionPerUnit: p.validUnits > 0 ? Math.round(validComm / p.validUnits) : 0,
      ineligibleRatePct: p.orders.size > 0 ? Number(((p.lostOrders.size / p.orders.size) * 100).toFixed(1)) : 0,
      lostEstimate: Math.round(p.lost),
    };
  };

  const allProds = Array.from(prodMap.values()).filter((p) => p.validUnits > 0);
  return {
    intent: 'product_store_analysis',
    activeUiFilter: buildActiveFilterSummary(filteredRecords, allRecords),
    topProductsByCommPerUnit: [...allProds].sort((a, b) => (b.paid + b.pend) / b.validUnits - (a.paid + a.pend) / a.validUnits).slice(0, 12).map(fmtProd),
    topProductsByValidCommission: [...allProds].sort((a, b) => (b.paid + b.pend) - (a.paid + a.pend)).slice(0, 10).map(fmtProd),
    topStores: Array.from(storeMap.values())
      .sort((a, b) => (b.paid + b.pend) - (a.paid + a.pend))
      .slice(0, 8)
      .map((s) => ({
        storeName: s.shop,
        totalOrders: s.orders.size,
        validUnits: s.validUnits,
        validGmv: Math.round(s.validGmv),
        paidCommission: Math.round(s.paid),
        pendingEstimate: Math.round(s.pend),
        validCommission: Math.round(s.paid + s.pend),
        commissionPerUnit: s.validUnits > 0 ? Math.round((s.paid + s.pend) / s.validUnits) : 0,
        ineligibleRatePct: s.orders.size > 0 ? Number(((s.lostOrders.size / s.orders.size) * 100).toFixed(1)) : 0,
      })),
    _scopeLabel: `Cakupan: filter aktif • ${formatNum(list.length)} baris`,
  };
}

/**
 * Deterministic Intent-Aware Query Context Builder:
 * Routes questions across 6 affiliate analyst intents BEFORE constructing the AI prompt.
 */
export function buildChatQueryContext(userQuestion, records, allRecords = state.records, recentHistory = []) {
  const q = String(userQuestion || '').trim();
  const list = Array.isArray(records) ? records : state.filteredRecords;
  const fullList = Array.isArray(allRecords) && allRecords.length ? allRecords : list;
  if (!q || !fullList.length) return null;

  const meta = classifyChatIntent(q, recentHistory);

  if (meta.intent === 'general_or_followup') {
    const resolved = resolvePriorTurnReferences(q, recentHistory, fullList, list);
    if (resolved) return resolved;
  }

  if (meta.intent === 'content_lookup_ranking') {
    return buildContentLookupContext(q, meta, list, fullList);
  }

  if (meta.intent === 'diagnostic_root_cause') {
    return buildDiagnosticContext(list, fullList);
  }

  if (meta.intent === 'strategy_ads_decision') {
    return buildStrategyAdsContext(list, fullList);
  }

  if (meta.intent === 'time_trend_pattern') {
    return buildTimeTrendContext(list, fullList);
  }

  // Product / store entity keyword lookup first
  const rawTokens = q.toLowerCase().match(/[a-z0-9][a-z0-9_-]*/g) || [];
  const keywords = [];
  const seenKw = new Set();
  for (const tok of rawTokens) {
    if (tok.length < 2) continue;
    if (/^\d{1,2}(?:-\d{1,2})?$/.test(tok)) continue;
    if (CHAT_QUERY_STOPWORDS.has(tok)) continue;
    if (seenKw.has(tok)) continue;
    seenKw.add(tok);
    keywords.push(tok);
  }

  if (!keywords.length) {
    return meta.intent === 'product_store_analysis'
      ? buildGeneralProductStoreEfficiencyContext(list, fullList)
      : null;
  }

  const scoredMatches = [];
  const matchedKeywordsSet = new Set();

  for (const r of list) {
    const shopL = String(r.shopName || '').toLowerCase();
    const prodL = String(r.productName || '').toLowerCase();
    const pidL = String(r.productId || '').toLowerCase();
    const cidL = String(r.contentId || '').toLowerCase();

    let hits = 0;
    const rowMatchedKws = [];
    for (const kw of keywords) {
      if (shopL.includes(kw) || prodL.includes(kw) || pidL.includes(kw) || cidL.includes(kw)) {
        hits += 1;
        rowMatchedKws.push(kw);
      }
    }
    if (hits > 0) {
      scoredMatches.push({ record: r, hits, rowMatchedKws });
      rowMatchedKws.forEach((k) => matchedKeywordsSet.add(k));
    }
  }

  if (!scoredMatches.length) {
    let excludedByActiveFilterCount = 0;
    if (fullList.length > list.length) {
      for (const r of fullList) {
        const hay = `${r.shopName || ''} ${r.productName || ''} ${r.productId || ''} ${r.contentId || ''}`.toLowerCase();
        if (keywords.some((kw) => hay.includes(kw))) excludedByActiveFilterCount += 1;
      }
    }
    return {
      intent: 'product_store_analysis',
      matchedCount: 0,
      excludedByActiveFilterCount,
      searchedKeywords: keywords.slice(0, 8),
      activeUiFilter: buildActiveFilterSummary(list, fullList),
      note:
        excludedByActiveFilterCount > 0
          ? `0 baris cocok di filter aktif, tetapi ditemukan ${excludedByActiveFilterCount} baris pada seluruh data di luar filter UI saat ini.`
          : 'Tidak ditemukan penjualan/transaksi yang cocok dengan kata kunci entitas tersebut pada seluruh laporan.',
      _scopeLabel: `Cakupan: filter aktif (${formatNum(list.length)} baris) • ${excludedByActiveFilterCount > 0 ? `${formatNum(excludedByActiveFilterCount)} baris tersembunyi di luar filter` : '0 kecocokan'}`,
    };
  }

  // Prefer rows matching the highest number of keywords if multiple distinct keywords matched
  const maxHits = scoredMatches.reduce((m, x) => Math.max(m, x.hits), 0);
  const chosen = maxHits >= 2 ? scoredMatches.filter((x) => x.hits === maxHits) : scoredMatches;

  const allOrders = new Set();
  const validOrders = new Set();
  const failedOrders = new Set();
  const matchedShops = new Set();
  const prodBreakdownMap = new Map();

  let totalUnits = 0;
  let validUnits = 0;
  let validGmv = 0;
  let paidCommission = 0;
  let processingEstimate = 0;
  let unpaidEstimate = 0;
  let ineligibleCount = 0;
  let ineligibleLostEstimate = 0;

  for (const { record: r } of chosen) {
    const sk = String(r.statusKey || 'UNKNOWN').toUpperCase();
    const isPaid = sk === 'PAID';
    const isProcessing = sk === 'PROCESSING';
    const isUnpaid = sk === 'UNPAID';
    const isValid = isPotentialStatus(sk);

    const oid = r.orderId || '';
    const units = Number(r.units) || 0;
    const gmv = Number(r.gmv) || 0;
    const finalEarned = Number(r.finalEarned) || 0;
    const estComm = Number(r.estComm) || 0;
    const shopName = String(r.shopName || 'Toko Tidak Diketahui').trim();
    const prodName = String(r.productName || 'Produk Tanpa Nama').trim();
    const pKey = `${shopName}::${r.productId || prodName}`;

    if (oid) allOrders.add(oid);
    if (shopName) matchedShops.add(shopName);
    totalUnits += units;

    if (isPaid) {
      paidCommission += finalEarned;
    } else if (isProcessing) {
      processingEstimate += estComm;
    } else if (isUnpaid) {
      unpaidEstimate += estComm;
    } else {
      ineligibleCount += 1;
      ineligibleLostEstimate += estComm;
    }

    if (isValid) {
      if (oid) validOrders.add(oid);
      validUnits += units;
      validGmv += gmv;
    } else if (oid) {
      failedOrders.add(oid);
    }

    if (!prodBreakdownMap.has(pKey)) {
      prodBreakdownMap.set(pKey, {
        name: prodName.length > 70 ? `${prodName.slice(0, 70)}…` : prodName,
        shop: shopName,
        totalRows: 0,
        validUnits: 0,
        validGmv: 0,
        paidCommission: 0,
        pendingEstimate: 0,
        failedCount: 0,
        lostEstimate: 0,
      });
    }
    const pb = prodBreakdownMap.get(pKey);
    pb.totalRows += 1;
    if (isValid) {
      pb.validUnits += units;
      pb.validGmv += gmv;
      if (isPaid) pb.paidCommission += finalEarned;
      else pb.pendingEstimate += estComm;
    } else {
      pb.failedCount += 1;
      pb.lostEstimate += estComm;
    }
  }

  const productBreakdown = Array.from(prodBreakdownMap.values())
    .sort((a, b) => (b.paidCommission + b.pendingEstimate) - (a.paidCommission + a.pendingEstimate) || b.totalRows - a.totalRows)
    .slice(0, 15)
    .map((pb) => ({
      name: pb.name,
      shop: pb.shop,
      totalRows: pb.totalRows,
      validUnits: pb.validUnits,
      validGmv: Math.round(pb.validGmv),
      paidCommission: Math.round(pb.paidCommission),
      pendingEstimate: Math.round(pb.pendingEstimate),
      failedCount: pb.failedCount,
      lostEstimate: Math.round(pb.lostEstimate),
    }));

  return {
    intent: 'product_store_analysis',
    matchedCount: chosen.length,
    matchedKeywords: Array.from(matchedKeywordsSet),
    matchedShops: Array.from(matchedShops).slice(0, 10),
    activeUiFilter: buildActiveFilterSummary(list, fullList),
    summary: {
      totalRows: chosen.length,
      uniqueOrders: allOrders.size,
      validOrders: validOrders.size,
      failedOrders: failedOrders.size,
      totalUnits,
      validUnits,
      validGmv: Math.round(validGmv),
      paidCommission: Math.round(paidCommission),
      processingEstimate: Math.round(processingEstimate),
      unpaidEstimate: Math.round(unpaidEstimate),
      totalPendingEstimate: Math.round(processingEstimate + unpaidEstimate),
      ineligibleCount,
      ineligibleLostEstimate: Math.round(ineligibleLostEstimate),
    },
    productBreakdown,
    _scopeLabel: `Cakupan: filter aktif • ${formatNum(chosen.length)} baris cocok`,
  };
}

/**
 * Builds a slim, scope-isolated system payload when an intent-routed queryContext is present.
 * Prevents unrelated stores, products, old videos, or peak hours from leaking into targeted answers
 * and keeps prompt size compact for faster latency.
 */
function buildChatSystemPayload(fullPayload, queryContext) {
  if (!queryContext || !fullPayload) return fullPayload;
  const slimBase = {
    meta: fullPayload.meta,
    financialsSummary: {
      paidCommission: fullPayload.financials?.paidCommission ?? 0,
      processingEstimate: fullPayload.financials?.processingEstimate ?? 0,
      unpaidEstimate: fullPayload.financials?.unpaidEstimate ?? 0,
      totalValidPotential: fullPayload.financials?.totalValidPotential ?? 0,
      ineligibleLostEstimate: fullPayload.financials?.ineligibleLostEstimate ?? 0,
      ineligibleOrderRatePct: fullPayload.financials?.ineligibleOrderRatePct ?? 0,
      validGmv: fullPayload.financials?.validGmv ?? 0,
      netUnits: fullPayload.financials?.netUnits ?? 0,
    },
  };
  if (queryContext.intent === 'strategy_ads_decision' && fullPayload.concentrationRisk) {
    slimBase.concentrationRisk = fullPayload.concentrationRisk;
  }
  return slimBase;
}

function formatInlineSafeMarkdown(escapedLine) {
  const codeSpans = [];
  const withPlaceholders = escapedLine.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeSpans.push(code) - 1;
    return `\u0000CODE${idx}\u0000`;
  });

  const formatted = withPlaceholders
    .replace(/\*\*\*([^\n]+?)\*\*\*/g, '<strong class="font-bold text-[var(--text-ink)]"><em>$1</em></strong>')
    .replace(/\*\*([^\n]+?)\*\*/g, '<strong class="font-bold text-[var(--text-ink)]">$1</strong>')
    .replace(/(?<!\*)\*(?!\s|\*)([^\n*]+?)(?<!\s)\*(?!\*)/g, '<em>$1</em>')
    .replace(/\*\*/g, '');

  return formatted.replace(
    /\u0000CODE(\d+)\u0000/g,
    (_, idx) => `<code class="num px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[11px]">${codeSpans[Number(idx)]}</code>`
  );
}

function parseTableCells(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function isTableSeparatorLine(line) {
  const clean = line.trim();
  if (!clean.includes('|') || !clean.includes('-')) return false;
  return parseTableCells(clean).every((c) => /^:?-{2,}:?$/.test(c));
}

/**
 * XSS-proof Markdown renderer: escapes all HTML first before applying safe heading/bold/italic/hr/list/table tags.
 * Preserves ordered-list numbering across blank lines/sub-bullets via <ol start="N">, prevents duplicate "1. 1." labels,
 * auto-increments repeated "1." items inside the same section, and strips stray raw "**" markers.
 */
export function renderSafeAiMarkdown(text) {
  const safe = escapeHtml(String(text || '')).replace(/\r\n?/g, '\n').trim();
  if (!safe) return '';
  const lines = safe.split('\n');
  const out = [];
  let listType = null;
  let lastOlNum = 0;

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) {
      closeList();
      continue;
    }

    // Mobile-safe Markdown Table (| col | col |)
    if (line.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      closeList();
      lastOlNum = 0;
      const headers = parseTableCells(line);
      i += 1; // skip separator
      const rows = [];
      while (i + 1 < lines.length && lines[i + 1].trim().includes('|') && !/^(?:#{1,4}\s|---+|\*\*\*+)/.test(lines[i + 1].trim())) {
        i += 1;
        rows.push(parseTableCells(lines[i]));
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${formatInlineSafeMarkdown(h)}</th>`).join('')}</tr></thead>`;
      const tbody = rows.length
        ? `<tbody>${rows.map((r) => `<tr>${headers.map((_, ci) => `<td>${formatInlineSafeMarkdown(r[ci] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody>`
        : '';
      out.push(`<div class="ai-table-scroll"><table class="ai-md-table">${thead}${tbody}</table></div>`);
      continue;
    }

    if (/^(?:---+|\*\*\*+)$/.test(line)) {
      closeList();
      lastOlNum = 0;
      out.push('<hr class="my-3 border-t border-[var(--border-hairline)] dark:border-white/10" />');
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      closeList();
      lastOlNum = 0;
      const level = headingMatch[1].length <= 2 ? 'h3' : 'h4';
      let cleanedHeading = headingMatch[2].trim();
      // Strip outer **...** wrapping entire heading and fix "### 1. **1. Title**"
      cleanedHeading = cleanedHeading.replace(/^\*\*([\s\S]+)\*\*$/, '$1').trim();
      cleanedHeading = cleanedHeading.replace(/^(\d+)[.)]\s+\*\*\1[.)]\s*(.+?)\*\*(.*)$/, '$1. $2$3');
      cleanedHeading = cleanedHeading.replace(/^(\d+)[.)]\s+\*\*(.+?)\*\*$/, '$1. $2');
      out.push(`<${level}>${formatInlineSafeMarkdown(cleanedHeading)}</${level}>`);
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

    // Match ordered list variants: "**1. text**", "**1. text** — tail", "1. text", "1.**text**", "**1.** text"
    const boldPrefixOl = line.match(/^\*\*(\d{1,2})[.)]\s+(.+?)\*\*(.*)$/);
    const olMatch =
      boldPrefixOl ||
      line.match(/^(?:\*\*)?(\d{1,2})[.)](?:\*\*)?\s+(.+)$/) ||
      line.match(/^(?:\*\*)?(\d{1,2})[.)](?:\*\*)?(\*\*.+)$/);
    if (olMatch && !/^\d{1,2}\.\d/.test(line)) {
      const rawNum = parseInt(olMatch[1], 10);
      let body = boldPrefixOl ? `**${olMatch[2].trim()}**${olMatch[3] || ''}` : olMatch[2].trim();
      // Strip duplicate inner numbering ("1. 1. Foo", "1. **1. Foo**", "1. **1.** Foo")
      body = body.replace(new RegExp(`^\\*\\*${rawNum}[.)]\\*\\*\\s*`), '');
      body = body.replace(new RegExp(`^\\*\\*${rawNum}[.)]\\s+(.+?)\\*\\*(.*)$`), '**$1**$2');
      body = body.replace(new RegExp(`^${rawNum}[.)]\\s+`), '');
      body = body.replace(/^\*\*(\d{1,2})[.)]\*\*\s*/, '');

      // Auto-increment when model repeats "1." across consecutive items in the same section
      let displayNum = rawNum;
      if (lastOlNum > 0 && rawNum === 1) {
        displayNum = lastOlNum + 1;
      } else if (lastOlNum > 0 && listType !== 'ol' && rawNum <= lastOlNum) {
        displayNum = lastOlNum + 1;
      }

      if (listType !== 'ol') {
        closeList();
        out.push(Number.isFinite(displayNum) && displayNum !== 1 ? `<ol start="${displayNum}">` : '<ol>');
        listType = 'ol';
      }
      lastOlNum = displayNum;
      out.push(`<li>${formatInlineSafeMarkdown(body)}</li>`);
      continue;
    }

    closeList();
    lastOlNum = 0;
    out.push(`<p>${formatInlineSafeMarkdown(line)}</p>`);
  }

  closeList();
  return out.join('');
}

const AI_CONTINUE_PROMPT =
  'Lanjutkan tepat dari kalimat terakhir yang terpotong tanpa mengulang bagian sebelumnya.';

function renderMaxTokensNotice(source) {
  return `
    <div class="mt-3 pt-2.5 border-t border-[var(--border-hairline)] dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
      <span class="muted inline-flex items-center gap-1.5">
        <i data-lucide="scissors" class="w-3.5 h-3.5 text-amber-500 shrink-0"></i>
        <span>Jawaban terpotong karena batas panjang token model.</span>
      </span>
      <button
        type="button"
        class="ai-continue-btn btn-ghost px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400"
        data-continue-source="${escapeHtml(source)}"
      >
        <i data-lucide="corner-down-right" class="w-3 h-3"></i>
        <span>Lanjutkan jawaban</span>
      </button>
    </div>
  `;
}

export function redactApiKey(text, apiKey = '') {
  let out = String(text || '');
  const cleanKey = String(apiKey || '').trim();
  if (cleanKey) {
    out = out.split(cleanKey).join('[REDACTED]');
    const encKey = encodeURIComponent(cleanKey);
    if (encKey !== cleanKey) {
      out = out.split(encKey).join('[REDACTED]');
    }
  }
  out = out.replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]');
  out = out.replace(/\bAIza[0-9A-Za-z_-]{12,}\b/g, '[REDACTED]');
  return out;
}

export function extractGeminiErrorMessage(resp, rawText, apiKey = '') {
  let message = '';
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed?.error?.message) {
        message = String(parsed.error.message);
      } else if (Array.isArray(parsed) && parsed[0]?.error?.message) {
        message = String(parsed[0].error.message);
      }
    } catch (_) {}
    if (!message) {
      message = String(rawText).replace(/\s+/g, ' ').trim();
    }
  }
  if (!message) {
    message = resp?.statusText || 'Permintaan ditolak oleh server Google Gemini API.';
  }
  const safe = redactApiKey(message, apiKey).trim();
  return safe.length > 360 ? `${safe.slice(0, 360)}…` : safe;
}

export function formatGeminiError(status, apiMsg, model, apiKey = '') {
  const cleanModel = String(model || '').trim().replace(/^models\//i, '') || AI_DEFAULT_MODEL;
  const safeMsg = redactApiKey(String(apiMsg || '').trim(), apiKey);
  const msgLower = safeMsg.toLowerCase();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      text: 'Kamu sedang offline. Periksa koneksi internet (Business Insights lokal tetap berjalan normal).',
      needsSettings: false,
    };
  }
  if (status === 0) {
    return {
      text: safeMsg
        ? `Gagal terhubung ke Gemini API (${safeMsg}). Pastikan koneksi internet aktif dan tidak diblokir firewall/VPN.`
        : 'Gagal terhubung ke server Gemini API. Pastikan koneksi internet aktif dan tidak diblokir firewall/VPN.',
      needsSettings: false,
    };
  }

  const detail = `HTTP ${status}: ${safeMsg || 'Terjadi kesalahan dari Gemini API.'} | Model: ${cleanModel}`;
  const needsSettings =
    status === 400 ||
    status === 401 ||
    status === 403 ||
    status === 404 ||
    msgLower.includes('api key') ||
    msgLower.includes('api_key') ||
    msgLower.includes('not found');

  return { text: detail, needsSettings };
}

/**
 * Pure SSE buffer parser that safely handles chunks split across `data: ` lines or JSON boundaries.
 * Returns { events: Array<object>, remainder: string }.
 */
export function parseSseEvents(buffer, flush = false) {
  const normalized = String(buffer || '').replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = flush ? '' : blocks.pop() ?? '';
  const events = [];

  for (const block of blocks) {
    const trimmedBlock = block.trim();
    if (!trimmedBlock) continue;
    const dataLines = [];
    for (const line of trimmedBlock.split('\n')) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (!dataLines.length) continue;
    const payloadStr = dataLines.join('\n').trim();
    if (!payloadStr || payloadStr === '[DONE]') continue;
    try {
      events.push(JSON.parse(payloadStr));
    } catch (_) {
      for (const dl of dataLines) {
        const s = dl.trim();
        if (!s || s === '[DONE]') continue;
        try {
          events.push(JSON.parse(s));
        } catch (__) {}
      }
    }
  }

  return { events, remainder };
}

function createThrottledStreamRenderer(renderFn, minIntervalMs = 50) {
  let rafId = null;
  let timerId = null;
  let lastRenderAt = 0;
  let pending = false;

  const invoke = () => {
    rafId = null;
    timerId = null;
    pending = false;
    lastRenderAt = performance.now();
    renderFn();
  };

  return {
    schedule() {
      pending = true;
      if (rafId !== null || timerId !== null) return;
      const elapsed = performance.now() - lastRenderAt;
      const delay = Math.max(0, minIntervalMs - elapsed);
      if (delay <= 4 && typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(invoke);
      } else {
        timerId = setTimeout(() => {
          timerId = null;
          if (typeof requestAnimationFrame === 'function') {
            rafId = requestAnimationFrame(invoke);
          } else {
            invoke();
          }
        }, delay);
      }
    },
    flush() {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (pending) {
        pending = false;
        lastRenderAt = performance.now();
        renderFn();
      }
    },
    cancel() {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      pending = false;
    },
  };
}

function buildGeminiRequestBody({ systemPrompt, contents, maxOutputTokens, temperature, thinkingBudget, cleanModel }) {
  const generationConfig = { temperature, maxOutputTokens };
  const includeThinking =
    thinkingBudget !== null && thinkingBudget !== undefined && supportsThinkingBudget(cleanModel);
  if (includeThinking) {
    generationConfig.thinkingConfig = { thinkingBudget };
  }
  const body = { contents, generationConfig };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }
  return { body, includeThinking };
}

async function recoverModelAfter404(apiKey) {
  const models = await fetchAvailableGeminiModels(apiKey);
  const bestModel = pickBestAvailableModel(models);
  if (!bestModel) {
    return { models, recoveredModel: '' };
  }
  const currentCfg = loadAiConfig();
  saveAiConfig({ ...currentCfg, model: bestModel });
  populateAiModelSelect(models, bestModel, { autoFallbackToFirst: true, fromCache: false });
  updateAiConnectionUi();
  return { models, recoveredModel: bestModel };
}

function createAttemptController(parentSignal, timeoutMs = DEFAULT_FIRST_CHUNK_TIMEOUT_MS) {
  const controller = new AbortController();
  let timedOut = false;
  let timerId = null;

  const onParentAbort = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    controller.abort();
  };

  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  if (timeoutMs > 0 && !controller.signal.aborted) {
    timerId = setTimeout(() => {
      timerId = null;
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  const clearTimer = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const cleanup = () => {
    clearTimer();
    if (parentSignal) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  };

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    clearTimer,
    cleanup,
  };
}

/**
 * Direct client-side BYOK REST call to Gemini API (non-streaming, used for Tes Koneksi & fallback).
 */
export async function callGeminiApi({
  apiKey,
  model,
  systemPrompt,
  contents,
  maxOutputTokens = 8192,
  temperature = 0.65,
  thinkingBudget = null,
  timeoutMs = DEFAULT_FIRST_CHUNK_TIMEOUT_MS,
  signal,
  allowEmptyCandidateText = false,
}) {
  const cleanModel = String(model || '').trim().replace(/^models\//i, '') || AI_DEFAULT_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const sendOnce = async (budget) => {
    const { body, includeThinking } = buildGeminiRequestBody({
      systemPrompt,
      contents,
      maxOutputTokens,
      temperature,
      thinkingBudget: budget,
      cleanModel,
    });
    const attemptCtrl = createAttemptController(signal, timeoutMs);
    let resp;
    try {
      resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: attemptCtrl.signal,
      });
    } catch (netErr) {
      if (signal?.aborted) {
        const abortErr = new Error('ABORTED');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      if (attemptCtrl.isTimedOut()) {
        const e = new Error(
          `Timeout (${Math.round(timeoutMs / 1000)} detik): server Gemini tidak merespons tepat waktu | Model: ${cleanModel}`
        );
        e.status = 408;
        e.timedOut = true;
        e.needsSettings = false;
        throw e;
      }
      if (netErr?.name === 'AbortError') {
        const abortErr = new Error('ABORTED');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      const errInfo = formatGeminiError(0, netErr?.message || '', cleanModel, apiKey);
      const e = new Error(errInfo.text);
      e.status = 0;
      e.needsSettings = errInfo.needsSettings;
      throw e;
    } finally {
      attemptCtrl.cleanup();
    }

    const rawText = await resp.text().catch(() => '');
    let json = null;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch (_) {}

    return { resp, json, rawText, includeThinking };
  };

  let { resp, json, rawText, includeThinking } = await sendOnce(thinkingBudget);

  // Transparent 1x auto-fallback without thinkingConfig if model rejects it with HTTP 400
  if (!resp.ok && resp.status === 400 && includeThinking) {
    ({ resp, json, rawText } = await sendOnce(null));
  }

  if (!resp.ok) {
    const apiMsg = extractGeminiErrorMessage(resp, rawText, apiKey);
    const errInfo = formatGeminiError(resp.status, apiMsg, cleanModel, apiKey);
    const e = new Error(errInfo.text);
    e.status = resp.status;
    e.needsSettings = errInfo.needsSettings;
    throw e;
  }

  const candidate = json?.candidates?.[0];
  const finishReason = String(candidate?.finishReason || '');
  const parts = candidate?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        .filter((p) => !p?.thought)
        .map((p) => p?.text || '')
        .join('')
        .trim()
    : '';
  if (!text && !(allowEmptyCandidateText && candidate)) {
    const e = new Error(`Gemini tidak mengembalikan teks jawaban | Model: ${cleanModel}`);
    e.status = 200;
    e.needsSettings = false;
    throw e;
  }
  return { text, finishReason, modelUsed: cleanModel };
}

function setButtonVisibility(btn, visible) {
  if (!btn) return;
  btn.classList.toggle('hidden', !visible);
  btn.classList.toggle('inline-flex', visible);
  btn.hidden = !visible;
}

function renderBackupModelNote(noteText) {
  if (!noteText) return '';
  return `
    <p class="mt-3 pt-2 border-t border-[var(--border-hairline)] dark:border-white/10 text-[11px] muted flex items-center gap-1.5">
      <i data-lucide="info" class="w-3.5 h-3.5 text-sky-500 shrink-0"></i>
      <span>${escapeHtml(noteText)}</span>
    </p>
  `;
}

/**
 * Direct client-side BYOK SSE Streaming call to Gemini API (Capacitor Android APK compatible, zero backend proxy).
 * Features:
 * 1) Exact :streamGenerateContent?alt=sse URL format
 * 2) Strict 12-second timeout per attempt (fetch + first text chunk) with guaranteed timer cleanup
 * 3) Transparent 1x retry without thinkingConfig on HTTP 400
 * 4) Auto-recovery on HTTP 404 via fetchAvailableGeminiModels + localStorage/UI sync + 1x auto-retry
 * 5) Instant jump (no same-model retry) to up to 2 distinct backup models (flash-lite / other flash first)
 *    whenever HTTP 503, HTTP 429, or 12-second timeout occurs
 * 6) Automatic fallback to non-streaming :generateContent if :streamGenerateContent returns 404/400 on a valid model
 */
export async function callGeminiStreamApi({
  apiKey,
  model,
  systemPrompt,
  contents,
  maxOutputTokens = 8192,
  temperature = 0.65,
  thinkingBudget = null,
  speedMode = 'balanced',
  taskType = 'audit',
  firstChunkTimeoutMs = DEFAULT_FIRST_CHUNK_TIMEOUT_MS,
  signal,
  onChunk,
  onModelRecovered,
  onStatusUpdate,
}) {
  let activeModel = String(model || '').trim().replace(/^models\//i, '') || AI_DEFAULT_MODEL;
  const initialPrimaryModel = activeModel;
  let activeBudget = thinkingBudget;
  let usedBackupModel = false;
  let primaryFailReason = '';

  const readStreamWithTimeout = async (resp, attemptCtrl, cleanModel) => {
    let fullText = '';
    let finishReason = '';
    let receivedFirstText = false;

    const processEvents = (events) => {
      for (const ev of events) {
        const candidate = ev?.candidates?.[0];
        if (!candidate) continue;
        if (candidate.finishReason) {
          finishReason = String(candidate.finishReason);
        }
        const parts = candidate?.content?.parts;
        if (Array.isArray(parts)) {
          const delta = parts
            .filter((p) => !p?.thought)
            .map((p) => p?.text || '')
            .join('');
          if (delta) {
            if (!receivedFirstText) {
              receivedFirstText = true;
              attemptCtrl.clearTimer();
            }
            fullText += delta;
            if (typeof onChunk === 'function') {
              onChunk(fullText, delta, finishReason);
            }
          }
        }
      }
    };

    if (!resp.body || typeof resp.body.getReader !== 'function') {
      const rawText = await resp.text();
      attemptCtrl.clearTimer();
      const { events } = parseSseEvents(rawText, true);
      processEvents(events);
    } else {
      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let sseBuffer = '';
      const onStreamAbort = () => {
        reader.cancel().catch(() => {});
      };
      if (attemptCtrl.signal.aborted) {
        onStreamAbort();
      } else {
        attemptCtrl.signal.addEventListener('abort', onStreamAbort, { once: true });
      }

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            attemptCtrl.clearTimer();
            sseBuffer += decoder.decode();
            const { events } = parseSseEvents(sseBuffer, true);
            processEvents(events);
            if (attemptCtrl.isTimedOut() && !fullText.trim()) {
              return { ok: false, status: 408, timedOut: true, resp: null, rawErr: '', cleanModel };
            }
            break;
          }
          sseBuffer += decoder.decode(value, { stream: true });
          const { events, remainder } = parseSseEvents(sseBuffer, false);
          sseBuffer = remainder;
          if (events.length) {
            processEvents(events);
          }
        }
      } catch (readErr) {
        if (signal?.aborted) {
          return { ok: true, aborted: true, text: fullText.trim(), finishReason: 'ABORTED', cleanModel };
        }
        if (attemptCtrl.isTimedOut() && !fullText.trim()) {
          return { ok: false, status: 408, timedOut: true, resp: null, rawErr: '', cleanModel };
        }
        if (readErr?.name === 'AbortError') {
          return { ok: true, aborted: true, text: fullText.trim(), finishReason: 'ABORTED', cleanModel };
        }
        throw readErr;
      } finally {
        attemptCtrl.signal.removeEventListener('abort', onStreamAbort);
        try {
          reader.releaseLock();
        } catch (_) {}
      }
    }

    if (signal?.aborted) {
      return { ok: true, aborted: true, text: fullText.trim(), finishReason: 'ABORTED', cleanModel };
    }

    const trimmed = fullText.trim();
    if (!trimmed) {
      const e = new Error(`Gemini tidak mengembalikan teks jawaban | Model: ${cleanModel}`);
      e.status = 200;
      e.needsSettings = false;
      throw e;
    }

    return { ok: true, aborted: false, text: trimmed, finishReason, cleanModel };
  };

  const executeStreamAttempt = async (targetModel, budget) => {
    const cleanModel = String(targetModel || '').trim().replace(/^models\//i, '') || AI_DEFAULT_MODEL;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

    const runOnce = async (budgetToUse) => {
      const { body, includeThinking } = buildGeminiRequestBody({
        systemPrompt,
        contents,
        maxOutputTokens,
        temperature,
        thinkingBudget: budgetToUse,
        cleanModel,
      });

      const attemptCtrl = createAttemptController(signal, firstChunkTimeoutMs);
      try {
        let resp;
        try {
          resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: attemptCtrl.signal,
          });
        } catch (err) {
          if (signal?.aborted) {
            return { ok: true, aborted: true, text: '', finishReason: 'ABORTED', cleanModel };
          }
          if (attemptCtrl.isTimedOut()) {
            return { ok: false, status: 408, timedOut: true, resp: null, rawErr: '', includeThinking, cleanModel };
          }
          if (err?.name === 'AbortError') {
            return { ok: true, aborted: true, text: '', finishReason: 'ABORTED', cleanModel };
          }
          const errInfo = formatGeminiError(0, err?.message || '', cleanModel, apiKey);
          const e = new Error(errInfo.text);
          e.status = 0;
          e.needsSettings = errInfo.needsSettings;
          throw e;
        }

        if (!resp.ok) {
          attemptCtrl.clearTimer();
          const rawErr = await resp.text().catch(() => '');
          return { ok: false, status: resp.status, timedOut: false, resp, rawErr, includeThinking, cleanModel };
        }

        // Keep timeout armed until first non-empty SSE text chunk arrives
        return await readStreamWithTimeout(resp, attemptCtrl, cleanModel);
      } finally {
        attemptCtrl.cleanup();
      }
    };

    let result = await runOnce(budget);
    if (!result.ok && result.status === 400 && result.includeThinking) {
      result = await runOnce(null);
    }
    return result;
  };

  let attempt = await executeStreamAttempt(activeModel, activeBudget);
  if (attempt.ok) {
    return {
      text: attempt.text,
      finishReason: attempt.finishReason,
      aborted: attempt.aborted,
      modelUsed: activeModel,
      fallbackNote: '',
    };
  }

  // Auto-recovery on HTTP 404: fetch real available models, pick best, persist, and retry 1x automatically
  let recoveredList = null;
  if (attempt.status === 404) {
    try {
      const { models, recoveredModel } = await recoverModelAfter404(apiKey);
      recoveredList = models;
      if (recoveredModel) {
        const switched = recoveredModel !== activeModel;
        activeModel = recoveredModel;
        activeBudget = resolveThinkingBudget(activeModel, speedMode, taskType);
        if (typeof onModelRecovered === 'function') {
          onModelRecovered(activeModel, switched);
        }
        attempt = await executeStreamAttempt(activeModel, activeBudget);
        if (attempt.ok) {
          return {
            text: attempt.text,
            finishReason: attempt.finishReason,
            aborted: attempt.aborted,
            modelUsed: activeModel,
            fallbackNote: '',
          };
        }
      }
    } catch (_) {
      const apiMsg = extractGeminiErrorMessage(attempt.resp, attempt.rawErr, apiKey);
      const errInfo = formatGeminiError(attempt.status, apiMsg, activeModel, apiKey);
      const e = new Error(errInfo.text);
      e.status = attempt.status;
      e.needsSettings = errInfo.needsSettings;
      throw e;
    }
  }

  // Instant jump (NO retry to same model) to up to 2 distinct backup models on HTTP 503, 429, or 12s timeout
  const isOverloadedOrTimedOut = attempt.timedOut || attempt.status === 503 || attempt.status === 429;
  if (isOverloadedOrTimedOut) {
    primaryFailReason = attempt.timedOut
      ? `melebihi batas waktu (${Math.round(firstChunkTimeoutMs / 1000)} detik)`
      : 'sedang padat';

    let availableModels = recoveredList || loadCachedGeminiModels();
    let backupCandidates = pickBackupModels(availableModels, activeModel, 2);
    if (backupCandidates.length < 2) {
      try {
        availableModels = await fetchAvailableGeminiModels(apiKey, {
          timeoutMs: Math.min(MODELS_FETCH_TIMEOUT_MS, firstChunkTimeoutMs),
          signal,
        });
        recoveredList = availableModels;
        backupCandidates = pickBackupModels(availableModels, activeModel, 2);
      } catch (_) {
        // Ignore model-list failure; merge with default lightweight backup candidates below
      }
    }
    if (backupCandidates.length < 2) {
      const merged = [...(availableModels || []), ...DEFAULT_BACKUP_MODELS];
      backupCandidates = pickBackupModels(merged, activeModel, 2);
    }

    for (const backupModel of backupCandidates) {
      if (signal?.aborted) {
        return { text: '', finishReason: 'ABORTED', aborted: true, modelUsed: activeModel, fallbackNote: '' };
      }
      if (typeof onStatusUpdate === 'function') {
        const statusPrefix = attempt.timedOut
          ? `Model utama lambat (>${Math.round(firstChunkTimeoutMs / 1000)} dtk)`
          : 'Model utama padat';
        onStatusUpdate(`${statusPrefix}, beralih ke ${backupModel}...`);
      }

      const backupBudget = resolveThinkingBudget(backupModel, speedMode, taskType);
      const backupAttempt = await executeStreamAttempt(backupModel, backupBudget);
      if (backupAttempt.ok) {
        activeModel = backupModel;
        usedBackupModel = true;
        const fallbackNote = `Dijawab via model cadangan: ${activeModel} karena model utama (${initialPrimaryModel}) ${primaryFailReason}.`;
        return {
          text: backupAttempt.text,
          finishReason: backupAttempt.finishReason,
          aborted: backupAttempt.aborted,
          modelUsed: activeModel,
          fallbackNote,
        };
      }

      attempt = backupAttempt;
      const canTryNextBackup =
        backupAttempt.timedOut ||
        backupAttempt.status === 503 ||
        backupAttempt.status === 429 ||
        backupAttempt.status === 404;
      if (!canTryNextBackup) {
        activeModel = backupModel;
        break;
      }
    }
  }

  const fallbackNote = usedBackupModel
    ? `Dijawab via model cadangan: ${activeModel} karena model utama (${initialPrimaryModel}) ${primaryFailReason || 'sedang padat'}.`
    : '';

  if (attempt.timedOut) {
    const e = new Error(
      `Timeout (${Math.round(firstChunkTimeoutMs / 1000)} detik): server Gemini tidak merespons tepat waktu (semua model cadangan ikut padat/lambat) | Model: ${attempt.cleanModel || activeModel}`
    );
    e.status = 408;
    e.timedOut = true;
    e.needsSettings = false;
    throw e;
  }

  // Fallback to non-streaming :generateContent if :streamGenerateContent still fails with 404/400 on an available model
  if (attempt.status === 404 || attempt.status === 400) {
    const modelExistsInList =
      !recoveredList || recoveredList.some((m) => sanitizeAiModelName(m.id) === activeModel);
    if (modelExistsInList) {
      try {
        const fallbackReply = await callGeminiApi({
          apiKey,
          model: activeModel,
          systemPrompt,
          contents,
          maxOutputTokens,
          temperature,
          thinkingBudget: activeBudget,
          timeoutMs: firstChunkTimeoutMs,
          signal,
        });
        if (fallbackReply.text && typeof onChunk === 'function') {
          onChunk(fallbackReply.text, fallbackReply.text, fallbackReply.finishReason);
        }
        return {
          text: fallbackReply.text,
          finishReason: fallbackReply.finishReason,
          aborted: false,
          modelUsed: activeModel,
          fallbackNote,
        };
      } catch (fallbackErr) {
        if (fallbackErr?.name === 'AbortError') {
          return { text: '', finishReason: 'ABORTED', aborted: true, modelUsed: activeModel, fallbackNote };
        }
        throw fallbackErr;
      }
    }
  }

  const apiMsg = extractGeminiErrorMessage(attempt.resp, attempt.rawErr, apiKey);
  const errInfo = formatGeminiError(attempt.status, apiMsg, attempt.cleanModel || activeModel, apiKey);
  const e = new Error(errInfo.text);
  e.status = attempt.status;
  e.needsSettings = errInfo.needsSettings;
  throw e;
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
      contents: [{ role: 'user', parts: [{ text: 'OK' }] }],
      maxOutputTokens: 16,
      temperature: 0,
      thinkingBudget: supportsThinkingBudget(modelId) ? 0 : null,
      allowEmptyCandidateText: true,
    });

  try {
    await pingModel(form.model);
    setAiTestStatus(`Koneksi berhasil! Model "${form.model}" siap digunakan.`, 'success');
    showToast('Koneksi Gemini API berhasil!', 'success');
  } catch (err) {
    if (err.status === 404) {
      setAiTestStatus(
        `${err.message} — Memuat daftar model aktif untuk API key kamu...`,
        'info'
      );
      try {
        const models = await fetchAvailableGeminiModels(form.apiKey);
        const bestModel = pickBestAvailableModel(models) || models[0].id;
        const fallbackModel = populateAiModelSelect(models, bestModel, {
          autoFallbackToFirst: true,
          fromCache: false,
        });
        setAiTestStatus(`Mencoba ulang koneksi dengan model "${fallbackModel}"...`, 'info');
        await pingModel(fallbackModel);
        setAiTestStatus(
          `Model "${form.model}" tidak tersedia (HTTP 404), otomatis beralih ke "${fallbackModel}" dan koneksi berhasil! Klik Simpan untuk menyimpan pilihan.`,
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
  const stopBtn = document.getElementById('btnStopAiAudit');

  if (!loadEl) return;

  const hasResult = Boolean(state.aiAuditMarkdown);
  // Hide initial loading bar once streamed text has started rendering
  loadEl.classList.toggle('hidden', !state.aiLoading || hasResult);

  if (runBtn) runBtn.disabled = state.aiLoading;
  setButtonVisibility(stopBtn, state.aiLoading);
  if (runLbl) {
    runLbl.textContent = state.aiLoading
      ? 'Menulis...'
      : hasResult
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

  emptyEl.classList.toggle('hidden', state.aiLoading || hasResult);
  resWrap.classList.toggle('hidden', !hasResult);

  if (hasResult) {
    const truncatedNotice =
      !state.aiLoading && state.aiAuditFinishReason === 'MAX_TOKENS' ? renderMaxTokensNotice('audit') : '';
    const stoppedNote =
      !state.aiLoading && state.aiAuditFinishReason === 'ABORTED'
        ? '<p class="mt-3 pt-2 border-t border-[var(--border-hairline)] text-[11px] muted italic">Generasi dihentikan sebelum selesai.</p>'
        : '';
    const backupNote = !state.aiLoading ? renderBackupModelNote(state.aiAuditMeta?.fallbackNote || '') : '';
    resEl.innerHTML = renderSafeAiMarkdown(state.aiAuditMarkdown) + truncatedNotice + stoppedNote + backupNote;
    if (state.aiAuditMeta) {
      const toneLbl = state.aiAuditMeta.tone === 'profesional' ? 'Profesional' : 'Santai';
      const modeLbl = state.aiAuditMeta.speedMode === 'deep' ? 'Mendalam' : 'Cepat & Tajam';
      metaTxt.textContent = state.aiLoading
        ? `Menulis real-time • ${state.aiAuditMeta.model} • ${modeLbl}...`
        : `Audit AI • ${state.aiAuditMeta.model} • ${modeLbl} • ${toneLbl}`;
      tsEl.textContent = state.aiAuditMeta.timestamp;
    }
  } else {
    resEl.innerHTML = '';
  }

  updateAiFilterStaleState();
  refreshIcons();
}

export async function runAiFullAudit({ forceRefresh = false } = {}) {
  if (state.aiLoading) return;
  if (!state.hasData || !state.filteredRecords.length) {
    showToast('Tidak ada data terfilter untuk dianalisa AI.', 'error');
    return;
  }

  const cfg = loadAiConfig();
  const filterSig = getAiFilterSignature();

  // Memory cache hit: avoid redundant API calls when filters haven't changed unless user explicitly clicks Analisa Ulang
  if (!forceRefresh && state.aiAuditCache && state.aiAuditCache[filterSig]) {
    const cached = state.aiAuditCache[filterSig];
    state.aiAuditMarkdown = cached.markdown;
    state.aiAuditFinishReason = cached.finishReason || '';
    state.aiAuditMeta = cached.meta;
    state.aiAuditFilterSig = cached.filterSig;
    state.aiError = '';
    state.aiErrorNeedsSettings = false;
    renderAiAdvisorUi();
    showToast('Menampilkan hasil audit tersimpan untuk filter ini.', 'info');
    return;
  }

  if (!cfg.apiKey) {
    showToast('Set API Key Gemini terlebih dahulu di Pengaturan AI.', 'info');
    openAiSettingsModal();
    return;
  }

  const payload = buildAiContextPayload(state.filteredRecords);
  const auditPrompt = [
    'Lakukan AUDIT LENGKAP terhadap data laporan affiliate yang sudah tersedia di system instruction.',
    'Langsung mulai dari heading pertama tanpa salam pembuka dan tanpa kalimat penutup basa-basi.',
    'Susun dalam TEPAT 4 bagian berikut yang padat, tajam, dan mudah dibaca di layar HP:',
    '### 1. Kesehatan Komisi & Estimasi Arus Kas',
    '- Bandingkan komisi sudah cair (`paidCommission`) vs estimasi pending (`processingEstimate` + `unpaidEstimate`) secara terpisah, beserta rasio cair/pending.',
    '- Proyeksikan kapan dana pending berpotensi masuk memakai angka `cashflowWindow` (median, rata-rata, tercepat, terlama hari cair).',
    '### 2. Kebocoran Komisi & Risiko Tersembunyi',
    '- Bedah penyumbang terbesar komisi hangus/gagal (`cancellationHotspots` & `topIneligibleLeakage`) dengan sebut nama produk, toko, persentase gagal, dan nominal estimasi hangus.',
    '- Analisa bahaya ketergantungan pada 1 video atau 1 produk dari `concentrationRisk`, serta soroti pesanan tidak langsung (`indirectStats`) jika ada.',
    '### 3. Efisiensi Produk & Pola Jam Pembeli',
    '- Bandingkan produk cuan per unit tinggi vs volume besar margin tipis menggunakan `efficiencyComparison`.',
    '- Berikan rekomendasi jam tayang/upload spesifik berdasarkan jam puncak & hari puncak checkout (`timePatterns`).',
    '### 4. Rencana Eksekusi Konkret Minggu Ini',
    '- Tulis 3–4 langkah prioritas yang langsung bisa dipraktikkan kreator: sebut spesifik nama produk, nama toko, ID konten, jam posting, dan ide angle/hook konten konkret.',
  ].join('\n');

  const controller = new AbortController();
  activeAuditAbortController = controller;

  state.aiLoading = true;
  state.aiError = '';
  state.aiErrorNeedsSettings = false;
  state.aiAuditMarkdown = '';
  state.aiAuditFinishReason = '';
  state.aiAuditMeta = {
    model: cfg.model,
    tone: cfg.tone,
    speedMode: cfg.speedMode,
    timestamp: formatDateTimeDisplay(new Date()),
  };

  const loadSub = document.getElementById('aiLoadingSubtext');
  const modeLbl = cfg.speedMode === 'deep' ? 'Analisa Mendalam' : 'Cepat & Tajam';
  if (loadSub) {
    loadSub.textContent = `Streaming ${formatNum(payload.meta.rowCount)} baris teragregasi via ${cfg.model} (${modeLbl})...`;
  }
  renderAiAdvisorUi();

  const resEl = document.getElementById('aiAuditResult');
  const resWrap = document.getElementById('aiAuditResultWrap');
  const loadEl = document.getElementById('aiAuditLoading');
  const emptyEl = document.getElementById('aiAuditEmpty');
  const metaTxt = document.getElementById('aiAuditMetaText');

  let userScrolledUp = false;
  let lastWindowY = typeof window !== 'undefined' ? window.scrollY : 0;
  const onUserScroll = () => {
    const curY = window.scrollY;
    if (curY < lastWindowY - 8) userScrolledUp = true;
    lastWindowY = curY;
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', onUserScroll, { passive: true });
  }

  let firstChunkShown = false;
  const streamRenderer = createThrottledStreamRenderer(() => {
    if (!resEl) return;
    if (!firstChunkShown) {
      firstChunkShown = true;
      if (loadEl) loadEl.classList.add('hidden');
      if (emptyEl) emptyEl.classList.add('hidden');
      if (resWrap) resWrap.classList.remove('hidden');
      if (metaTxt) metaTxt.textContent = `Menulis real-time • ${cfg.model} • ${modeLbl}...`;
    }
    resEl.innerHTML = renderSafeAiMarkdown(state.aiAuditMarkdown);
    if (!userScrolledUp && typeof window !== 'undefined') {
      const rect = resEl.getBoundingClientRect();
      const overflow = rect.bottom - window.innerHeight + 36;
      if (overflow > 0 && overflow < 260) {
        window.scrollBy({ top: overflow, behavior: 'auto' });
        lastWindowY = window.scrollY;
      }
    }
  }, 50);

  let activeAuditModel = cfg.model;

  try {
    const thinkingBudget = resolveThinkingBudget(cfg.model, cfg.speedMode, 'audit');
    const reply = await callGeminiStreamApi({
      apiKey: cfg.apiKey,
      model: cfg.model,
      systemPrompt: buildAiSystemPromptWithData(cfg.tone, payload),
      contents: [{ role: 'user', parts: [{ text: auditPrompt }] }],
      maxOutputTokens: 8192,
      temperature: 0.65,
      thinkingBudget,
      speedMode: cfg.speedMode,
      taskType: 'audit',
      signal: controller.signal,
      onModelRecovered: (newModel, switched) => {
        activeAuditModel = newModel;
        if (state.aiAuditMeta) state.aiAuditMeta.model = newModel;
        if (switched) {
          showToast(`Model otomatis beralih ke ${newModel} (tersedia di API key kamu).`, 'info');
        }
      },
      onStatusUpdate: (statusText) => {
        if (loadSub) loadSub.textContent = statusText;
        if (metaTxt && firstChunkShown) metaTxt.textContent = statusText;
      },
      onChunk: (accumulatedText) => {
        state.aiAuditMarkdown = accumulatedText;
        streamRenderer.schedule();
      },
    });

    streamRenderer.flush();
    activeAuditModel = reply.modelUsed || activeAuditModel;
    state.aiAuditMarkdown = reply.text;
    state.aiAuditFinishReason = reply.finishReason || '';
    state.aiAuditFilterSig = filterSig;
    state.aiAuditMeta = {
      model: activeAuditModel,
      tone: cfg.tone,
      speedMode: cfg.speedMode,
      fallbackNote: reply.fallbackNote || '',
      timestamp: formatDateTimeDisplay(new Date()),
    };

    if (!reply.aborted && reply.text) {
      if (!state.aiAuditCache) state.aiAuditCache = {};
      state.aiAuditCache[filterSig] = {
        markdown: reply.text,
        finishReason: state.aiAuditFinishReason,
        meta: state.aiAuditMeta,
        filterSig,
      };
      showToast('Audit AI selesai!', 'success');
    } else if (reply.aborted) {
      showToast('Generasi audit AI dihentikan.', 'info');
    }
  } catch (err) {
    streamRenderer.cancel();
    if (err?.name === 'AbortError') {
      state.aiAuditFinishReason = state.aiAuditMarkdown ? 'ABORTED' : '';
      showToast('Generasi audit AI dihentikan.', 'info');
    } else {
      state.aiError = err.message || 'Gagal menjalankan audit AI.';
      state.aiErrorNeedsSettings = Boolean(err.needsSettings);
      showToast(state.aiError, 'error');
    }
  } finally {
    streamRenderer.cancel();
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', onUserScroll);
    }
    if (activeAuditAbortController === controller) {
      activeAuditAbortController = null;
    }
    state.aiLoading = false;
    setButtonVisibility(document.getElementById('btnStopAiAudit'), false);
    const runBtn = document.getElementById('btnRunAiAudit');
    if (runBtn) runBtn.disabled = false;
    renderAiAdvisorUi();
  }
}

export function renderAiChatUi() {
  const box = document.getElementById('aiChatMessages');
  const sendBtn = document.getElementById('btnSendAiChat');
  const stopBtn = document.getElementById('btnStopAiChat');
  const inp = document.getElementById('aiChatInput');
  if (!box) return;

  if (sendBtn) {
    sendBtn.disabled = state.aiChatLoading;
    setButtonVisibility(sendBtn, !state.aiChatLoading);
  }
  setButtonVisibility(stopBtn, state.aiChatLoading);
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
        <div class="flex justify-end chat-bubble-in">
          <div class="max-w-[85%] sm:max-w-[78%] px-3.5 py-2 rounded-xl rounded-br-sm btn-primary text-xs sm:text-[13px] leading-relaxed">
            <p class="whitespace-pre-wrap break-words">${escapeHtml(msg.text)}</p>
            <p class="text-[10px] opacity-60 mt-1 text-right num">${escapeHtml(msg.time || '')}</p>
          </div>
        </div>
      `;
    }

    if (msg.streaming) {
      const statusLabel = msg.statusText || 'AI sedang membedah data & menulis jawaban...';
      const inner = msg.text
        ? renderSafeAiMarkdown(msg.text)
        : `<div class="flex items-center gap-2.5 py-0.5">
             <span class="typing-dots shrink-0" aria-hidden="true"><span></span><span></span><span></span></span>
             <span id="aiChatStreamingStatus" class="muted text-xs">${escapeHtml(statusLabel)}</span>
           </div>`;
      return `
        <div class="flex justify-start chat-bubble-in">
          <div class="max-w-[92%] sm:max-w-[85%] px-3.5 py-2.5 rounded-xl rounded-bl-sm subtle text-xs sm:text-[13px] min-w-0">
            <div class="flex items-center gap-1.5 mb-1.5 text-[10px] font-medium uppercase tracking-wider muted">
              <i data-lucide="sparkles" class="w-3 h-3"></i>
              <span>AI Insights</span>
              <span class="muted font-normal num ml-auto">${escapeHtml(msg.time || '')}</span>
            </div>
            <div id="aiChatStreamingBody" class="ai-markdown-body min-w-0">${inner}</div>
          </div>
        </div>
      `;
    }

    const truncatedNotice = msg.finishReason === 'MAX_TOKENS' ? renderMaxTokensNotice('chat') : '';
    const abortedNote =
      msg.finishReason === 'ABORTED'
        ? '<p class="mt-2 pt-1.5 border-t border-[var(--border-hairline)] text-[11px] muted italic">Jawaban dihentikan.</p>'
        : '';
    const backupNote = renderBackupModelNote(msg.fallbackNote || '');
    const scopeLine = msg.scopeLabel
      ? `<p class="mt-2 pt-1.5 border-t border-[var(--border-hairline)] text-[10px] subtle-txt truncate">${escapeHtml(msg.scopeLabel)}</p>`
      : '';
    return `
      <div class="flex justify-start chat-bubble-in">
        <div class="max-w-[92%] sm:max-w-[85%] px-3.5 py-2.5 rounded-xl rounded-bl-sm subtle text-xs sm:text-[13px] min-w-0">
          <div class="flex items-center gap-1.5 mb-1.5 text-[10px] font-medium uppercase tracking-wider muted">
            <i data-lucide="sparkles" class="w-3 h-3"></i>
            <span>AI Insights</span>
            <span class="muted font-normal num ml-auto">${escapeHtml(msg.time || '')}</span>
          </div>
          <div class="ai-markdown-body min-w-0">${renderSafeAiMarkdown(msg.text)}</div>
          ${truncatedNotice}
          ${abortedNote}
          ${backupNote}
          ${scopeLine}
        </div>
      </div>
    `;
  });

  const wasNearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 64 || state.aiChatHistory.length <= 2;
  box.innerHTML = bubbles.join('');
  if (wasNearBottom) {
    box.scrollTop = box.scrollHeight;
  }
  refreshIcons();
}

export async function sendAiChatMessage(promptText, { auditContext = '' } = {}) {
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

  const recentHistory = state.aiChatHistory.filter((m) => !m.streaming && m.text).slice(-12);
  const payload = buildAiContextPayload(state.filteredRecords);
  const queryContext = buildChatQueryContext(question, state.filteredRecords, state.records, recentHistory);
  const scopeLabel = queryContext?._scopeLabel || `Cakupan: filter aktif • ${formatNum(state.filteredRecords.length)} baris`;
  let cleanQueryContext = queryContext;
  if (queryContext && '_scopeLabel' in queryContext) {
    cleanQueryContext = { ...queryContext };
    delete cleanQueryContext._scopeLabel;
  }
  const outgoingUserPrompt = cleanQueryContext
    ? `${question}\n\n[DATA KHUSUS PERTANYAAN INI]\n${JSON.stringify(cleanQueryContext)}`
    : question;

  const streamingMsg = {
    role: 'model',
    text: '',
    time: nowTime,
    finishReason: '',
    fallbackNote: '',
    statusText: '',
    scopeLabel,
    streaming: true,
  };

  state.aiChatHistory.push({ role: 'user', text: question, time: nowTime });
  state.aiChatHistory.push(streamingMsg);
  state.aiChatLoading = true;
  renderAiChatUi();

  // Force scroll to bottom right when user sends a new question
  const chatBox = document.getElementById('aiChatMessages');
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;

  const auditTurns = auditContext
    ? [
        {
          role: 'user',
          parts: [{ text: 'Lakukan audit lengkap performa affiliate berdasarkan data JSON di system instruction.' }],
        },
        {
          role: 'model',
          parts: [{ text: auditContext }],
        },
      ]
    : [];

  // Data payload lives once in systemInstruction (minified) instead of repeating in chat turns
  const contents = [
    ...auditTurns,
    ...recentHistory.map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    })),
    {
      role: 'user',
      parts: [{ text: outgoingUserPrompt }],
    },
  ];

  const controller = new AbortController();
  activeChatAbortController = controller;

  const streamRenderer = createThrottledStreamRenderer(() => {
    const box = document.getElementById('aiChatMessages');
    const bodyEl = document.getElementById('aiChatStreamingBody');
    if (!box || !bodyEl) return;
    const isNearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 48;
    bodyEl.innerHTML = renderSafeAiMarkdown(streamingMsg.text);
    if (isNearBottom) {
      box.scrollTop = box.scrollHeight;
    }
  }, 50);

  try {
    const thinkingBudget = resolveThinkingBudget(cfg.model, cfg.speedMode, 'chat');
    const chatSystemPayload = buildChatSystemPayload(payload, cleanQueryContext);
    const reply = await callGeminiStreamApi({
      apiKey: cfg.apiKey,
      model: cfg.model,
      systemPrompt: buildAiSystemPromptWithData(cfg.tone, chatSystemPayload, 'chat'),
      contents,
      maxOutputTokens: 8192,
      temperature: 0.65,
      thinkingBudget,
      speedMode: cfg.speedMode,
      taskType: 'chat',
      signal: controller.signal,
      onModelRecovered: (newModel, switched) => {
        if (switched) {
          showToast(`Model otomatis beralih ke ${newModel} (tersedia di API key kamu).`, 'info');
        }
      },
      onStatusUpdate: (statusText) => {
        streamingMsg.statusText = statusText;
        const statusEl = document.getElementById('aiChatStreamingStatus');
        if (statusEl) statusEl.textContent = statusText;
      },
      onChunk: (accumulatedText) => {
        streamingMsg.text = accumulatedText;
        streamRenderer.schedule();
      },
    });

    streamRenderer.flush();
    streamingMsg.streaming = false;
    streamingMsg.time = nowStamp();
    streamingMsg.text = reply.text;
    streamingMsg.finishReason = reply.finishReason || '';
    streamingMsg.fallbackNote = reply.fallbackNote || '';

    if (reply.aborted) {
      if (!streamingMsg.text) {
        const idx = state.aiChatHistory.indexOf(streamingMsg);
        if (idx !== -1) state.aiChatHistory.splice(idx, 1);
      }
      showToast('Jawaban AI dihentikan.', 'info');
    }
  } catch (err) {
    streamRenderer.cancel();
    streamingMsg.streaming = false;
    if (err?.name === 'AbortError') {
      streamingMsg.finishReason = 'ABORTED';
      if (!streamingMsg.text) {
        const idx = state.aiChatHistory.indexOf(streamingMsg);
        if (idx !== -1) state.aiChatHistory.splice(idx, 1);
      }
      showToast('Jawaban AI dihentikan.', 'info');
    } else {
      const errMsg = err.message || 'Gagal mendapatkan jawaban dari Gemini API.';
      streamingMsg.text = `**Kendala Koneksi AI:** ${errMsg}`;
      streamingMsg.finishReason = '';
      streamingMsg.fallbackNote = '';
      showToast(errMsg, 'error');
    }
  } finally {
    streamRenderer.cancel();
    if (activeChatAbortController === controller) {
      activeChatAbortController = null;
    }
    state.aiChatLoading = false;
    setButtonVisibility(document.getElementById('btnStopAiChat'), false);
    const sendBtn = document.getElementById('btnSendAiChat');
    if (sendBtn) sendBtn.disabled = false;
    setButtonVisibility(sendBtn, true);
    const inp = document.getElementById('aiChatInput');
    if (inp) inp.disabled = false;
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

  document.getElementById('aiSpeedModeQuickToggle')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.ai-speed-toggle-btn');
    if (!btn) return;
    const nextMode = btn.dataset.speedMode === 'deep' ? 'deep' : 'balanced';
    const cfg = loadAiConfig();
    if (cfg.speedMode === nextMode) return;
    saveAiConfig({ ...cfg, speedMode: nextMode });
    updateAiConnectionUi();
    showToast(
      nextMode === 'deep'
        ? 'Mode Analisa Mendalam aktif (thinking penuh).'
        : 'Mode Cepat & Tajam aktif (thinking seimbang).',
      'info'
    );
  });

  document.getElementById('btnRefreshAiModels')?.addEventListener('click', handleRefreshAiModels);
  document.getElementById('btnTestAiConn')?.addEventListener('click', testAiConnection);
  document.getElementById('btnSaveAiConfig')?.addEventListener('click', handleSaveAiConfig);
  document.getElementById('btnClearAiKey')?.addEventListener('click', handleClearAiKey);

  document.getElementById('btnRunAiAudit')?.addEventListener('click', () => {
    const isAlreadyAuditedForCurrentFilter =
      Boolean(state.aiAuditMarkdown) && state.aiAuditFilterSig === getAiFilterSignature();
    runAiFullAudit({ forceRefresh: isAlreadyAuditedForCurrentFilter });
  });
  document.getElementById('btnRerunAiFromBadge')?.addEventListener('click', () => {
    runAiFullAudit({ forceRefresh: true });
  });
  document.getElementById('btnStopAiAudit')?.addEventListener('click', () => {
    if (activeAuditAbortController) {
      activeAuditAbortController.abort();
    }
  });
  document.getElementById('btnStopAiChat')?.addEventListener('click', () => {
    if (activeChatAbortController) {
      activeChatAbortController.abort();
    }
  });

  document.getElementById('btnResetAiChat')?.addEventListener('click', () => {
    if (activeChatAbortController) {
      activeChatAbortController.abort();
      activeChatAbortController = null;
    }
    state.aiChatHistory = [];
    state.aiChatLoading = false;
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

  const handleContinueTruncated = (e) => {
    const btn = e.target.closest('.ai-continue-btn');
    if (!btn || state.aiChatLoading) return;
    const source = btn.dataset.continueSource || 'chat';
    sendAiChatMessage(AI_CONTINUE_PROMPT, {
      auditContext: source === 'audit' ? state.aiAuditMarkdown : '',
    });
    document.getElementById('aiChatMessages')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  document.getElementById('aiAuditResult')?.addEventListener('click', handleContinueTruncated);
  document.getElementById('aiChatMessages')?.addEventListener('click', handleContinueTruncated);
}
