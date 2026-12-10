// Verifica: latenza reale del critico con il codice del fix (chiamaNvidiaNim, role vision,
// contact sheet 720 px q78 + 3 filmstrip 720 px q70, timeout 120 s). Immagini sintetiche.
// Repo pubblico: nel log solo modello, status, ms, KB. Mai chiavi.
import sharp from 'sharp';
import { chiamaNvidiaNim } from '../lib/nvidia-nim.mjs';
import { VLM_MAX_WIDTH, VLM_JPEG_QUALITY, CRITICO_TIMEOUT_MS } from './clona.mjs';

async function immagine(width, height, quality) {
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i += 1) raw[i] = (i * 2654435761) % 251;
  const svg = Buffer.from(
    `<svg width="${width}" height="${height}"><text x="40" y="${Math.round(height / 2)}" font-size="${Math.round(width / 9)}" font-weight="900" fill="#fff">MOST POWERFUL</text></svg>`,
  );
  const buf = await sharp(raw, { raw: { width, height, channels: 3 } }).blur(1.2).composite([{ input: svg }])
    .jpeg({ quality, mozjpeg: true }).toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

const sbs = await immagine(VLM_MAX_WIDTH, 1920, VLM_JPEG_QUALITY);
const strips = await Promise.all([0, 1, 2].map(() => immagine(VLM_MAX_WIDTH, 426, 70)));
const prompt = [
  'Sei un critico visivo di motion design. Confronta ORIGINALE (sinistra) e CLONE (destra) nel contact sheet.',
  'Stile attuale: {"subtitles":{"y":1350,"size":96,"color":"#FFFFFF"},"title":{"font":"Inter","weight":900}}',
  'Restituisci SOLO JSON: {"score": 7.5, "summary": "...", "diffs": [{"path":"subtitles.y","current":1350,"target":1440,"reason":"..."}], "unsupportedFeatures": []}',
].join('\n');

const giri = Number(process.env.GIRI || 3);
for (let i = 1; i <= giri; i += 1) {
  const t0 = Date.now();
  try {
    const r = await chiamaNvidiaNim({
      role: 'vision', timeoutMs: CRITICO_TIMEOUT_MS,
      systemPrompt: 'Rispondi esclusivamente con JSON strutturato {score, summary, diffs, unsupportedFeatures}.',
      userPrompt: prompt, images: [sbs, ...strips], responseFormatJson: true,
    });
    console.log(`GIRO ${i}: model=${r.model} latencyMs=${r.latencyMs ?? '-'} totaleMs=${Date.now() - t0} imageKB=${r.imageKB} json=${r.json ? 'sì' : 'no'} score=${r.json?.score ?? '-'} diffs=${r.json?.diffs?.length ?? '-'}`);
    console.log(`GIRO ${i}: tentativi falliti=${JSON.stringify(r.tentativi || [])}`);
  } catch (e) {
    console.log(`GIRO ${i}: ERRORE dopo ${Date.now() - t0} ms: ${String(e.message).slice(0, 160)}`);
  }
}
