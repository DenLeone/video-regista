// Prova dei modelli visivi del Clonatore (critico): per ogni modello misura status, latenza e
// esito con due payload: «pesante» (come il critico di prima: contact sheet 1080 px + filmstrip 1080 px)
// e «leggero» (contact sheet 720 px + filmstrip 720 px). Immagini sintetiche, nessun video vero.
// Repo pubblico: nel log solo modello, status, millisecondi, KB e i primi caratteri dell'errore. Mai chiavi.
import sharp from 'sharp';

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta';
const TIMEOUT_MS = Number(process.env.PROVA_TIMEOUT_MS || 150_000);

const NVIDIA_MODELS = String(
  process.env.PROVA_NVIDIA_MODELS ||
    'nvidia/nemotron-3.5-super-vl-120b-a12b,nvidia/nemotron-3-nano-omni-30b-a3b-reasoning,qwen/qwen3.5-397b-a17b',
)
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);
const GEMINI_MODELS = ['gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];

async function immagine(width, height, quality) {
  // Rumore + testo finto: dimensioni vere, peso da caso peggiore.
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i += 1) raw[i] = (i * 2654435761) % 251;
  const svg = Buffer.from(
    `<svg width="${width}" height="${height}"><text x="40" y="${Math.round(height / 2)}" font-size="${Math.round(width / 9)}" font-weight="900" fill="#fff">MOST POWERFUL</text></svg>`,
  );
  const buf = await sharp(raw, { raw: { width, height, channels: 3 } })
    .blur(1.2)
    .composite([{ input: svg }])
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();
  return { url: `data:image/jpeg;base64,${buf.toString('base64')}`, kb: Math.round(buf.length / 1024), b64: buf.toString('base64') };
}

async function payload(tipo) {
  if (tipo === 'pesante') {
    const sbs = await immagine(1080, 2984, 80);
    const strips = await Promise.all([0, 1, 2].map(() => immagine(1080, 640, 70)));
    return [sbs, ...strips];
  }
  const sbs = await immagine(720, 1990, 78);
  const strips = await Promise.all([0, 1, 2].map(() => immagine(720, 426, 70)));
  return [sbs, ...strips];
}

const PROMPT = [
  'Sei un critico visivo di motion design. Confronta ORIGINALE (sinistra) e CLONE (destra) nel contact sheet.',
  'Restituisci SOLO JSON: {"score": 7.5, "summary": "...", "diffs": [{"path":"subtitles.y","current":1350,"target":1440,"reason":"..."}], "unsupportedFeatures": []}',
].join('\n');

function breve(s) {
  return String(s || '').replace(/\s+/g, ' ').slice(0, 160);
}

async function conTimeout(url, opts) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const t0 = Date.now();
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    const text = await res.text();
    return { status: res.status, ms: Date.now() - t0, text };
  } catch (err) {
    return { status: 0, ms: Date.now() - t0, text: ctrl.signal.aborted ? `timeout ${TIMEOUT_MS}ms` : breve(err?.message) };
  } finally {
    clearTimeout(t);
  }
}

async function provaNvidia(model, imgs, tipo, extra = {}, sistema = 'Rispondi solo con JSON.') {
  const key = String(process.env.NVIDIA_API_KEY || '').trim();
  if (!key) return console.log(`[prova] nvidia ${model} ${tipo}: NVIDIA_API_KEY assente`);
  const kb = imgs.reduce((s, i) => s + i.kb, 0);
  const content = [{ type: 'text', text: PROMPT }, ...imgs.map((i) => ({ type: 'image_url', image_url: { url: i.url } }))];
  const r = await conTimeout(NVIDIA_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: sistema }, { role: 'user', content }],
      temperature: 0.15,
      max_tokens: 4096,
      stream: false,
      response_format: { type: 'json_object' },
      ...extra,
    }),
  });
  let esito = breve(r.text);
  if (r.status === 200) {
    try {
      const p = JSON.parse(r.text);
      const msg = p?.choices?.[0]?.message || {};
      const contenuto = typeof msg.content === 'string' ? msg.content : '';
      const ragion = String(msg.reasoning_content || msg.reasoning || '');
      esito = `finish=${p?.choices?.[0]?.finish_reason} content=${contenuto.length}ch reasoning=${ragion.length}ch tokens=${p?.usage?.prompt_tokens ?? '?'}/${p?.usage?.completion_tokens ?? '?'} json=${/\{[\s\S]*"score"/.test(contenuto) ? 'si' : 'no'}`;
    } catch {
      esito = 'risposta non JSON';
    }
  }
  console.log(`[prova] nvidia ${model} ${tipo} imageKB=${kb} status=${r.status} latencyMs=${r.ms} ${esito}`);
}

async function provaGemini(model, imgs, etichetta, key) {
  const parts = [{ text: PROMPT }, ...imgs.map((i) => ({ inline_data: { mime_type: 'image/jpeg', data: i.b64 } }))];
  const r = await conTimeout(`${GEMINI_URL}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: 2048, responseMimeType: 'application/json' } }),
  });
  const esito = r.status === 200 ? 'ok' : breve(r.text);
  console.log(`[prova] gemini ${model} chiave=${etichetta} status=${r.status} latencyMs=${r.ms} ${esito}`);
}

async function elencoNvidia() {
  const key = String(process.env.NVIDIA_API_KEY || '').trim();
  if (!key) return;
  const r = await conTimeout('https://integrate.api.nvidia.com/v1/models', { headers: { Authorization: `Bearer ${key}` } });
  try {
    const ids = (JSON.parse(r.text).data || []).map((m) => m.id);
    const visivi = ids.filter((id) => /(vl|vision|omni|ocr|qwen3\.5|nemotron|llama-4|gemma-4|kimi)/i.test(id));
    console.log(`[prova] modelli NVIDIA (${ids.length}), visivi/candidati: ${visivi.join(', ')}`);
  } catch {
    console.log(`[prova] elenco modelli NVIDIA: status=${r.status}`);
  }
}

const leggero = await payload('leggero');
const SV = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
for (const giro of ['1', '2']) {
  await provaNvidia(SV, leggero, `noThink-kwargs-${giro}`, { chat_template_kwargs: { enable_thinking: false } });
  await provaNvidia(SV, leggero, `noThink-sistema-${giro}`, {}, '/no_think\nRispondi solo con JSON.');
  await provaNvidia(SV, leggero, `maxTok16k-${giro}`, { max_tokens: 16384 });
  await provaNvidia(SV, leggero, `reasoningBudget-${giro}`, { max_tokens: 8192, chat_template_kwargs: { reasoning_budget: 2048 } });
}
