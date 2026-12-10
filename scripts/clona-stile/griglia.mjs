// Fase 2 Clonatore di Stili — Griglia righello 100px, crop testo 2x e composizione side-by-side.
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

  // Linee verticali ogni 100px (0..1000)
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

  // Linee orizzontali ogni 100px (0..1900)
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

  // Limiti zone.json (tratteggio leggero: x=60, 920, 1020; y=240, 970, 1530)
  const zoneOverlay = [
    // Area sicura esterna (x: 60..1020, y: 240..1530)
    `<rect x="${sx0}" y="${sy0}" width="${sx1 - sx0}" height="${sy1 - sy0}" fill="none" stroke="#00E5FF" stroke-opacity="0.72" stroke-width="2" stroke-dasharray="10 8" />`,
    // Taglio tasti Instagram a destra sotto y=970 (x=920)
    `<line x1="${tx0}" y1="${ty0}" x2="${tx0}" y2="${sy1}" stroke="#F5B041" stroke-opacity="0.82" stroke-width="2" stroke-dasharray="8 6" />`,
    `<line x1="${sx0}" y1="${ty0}" x2="${sx1}" y2="${ty0}" stroke="#F5B041" stroke-opacity="0.6" stroke-width="1.5" stroke-dasharray="8 6" />`,
    // Etichette compatte dei limiti zone.json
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

export async function componiSideBySide(origPng, clonePng, outputPng) {
  fs.mkdirSync(path.dirname(path.resolve(outputPng)), { recursive: true });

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

  await sharp({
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
    ])
    .png({ compressionLevel: 6 })
    .toFile(outputPng);

  return { width: GRID_WIDTH * 2, height: GRID_HEIGHT, outputPng };
}
