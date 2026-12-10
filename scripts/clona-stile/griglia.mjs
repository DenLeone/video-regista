// Fase 2 Clonatore di Stili — Griglia righello 100px, crop testo 2x, contact sheet JPEG anti-413 e side-by-side.
// Legge le zone tassative da `zone.json` (fonte unica). Solo sharp + SVG vettoriale (zero dipendenze Python).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ZONE = JSON.parse(fs.readFileSync(path.join(ROOT, 'zone.json'), 'utf8'));

export const GRID_WIDTH = 1080;
export const GRID_HEIGHT = 1920;
export const GRID_STEP = 100;
export const MAX_JPEG_BYTES = 800 * 1024;

function escSvg(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generaSvgGriglia({ width = GRID_WIDTH, height = GRID_HEIGHT, banner = '' } = {}) {
  const sx0 = ZONE.sicura.x0;
  const sx1 = ZONE.sicura.x1;
  const sy0 = ZONE.sicura.y0;
  const sy1 = ZONE.sicura.y1;
  const tx0 = ZONE.tasti.x0;
  const ty0 = ZONE.tasti.y0;

  const lines = [];
  const labels = [];

  for (let x = 0; x <= width; x += GRID_STEP) {
    const major = x % 500 === 0;
    if (x > 0 && x < width) {
      lines.push(
        `<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="#FFFFFF" stroke-opacity="${major ? 0.36 : 0.2}" stroke-width="${major ? 1.5 : 1}" />`,
      );
    }
    if (x < width) {
      const boxW = x >= 1000 ? 48 : x >= 100 ? 40 : 28;
      const lx = Math.min(width - boxW - 2, x + 3);
      const ly = banner ? 56 : 6;
      labels.push(
        `<rect x="${lx}" y="${ly}" width="${boxW}" height="22" rx="4" fill="#000000" fill-opacity="0.76" />` +
          `<text x="${lx + boxW / 2}" y="${ly + 16}" text-anchor="middle" font-family="monospace, sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">${x}</text>`,
      );
    }
  }

  for (let y = 0; y <= height; y += GRID_STEP) {
    const major = y % 500 === 0;
    if (y > 0 && y < height) {
      lines.push(
        `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="#FFFFFF" stroke-opacity="${major ? 0.36 : 0.2}" stroke-width="${major ? 1.5 : 1}" />`,
      );
    }
    if (y >= 100 && y < height) {
      const boxW = y >= 1000 ? 48 : 40;
      const ly = Math.max(banner ? 82 : 32, y - 11);
      labels.push(
        `<rect x="4" y="${ly}" width="${boxW}" height="22" rx="4" fill="#000000" fill-opacity="0.76" />` +
          `<text x="${4 + boxW / 2}" y="${ly + 16}" text-anchor="middle" font-family="monospace, sans-serif" font-size="14" font-weight="700" fill="#FFFFFF">${y}</text>`,
      );
    }
  }

  const zoneOverlay = [
    `<rect x="${sx0}" y="${sy0}" width="${sx1 - sx0}" height="${sy1 - sy0}" fill="none" stroke="#00E5FF" stroke-opacity="0.72" stroke-width="2" stroke-dasharray="10 8" />`,
    `<line x1="${tx0}" y1="${ty0}" x2="${tx0}" y2="${sy1}" stroke="#F5B041" stroke-opacity="0.82" stroke-width="2" stroke-dasharray="8 6" />`,
    `<line x1="${sx0}" y1="${ty0}" x2="${sx1}" y2="${ty0}" stroke="#F5B041" stroke-opacity="0.6" stroke-width="1.5" stroke-dasharray="8 6" />`,
    `<rect x="${sx0 + 6}" y="${sy0 + 6}" width="176" height="22" rx="4" fill="#000000" fill-opacity="0.72" />`,
    `<text x="${sx0 + 14}" y="${sy0 + 21}" font-family="monospace, sans-serif" font-size="13" font-weight="700" fill="#00E5FF">SAFE x${sx0}-${sx1} y${sy0}-${sy1}</text>`,
    `<rect x="${tx0 - 116}" y="${ty0 + 6}" width="110" height="22" rx="4" fill="#000000" fill-opacity="0.72" />`,
    `<text x="${tx0 - 61}" y="${ty0 + 21}" text-anchor="middle" font-family="monospace, sans-serif" font-size="13" font-weight="700" fill="#F5B041">UI x${tx0} y${ty0}</text>`,
  ].join('\n');

  const bannerOverlay = banner
    ? `<rect x="0" y="0" width="${width}" height="48" fill="#000000" fill-opacity="0.82" />` +
      `<text x="${width / 2}" y="33" text-anchor="middle" font-family="sans-serif" font-size="28" font-weight="800" letter-spacing="4" fill="#FFFFFF">${escSvg(banner)}</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
${lines.join('\n')}
${zoneOverlay}
${labels.join('\n')}
${bannerOverlay}
</svg>`;
}

export async function applicaGrigliaRighello(inputPng, outputPng, opz = {}) {
  fs.mkdirSync(path.dirname(path.resolve(outputPng)), { recursive: true });
  const img = sharp(inputPng);
  const meta = await img.metadata();
  const width = meta.width || GRID_WIDTH;
  const height = meta.height || GRID_HEIGHT;
  const svg = Buffer.from(generaSvgGriglia({ width, height, banner: opz.banner || '' }));

  await sharp(inputPng)
    .composite([{ input: svg, top: 0, left: 0 }])
    .png({ compressionLevel: 6 })
    .toFile(outputPng);

  return { width, height, outputPng };
}

export async function estraiCropTesto(inputPng, outputPng) {
  fs.mkdirSync(path.dirname(path.resolve(outputPng)), { recursive: true });
  const meta = await sharp(inputPng).metadata();
  const w = meta.width || GRID_WIDTH;
  const h = meta.height || GRID_HEIGHT;

  const clampRegion = (left, top, width, height) => {
    const l = Math.max(0, Math.min(w - 16, Math.round(left)));
    const t = Math.max(0, Math.min(h - 16, Math.round(top)));
    const cw = Math.max(16, Math.min(w - l, Math.round(width)));
    const ch = Math.max(16, Math.min(h - t, Math.round(height)));
    return { left: l, top: t, width: cw, height: ch };
  };

  // Fascia hook/titolo (y 240..630) e fascia sottotitoli (y 1080..1440)
  const hookRegion = clampRegion(ZONE.sicura.x0, ZONE.sicura.y0, ZONE.sicura.x1 - ZONE.sicura.x0, 390);
  const subRegion = clampRegion(ZONE.sicura.x0, 1080, ZONE.tasti.x0 - ZONE.sicura.x0, 360);

  const hookZoom = await sharp(inputPng)
    .extract(hookRegion)
    .resize(hookRegion.width * 2, hookRegion.height * 2, { kernel: 'lanczos3' })
    .png()
    .toBuffer();

  const subZoom = await sharp(inputPng)
    .extract(subRegion)
    .resize(subRegion.width * 2, subRegion.height * 2, { kernel: 'lanczos3' })
    .png()
    .toBuffer();

  const canvasW = Math.max(hookRegion.width * 2, subRegion.width * 2);
  const headerH = 44;
  const gap = 16;
  const hookTop = headerH;
  const subHeaderTop = hookTop + hookRegion.height * 2 + gap;
  const subTop = subHeaderTop + headerH;
  const canvasH = subTop + subRegion.height * 2;

  const ticks = [];
  for (let px = 0; px <= hookRegion.width; px += 100) {
    const xScaled = px * 2;
    ticks.push(
      `<line x1="${xScaled}" y1="${hookTop}" x2="${xScaled}" y2="${hookTop + 14}" stroke="#00E5FF" stroke-width="2" />` +
        `<text x="${Math.min(canvasW - 32, xScaled + 4)}" y="${hookTop + 26}" font-family="monospace, sans-serif" font-size="16" font-weight="700" fill="#00E5FF">${px}px</text>`,
    );
  }
  for (let px = 0; px <= subRegion.width; px += 100) {
    const xScaled = px * 2;
    ticks.push(
      `<line x1="${xScaled}" y1="${subTop}" x2="${xScaled}" y2="${subTop + 14}" stroke="#F5B041" stroke-width="2" />` +
        `<text x="${Math.min(canvasW - 32, xScaled + 4)}" y="${subTop + 26}" font-family="monospace, sans-serif" font-size="16" font-weight="700" fill="#F5B041">${px}px</text>`,
    );
  }

  const overlaySvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}">
      <rect x="0" y="0" width="${canvasW}" height="${headerH}" fill="#141416" />
      <text x="20" y="30" font-family="monospace, sans-serif" font-size="22" font-weight="700" fill="#FFFFFF">HOOK / TITOLO · 2x (x ${hookRegion.left}–${hookRegion.left + hookRegion.width}, y ${hookRegion.top}–${hookRegion.top + hookRegion.height})</text>
      <rect x="0" y="${subHeaderTop}" width="${canvasW}" height="${headerH}" fill="#141416" />
      <text x="20" y="${subHeaderTop + 30}" font-family="monospace, sans-serif" font-size="22" font-weight="700" fill="#F5B041">SOTTOTITOLI · 2x (x ${subRegion.left}–${subRegion.left + subRegion.width}, y ${subRegion.top}–${subRegion.top + subRegion.height})</text>
      ${ticks.join('\n')}
    </svg>`,
  );

  await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 4,
      background: { r: 12, g: 12, b: 14, alpha: 1 },
    },
  })
    .composite([
      { input: hookZoom, left: 0, top: hookTop },
      { input: subZoom, left: 0, top: subTop },
      { input: overlaySvg, left: 0, top: 0 },
    ])
    .png({ compressionLevel: 6 })
    .toFile(outputPng);

  return { width: canvasW, height: canvasH, outputPng };
}

async function renderSideBySideBuffer(origPng, clonePng) {
  const renderPanel = async (pngPath, banner) => {
    const resized = await sharp(pngPath)
      .resize(GRID_WIDTH, GRID_HEIGHT, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 1 } })
      .png()
      .toBuffer();
    const svg = Buffer.from(generaSvgGriglia({ width: GRID_WIDTH, height: GRID_HEIGHT, banner }));
    return sharp(resized)
      .composite([{ input: svg, left: 0, top: 0 }])
      .png()
      .toBuffer();
  };

  const [leftBuf, rightBuf] = await Promise.all([
    renderPanel(origPng, 'ORIGINALE'),
    renderPanel(clonePng, 'CLONE'),
  ]);

  const dividerSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${GRID_WIDTH * 2}" height="${GRID_HEIGHT}">
      <line x1="${GRID_WIDTH}" y1="0" x2="${GRID_WIDTH}" y2="${GRID_HEIGHT}" stroke="#F5B041" stroke-width="4" />
    </svg>`,
  );

  return sharp({
    create: {
      width: GRID_WIDTH * 2,
      height: GRID_HEIGHT,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 1 },
    },
  })
    .composite([
      { input: leftBuf, left: 0, top: 0 },
      { input: rightBuf, left: GRID_WIDTH, top: 0 },
      { input: dividerSvg, left: 0, top: 0 },
    ]);
}

export async function componiSideBySide(origPng, clonePng, outputPng) {
  fs.mkdirSync(path.dirname(path.resolve(outputPng)), { recursive: true });
  const pipeline = await renderSideBySideBuffer(origPng, clonePng);
  await pipeline.png({ compressionLevel: 6 }).toFile(outputPng);
  return { width: GRID_WIDTH * 2, height: GRID_HEIGHT, outputPng };
}

async function encodeJpegUnderBudget(pngBuffer, outputJpg, { quality = 82, maxBytes = MAX_JPEG_BYTES, targetWidth = null } = {}) {
  const qualities = [quality, Math.min(quality - 8, 72), 62, 52, 44].filter((q, idx, arr) => q >= 40 && arr.indexOf(q) === idx);
  let baseBuf = pngBuffer;
  if (targetWidth) {
    baseBuf = await sharp(pngBuffer).resize({ width: targetWidth, withoutEnlargement: true }).png().toBuffer();
  }

  let bestBuf = null;
  let usedQuality = quality;
  for (const q of qualities) {
    const buf = await sharp(baseBuf).jpeg({ quality: q, mozjpeg: true, chromaSubsampling: '4:2:0' }).toBuffer();
    bestBuf = buf;
    usedQuality = q;
    if (buf.length <= maxBytes) break;
  }

  // Se ancora sopra budget (es. immagini con moltissima grana), scala leggermente la larghezza
  if (bestBuf && bestBuf.length > maxBytes) {
    const meta = await sharp(baseBuf).metadata();
    const shrinkW = Math.max(640, Math.round((meta.width || 1080) * 0.78));
    bestBuf = await sharp(baseBuf)
      .resize({ width: shrinkW })
      .jpeg({ quality: 68, mozjpeg: true, chromaSubsampling: '4:2:0' })
      .toBuffer();
    usedQuality = 68;
  }

  fs.mkdirSync(path.dirname(path.resolve(outputJpg)), { recursive: true });
  fs.writeFileSync(outputJpg, bestBuf);
  const outMeta = await sharp(bestBuf).metadata();
  return {
    outputJpg,
    width: outMeta.width || 0,
    height: outMeta.height || 0,
    bytes: bestBuf.length,
    quality: usedQuality,
  };
}

// Variante compressa JPEG anti-413 del confronto ORIGINALE | CLONE per il loop Critico di Fase 3.
export async function componiSideBySideJpeg(
  origPng,
  clonePng,
  outputJpg,
  { quality = 82, maxBytes = MAX_JPEG_BYTES, width = 1620 } = {},
) {
  const pipeline = await renderSideBySideBuffer(origPng, clonePng);
  const pngBuf = await pipeline.png({ compressionLevel: 2 }).toBuffer();
  return encodeJpegUnderBudget(pngBuf, outputJpg, { quality, maxBytes, targetWidth: width });
}

// Contact sheet JPEG anti-413 per NVIDIA NIM Vision: raggruppa fino a cols*rows immagini in < 800 KB.
export async function componiContactSheet(
  inputPngs,
  outputJpg,
  {
    cols = 2,
    rows = 2,
    quality = 82,
    maxBytes = MAX_JPEG_BYTES,
    cellWidth = 540,
    cellHeight = 960,
    labels = [],
  } = {},
) {
  const items = (inputPngs || []).filter((p) => p && fs.existsSync(p)).slice(0, cols * rows);
  if (items.length === 0) {
    throw new Error('Nessuna immagine valida fornita a componiContactSheet');
  }

  const actualRows = Math.max(1, Math.min(rows, Math.ceil(items.length / cols)));
  const headerH = 34;
  const gap = 8;
  const totalW = cols * cellWidth + (cols - 1) * gap;
  const totalH = actualRows * (cellHeight + headerH) + (actualRows - 1) * gap;

  const composites = [];
  const svgHeaders = [];

  for (let i = 0; i < items.length; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const left = col * (cellWidth + gap);
    const top = row * (cellHeight + headerH + gap);

    const cellBuf = await sharp(items[i])
      .resize(cellWidth, cellHeight, { fit: 'contain', background: { r: 16, g: 16, b: 20, alpha: 1 } })
      .png()
      .toBuffer();

    composites.push({ input: cellBuf, left, top: top + headerH });

    const label = labels[i] || path.basename(items[i], path.extname(items[i]));
    svgHeaders.push(
      `<rect x="${left}" y="${top}" width="${cellWidth}" height="${headerH}" fill="#141416" />` +
        `<text x="${left + 12}" y="${top + 23}" font-family="monospace, sans-serif" font-size="18" font-weight="700" fill="#F5B041">${escSvg(label)}</text>`,
    );
  }

  const headerSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}">
      ${svgHeaders.join('\n')}
    </svg>`,
  );
  composites.push({ input: headerSvg, left: 0, top: 0 });

  const sheetPng = await sharp({
    create: {
      width: totalW,
      height: totalH,
      channels: 4,
      background: { r: 10, g: 10, b: 12, alpha: 1 },
    },
  })
    .composite(composites)
    .png({ compressionLevel: 2 })
    .toBuffer();

  return encodeJpegUnderBudget(sheetPng, outputJpg, { quality, maxBytes });
}
