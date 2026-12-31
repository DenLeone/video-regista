// Fase 4B — Adapter di produzione tra la pipeline reale di video-regista (`Piano`) e la composizione Remotion `ParametricReel`.
// - 11/12 motore unico: ogni stile valido in `stili/<slug>/style.json` (non fixture), `blackden-v1` compreso e vuoto = blackden-v1,
//   va su `ParametricReel`, adattato a `mode: "produzione"` (`zone.json` tramite `adattaAZoneProduzione()`). Solo gli stili
//   legacy senza `style.json` (Cinematico, Kal Orizzontale…) restano sulle loro composizioni.
// - Moduli 2.5D della regia (stili/moduli.ts): validati, filtrati (anti-spam) e messi fuori dal viso (`posizionaModuli`).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { caricaStile, elencaStili, STILI_DIR } from '../../stili/loader.ts';
import { adattaAZoneProduzione, StylePackSchema } from '../../stili/schema.ts';
import { risolviRegole } from '../../stili/regole.ts';
import { eMicro, limitaModuli, MISURE_MODULI } from '../../stili/moduli.ts';
import { costruisciLockups, paroleDopoLockups } from '../../src/motion/lockup.ts';
import { bloccaRiferimenti, grafichePossibili, paroleForti, postoGrande, scegliSchede } from './eterno.mjs';
import { adattaFormato, boxCard, cropX43, dimensioni, eOrizzontale, formatoDalBrief, formatoValido, xNelCrop, zonaDelFormato } from '../../stili/formato.ts';
import { ZONA } from '../zone.mjs';
import { visoNelTempo } from '../viso-zone.mjs';
import { insertiDelReel } from './inserti-reel.mjs';
import { costruisciGerarchia, dividiInBlocchi, validaClassificazioneAI } from '../../stili/gerarchia.ts';
import { COLORI as COLORI_TAHRIMA, costruisciTahrima, finestrePersona as finestrePersonaTahrima } from '../../stili/tahrima.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const STILI_BASE = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'scripts', 'stili-base.json'), 'utf8'),
);
const LEGACY_NAMES = new Set(
  STILI_BASE.map((s) => String(s.nome || '').toLowerCase().replace(/\s+/g, '')),
);

export const ERR_STYLE_NOT_FOUND = 'ERR_STYLE_NOT_FOUND';
export const ERR_STYLE_FIXTURE = 'ERR_STYLE_FIXTURE';

function makeCodeError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

export function normalizzaIdStile(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');
}

/**
 * Carica rigorosamente uno stile da `stili/<slug>/style.json` pronto per produzione:
 * - rifiuta stili inesistenti (`ERR_STYLE_NOT_FOUND`);
 * - rifiuta fixture di test (`ERR_STYLE_FIXTURE`) salvo `consentiFixture: true`;
 * - garantisce `meta.mode === "produzione"` e rispetto di `zone.json` via `adattaAZoneProduzione()`.
 */
export function caricaStileProduzione(
  styleId,
  { stiliDir = STILI_DIR, consentiFixture = false } = {},
) {
  const slug = normalizzaIdStile(styleId);
  const filePath = path.join(stiliDir, slug, 'style.json');
  if (!slug || !fs.existsSync(filePath)) {
    throw makeCodeError(
      ERR_STYLE_NOT_FOUND,
      `Stile "${styleId}" non trovato in stili/ (atteso ${path.join('stili', slug || '<slug>', 'style.json')})`,
    );
  }
  const loaded = caricaStile(slug, { dir: stiliDir });
  if (loaded.meta.fixture === true && !consentiFixture) {
    throw makeCodeError(
      ERR_STYLE_FIXTURE,
      `Lo stile "${slug}" è una fixture di test (meta.fixture=true) e non può essere usato in produzione.`,
    );
  }
  if (loaded.meta.mode === 'clone') {
    const adapted = adattaAZoneProduzione(loaded);
    return { style: StylePackSchema.parse(adapted.style), modifiche: adapted.modifiche };
  }
  return { style: StylePackSchema.parse(loaded), modifiche: [] };
}

/**
 * Decide il routing di produzione per uno stile richiesto dal brief o dal bot (stesso ordine di scegliStile in regista.mjs):
 * - slug presente in `stili/<slug>/style.json` (vuoto = `blackden-v1`) → `ParametricReel` con `StylePack` in `mode: "produzione"`;
 * - stile legacy archiviato (`Cinematico`, `Kal`, `Focus`...) → percorso legacy;
 * - sconosciuto → `{ mode: "not_found" }` (il Regista potrà cercare su Drive/R2 o segnalare errore).
 */
export function risolviRoutingStile(
  richiesto,
  { stiliDir = STILI_DIR, consentiFixture = false } = {},
) {
  // vuoto = lo stile ufficiale; «blackdenv1» scritto attaccato vale blackden-v1
  const clean = String(richiesto || '').trim() || 'blackden-v1';
  const compact = clean.toLowerCase().replace(/\s+/g, '');

  const slug = compact === 'blackdenv1' ? 'blackden-v1' : normalizzaIdStile(clean);
  const candidateJson = path.join(stiliDir, slug, 'style.json');
  if (fs.existsSync(candidateJson)) {
    const { style, modifiche } = caricaStileProduzione(slug, { stiliDir, consentiFixture });
    return {
      mode: 'parametric',
      composition: 'ParametricReel',
      styleId: style.meta.id,
      style,
      safeZoneModifiche: modifiche,
    };
  }

  if (LEGACY_NAMES.has(compact)) {
    const match = STILI_BASE.find((s) => s.nome.toLowerCase().replace(/\s+/g, '') === compact);
    return {
      mode: 'legacy',
      composition: match?.motore || match?.nome || 'Cinematico',
      styleId: match?.nome || clean,
      style: null,
      safeZoneModifiche: [],
    };
  }

  return {
    mode: 'not_found',
    composition: null,
    styleId: clean,
    style: null,
    safeZoneModifiche: [],
  };
}

/**
 * Elenca gli ID degli stili pronti per la produzione (escluse le fixture), con `blackden-v1` sempre per primo.
 */
export function elencaStiliProduzione(stiliDir = STILI_DIR) {
  return elencaStili({ dir: stiliDir });
}

function estraiHook(piano, regia) {
  const kws = Array.isArray(piano?.keywords) ? piano.keywords : [];
  const gancio = kws.find((k) => k?.gancio) || kws.find((k) => Number(k?.at) <= 0.8) || null;
  const rawText = String(gancio?.word || regia?.gancio || piano?.titolo || '').trim();
  if (!rawText) return null;

  const endSec = Math.max(1.2, Math.min(2.5, Number(gancio?.dur) || 2.5));
  let accentWords = [];
  if (gancio?.oro && String(gancio.oro).trim()) {
    accentWords = [String(gancio.oro).trim()];
  } else {
    const tokens = rawText.split(/\s+/).filter(Boolean);
    const numWord = tokens.find((w) => /\d/.test(w));
    if (numWord) accentWords = [numWord];
    else if (tokens.length >= 2) accentWords = [tokens[tokens.length - 1]];
  }

  return {
    text: rawText,
    accentWords,
    startSec: 0,
    endSec: Number(endSec.toFixed(3)),
  };
}

function estraiParole(piano, durationSec) {
  const raw = Array.isArray(piano?.parole) ? piano.parole : [];
  const words = [];
  for (const p of raw) {
    const text = String(p?.w ?? p?.text ?? '').trim();
    const at = Number(p?.at ?? p?.startSec);
    const dur = Number(p?.dur ?? (p?.endSec != null ? Number(p.endSec) - at : 0.25));
    if (!text || !Number.isFinite(at) || at < 0 || at >= durationSec) continue;
    const endSec = Math.min(durationSec, at + Math.max(0.08, Number.isFinite(dur) ? dur : 0.25));
    words.push({
      text,
      startSec: Number(at.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
    });
  }
  words.sort((a, b) => a.startSec - b.startSec);
  return words;
}

// 16/12 sottotitoli a 3 livelli (displayMode «gerarchia-3», stile blackden-gerarchia-v1). L'arancione è quello di
// motion/bdm/brand.js (letto, non copiato); il resto viene dal piano: tagli, viso, B-roll, luce dei B-roll, ritagli della persona.
export function arancioneBrand(file = path.join(ROOT, 'motion', 'bdm', 'brand.js')) {
  try { return fs.readFileSync(file, 'utf8').match(/accent:\s*'(#[0-9A-Fa-f]{6})'/)?.[1] || null; } catch { return null; }
}
export const eStileGerarchia = (style) => style?.subtitles?.displayMode === 'gerarchia-3';
// 17/12 blackden-tahrima-v1 (displayMode «tahrima», solo 9:16): beat visivi per frase (stili/tahrima.ts)
export const eStileTahrima = (style) => style?.subtitles?.displayMode === 'tahrima';

/**
 * Parole e contesto per stili/tahrima.ts: stessi blocchi, viso, classificazione AI e maschera di contestoGerarchia, più i B-roll del montaggio
 * (file diversi, in ordine) per lo split e le scelte a mano: piano.tahrimaBeat = {"<blocco>": "split_scene" | "split_scene+flash"},
 * piano.tahrimaAccento = "#RRGGBB" (accento al posto di quello dello stile).
 */
export function contestoTahrima(piano, style, { visoCanvas = piano?.viso, formato = '9:16' } = {}) {
  // 16:9 nativo: viso e luce nello spazio 1920×1080; 9:16 (di base) com'era
  const { width: W, height: H } = dimensioni(formato === '16:9' ? '16:9' : '9:16');
  const { words, ctx, blocchi, ritagli } = contestoGerarchia(piano, { visoCanvas, W, H });
  const broll = [];
  for (const c of Array.isArray(piano?.clips) ? piano.clips : []) {
    if (c?.broll && c.file && !broll.some((b) => b.file === c.file)) broll.push({ file: c.file, start: Number(c.start) || 0, end: Number(c.end) || (Number(c.start) || 0) + 3 });
  }
  // B-roll tagliati apposta per lo split dal pool della cartella (regista.mjs, preparaBrollTahrima): non stanno nella linea del tempo
  for (const c of Array.isArray(piano?.tahrimaBroll) ? piano.tahrimaBroll : []) {
    if (c?.file && !broll.some((b) => b.file === c.file)) broll.push({ file: c.file, start: Number(c.start) || 0, end: Number(c.end) || (Number(c.start) || 0) + 3 });
  }
  const opt = style?.subtitles?.tahrima || {};
  const hex = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);
  const cT = {
    tagli: ctx.tagli, visoNelBlocco: ctx.visoNelBlocco, eBroll: ctx.eBroll, mascheraTra: ctx.mascheraTra, ai: ctx.ai, durataSec: ctx.durataSec,
    // griglia di luce della clip (c.luceFusione, misurata in regista.mjs): serve a capire se dietro il testo del talking_head il fondo è troppo chiaro per il bianco
    luceA: ctx.luceFusioneA,
    broll,
    forzati: piano?.tahrimaBeat && typeof piano.tahrimaBeat === 'object' ? piano.tahrimaBeat : undefined,
    formato: formato === '16:9' ? '16:9' : '9:16',
    copertura: coperturaTahrima(piano, formato),
    accento: hex(piano?.tahrimaAccento) || hex(opt.accento) || COLORI_TAHRIMA.oro,
    rosso: hex(opt.rosso) || COLORI_TAHRIMA.rosso,
  };
  return { words, ctx: cT, blocchi, ritagli };
}
export { finestrePersonaTahrima };

/**
 * 16:9: quali tratti della linea del tempo hanno la camera coperta. Un video VERTICALE (9:16) inserito sul parlato, o una clip verticale
 * messa in 16:9, si vede come card fluttuante al centro (mai ritagliato): 'card'. Ogni altro inserto (immagine, video orizzontale) copre la
 * camera in un altro modo: 'inserto'. Fuori dal 16:9 niente cambia (restituisce sempre null).
 */
export function coperturaTahrima(piano, formato) {
  if (formato !== '16:9') return () => null;
  const tratti = [];
  let t = 0;
  for (const c of Array.isArray(piano?.clips) ? piano.clips : []) {
    const d = Math.max(0, (Number(c?.end) || 0) - (Number(c?.start) || 0));
    if (!c?.file || d <= 0) continue;
    const ins = c.inserto;
    const verticaleVideo = (ins?.tipo === 'video' && ins.orient === 'v' && !ins.scena3d) || (c.broll && c.orient === 'v');
    if (ins || c.broll) tratti.push({ da: t, a: t + d, tipo: verticaleVideo ? 'card' : ins ? 'inserto' : null });
    t += d;
  }
  return (a, b) => {
    let tipo = null;
    for (const k of tratti) {
      if (!k.tipo || Math.min(b, k.a) - Math.max(a, k.da) <= 0.1) continue;
      if (k.tipo === 'card') return 'card';
      tipo = 'inserto';
    }
    return tipo;
  };
}

/**
 * Cima della sagoma della persona (px dall'alto) tra a e b, dalle misure della maschera (piano.mento: [t, cima, mento] già lisciate
 * sui vicini). Percentile alto sull'altezza (10% delle misure più in alto, mai la sola più alta): ignora i pixel spuri e una mano
 * alzata per un attimo, ma non una testa che resta alta. null se nel tratto non ci sono misure.
 */
export function cimaDallaSagoma(mento, a, b, q = 0.1) {
  const v = (Array.isArray(mento) ? mento : []).filter((m) => m[0] >= a - 0.15 && m[0] <= b + 0.15 && Number.isFinite(m[1])).map((m) => m[1]).sort((x, y) => x - y);
  if (!v.length) return null;
  return v[Math.ceil(q * (v.length - 1))]; // per arrotondamento in su il singolo valore più alto (uno spurio) non basta mai
}

/** Parole, contesto e ritagli per stili/gerarchia.ts dal piano (linea del tempo finale, 9:16). Lo usa anche regista.mjs. */
export function contestoGerarchia(piano, { visoCanvas = piano?.viso, W = 1080, H = 1920, opzFusione = null } = {}) {
  const linea = [];
  let t = 0;
  for (const c of Array.isArray(piano?.clips) ? piano.clips : []) {
    const d = Math.max(0, (Number(c?.end) || 0) - (Number(c?.start) || 0));
    if (!c?.file || d <= 0) continue;
    linea.push({ c, da: t, a: t + d });
    t += d;
  }
  const durataSec = Math.max(1, t || 8);
  const alMomento = (s) => linea.find((k) => s >= k.da && s < k.a) || linea[linea.length - 1] || null;
  const punti = (Array.isArray(visoCanvas) ? visoCanvas : []).map(([tt, x, y, s]) => ({ t: tt, x, y, s }));
  const ritagli = linea.filter((k) => k.c.ritaglio?.file).map((k) => ({
    file: k.c.ritaglio.file,
    ...(k.c.ritaglio.contorno ? { fileContorno: k.c.ritaglio.contorno } : {}), // blackden-tahrima-v1: stesso ritaglio con il contorno oro già disegnato
    fromSec: +(k.da + (Number(k.c.ritaglio.da) || 0)).toFixed(3),
    toSec: +Math.min(k.a, k.da + (Number(k.c.ritaglio.da) || 0) + (Number(k.c.ritaglio.dur) || 0)).toFixed(3),
  }));
  // la parola gigante va dietro la persona solo se i ritagli coprono tutto il tratto (a meno di 0,1 s)
  const mascheraTra = (a, b) => {
    let coperto = 0;
    for (const r of ritagli) coperto += Math.max(0, Math.min(b, r.toSec) - Math.max(a, r.fromSec));
    return coperto >= b - a - 0.1;
  };
  const words = estraiParole(piano, durataSec);
  const blocchi = dividiInBlocchi(words);
  const ai = Array.isArray(piano?.gerarchiaAI) ? blocchi.map((b, i) => validaClassificazioneAI(b.parole, piano.gerarchiaAI[i])) : undefined;
  const ctx = {
    tagli: linea.slice(1).map((k) => +k.da.toFixed(3)),
    visoNelBlocco: (a, b) => visoNelTempo(punti, a, b - a, W, H),
    eBroll: (s) => Boolean(alMomento(s)?.c.broll),
    luceA: (s) => alMomento(s)?.c.luce || null,
    // luce di qualunque clip (anche il parlato) per la fusione della parola gigante
    luceFusioneA: (s) => alMomento(s)?.c.luceFusione || alMomento(s)?.c.luce || null,
    cimaTesta: (a, b) => cimaDallaSagoma(piano?.mento, a, b),
    fusione: { ...(opzFusione || {}), scelte: piano?.gerarchiaScelte && typeof piano.gerarchiaScelte === 'object' ? piano.gerarchiaScelte : undefined },
    mascheraTra,
    colori: { arancione: arancioneBrand() || '#FF6A13' },
    ...(ai ? { ai } : {}),
    durataSec,
  };
  return { words, blocchi, ctx, ritagli };
}

function estraiCard(piano, durationSec, hookEndSec) {
  const cards = [];
  const minStart = Math.max(2.5, hookEndSec || 2.5);

  // 1. Schede esplicite dal piano (piano.schede)
  for (const s of Array.isArray(piano?.schede) ? piano.schede : []) {
    const startSec = Number(s?.at);
    const dur = Number(s?.dur) || 2.2;
    if (!Number.isFinite(startSec) || startSec < minStart || startSec >= durationSec) continue;
    const firstSec = Array.isArray(s.sezioni) && s.sezioni[0] ? s.sezioni[0] : null;
    cards.push({
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(Math.min(durationSec, startSec + dur).toFixed(3)),
      kicker: String(firstSec?.titolo || 'Dato chiave').trim().slice(0, 48),
      metric: '',
      title: String(s.titolo || 'Prova').trim().slice(0, 90),
      body: String(s.sintesi || firstSec?.testo || '').trim().slice(0, 180),
    });
  }

  // 2. Keywords non-hook con dati/note (dopo 2.5s)
  for (const k of Array.isArray(piano?.keywords) ? piano.keywords : []) {
    if (k?.gancio) continue;
    const startSec = Number(k?.at);
    const dur = Number(k?.dur) || 2.0;
    if (!Number.isFinite(startSec) || startSec < minStart || startSec >= durationSec) continue;
    const note = String(k.note || '').replace(/^\/\/\s*/, '').trim();
    const word = String(k.word || '').trim();
    if (!word) continue;
    const hasMetric = /\d/.test(word);
    cards.push({
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(Math.min(durationSec, startSec + dur).toFixed(3)),
      kicker: String(k.tag || 'Prova visiva').trim().slice(0, 40),
      metric: hasMetric ? word.slice(0, 24) : '',
      title: hasMetric ? (note || word).slice(0, 90) : word.slice(0, 90),
      body: hasMetric ? '' : note.slice(0, 180),
    });
  }

  // 3. Schermate numeriche/titolo/lista (piano.schermate)
  for (const sc of Array.isArray(piano?.schermate) ? piano.schermate : []) {
    if (sc?.gancio) continue;
    const startSec = Number(sc?.at);
    const dur = Number(sc?.dur) || 2.2;
    if (!Number.isFinite(startSec) || startSec < minStart || startSec >= durationSec) continue;
    if (!sc.titolo && !sc.testo && sc.numero == null) continue;
    cards.push({
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(Math.min(durationSec, startSec + dur).toFixed(3)),
      kicker: String(sc.tipo || 'Dettaglio').toUpperCase().slice(0, 32),
      metric: sc.numero != null ? String(sc.numero) : '',
      title: String(sc.titolo || sc.testo || '').trim().slice(0, 90),
      body: sc.titolo && sc.testo ? String(sc.testo).trim().slice(0, 180) : '',
    });
  }

  cards.sort((a, b) => a.startSec - b.startSec);

  // Evita sovrapposizioni tra card consecutive
  const clean = [];
  for (const c of cards) {
    const prev = clean[clean.length - 1];
    if (prev && c.startSec < prev.endSec) {
      if (c.startSec - prev.startSec < 0.8) continue;
      prev.endSec = Number((c.startSec - 0.05).toFixed(3));
    }
    if (c.endSec - c.startSec >= 0.4) clean.push(c);
  }
  return clean;
}

// 11/12 (Denis, dopo il Gate): con style.motion.pushInZoom il punch-in è solo enfasi mirata. Parole forti (le parole chiave
// della regia dopo il gancio e le cifre dette, piano.parole) a punchInZoom, dal loro inizio alla fine della clip (max 2 s); la punchline (ultima clip parlata) a
// 112–115% (Style Guide 2.5/2.6). Almeno 4 s tra due punch-in (Style Guide 2.3: ogni 4–7 s), la punchline vince; mai mentre
// è a schermo una card o un modulo (`occupati`, Style Guide 1.2: una cosa alla volta).
const ZOOM_PUNCHLINE = 1.14;
const GAP_PUNCH_SEC = 4;
export function punchInEnfasi(clipsTimeline, style, durationSec, keywords = [], occupati = [], parole = []) {
  const clipA = (t) => clipsTimeline.find((c) => t >= c.fromSec && t < c.fromSec + c.durSec);
  const scelti = [];
  const ultima = [...clipsTimeline].reverse().find((c) => !c.broll && !c.inserto);
  if (ultima && ultima.durSec >= 0.8 && ultima.fromSec >= FINESTRA_APERTURA_SEC) {
    const fine = ultima.fromSec + ultima.durSec;
    scelti.push({ startSec: Number(Math.max(ultima.fromSec, fine - 3).toFixed(3)), endSec: Number(fine.toFixed(3)), zoom: Math.min(style.motion.punchInZoom, ZOOM_PUNCHLINE) });
  }
  const forti = (Array.isArray(keywords) ? keywords : [])
    .filter((k) => !k?.gancio && Number.isFinite(Number(k?.at)) && Number(k.at) >= FINESTRA_APERTURA_SEC && Number(k.at) < durationSec)
    .map((k) => Number(k.at))
    .concat((Array.isArray(parole) ? parole : []).filter((p) => /\d/.test(String(p?.w ?? p?.text ?? '')) && Number(p.at) >= FINESTRA_APERTURA_SEC).map((p) => Number(p.at)))
    .sort((a, b) => a - b);
  for (const at of forti) {
    const c = clipA(at);
    if (!c || c.broll || c.inserto) continue;
    const fine = Math.min(c.fromSec + c.durSec, at + 2);
    if (fine - at < 0.6) continue;
    if (occupati.some((o) => o.startSec < fine && o.endSec > at)) continue;
    if (scelti.some((p) => Math.abs(p.startSec - at) < GAP_PUNCH_SEC)) continue;
    scelti.push({ startSec: Number(at.toFixed(3)), endSec: Number(fine.toFixed(3)), zoom: style.motion.punchInZoom });
  }
  return scelti.sort((a, b) => a.startSec - b.startSec);
}

function estraiPunchIns(clipsTimeline, style, durationSec, keywords, occupati, parole) {
  if (style.motion.pushInZoom != null) return style.motion.punchInZoom > 1.01 ? punchInEnfasi(clipsTimeline, style, durationSec, keywords, occupati, parole) : [];
  const punchIns = [];
  // 1. Clip già marcate punch: true dalla regia
  for (const c of clipsTimeline) {
    if (c.punch && !c.broll) {
      punchIns.push({
        startSec: Number(c.fromSec.toFixed(3)),
        endSec: Number((c.fromSec + c.durSec).toFixed(3)),
      });
    }
  }
  // 2. Se la regia non ha marcato punch-in, applica la cadenza `style.motion.punchInEverySec` sulle clip parlate
  if (punchIns.length === 0 && style.motion.punchInZoom > 1.01) {
    const step = Math.max(2.5, Number(style.motion.punchInEverySec) || 5);
    for (let t = Math.max(2.5, step); t + 0.8 < durationSec; t += step) {
      const clipAtT = clipsTimeline.find((c) => t >= c.fromSec && t < c.fromSec + c.durSec);
      if (clipAtT && clipAtT.broll) continue;
      punchIns.push({
        startSec: Number(t.toFixed(3)),
        endSec: Number(Math.min(durationSec, t + 1.2).toFixed(3)),
      });
    }
  }
  return punchIns;
}

/**
 * Converte un `Piano` reale della pipeline `video-regista` + uno `StylePack` in props tipizzate
 * pronte per la composizione Remotion `ParametricReel` (1080×1920, 30 fps o fps del piano).
 */
// Le regole di regia dello stile (style.rules) comandano la struttura: niente hook o card se lo stile non li usa.
const FINESTRA_APERTURA_SEC = 2.5;

function parolaChiave(parole) {
  return parole.find((w) => /\d/.test(w.text)) || parole.reduce((a, b) => (b.text.length > a.text.length ? b : a));
}

// Alternanza apertura (11/12, stili ad alta ritenzione come blackden-ritmo-v1): con `captionFlow.allowModeSwitch: true`,
// apertura `kinetic-stack` e senza titolo la finestra d'apertura va da 2,5 a 6 s; lì le battute normali sono pile verticali e
// le parole d'impatto (la parola chiave sotto una card soppressa, le parole accentate, i numeri brevi) diventano word-pop
// centrati, uno alla volta: ogni word-pop è una battuta a sé (groupSubtitleCues), quindi non si sovrappone alla pila.
// Dopo i 6 s restano le battute dello stile (progressive-build) e il word-pop solo sui punti d'enfasi.
export const FINESTRA_APERTURA_ESTESA_SEC = 6.0;
const GAP_POP_APERTURA_SEC = 1.2; // tra due word-pop nell'apertura: in mezzo almeno una pila
const GAP_POP_DOPO_SEC = 2.5; // dopo l'apertura: i punti d'enfasi non si accavallano
const NUMERO_BREVE = /^[€$£+~-]?\d/; // un numero inizia con una cifra (48, 1.500, 5G, €30): «mp3» o «p3» no
const MAX_CARATTERI_NUMERO = 8;

export const commutaModi = (regole) =>
  regole.captionFlow?.allowModeSwitch === true && regole.openingMechanic === 'kinetic-stack' && !regole.usesHookTitle;

function applicaAlternanza(regole, { words, cards }) {
  const parole = words.map((w) => ({ ...w }));
  const popAttivo = regole.emphasisMechanic === 'word-pop';
  // candidati al word-pop, dal più forte: la parola chiave di ogni card soppressa, le parole accentate, i numeri brevi
  const candidati = [];
  if (popAttivo) {
    if (!regole.usesCards) {
      for (const c of cards) {
        const dentro = parole.filter((w) => w.startSec >= c.startSec && w.startSec < c.endSec);
        if (dentro.length) candidati.push({ w: parolaChiave(dentro), prio: 0 });
      }
    }
    for (const w of parole) {
      if (w.accent) candidati.push({ w, prio: 1 });
      else if (NUMERO_BREVE.test(w.text) && String(w.text).length <= MAX_CARATTERI_NUMERO) candidati.push({ w, prio: 2 });
    }
  }
  const scelte = [];
  const gap = (w) => (w.startSec < FINESTRA_APERTURA_ESTESA_SEC ? GAP_POP_APERTURA_SEC : GAP_POP_DOPO_SEC);
  for (const c of candidati.sort((x, y) => x.prio - y.prio || x.w.startSec - y.w.startSec)) {
    if (c.w.mode) continue;
    if (scelte.some((p) => Math.abs(p.startSec - c.w.startSec) < Math.max(gap(p), gap(c.w)))) continue;
    c.w.mode = 'word-pop';
    scelte.push(c.w);
  }
  for (const w of parole) if (!w.mode && w.startSec < FINESTRA_APERTURA_ESTESA_SEC) w.mode = 'kinetic-stack';
  return parole;
}

export function applicaRegoleRegia(regole, { hook, words, cards, lockupSec = 0, suggerite = [] }) {
  // blackden-cinema-v1 (opt-in): apertura «editorial-lockup». Le parole dei primi `lockupSec` secondi diventano frasi-lockup (src/motion/lockup.ts)
  // e non sono più sottotitoli; i sottotitoli minimali partono dopo l'ultima frase. Gli altri stili non entrano mai qui.
  if (regole.openingMechanic === 'editorial-lockup' && !regole.usesHookTitle && lockupSec > 0) {
    const lockups = costruisciLockups(words, { finestraSec: lockupSec, suggerite });
    return { hook: null, words: paroleDopoLockups(words, lockups).map((w) => ({ ...w })), cards: regole.usesCards ? cards : [], lockups };
  }
  // stili con allowModeSwitch + kinetic-stack e senza titolo: apertura 0–6 s con alternanza (sopra); con false o assente
  // resta tutto com'era (2,5 s, nessuna alternanza)
  if (commutaModi(regole)) {
    return { hook: null, words: applicaAlternanza(regole, { words, cards }), cards: regole.usesCards ? cards : [] };
  }
  const parole = words.map((w) => ({ ...w }));
  const apertura = regole.openingMechanic;
  if (!regole.usesHookTitle && (apertura === 'kinetic-stack' || apertura === 'word-pop')) {
    for (const w of parole) if (w.startSec < FINESTRA_APERTURA_SEC) w.mode = apertura;
  }
  if (!regole.usesCards) {
    for (const c of cards) {
      const dentro = parole.filter((w) => w.startSec >= c.startSec && w.startSec < c.endSec && !w.mode);
      if (!dentro.length) continue;
      if (regole.emphasisMechanic === 'color-accent') for (const w of dentro) w.accent = true;
      else if (regole.emphasisMechanic === 'word-pop') parolaChiave(dentro).mode = 'word-pop';
    }
  }
  return {
    hook: regole.usesHookTitle ? hook : null,
    words: parole,
    cards: regole.usesCards ? cards : [],
  };
}

export { formatoDalBrief };

const ARIA = 60; // Style Guide 4.3: almeno 60 px d'aria sopra la testa
const ARIA_PETTO = 40; // Piano B delle card (11/12): sotto il mento misurato (che ha già il collo corto) e sopra i sottotitoli
// testa supposta quando il viso non è misurato (B-roll, viso non trovato), come in viso-zone.mjs postoFascia
const TESTA = {
  '9:16': { alto: 560, basso: 1000, sx: 390, dx: 690 },
  '16:9': { alto: 200, basso: 700, sx: 760, dx: 1160 },
  '4:3': { alto: 200, basso: 700, sx: 570, dx: 870 },
};

/**
 * Mette i micro-overlay (callout, card-prodotto) fuori dal viso misurato (piano.viso) e dentro zone.json:
 * - 9:16: solo nella fascia alta (y 240–520) sopra la testa con 60 px d'aria (Style Guide 4.3); il callout di lato rispetto
 *   al viso; se non ci sta, il modulo esce (mai sul viso, di lato o sul busto);
 * - 16:9: accanto alla testa, dal lato con più spazio, sopra i sottotitoli; se non c'è spazio esce.
 * Le scene a tutto schermo passano così come sono. Restituisce { moduli, scartati }.
 */
export function posizionaModuli(moduli, viso, formato = '9:16') {
  const punti = (viso || []).map(([t, x, y, s]) => ({ t, x, y, s }));
  const out = [];
  const scartati = [];
  for (const m of moduli) {
    if (!eMicro(m)) { out.push(m); continue; }
    const { w, h } = MISURE_MODULI[m.tipo];
    if (eOrizzontale(formato)) {
      const Z = zonaDelFormato(ZONA, formato);
      const s = Z.sicura;
      const b = visoNelTempo(punti, m.startSec, m.endSec - m.startSec, Z.w, Z.h) || TESTA[formato];
      const spazioSx = b.sx - s.x0, spazioDx = s.x1 - b.dx;
      const destra = spazioDx >= spazioSx;
      if (Math.max(spazioSx, spazioDx) < w + ARIA) { scartati.push(`${m.tipo} a ${m.startSec}s: niente spazio accanto alla testa`); continue; }
      const x = destra ? Math.min(s.x1 - w, b.dx + ARIA) : Math.max(s.x0, b.sx - ARIA - w);
      const y = Math.round(Math.max(s.y0 + 20, Math.min(b.alto + 40, s.y1 - 180 - h)));
      out.push({ ...m, x: Math.round(x), y });
      continue;
    }
    const s = ZONA.sicura;
    const b = visoNelTempo(punti, m.startSec, m.endSec - m.startSec, ZONA.w, ZONA.h) || TESTA['9:16'];
    const fondo = Math.min(ZONA.fasciaAlta.y1, b.alto - ARIA);
    if (s.y0 + 10 + h > fondo) { scartati.push(`${m.tipo} a ${m.startSec}s: sopra la testa non ci sta`); continue; }
    const y = Math.round(Math.max(s.y0 + 10, Math.min(s.y0 + 40, fondo - h)));
    const cx = (b.sx + b.dx) / 2;
    const largo = Math.min(s.x1, ZONA.tasti.x0); // la fascia alta sta sopra i tasti, ma la teniamo allineata alle card
    if (m.tipo === 'card-prodotto') {
      out.push({ ...m, x: Math.round(s.x0 + (largo - s.x0 - w) / 2), y });
      continue;
    }
    // callout: dal lato opposto al viso (la linea solo se la regia dà una punta: il motore non la inventa)
    const x = cx >= ZONA.w / 2 ? s.x0 + 24 : s.x1 - 24 - w;
    out.push({ ...m, x: Math.round(x), y });
  }
  return { moduli: out, scartati };
}

// Altezza di una card dello stile (stessi corpi del riquadro in ParametricReelComposition: occhiello 30, cifra 68, titolo 44,
// testo 30), con le righe stimate per eccesso e 24 px per la rotazione e l'entrata
export function altezzaCard(c, width, style) {
  const dentro = width - 2 * style.cards.paddingPx;
  const righe = (testo, px, em) => Math.max(1, Math.ceil((testo.length * px * em) / dentro));
  return Math.ceil(2 * style.cards.paddingPx + 2 * style.cards.borderPx + 24
    + (c.kicker ? 30 * 1.25 + 10 : 0)
    + (c.metric ? 68 * 1.02 + 12 : 0)
    + (c.title ? righe(c.title, 44, 0.5) * 44 * 1.08 : 0)
    + (c.body ? 10 + righe(c.body, 30, 0.56) * 30 * 1.32 : 0));
}

/**
 * 11/12 (Denis: «una grafica sopra il viso è un blocco assoluto»): le card dello stile col principio dei moduli 2.5D.
 * - 9:16: prima nella fascia alta di zone.json (y 240–520) sopra la testa misurata con 60 px d'aria; Piano B (Denis 11/12, la
 *   testa spesso è alta): sul petto, 40 px sotto il mento misurato e 40 px sopra i sottotitoli, appoggiata ai sottotitoli e fuori
 *   dalla colonna dei tasti; in tutte e due le fasce, se non ci sta, perde il testo sotto e poi l'occhiello (cifra e titolo restano);
 *   esce solo se non entra in nessuna delle due;
 * - 16:9: accanto alla testa, dal lato con più spazio, sopra i sottotitoli; se non c'è spazio esce.
 * Ogni card tiene `left`/`top` suoi. Restituisce { cards, scartate }.
 */
export function posizionaCard(cards, viso, formato, style) {
  const punti = (viso || []).map(([t, x, y, s]) => ({ t, x, y, s }));
  const stile = adattaFormato(style, formato, zonaDelFormato(ZONA, formato));
  const { left, top, width } = boxCard(stile, formato);
  const out = [];
  const scartate = [];
  for (const c of cards) {
    const dur = c.endSec - c.startSec;
    let card = c;
    let h = altezzaCard(card, width, stile);
    if (eOrizzontale(formato)) {
      const Z = zonaDelFormato(ZONA, formato), s = Z.sicura;
      const b = visoNelTempo(punti, c.startSec, dur, Z.w, Z.h) || TESTA[formato];
      const spazioSx = b.sx - s.x0, spazioDx = s.x1 - b.dx;
      const fondo = stile.subtitles.y - ARIA;
      if (Math.max(spazioSx, spazioDx) < width + ARIA || top + h > fondo) { scartate.push(`card a ${c.startSec}s: niente spazio accanto alla testa`); continue; }
      const x = spazioDx >= spazioSx ? Math.min(s.x1 - width, b.dx + ARIA) : Math.max(s.x0, b.sx - ARIA - width);
      out.push({ ...card, left: Math.round(x), top });
      continue;
    }
    const s = ZONA.sicura;
    const b = visoNelTempo(punti, c.startSec, dur, ZONA.w, ZONA.h) || TESTA['9:16'];
    // la card più completa che sta in `spazio` px: via il testo sotto, poi l'occhiello
    const riduci = (spazio) => {
      let r = c;
      for (const via of ['body', 'kicker']) if (altezzaCard(r, width, stile) > spazio && r[via]) r = { ...r, [via]: '' };
      const hr = altezzaCard(r, width, stile);
      return hr <= spazio ? { card: r, h: hr } : null;
    };
    const fondo = Math.min(ZONA.fasciaAlta.y1, b.alto - ARIA);
    const sopra = riduci(fondo - (s.y0 + 10));
    if (sopra) { out.push({ ...sopra.card, left, top: Math.round(Math.max(s.y0 + 10, Math.min(s.y0 + 40, fondo - sopra.h))) }); continue; }
    // Piano B, il petto: tra il mento (+40) e i sottotitoli (−40); sotto y 970 mai nella colonna dei tasti
    const inizio = Math.max(s.y0 + 10, Math.ceil(b.basso) + ARIA_PETTO);
    let fine = Math.min(s.y1, stile.subtitles.y - ARIA_PETTO);
    if (left + width > ZONA.tasti.x0) fine = Math.min(fine, ZONA.tasti.y0);
    const petto = riduci(fine - inizio);
    if (petto) { out.push({ ...petto.card, left, top: Math.round(fine - petto.h) }); continue; }
    scartate.push(`card a ${c.startSec}s: né sopra la testa né sul petto`);
  }
  return { cards: out, scartate };
}

/** Moduli del piano (piano.moduli: at/dur dalla regia) → validati, filtrati, posizionati; card dello stile che li toccano escono. */
export function moduliDelPiano(piano, durationSec, formato) {
  const grezzi = (Array.isArray(piano?.moduli) ? piano.moduli : []).map(({ at, dur, ...m }) => ({ ...m, startSec: Number(at), endSec: Number(at) + Number(dur || 0) }));
  const limitati = limitaModuli(grezzi, durationSec);
  const posti = posizionaModuli(limitati.moduli, piano?.viso, formato);
  return { moduli: posti.moduli, scartati: [...limitati.scartati, ...posti.scartati] };
}

/**
 * 🗞️ Prove visive (documento evidenziato, mappa, grafico: scripts/prove-visive.mjs) e loghi del piano (23/12). La regia di blackden-v1 li
 * scrive già e regia.mjs per far posto alla prova toglie la scheda della clip: senza disegnarle, l'immagine spariva dal video.
 * Solo dove `conProve` (9:16, niente gerarchia-3 né tahrima: lì le parole giganti occupano lo schermo). Una prova dura al massimo 4,5 s (Style
 * Guide 7.3), parte dopo il titolo del gancio ed esce prima della punchline; i loghi le lasciano il passo. null = niente da mostrare.
 */
export const conProve = (style, formato = '9:16') => formato === '9:16' && !eStileGerarchia(style) && !eStileTahrima(style);
const DUR_PROVA = { min: 1.2, max: 4.5 };
export function proveDelPiano(piano, durationSec, { fineGancio = 0, max = DUR_PROVA.max } = {}) {
  const buoni = (v) => (Array.isArray(v) ? v : []).filter((x) => Number.isFinite(x?.at) && x.dur > 0 && x.at < durationSec - 0.4);
  const tempo = (x) => {
    // il documento può aspettare la frase evidenziata: si vede da poco prima che Denis la dica
    const detta = Math.min(...(x.evidenzia || []).map((e) => e.at), Infinity);
    const fine = Math.min(x.at + x.dur, durationSec - 1);
    const at = Math.max(x.at, fineGancio, x.dur > max && Number.isFinite(detta) ? detta - 0.8 : 0);
    return { ...x, at: +at.toFixed(3), dur: +Math.min(max, fine - at).toFixed(3) };
  };
  const intere = (v) => v.map(tempo).filter((x) => x.dur >= DUR_PROVA.min);
  const documenti = buoni(piano?.documenti).filter((d) => d.file).map((d) => ({ ...d, evidenzia: Array.isArray(d.evidenzia) ? d.evidenzia : [] }));
  // una mappa senza coordinate (luogo non trovato, preparaMappe) non si può disegnare
  const mappe = buoni(piano?.mappe).filter((m) => Array.isArray(m.punti) && m.punti.length && Array.isArray(m.forme) && m.da && m.a);
  const grafici = buoni(piano?.grafici).filter((g) => Array.isArray(g.valori) && g.valori.length >= 2);
  const [doc, map, gra] = [documenti, mappe, grafici].map(intere);
  const prove = [...doc, ...map, ...gra];
  const icone = buoni(piano?.icone).filter((i) => i.file)
    .map((i) => (i.at < fineGancio ? { ...i, dur: +(i.dur - (fineGancio + 0.1 - i.at)).toFixed(3), at: +(fineGancio + 0.1).toFixed(3) } : i))
    .filter((i) => i.dur >= 0.8 && !prove.some((p) => i.at < p.at + p.dur && i.at + i.dur > p.at));
  if (!prove.length && !icone.length) return null;
  return { documenti: doc, mappe: map, grafici: gra, icone, viso: Array.isArray(piano?.viso) ? piano.viso : [] };
}

export function adattaRegiaAParametricReel({ piano, style, regia = null, formato: formatoIn = '9:16' }) {
  if (!piano || typeof piano !== 'object') {
    throw new Error('adattaRegiaAParametricReel: manca oggetto piano valido');
  }
  const parsedStyle = StylePackSchema.parse(style);
  const { style: prodStyle, modifiche: safeZoneModifiche } =
    parsedStyle.meta.mode === 'clone'
      ? adattaAZoneProduzione(parsedStyle)
      : { style: parsedStyle, modifiche: [] };

  const validatedStyle = StylePackSchema.parse(prodStyle);
  const soloSottotitoli = Boolean(piano.soloSottotitoli);
  // 🎥 «camera fissa» nel brief (piano.microPush = false): niente avanzamento continuo
  if (piano.microPush === false && validatedStyle.motion.pushInZoom != null) validatedStyle.motion.pushInZoom = 1;
  if (soloSottotitoli) {
    // Video e audio già editati intatti al 100%: zero zoom, zero push-in, zero jump-cut zoom.
    validatedStyle.motion.pushInZoom = 1;
    validatedStyle.motion.punchInZoom = 1;
    validatedStyle.motion.jumpCutZooms = [1, 1];
  }
  const fps = piano.fps && piano.fps >= 10 && piano.fps <= 60 ? piano.fps : validatedStyle.canvas.fps || 30;

  let cursor = 0;
  const clips = [];
  for (let i = 0; i < (Array.isArray(piano.clips) ? piano.clips.length : 0); i += 1) {
    const c = piano.clips[i];
    const start = Number(c?.start) || 0;
    const end = Number(c?.end) || 0;
    const durSec = Math.max(0, end - start);
    if (!c?.file || durSec <= 0) continue;
    clips.push({
      index: i,
      file: c.file,
      start: Number(start.toFixed(4)),
      end: Number(end.toFixed(4)),
      fromSec: Number(cursor.toFixed(4)),
      durSec: Number(durSec.toFixed(4)),
      punch: soloSottotitoli ? false : Boolean(c.punch),
      orient: c.orient === 'h' ? 'h' : 'v',
      ...(c.aParola && !soloSottotitoli ? { stock: true } : {}),
      audio: soloSottotitoli ? null : (c.audio ? { file: c.audio.file, start: Number(c.audio.start) || 0 } : null),
      muto: soloSottotitoli ? false : Boolean(c.muto),
      broll: soloSottotitoli ? false : Boolean(c.broll),
      volume: soloSottotitoli ? 1 : (typeof c.volume === 'number' ? c.volume : 1),
      jl: soloSottotitoli ? null : (c.jl ? { inizio: Number(c.jl.inizio) || 0, fine: Number(c.jl.fine) || 0 } : null),
      inserto: soloSottotitoli ? null : (c.inserto || null),
    });
    cursor += durSec;
  }

  const durationSec = Number(Math.max(1.0, cursor > 0 ? cursor : 8.0).toFixed(3));
  const regole = risolviRegole(validatedStyle);
  const formato = formatoValido(formatoIn);

  if (soloSottotitoli) {
    const { words } = applicaRegoleRegia(regole, {
      hook: null,
      words: estraiParole(piano, durationSec),
      cards: [],
      lockupSec: 0,
      suggerite: [],
    });
    return {
      props: {
        style: validatedStyle,
        fps,
        formato,
        moduli: [],
        durationSec,
        clips,
        ambiente: null,
        musica: null,
        hook: null,
        words,
        cards: [],
        punchIns: [],
        sfxEnabled: false,
        sfxVolumeScale: 0,
      },
      safeZoneModifiche,
      regole,
      moduliScartati: [],
      cardScartate: [],
      cropAvvisi: [],
    };
  }

  const hookGrezzo = regole.usesHookTitle ? estraiHook(piano, regia) : null;
  const E = validatedStyle.editoriale; // solo eterno-v1: gli altri stili non hanno il blocco
  if (E?.bloccaRiferimento) clips.splice(0, clips.length, ...bloccaRiferimenti(clips));
  // 11/12: push-in e punch-in si ancorano agli occhi misurati (piano.viso [t, x, y, s]: centro del viso − 0,1 della sua
  // altezza), così la testa non salta in verticale quando cambia la scala; senza misura il motore usa 50% 35%
  const mediana = (a) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];
  const entro = (v, lo, hi) => Number(Math.min(hi, Math.max(lo, v)).toFixed(3));
  const viso = Array.isArray(piano.viso) ? piano.viso : [];
  // 4:3 (girato 16:9 ritagliato sul viso): UN ritaglio per clip, dalla mediana delle misure di quella clip (stabile, niente tremolii),
  // sempre dentro il fotogramma. Il viso misurato è in frazioni della clip intera: per moduli, card e fuoco si porta nel 4:3 ritagliato.
  // Nessun viso misurato su una clip: centro 50% e lo dice (cropAvvisi), mai in silenzio.
  const cropAvvisi = [];
  let visoCanvas = viso;
  if (formato === '4:3') {
    visoCanvas = [];
    const zoomPunch = 1.18; // misuraViso moltiplica x e y del viso delle clip con punch-in (il render ingrandisce dal centro)
    clips.forEach((c, i) => {
      const dentro = (t) => t >= c.fromSec && t <= c.fromSec + c.durSec;
      if (c.broll || c.orient !== 'h') return;
      const z = c.punch ? zoomPunch : 1;
      const raw = viso.filter(([t, , y]) => y != null && dentro(t)).map(([t, x, y, sz]) => [t, 0.5 + (x - 0.5) / z, y, sz]);
      const crop = cropX43(raw.length ? mediana(raw.map((p) => p[1])) : 0.5);
      if (!raw.length) cropAvvisi.push(`clip ${i + 1}: nessun viso rilevato, ritaglio 4:3 al centro (50%)`);
      c.cropX = crop.pos;
      c.crop43 = crop;
    });
    for (const p of viso) {
      const c = clips.find((k) => !k.broll && k.orient === 'h' && p[0] >= k.fromSec && p[0] <= k.fromSec + k.durSec);
      if (!c || p[2] == null) { visoCanvas.push(p); continue; }
      const z = c.punch ? zoomPunch : 1;
      const x = xNelCrop(0.5 + (p[1] - 0.5) / z, c.crop43);
      visoCanvas.push([p[0], +(0.5 + (x - 0.5) * z).toFixed(4), p[2], p[3]]);
    }
  }
  for (const c of clips) {
    if (c.broll || (c.orient === 'h') !== eOrizzontale(formato)) continue;
    const v = visoCanvas.filter(([t, , y]) => y != null && t >= c.fromSec && t <= c.fromSec + c.durSec);
    if (v.length) c.fuoco = [entro(mediana(v.map((p) => p[1])), 0.2, 0.8), entro(mediana(v.map(([, , y, sz]) => y - 0.1 * sz)), 0.2, 0.6)];
  }
  for (const c of clips) delete c.crop43; // d'appoggio: nei props restano solo `cropX` e `fuoco`
  const pianoVisoCanvas = { ...piano, viso: visoCanvas };
  const { moduli: tuttiModuli, scartati: moduliScartati } = moduliDelPiano(pianoVisoCanvas, durationSec, formato);
  // una cosa alla volta: la prova che Denis cita (documento, mappa, grafico) e la foto inserita vincono su moduli e card; il logo cede a tutti
  const provePiano = conProve(style, formato) ? proveDelPiano(E ? { ...piano, icone: [] } : piano, durationSec, { fineGancio: hookGrezzo?.endSec ?? 0, ...(E ? { max: E.grafiche.secondiMin * 2 } : {}) }) : null;
  const proveTempi = provePiano ? [...provePiano.documenti, ...provePiano.mappe, ...provePiano.grafici].map((x) => ({ startSec: x.at, endSec: x.at + x.dur })) : [];
  // 🖼️ foto e video inseriti (28/12): con le parole giganti (gerarchia-3, tahrima) la foto finisce con la sua clip, sulla dopo c'è la persona ritagliata
  const inserti = insertiDelReel(clips, { ferme: Boolean(E),
    durationSec, formato, fineGancio: hookGrezzo?.endSec ?? 0, sottotitoliY: validatedStyle.subtitles.y,
    stop: proveTempi.map((x) => x.startSec), allunga: !eStileGerarchia(validatedStyle) && !eStileTahrima(validatedStyle),
    salta: (c) => eStileTahrima(validatedStyle) && eOrizzontale(formato) && c.inserto.tipo === 'video' && c.inserto.orient === 'v', // la card verticale
  });
  const insertiTempi = inserti.map((x) => ({ startSec: x.fromSec, endSec: x.fromSec + x.durSec }));
  const occupati = [...proveTempi, ...insertiTempi];
  const libero = (x, altri) => !altri.some((m) => x.startSec < m.endSec + 0.2 && x.endSec > m.startSec - 0.2);
  const moduli = E ? [] : tuttiModuli.filter((m) => libero(m, occupati));
  // 🎬 eterno-v1: ogni grafica è una prova o una battuta, poche e leggibili (scripts/stili/eterno.mjs)
  const editoriali = E && scegliSchede(grafichePossibili(piano), E.grafiche, { durationSec, inizio: hookGrezzo?.endSec ?? 2.5, occupati });
  const { hook, words: tutteParole, cards: tutteCard, lockups } = applicaRegoleRegia(regole, {
    hook: hookGrezzo,
    words: estraiParole(piano, durationSec),
    cards: editoriali ? editoriali.cards : estraiCard(piano, durationSec, hookGrezzo?.endSec ?? 2.5),
    lockupSec: validatedStyle.cinema?.lockup?.enabled ? validatedStyle.cinema.lockup.finestraSec : 0,
    suggerite: (Array.isArray(piano.keywords) ? piano.keywords : []).filter((k) => k?.word).map((k) => String(k.word)),
  });
  // una cosa alla volta (Style Guide 1.2): le card dello stile che cadono su un modulo escono
  const posto = posizionaCard(
    (E ? tutteCard.filter((c) => !c.grande) : tutteCard).filter((c) => libero(c, [...moduli, ...occupati])), piano.viso, formato, validatedStyle);
  let { cards, scartate: cardScartate } = posto;
  let meta = [];
  if (E) {
    // la scheda grande, o quella che perderebbe il suo testo, ha metà schermo e Denis l'altra metà
    const intera = (c) => cards.find((x) => x.startSec === c.startSec && x.body === c.body && x.kicker === c.kicker);
    const zona = formato === '9:16' ? ZONA.sicura : zonaDelFormato(ZONA, formato).sicura, adattato = adattaFormato(validatedStyle, formato, zonaDelFormato(ZONA, formato));
    cards = tutteCard.map((c) => intera(c) ?? postoGrande(c, formato, zona, (x, w) => altezzaCard(x, w, adattato))).filter(Boolean);
    cardScartate = editoriali.scartate.map((x) => `scheda a ${x.at}s: ${x.motivo}`);
    meta = [...inserti.filter((x) => x.modo === 'meta').map((x) => ({ startSec: x.fromSec, endSec: x.fromSec + x.durSec })), ...cards.filter((c) => c.meta).map(({ startSec, endSec }) => ({ startSec, endSec }))].sort((a, b) => a.startSec - b.startSec);
  }
  const words = E ? paroleForti(tutteParole, piano.keywords, E, { durationSec, inizio: hookGrezzo?.endSec ?? 0, occupati: [...occupati, ...cards] }) : tutteParole;
  const prove = provePiano && { ...provePiano, icone: provePiano.icone.filter((i) => libero({ startSec: i.at, endSec: i.at + i.dur }, [...moduli, ...cards, ...insertiTempi])) };
  const punchIns = estraiPunchIns(clips, validatedStyle, durationSec, piano.keywords, [...cards, ...moduli, ...occupati], piano.parole);

  const sfxEnabled = piano.sfx !== false;
  const sfxVolumeScale =
    typeof piano.sfx === 'object' && piano.sfx && typeof piano.sfx.volume === 'number'
      ? Math.max(0, Math.min(2, piano.sfx.volume))
      : 1;

  return {
    props: {
      style: validatedStyle,
      fps,
      formato,
      moduli,
      durationSec,
      clips,
      ambiente: piano.ambiente?.file ? { file: piano.ambiente.file } : null,
      musica: piano.musica?.file
        ? {
            file: piano.musica.file,
            da: Number(piano.musica.da) || 0,
            volume: typeof piano.musica.volume === 'number' ? piano.musica.volume : 0.175,
            parlato: Array.isArray(piano.musica.parlato) ? piano.musica.parlato : [],
            sidechain: Boolean(piano.musica.sidechain),
          }
        : null,
      hook,
      words,
      cards,
      ...(prove && (proveTempi.length || prove.icone.length) ? { prove } : {}),
      // solo con l'apertura editorial-lockup: gli altri stili non hanno la chiave. Ogni lockup porta l'ingombro del viso misurato nel suo tratto
      // (px del frame del formato, già rimappato nel 4:3 ritagliato): il lockup non lo copre mai (scegliPostoLockup).
      ...(lockups?.length ? { lockups: lockups.map((l) => {
        const { width: W, height: H } = dimensioni(formato);
        const viso = visoNelTempo((visoCanvas || []).map(([t, x, y, s]) => ({ t, x, y, s })), l.startSec, l.endSec - l.startSec, W, H);
        return viso ? { ...l, viso } : l;
      }) } : {}),
      punchIns,
      ...(meta.length ? { meta } : {}),
      ...(inserti.length ? { inserti } : {}),
      sfxEnabled,
      sfxVolumeScale,
      // solo con displayMode «gerarchia-3» nel 9:16: blocchi a 3 livelli già impaginati (gli altri stili non hanno la chiave)
      ...(eStileGerarchia(validatedStyle) && formato === '9:16' && words.length ? (() => {
        const { words: parole, ctx, ritagli } = contestoGerarchia(piano, { visoCanvas, opzFusione: validatedStyle.subtitles?.fusioneGiganti });
        const blocchi = costruisciGerarchia(parole, ctx);
        return blocchi.length ? { gerarchia: { blocchi, ritagli } } : {};
      })() : {}),
      // solo con displayMode «tahrima» nel 9:16 e nel 16:9 nativo (non nel 4:3): blocchi con beat già impaginati e ritagli della persona
      ...(eStileTahrima(validatedStyle) && (formato === '9:16' || formato === '16:9') && words.length ? (() => {
        const { words: parole, ctx, ritagli } = contestoTahrima(piano, validatedStyle, { visoCanvas, formato });
        const { blocchi } = costruisciTahrima(parole, ctx);
        return blocchi.length ? { tahrima: { blocchi, ritagli } } : {};
      })() : {}),
    },
    safeZoneModifiche,
    regole,
    moduliScartati,
    cardScartate,
    cropAvvisi,
  };
}
