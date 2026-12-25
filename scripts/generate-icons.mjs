import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Single-source geometric brand mark generator for AffiliTrack Studio.
 * Zero external dependencies (pure Node.js + zlib PNG encoder).
 *
 * Usage:
 *   node scripts/generate-icons.mjs            -> generates public/ web & PWA icons + manifest
 *   node scripts/generate-icons.mjs --android  -> also generates android/app/src/main/res launcher icons
 */

const BG_HEX = '#09090b';
const FG_HEX = '#f4f4f5';
const BG_RGB = [0x09, 0x09, 0x0b];
const FG_RGB = [0xf4, 0xf4, 0xf5];

/**
 * Bespoke AffiliTrack monogram mark (viewBox 0 0 64 64):
 * Architectural geometric "A" with crisp flat apex and an upward-rising
 * tracking bar / negative-space slice representing sales momentum.
 * Fits cleanly inside a ~60% canvas box so squircle/circular Android masks never clip it.
 */
const LEFT_INNER_Y_BOT = 50.0;
const LEFT_INNER_X_BOT = 22.0;
const INNER_APEX_X = 32.0;
const INNER_APEX_Y = 23.0;
const RIGHT_INNER_X_BOT = 42.0;

const xLeftInner = (y) =>
  LEFT_INNER_X_BOT + ((LEFT_INNER_Y_BOT - y) / (LEFT_INNER_Y_BOT - INNER_APEX_Y)) * (INNER_APEX_X - LEFT_INNER_X_BOT);
const xRightInner = (y) =>
  RIGHT_INNER_X_BOT - ((LEFT_INNER_Y_BOT - y) / (LEFT_INNER_Y_BOT - INNER_APEX_Y)) * (RIGHT_INNER_X_BOT - INNER_APEX_X);

// Flush diagonal upward tracking bar connecting the two inner legs with zero pokes
const BAR_L_TOP_Y = 39.2;
const BAR_L_BOT_Y = 45.4;
const BAR_R_TOP_Y = 33.4;
const BAR_R_BOT_Y = 39.6;

// Convex quads guarantee rock-solid winding/coverage in both SVG renderers and our supersampled rasterizer.
const CONVEX_QUADS = [
  // Left angled pillar ascending to crisp flat apex (trimmed cleanly slightly shorter for a subtle dynamic stance)
  [
    [13.0, 50.0],
    [LEFT_INNER_X_BOT, 50.0],
    [INNER_APEX_X, INNER_APEX_Y],
    [27.8, 14.0],
  ],
  // Left upper apex edge join
  [
    [27.8, 14.0],
    [32.0, 14.0],
    [32.0, INNER_APEX_Y + 0.4],
    [29.0, 18.0],
  ],
  // Right angled pillar descending from apex
  [
    [RIGHT_INNER_X_BOT, 50.0],
    [51.0, 50.0],
    [36.2, 14.0],
    [INNER_APEX_X, INNER_APEX_Y],
  ],
  // Right upper apex edge join
  [
    [32.0, 14.0],
    [36.2, 14.0],
    [35.0, 18.0],
    [32.0, INNER_APEX_Y + 0.4],
  ],
  // Crisp upward tracking bar cleanly bridging the inner cavity (with 0.6px bleed inside legs so zero antialias seams)
  [
    [+(xLeftInner(BAR_L_TOP_Y) - 0.6).toFixed(2), BAR_L_TOP_Y],
    [+(xRightInner(BAR_R_TOP_Y) + 0.6).toFixed(2), BAR_R_TOP_Y],
    [+(xRightInner(BAR_R_BOT_Y) + 0.6).toFixed(2), BAR_R_BOT_Y],
    [+(xLeftInner(BAR_L_BOT_Y) - 0.6).toFixed(2), BAR_L_BOT_Y],
  ],
];

// Clean SVG with exact single-source geometric polygons (for favicon.svg)
function buildMarkSvgPaths(fill = FG_HEX) {
  return CONVEX_QUADS.map(
    (pts) => `<polygon points="${pts.map(([x, y]) => `${x},${y}`).join(' ')}" fill="${fill}" />`
  ).join('\n  ');
}

function buildFaviconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="AffiliTrack Studio">
  <rect width="64" height="64" rx="14" fill="${BG_HEX}" />
  ${buildMarkSvgPaths(FG_HEX)}
</svg>
`;
}

// Point-in-convex-polygon test (handles CW or CCW)
function pointInConvexQuad(px, py, pts) {
  let sign = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    const cross = (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
    if (cross !== 0) {
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
  }
  return true;
}

function isInsideMark(x, y) {
  for (const quad of CONVEX_QUADS) {
    if (pointInConvexQuad(x, y, quad)) return true;
  }
  return false;
}

// Signed distance to rounded rectangle centered at (size/2, size/2)
function isInsideRoundedRect(px, py, size, radius) {
  const half = size / 2;
  const qx = Math.abs(px - half) - (half - radius);
  const qy = Math.abs(py - half) - (half - radius);
  const dx = Math.max(qx, 0);
  const dy = Math.max(qy, 0);
  return Math.hypot(dx, dy) + Math.min(Math.max(qx, qy), 0) - radius <= 0;
}

function isInsideCircle(px, py, size) {
  const r = size / 2;
  return (px - r) ** 2 + (py - r) ** 2 <= r * r;
}

// CRC32 for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

/**
 * Renders the brand mark at `size x size` with crisp NxN supersampling.
 * mode:
 *   'square'     -> full matte #09090b canvas with centered white mark
 *   'rounded'    -> rounded-square #09090b icon with transparent corners
 *   'round'      -> circular #09090b icon with transparent corners
 *   'foreground' -> transparent bg, mark scaled for Android adaptive icon safe zone
 */
function renderIconPng(size, { mode = 'square', markScale = 1.0, samples = 6 } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = samples;
  const invS2 = 1 / (s * s);
  const radius = size * 0.22;

  // Map pixel coordinate [0..size] to SVG viewBox [0..64] centered with markScale
  const mapCoord = (v) => {
    const norm = v / size - 0.5;
    return (norm / markScale + 0.5) * 64;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < s; sy++) {
        const py = y + (sy + 0.5) / s;
        const my = mapCoord(py);
        for (let sx = 0; sx < s; sx++) {
          const px = x + (sx + 0.5) / s;
          const mx = mapCoord(px);

          let inBg = true;
          if (mode === 'rounded') inBg = isInsideRoundedRect(px, py, size, radius);
          else if (mode === 'round') inBg = isInsideCircle(px, py, size);
          else if (mode === 'foreground') inBg = false;

          const inFg = isInsideMark(mx, my);

          if (inFg && (inBg || mode === 'foreground')) {
            rAcc += FG_RGB[0];
            gAcc += FG_RGB[1];
            bAcc += FG_RGB[2];
            aAcc += 255;
          } else if (inBg) {
            rAcc += BG_RGB[0];
            gAcc += BG_RGB[1];
            bAcc += BG_RGB[2];
            aAcc += 255;
          }
        }
      }

      const idx = (y * size + x) * 4;
      const a = Math.round(aAcc * invS2);
      if (a > 0) {
        // Straight (non-premultiplied) RGB recovery for clean edges on transparent modes
        const invA = aAcc > 0 ? 1 / aAcc : 0;
        rgba[idx] = Math.round(rAcc * 255 * invA);
        rgba[idx + 1] = Math.round(gAcc * 255 * invA);
        rgba[idx + 2] = Math.round(bAcc * 255 * invA);
        rgba[idx + 3] = a;
      }
    }
  }
  return encodePngRgba(size, size, rgba);
}

function writeFileEnsureDir(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, data);
}

function generateWebAssets() {
  const pubDir = path.resolve('public');
  writeFileEnsureDir(path.join(pubDir, 'favicon.svg'), buildFaviconSvg());
  writeFileEnsureDir(path.join(pubDir, 'favicon-32x32.png'), renderIconPng(32, { mode: 'rounded', markScale: 1.0, samples: 8 }));
  writeFileEnsureDir(path.join(pubDir, 'apple-touch-icon.png'), renderIconPng(180, { mode: 'square', markScale: 0.94, samples: 4 }));
  writeFileEnsureDir(path.join(pubDir, 'icon-192.png'), renderIconPng(192, { mode: 'square', markScale: 0.94, samples: 4 }));
  writeFileEnsureDir(path.join(pubDir, 'icon-512.png'), renderIconPng(512, { mode: 'square', markScale: 0.94, samples: 3 }));

  const manifest = {
    name: 'AffiliTrack Studio',
    short_name: 'AffiliTrack',
    description: 'Affiliate Analytics & Intelligence Studio untuk menganalisis komisi, GMV, tren penjualan, performa produk & konten, Radar Promo, serta AI Affiliate Advisor.',
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: BG_HEX,
    theme_color: BG_HEX,
    icons: [
      {
        src: './icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: './icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: './favicon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
  writeFileEnsureDir(path.join(pubDir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');
  console.log('Generated web & PWA assets in public/: favicon.svg, favicon-32x32.png, apple-touch-icon.png, icon-192.png, icon-512.png, manifest.webmanifest');
}

function generateAndroidAssets() {
  const resDir = path.resolve('android/app/src/main/res');
  if (!fs.existsSync(resDir)) {
    throw new Error(`Android res directory not found at ${resDir}. Run "npx cap add android" first.`);
  }

  const densities = [
    { name: 'mdpi', legacy: 48, adaptive: 108 },
    { name: 'hdpi', legacy: 72, adaptive: 162 },
    { name: 'xhdpi', legacy: 96, adaptive: 216 },
    { name: 'xxhdpi', legacy: 144, adaptive: 324 },
    { name: 'xxxhdpi', legacy: 192, adaptive: 432 },
  ];

  for (const d of densities) {
    const dir = path.join(resDir, `mipmap-${d.name}`);
    const s = d.legacy <= 72 ? 6 : 4;
    writeFileEnsureDir(path.join(dir, 'ic_launcher.png'), renderIconPng(d.legacy, { mode: 'rounded', markScale: 0.94, samples: s }));
    writeFileEnsureDir(path.join(dir, 'ic_launcher_round.png'), renderIconPng(d.legacy, { mode: 'round', markScale: 0.90, samples: s }));
    // Adaptive foreground uses 108dp canvas where inner safe zone is 66dp (~61%); markScale 0.68 keeps corners strictly inside 33dp radius
    writeFileEnsureDir(path.join(dir, 'ic_launcher_foreground.png'), renderIconPng(d.adaptive, { mode: 'foreground', markScale: 0.68, samples: d.adaptive <= 162 ? 4 : 3 }));
    console.log(`Updated mipmap-${d.name}: ic_launcher.png (${d.legacy}px), ic_launcher_round.png (${d.legacy}px), ic_launcher_foreground.png (${d.adaptive}px)`);
  }

  const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${BG_HEX}</color>
</resources>
`;
  writeFileEnsureDir(path.join(resDir, 'values/ic_launcher_background.xml'), bgXml);

  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
  writeFileEnsureDir(path.join(resDir, 'mipmap-anydpi-v26/ic_launcher.xml'), adaptiveXml);
  writeFileEnsureDir(path.join(resDir, 'mipmap-anydpi-v26/ic_launcher_round.xml'), adaptiveXml);
  console.log('Updated values/ic_launcher_background.xml and mipmap-anydpi-v26/ic_launcher{,_round}.xml');
}

const wantsAndroid = process.argv.includes('--android');
const onlyAndroid = process.argv.includes('--android-only');

if (!onlyAndroid) generateWebAssets();
if (wantsAndroid || onlyAndroid) generateAndroidAssets();
