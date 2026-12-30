export const STORAGE_THEME_KEY = 'affilitrack_theme_v3';
export const STORAGE_REMEMBER_KEY = 'affilitrack_remember_optin_v3';
export const STORAGE_LAST_REPORT_KEY = 'affilitrack_last_report_v3';
export const STORAGE_AI_CONFIG_KEY = 'affilitrack_ai_config_v3';
export const STORAGE_AI_MODELS_CACHE_KEY = 'affilitrack_ai_models_cache_v3';

export const AI_DEFAULT_MODEL = 'gemini-2.5-flash';
export const AI_PRESET_MODELS = ['gemini-2.5-flash', 'gemini-2.5-pro'];

export const SCHEMA_FIELDS = [
  { key: 'orderId', label: 'ID Pesanan', aliases: ['ID pesanan', 'Order ID', 'No. Pesanan', 'Kode Pesanan'] },
  { key: 'skuId', label: 'ID SKU', aliases: ['ID SKU', 'SKU ID'] },
  { key: 'productName', label: 'Nama Produk', aliases: ['Nama produk', 'Product Name', 'Produk'] },
  { key: 'productId', label: 'ID Produk', aliases: ['ID produk', 'Product ID'] },
  { key: 'price', label: 'Harga Satuan', aliases: ['Harga', 'Price'] },
  { key: 'units', label: 'Unit Terjual', aliases: ['Produk terjual', 'Items sold', 'Quantity', 'Qty', 'Jumlah', 'Unit terjual'] },
  { key: 'refunds', label: 'Unit Refund', aliases: ['Produk yang dikembalikan dananya', 'Items refunded', 'Refunded Quantity', 'Jumlah pengembalian'] },
  { key: 'shopName', label: 'Nama Toko', aliases: ['Nama toko', 'Shop Name', 'Toko'] },
  { key: 'currency', label: 'Mata Uang', aliases: ['Mata uang', 'Currency'] },
  { key: 'status', label: 'Status Pembayaran', aliases: ['Status penyelesaian pembayaran pesanan', 'Order Settlement Status', 'Status pesanan', 'Status'] },
  { key: 'indirect', label: 'Pesanan Tidak Langsung', aliases: ['Tidak Langsung', 'Indirect'] },
  { key: 'contentType', label: 'Jenis Konten', aliases: ['Jenis Konten', 'Content Type'] },
  { key: 'contentId', label: 'ID Konten', aliases: ['ID Konten', 'Content ID'] },
  { key: 'uploadDate', label: 'Upload Date Konten', aliases: ['Upload Date', 'Tanggal Upload', 'Tgl Upload', 'Waktu Upload', 'Video Upload Date', 'Content Upload Date', 'Publish Date', 'Tanggal Publish', 'Tanggal Unggah', 'Waktu Unggah', 'Post Date', 'Tanggal Posting'] },
  { key: 'rateStd', label: 'Rate Komisi Standar', aliases: ['Standar', 'Standard', 'Standard Commission Rate', 'Rate Komisi'] },
  { key: 'gmv', label: 'GMV', aliases: ['GMV', 'Total Pembayaran', 'Nilai Pesanan'] },
  { key: 'estStd', label: 'Est. Komisi Standar', aliases: ['Perkiraan komisi standar', 'Est. Standard Commission', 'Estimasi komisi'] },
  { key: 'estShopAds', label: 'Est. Komisi Iklan Toko', aliases: ['Perkiraan komisi Iklan Toko', 'Est. Shop Ads Commission'] },
  { key: 'estBonus', label: 'Est. Bonus', aliases: ['Perkiraan Bonus', 'Est. Bonus'] },
  { key: 'estPartnerBonus', label: 'Est. Bonus Mitra', aliases: ['Perkiraan Bonus mitra afiliasi', 'Est. Affiliate partner bonus', 'Est. Partner Bonus'] },
  { key: 'actStd', label: 'Komisi Standar Aktual', aliases: ['Komisi standar', 'Standard commission', 'Actual Standard Commission'] },
  { key: 'actShopAds', label: 'Komisi Iklan Toko Aktual', aliases: ['Komisi Iklan Toko', 'Shop Ads commission', 'Actual Shop Ads Commission'] },
  { key: 'actBonus', label: 'Bonus Aktual', aliases: ['Bonus', 'Actual Bonus'] },
  { key: 'actPartnerBonus', label: 'Bonus Mitra Aktual', aliases: ['Bonus mitra afiliasi', 'Affiliate partner bonus'] },
  { key: 'taxIsr', label: 'Pajak ISR', aliases: ['Pajak - ISR', 'ISR'] },
  { key: 'taxIva', label: 'Pajak IVA', aliases: ['Pajak - IVA', 'IVA'] },
  { key: 'taxCedular', label: 'Cedular Tax', aliases: ['cedular_tax', 'CedularTax'] },
  { key: 'taxPit', label: 'Pajak PIT', aliases: ['Pajak - PIT', 'PIT'] },
  { key: 'partnerShare', label: 'Dibagikan ke Mitra', aliases: ['Dibagikan kepada mitra', 'Shared with partner', 'Partner Share'] },
  { key: 'totalFinal', label: 'Total Penghasilan Akhir', aliases: ['Total penghasilan akhir', 'Total Final Earned Amount'] },
  { key: 'orderDate', label: 'Tanggal Pesanan', aliases: ['Tanggal pesanan', 'Order date', 'Order Time', 'Order Created Time', 'Waktu pesanan'] },
  { key: 'settleDate', label: 'Tanggal Pencairan', aliases: ['Tanggal penyelesaian pembayaran komisi', 'Commission settlement date', 'Commission Settlement Time', 'Waktu penyelesaian'] },
];

export const STATUS_META = {
  PAID: {
    label: 'Sudah dibayar',
    color: '#4ade80',
    badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  },
  PROCESSING: {
    label: 'Dalam proses',
    color: '#38bdf8',
    badge: 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20',
  },
  UNPAID: {
    label: 'Belum dibayar',
    color: '#fbbf24',
    badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
  },
  INELIGIBLE: {
    label: 'Tidak memenuhi syarat',
    color: '#fb7185',
    badge: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20',
  },
  FROZEN: {
    label: 'Dibekukan / Ditahan',
    color: '#a78bfa',
    badge: 'bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/20',
  },
  UNKNOWN: {
    label: 'Status Lainnya',
    color: '#71717a',
    badge: 'bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 border-zinc-500/20',
  },
};

export const POTENTIAL_STATUSES = new Set(['PAID', 'PROCESSING', 'UNPAID']);
export const LOST_STATUSES = new Set(['INELIGIBLE', 'FROZEN', 'UNKNOWN']);

export const CAMPAIGN_PREP_CONFIG = {
  major:    { prepDays: 16, endingHours: 24, categoryLabel: 'Mega Campaign' },
  double:   { prepDays: 10, endingHours: 18, categoryLabel: 'Tanggal Kembar' },
  payday:   { prepDays: 5,  endingHours: 24, categoryLabel: 'Rutin Bulanan' },
  flash:    { prepDays: 4,  endingHours: 18, categoryLabel: 'Flash / Global Sale' },
  seasonal: { prepDays: 21, endingHours: 24, categoryLabel: 'Musiman & Libur' },
};

export const CAMPAIGN_STATUS_META = {
  UPCOMING:        { label: 'UPCOMING',        badge: 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-hairline)]', bar: 'bg-zinc-500' },
  START_PROMOTING: { label: 'START PROMOTING', badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20', bar: 'bg-emerald-400' },
  PEAK_PERIOD:     { label: 'PEAK PERIOD',     badge: 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent', bar: 'bg-[var(--accent-primary)]' },
  ENDING_SOON:     { label: 'ENDING SOON',     badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20', bar: 'bg-amber-400' },
  EXPIRED:         { label: 'EXPIRED',         badge: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20', bar: 'bg-rose-400' },
};

export const FALLBACK_HOLIDAYS = [
  { date: '2026-12-25', localName: 'Hari Raya Natal', verified: false },
  { date: '2027-01-01', localName: 'Tahun Baru Masehi', verified: false },
  { date: '2027-02-06', localName: 'Tahun Baru Imlek', verified: false },
  { date: '2027-03-09', localName: 'Hari Suci Nyepi', verified: false },
];
