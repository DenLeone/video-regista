// Fase 4B — Adapter di produzione tra la pipeline reale di video-regista (`Piano`) e la composizione Remotion `ParametricReel`.
// - Mantiene `blackden-v1` al 100% sul percorso legacy collaudato (`Cinematico`, zero regressioni).
// - Qualsiasi altro stile valido presente in `stili/<slug>/style.json` (non fixture) viene adattato a `mode: "produzione"`
//   (rispetto tassativo di `zone.json` tramite `adattaAZoneProduzione()`) e instradato su `ParametricReel`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { caricaStile, elencaStili, STILI_DIR } from '../../stili/loader.ts';
import { adattaAZoneProduzione, StylePackSchema } from '../../stili/schema.ts';
import { risolviRegole } from '../../stili/regole.ts';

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
 * Decide il routing di produzione per uno stile richiesto dal brief o dal bot:
 * - vuoto o `blackden-v1` → percorso legacy collaudato (`Cinematico`), zero regressioni;
 * - slug presente in `stili/<slug>/style.json` → `ParametricReel` con `StylePack` garantito in `mode: "produzione"`;
 * - stile legacy archiviato (`Cinematico`, `Kal`, `Focus`...) → percorso legacy;
 * - sconosciuto → `{ mode: "not_found" }` (il Regista potrà cercare su Drive/R2 o segnalare errore).
 */
export function risolviRoutingStile(
  richiesto,
  { stiliDir = STILI_DIR, consentiFixture = false } = {},
) {
  const clean = String(richiesto || '').trim();
  const compact = clean.toLowerCase().replace(/\s+/g, '');

  // Default assoluto e stile ufficiale: percorso legacy blackden-v1 invariato
  if (!clean || compact === 'blackden-v1' || compact === 'blackdenv1') {
    return {
      mode: 'legacy',
      composition: 'Cinematico',
      styleId: 'blackden-v1',
      style: null,
      safeZoneModifiche: [],
    };
  }

  const slug = normalizzaIdStile(clean);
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

function estraiPunchIns(clipsTimeline, style, durationSec) {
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

export function applicaRegoleRegia(regole, { hook, words, cards }) {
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

export function adattaRegiaAParametricReel({ piano, style, regia = null }) {
  if (!piano || typeof piano !== 'object') {
    throw new Error('adattaRegiaAParametricReel: manca oggetto piano valido');
  }
  const parsedStyle = StylePackSchema.parse(style);
  const { style: prodStyle, modifiche: safeZoneModifiche } =
    parsedStyle.meta.mode === 'clone'
      ? adattaAZoneProduzione(parsedStyle)
      : { style: parsedStyle, modifiche: [] };

  const validatedStyle = StylePackSchema.parse(prodStyle);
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
      punch: Boolean(c.punch),
      orient: c.orient === 'h' ? 'h' : 'v',
      audio: c.audio ? { file: c.audio.file, start: Number(c.audio.start) || 0 } : null,
      muto: Boolean(c.muto),
      broll: Boolean(c.broll),
      volume: typeof c.volume === 'number' ? c.volume : 1,
      jl: c.jl ? { inizio: Number(c.jl.inizio) || 0, fine: Number(c.jl.fine) || 0 } : null,
      inserto: c.inserto || null,
    });
    cursor += durSec;
  }

  const durationSec = Number(Math.max(1.0, cursor > 0 ? cursor : 8.0).toFixed(3));
  const regole = risolviRegole(validatedStyle);
  const hookGrezzo = regole.usesHookTitle ? estraiHook(piano, regia) : null;
  const { hook, words, cards } = applicaRegoleRegia(regole, {
    hook: hookGrezzo,
    words: estraiParole(piano, durationSec),
    cards: estraiCard(piano, durationSec, hookGrezzo?.endSec ?? 2.5),
  });
  const punchIns = estraiPunchIns(clips, validatedStyle, durationSec);

  const sfxEnabled = piano.sfx !== false;
  const sfxVolumeScale =
    typeof piano.sfx === 'object' && piano.sfx && typeof piano.sfx.volume === 'number'
      ? Math.max(0, Math.min(2, piano.sfx.volume))
      : 1;

  return {
    props: {
      style: validatedStyle,
      fps,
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
      punchIns,
      sfxEnabled,
      sfxVolumeScale,
    },
    safeZoneModifiche,
    regole,
  };
}
