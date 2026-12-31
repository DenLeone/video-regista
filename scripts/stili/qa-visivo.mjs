// QA visivo prima del render su 4 still della composizione (`ParametricReel`). Dal 31/12 in due stadi, e i fotogrammi (c'è il viso) non escono
// mai dalla macchina: prima andavano a NVIDIA con una chiave di prova, le cui condizioni permettono di riusarli.
// a) controlli deterministici, sempre: fotogrammi neri, vuoti o bruciati, contrasto delle schede, titolo e sottotitoli dentro zone.json;
// b) giudizio di un modello che vede, solo se QA_VISIVO_LOCALE punta a un server privato (Ollama sul PC). Ogni indirizzo pubblico è rifiutato.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { componiContactSheet, MAX_JPEG_BYTES } from '../clona-stile/griglia.mjs';
import { registra } from '../telemetria.mjs';
import { ZONA } from '../zone.mjs';

// contrasto WCAG: le stesse formule di qa-correzioni.mjs, che importa questo file
const lineare = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lumHex = (h) => 0.2126 * lineare(parseInt(h.slice(1, 3), 16)) + 0.7152 * lineare(parseInt(h.slice(3, 5), 16)) + 0.0722 * lineare(parseInt(h.slice(5, 7), 16));
export const contrastoHex = (a, b) => { const [x, y] = [lumHex(a), lumHex(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const CONTRASTO_TESTO = 4.5;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function calcolaFrameQa(durationSec, fps = 30) {
  const totalFrames = Math.max(30, Math.round((Number(durationSec) || 8) * fps));
  const maxIdx = Math.max(1, totalFrames - 1);
  const clampF = (f) => Math.max(0, Math.min(maxIdx, Math.round(f)));
  return [
    { label: '01 · Hook', frame: clampF(Math.min(0.5 * fps, maxIdx * 0.1)) },
    { label: '02 · Sottotitoli', frame: clampF(maxIdx * 0.28) },
    { label: '03 · Card / Metà', frame: clampF(maxIdx * 0.56) },
    { label: '04 · Chiusura', frame: clampF(maxIdx * 0.85) },
  ];
}

function renderStillRemotion({ entryPoint, composition, propsPath, frame, outPng }) {
  const browser = process.env.REMOTION_BROWSER || process.env.CHROME_EXECUTABLE || '';
  execFileSync(
    'npx',
    [
      '--no-install',
      'remotion',
      'still',
      entryPoint,
      composition,
      outPng,
      `--frame=${frame}`,
      `--props=${propsPath}`,
      '--image-format=png',
      '--log=error',
      ...(browser ? [`--browser-executable=${browser}`] : []),
    ],
    { cwd: ROOT, stdio: 'pipe' },
  );
  return outPng;
}

// 11/12 (Step 2): con il pacchetto già pronto i 4 still si fanno con UN solo Chromium (openBrowser + selectComposition una
// volta). Prima erano 4 `npx remotion still`, ognuno col suo avvio di Node, Chromium e composizione: 19,2 s contro 9,7 s
// in locale, PNG identici byte per byte. Se non riesce si torna ai 4 still separati, e lo si scrive nel log.
export async function renderStillsInsieme({ entryPoint, composition, propsPath, targets, scala = 1, scadenza = Infinity }) {
  const { openBrowser, renderStill, selectComposition } = await import('@remotion/renderer');
  const inputProps = JSON.parse(fs.readFileSync(propsPath, 'utf8'));
  const browserExecutable = process.env.REMOTION_BROWSER || process.env.CHROME_EXECUTABLE || null;
  const chromeMode = process.env.REMOTION_CHROME_MODE || undefined;
  const puppeteerInstance = await openBrowser('chrome', { browserExecutable, ...(chromeMode ? { chromeMode } : {}) });
  try {
    const comp = await selectComposition({ serveUrl: entryPoint, id: composition, inputProps, puppeteerInstance, browserExecutable, logLevel: 'error', ...(chromeMode ? { chromeMode } : {}) });
    for (const t of targets) {
      if (Date.now() > scadenza) break; // chi chiama guarda quali file ci sono
      await renderStill({ scale: scala, composition: comp, serveUrl: entryPoint, inputProps, frame: t.frame, output: t.outPng, puppeteerInstance, browserExecutable,
        imageFormat: 'png', overwrite: true, logLevel: 'error', ...(chromeMode ? { chromeMode } : {}) });
    }
  } finally {
    await puppeteerInstance.close({ silent: true }).catch(() => {});
  }
}
// 11/12 (Step 2): il QA è un avviso, non deve tenere il giro (una volta è costato 2:06): 40 s a chiamata e 75 s in tutto per il modello.
export const QA_TIMEOUT_MS = 40_000;
export const QA_BUDGET_MS = 75_000;
export function conBudget(budgetMs, fetchImpl = globalThis.fetch, ora = Date.now) {
  const fine = ora() + budgetMs;
  const fetchB = (url, opt = {}) => {
    const resta = fine - ora();
    if (resta <= 0) {
      const e = new Error(`budget QA visivo di ${Math.round(budgetMs / 1000)} s finito`);
      e.timeout = true;
      return Promise.reject(e);
    }
    const limite = AbortSignal.timeout(resta);
    return fetchImpl(url, { ...opt, signal: opt.signal ? AbortSignal.any([opt.signal, limite]) : limite });
  };
  return { fetchImpl: fetchB };
}
const ePacchetto = (entryPoint) => { try { return fs.existsSync(path.join(entryPoint, 'index.html')); } catch { return false; } };

// ---------- a) controlli locali ----------
/** Un fotogramma già renderizzato: nero, vuoto (una tinta sola) o bruciato. Elenco di problemi, vuoto se va bene */
export async function controllaStill(file) {
  const px = await sharp(file).resize(64, 114, { fit: 'fill' }).greyscale().raw().toBuffer();
  const media = px.reduce((t, v) => t + v, 0) / px.length, dev = Math.sqrt(px.reduce((t, v) => t + (v - media) ** 2, 0) / px.length);
  if (media < 8 && dev < 4) return ['fotogramma nero'];
  if (dev < 1.2) return ['fotogramma vuoto'];
  return px.filter((v) => v > 250).length > 0.6 * px.length ? ['fotogramma bruciato'] : [];
}
/** Quello che si sa dai props, senza guardare: contrasto delle schede, titolo e sottotitoli dentro la zona sicura (9:16) */
export function controllaProps(props) {
  const out = [], s = props?.style, z = ZONA.sicura;
  const hex = (c) => /^#[0-9a-f]{6}/i.test(c || '');
  if (props?.cards?.length && hex(s?.cards?.bgColor) && hex(s?.cards?.textColor)) {
    const c = contrastoHex(s.cards.bgColor, s.cards.textColor);
    if (c < CONTRASTO_TESTO) out.push(`contrasto delle schede ${c.toFixed(1)}:1 (minimo ${CONTRASTO_TESTO})`);
  }
  if ((props?.formato || '9:16') === '9:16') {
    if (props?.hook && s?.hookTitle && (s.hookTitle.y < z.y0 || s.hookTitle.y > z.y1)) out.push('titolo fuori dalla zona sicura');
    if (props?.words?.length && s?.subtitles && (s.subtitles.y < z.y0 || s.subtitles.y > z.y1)) out.push('sottotitoli fuori dalla zona sicura');
  }
  return out;
}

// ---------- b) giudizio di un modello su un server privato ----------
export class RifiutoPrivacy extends Error { constructor(m = 'indirizzo non privato') { super(m); this.name = 'RifiutoPrivacy'; } }
/** Vero solo per questa macchina o la rete di casa. Niente utente o chiave nell'indirizzo */
export function indirizzoPrivato(url) {
  let u; try { u = new URL(url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h === '[::1]' || /^[a-z0-9-]+\.local$/.test(h)) return true;
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  return Boolean(ip) && (ip[1] === '127' || ip[1] === '10' || (ip[1] === '192' && ip[2] === '168') || (ip[1] === '172' && +ip[2] >= 16 && +ip[2] <= 31));
}
async function giudizioLocale({ server, modello = 'gemma4', foglio, formato = '', fetchImpl = globalThis.fetch }) {
  if (!indirizzoPrivato(server)) throw new RifiutoPrivacy();
  const immagine = (await sharp(foglio).resize({ width: 1080, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()).toString('base64');
  const z = ZONA.quattroTerzi, quattroTerzi = formato === '4:3';
  const t0 = Date.now();
  const r = await conBudget(QA_BUDGET_MS, fetchImpl).fetchImpl(`${server.replace(/\/+$/, '')}/api/chat`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(QA_TIMEOUT_MS), headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: modello, stream: false, format: 'json', messages: [
      { role: 'system', content: `Sei un revisore QA visivo per video ${quattroTerzi ? `orizzontali 4:3 (${z.w}×${z.h})` : 'verticali 9:16 (1080×1920)'}. Rispondi SOLO con JSON valido.` },
      { role: 'user', images: [immagine], content: [
        'Controlla questi 4 fotogrammi (Hook, Sottotitoli, Scheda, Chiusura):',
        '1. Testi leggibili (contrasto, niente sovrapposizioni tra titolo, schede e sottotitoli).',
        quattroTerzi ? `2. Tutto dentro x ${z.sicura.x0}–${z.sicura.x1}, y ${z.sicura.y0}–${z.sicura.y1}, nessuna grafica sopra il viso.`
          : '2. Margini laterali, niente a destra sotto y 970, niente sotto y 1530, nessuna grafica sopra il viso.',
        '3. Font caricati bene.',
        'Restituisci SOLO JSON: {"ok": true|false, "score": 0..10, "summary": "breve esito in italiano", "issues": ["eventuali problemi concreti"]}'].join('\n') }] }) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = JSON.parse((await r.json())?.message?.content || '{}'), score = Number.isFinite(Number(j.score)) ? +Number(j.score).toFixed(1) : 8;
  registra({ fase: 'QA visivo', servizio: 'ollama', modello, ms: Date.now() - t0, gratis: true });
  return { modello, score, ok: typeof j.ok === 'boolean' ? j.ok : score >= 7, summary: String(j.summary || 'QA visivo completato').slice(0, 300), issues: (Array.isArray(j.issues) ? j.issues : []).map((x) => String(x || '').trim()).filter(Boolean) };
}

export async function eseguiQaVisivoPreRender({
  entryPoint = 'src/stili/index.ts',
  composition = 'ParametricReel',
  propsPath,
  durationSec = 8,
  fps = 30,
  outDir = null,
  env = process.env,
  deps = {},
}) {
  const ownTmp = !outDir;
  const workDir = outDir ? path.resolve(outDir) : fs.mkdtempSync(path.join(os.tmpdir(), 'stili-qa-'));
  fs.mkdirSync(workDir, { recursive: true });

  try {
    const targets = calcolaFrameQa(durationSec, fps).map((t, i) => ({ ...t, outPng: path.join(workDir, `qa_0${i + 1}_f${t.frame}.png`) }));
    const renderFn = deps.renderStill ?? renderStillRemotion;
    const insieme = deps.renderStills ?? (!deps.renderStill && ePacchetto(entryPoint) ? renderStillsInsieme : null);
    const log = deps.log ?? ((...a) => console.log('[regista]', ...a));
    const pngPaths = [];
    const labels = [];
    let fatti = false;
    if (insieme) {
      try { await insieme({ entryPoint, composition, propsPath, targets }); fatti = true; } catch (e) {
        log(`QA Visivo: still con un solo browser non riusciti (${String(e.message).split('\n')[0].slice(0, 120)}), uso 4 still separati`);
      }
    }

    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      const outPng = t.outPng;
      if (!fatti) await renderFn({ entryPoint, composition, propsPath, frame: t.frame, outPng });
      if (fs.existsSync(outPng)) {
        pngPaths.push(outPng);
        labels.push(`${t.label} (f${t.frame})`);
      }
    }

    if (pngPaths.length === 0) {
      return { skipped: true, ok: true, score: null, issues: ['nessun fotogramma QA generato'], summary: 'QA saltato' };
    }

    const contactSheetPath = path.join(workDir, 'qa_4still.jpg');
    await componiContactSheet(pngPaths, contactSheetPath, {
      cols: 2,
      rows: 2,
      quality: 82,
      maxBytes: MAX_JPEG_BYTES,
      labels,
    });

    let props = {};
    try { props = JSON.parse(fs.readFileSync(propsPath, 'utf8')); } catch { /* props illeggibili: restano i controlli sui fotogrammi */ }
    const problemi = [...controllaProps(props)];
    for (const [i, p] of pngPaths.entries()) problemi.push(...(await controllaStill(p)).map((x) => `${labels[i]}: ${x}`));
    const locale = { skipped: false, ok: problemi.length === 0, score: Math.max(0, 10 - 3 * problemi.length), issues: problemi, model: 'controlli locali',
      summary: problemi.length ? 'difetti trovati dai controlli locali' : 'controlli locali superati', contactSheetPath: ownTmp ? null : contactSheetPath };
    const server = env.QA_VISIVO_LOCALE || '';
    if (!server) return locale;
    try {
      const g = await giudizioLocale({ server, modello: env.QA_VISIVO_MODELLO, foglio: contactSheetPath, formato: props.formato, fetchImpl: deps.fetch });
      return { ...locale, ok: locale.ok && g.ok, score: Math.min(locale.score, g.score), issues: [...problemi, ...g.issues], summary: g.summary, model: `locale:${g.modello}` };
    } catch (e) {
      const no = e instanceof RifiutoPrivacy;
      log(`QA Visivo: modello ${no ? 'rifiutato, il server non è privato' : 'locale non riuscito'}; restano i controlli locali`);
      return { ...locale, summary: `${locale.summary} (modello ${no ? 'rifiutato: indirizzo non privato' : 'locale non riuscito'})` };
    }
  } finally {
    if (ownTmp) {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
}
