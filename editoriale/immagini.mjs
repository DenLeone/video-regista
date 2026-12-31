// 🖼 Editoriale: quali foto possono andare in pagina e come si tagliano (News e Shop).
// analizza-foto.py misura (volti, scritte, barra di stato, impronta); qui si decide, con funzioni pure e testate.
// Regola di fondo: nel dubbio la foto NON va in pagina. News → pagina tipografica; Shop → errore «manca foto prodotto».
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

const QUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(QUI, 'analizza-foto.py');
const python = () => process.env.EDITORIALE_PYTHON || process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const EST = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// ── misure ───────────────────────────────────────────────────────────────────
// Senza lo strumento di misura ci si ferma con un errore chiaro: scartare tutte le foto in silenzio darebbe News di solo testo
// o un falso «manca foto prodotto». Una singola foto illeggibile invece vale null e si scarta da sola.
export const SENZA_OPENCV = 'OpenCV non disponibile';
const GUASTI = { 3: `${SENZA_OPENCV}: installa con «python -m pip install numpy opencv-python-headless»`, 4: `${SENZA_OPENCV}: manca il modello dei volti (pc/rotolo/modelli/face_detection_yunet_2023mar.onnx, oppure VISO_MODELLO)` };
const lancia = (args, py = python()) => new Promise((ok, ko) => {
  execFile(py, [SCRIPT, ...args], { encoding: 'utf8', timeout: 120_000, maxBuffer: 1 << 26, windowsHide: true }, (e, out) => {
    if (e?.code === 'ENOENT') return ko(new Error(`${SENZA_OPENCV}: Python non trovato (EDITORIALE_PYTHON per indicarlo)`));
    if (e) return ko(new Error(GUASTI[e.code] || 'analisi delle foto non riuscita'));
    try { ok(JSON.parse(out)); } catch { ko(new Error('analisi delle foto non riuscita')); }
  });
});

/** Da chiamare all'inizio di ogni giro, prima di Gemini e del render: lancia «OpenCV non disponibile» se manca qualcosa. Restituisce { python, versione, opencv }. */
export const controllaOpenCV = () => lancia(['--chi']);

// data: URI o percorsi → file veri in una cartella temporanea, poi `fn(file)`; quelli illeggibili restano null
async function conFile(foto, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'foto-'));
  try {
    return await fn(foto.map((f, i) => {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(f || ''));
      if (!m) return f && fs.existsSync(f) ? f : path.join(dir, 'manca');
      const file = path.join(dir, `${i}.${EST[m[1]]}`);
      fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
      return file;
    }));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** Una analisi per foto (null = non misurata: la foto non è utilizzabile). `python`: l'interprete, se non è quello di sistema. */
export async function analizzaFoto(foto, { python: py } = {}) {
  if (!foto.length) return [];
  const r = await conFile(foto, (f) => lancia(f, py));
  return foto.map((_, i) => r?.[i] || null);
}

/** Coppie [i, j] di foto uguali o quasi (stesso scatto ritagliato, ridimensionato o ricolorato). */
export async function coppieSimili(foto) {
  if (foto.length < 2) return [];
  const r = await conFile(foto, (f) => lancia(['--simili', ...f]));
  return r.filter(([, , distanza, comuni, quota]) => quasiUguali({ distanza, comuni, quota })).map(([i, j]) => [i, j]);
}

/** Coppie [i, j] di fotogrammi quasi identici, dalla sola impronta (veloce: serve su decine di fotogrammi dello stesso video). */
export async function coppieGemelle(foto, bit = 6) {
  if (foto.length < 2) return [];
  return (await conFile(foto, (f) => lancia(['--impronte', ...f]))).filter(([, , d]) => d <= bit).map(([i, j]) => [i, j]);
}

export const SIMILI = { distanza: 8, comuni: 40, quota: 0.1 };
/** Stessa foto? Impronta quasi identica (≤ 8 bit su 64) oppure almeno 40 punti in comune, pari al 10% dei dettagli. */
export const quasiUguali = ({ distanza, comuni = 0, quota = 0 }, s = SIMILI) => distanza <= s.distanza || (comuni >= s.comuni && quota >= s.quota);

// ── scarti sulle misure ──────────────────────────────────────────────────────
export const SOGLIE = { righe: 6, area: 0.012, areaSola: 0.06, lato: 600, nitidezza: 8 };

/** Mappa, documento, tabella o grafica piena di scritte: almeno 6 righe di testo (1,2% della foto) oppure scritte su più del 6%. */
export const scritteFitte = (a, s = SOGLIE) => (a.testo.righe >= s.righe && a.testo.area >= s.area) || a.testo.area >= s.areaSola;

/** Perché la foto non può andare in pagina, guardando solo le misure ('' = passa). `shop`: le scritte si giudicano dopo, sapendo dov'è il prodotto (scritteFuori). */
export function motivoMisure(a, { shop = false } = {}, s = SOGLIE) {
  if (!a) return 'foto non misurabile';
  if (Math.min(a.w, a.h) < s.lato) return `foto troppo piccola (${a.w}×${a.h})`;
  if (a.barraStato) return 'schermata del telefono (barra di stato)';
  if (!shop && a.girata) return 'foto messa di lato o capovolta';
  if (!shop && scritteFitte(a, s)) return 'mappa, documento o schermata piena di scritte';
  return '';
}

/**
 * Shop: le scritte stampate su confezione ed etichetta (integratori, scatole, cibo) sono il prodotto e non contano; contano quelle FUORI dal suo riquadro.
 * `prodotto` = [x, y, w, h] in frazioni; `confezione` = Gemini conferma che le scritte sono stampate sul prodotto. Senza queste due prove, molte scritte = bocciata.
 */
export function scritteFuori(a, prodotto, confezione = false, s = SOGLIE) {
  const righe = a.righe || [];
  if (scritteFitte(a, s) && !(prodotto && confezione)) return 'piena di scritte, e non risulta che siano sulla confezione';
  if (!prodotto) return a.testo.bordi >= 2 ? 'scritte dell\'app sul bordo' : '';
  const [x, y, w, h] = prodotto, m = 0.03;
  const estranee = righe.filter(([rx, ry, rw, rh]) => { const cx = rx + rw / 2, cy = ry + rh / 2; return cx < x - m || cx > x + w + m || cy < y - m || cy > y + h + m; });
  if (scritteFitte({ testo: { righe: estranee.length, area: estranee.reduce((t, r) => t + r[2] * r[3], 0) } }, s)) return 'scritte attorno al prodotto';
  return estranee.filter((r) => r[1] < 0.08 || r[1] + r[3] > 0.92).length >= 2 ? 'scritte dell\'app sul bordo' : '';
}

/** Quota dei dettagli della foto che resta nel ritaglio `t` (0–1). Senza misure vale 1: non si boccia quello che non si è misurato. */
export function soggettoVisibile(a, t) {
  if (!a?.fasce || !t) return 1;
  const quota = (f, da, larga) => f.reduce((s, q, k) => s + q * Math.max(0, Math.min((k + 1) / f.length, da + larga) - Math.max(k / f.length, da)) * f.length, 0);
  return quota(a.fasce.x, t.x, t.w) * quota(a.fasce.y, t.y, t.h);
}
export const SOGGETTO_MINIMO = 0.35;
/** Una foto col verso sbagliato per la pagina (una panoramica a tutta altezza, una verticale nella fascia): del soggetto resta un pezzo. I volti hanno già la loro regola. */
export const versoSbagliato = (a, t) => (a?.volti?.length || soggettoVisibile(a, t) >= SOGGETTO_MINIMO ? '' : `foto ${a.w > a.h ? 'orizzontale' : 'verticale'} nel posto sbagliato: resta solo il ${Math.round(soggettoVisibile(a, t) * 100)}% di quello che si vede`);

// ── taglio ───────────────────────────────────────────────────────────────────
const tocca = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const dentro = (r, W, H, m) => r.x >= m && r.y >= m && r.x + r.w <= W - m && r.y + r.h <= H - m;
const fuori = (r, W, H) => r.x + r.w <= 0 || r.y + r.h <= 0 || r.x >= W || r.y >= H;

/** Il riquadro del volto di YuNet va dalla fronte al mento: si allarga a testa intera (capelli sopra, mento sotto, orecchie ai lati). */
export const testaIntera = ([x, y, w, h]) => ({ x: x - w * 0.15, y: y - h * 0.4, w: w * 1.3, h: h * 1.55 });
/** giaTagliata (News, «scena»): i capelli stimati oltre il bordo alto della foto non esistono nell'originale e non contano; dalla fronte al mento il volto sta sempre intero. */
const testaVera = (v, giaTagliata) => { const t = testaIntera(v); return giaTagliata && t.y < 0 && v[1] >= 0 ? { ...t, y: 0, h: t.y + t.h, alBordo: true } : t; };

/**
 * Il ritaglio della foto per un riquadro `larghezza`×`altezza` della pagina.
 * tieni = riquadri [x, y, w, h] in frazioni (il prodotto) da tenere interi come i volti; ostacoli = zone del riquadro coperte da testi o header.
 * Vincoli duri: ogni volto importante e ogni riquadro da tenere sta tutto dentro e fuori dagli ostacoli; un volto minore ma ben visibile non è mai tagliato.
 * libera = la y del riquadro sopra cui volti importanti (fronte-mento) e prodotto non possono stare: sopra restano solo i capelli, mai tagliati.
 * Restituisce { x, y, w, h } in frazioni della foto (più `scala`), o null: la foto non regge questo layout e non si forza.
 */
export function calcolaTaglio(a, { larghezza, altezza, ostacoli = [], tieni = [], zona = null, zoomMax = 1.4, ingrandimentoMax = 2, libera = 0, giaTagliata = false } = {}) {
  const base = Math.max(larghezza / a.w, altezza / a.h);
  if (base > ingrandimentoMax) return null; // sgranata
  const tutti = (a.volti || []).map((v) => ({ b: testaVera(v, giaTagliata), area: v[2] * v[3], alto: v[3] }));
  const massimo = Math.max(0, ...tutti.map((v) => v.area));
  const sottoHeader = [...(a.volti || []).filter((v) => v[2] * v[3] >= massimo * 0.25), ...tieni];
  const principali = [...tutti.filter((v) => v.area >= massimo * 0.25).map((v) => v.b), ...tieni.map(([x, y, w, h]) => ({ x, y, w, h }))];
  const minori = tutti.filter((v) => v.area < massimo * 0.25);
  const z = zona || { y0: 0, y1: altezza };
  const centro = principali.length
    ? { x: (Math.min(...principali.map((p) => p.x)) + Math.max(...principali.map((p) => p.x + p.w))) / 2, y: (Math.min(...principali.map((p) => p.y)) + Math.max(...principali.map((p) => p.y + p.h))) / 2 }
    : { x: a.fuoco?.[0] ?? 0.5, y: a.fuoco?.[1] ?? 0.5 };
  const meta = { x: larghezza / 2, y: z.y0 + (z.y1 - z.y0) * 0.5 };
  const PASSI = 24;
  let meglio = null;
  for (let zoom = 1; zoom <= zoomMax + 1e-6; zoom += 0.1) {
    const k = base * zoom;
    if (k > ingrandimentoMax) break;
    const fw = a.w * k, fh = a.h * k, sx = fw - larghezza, sy = fh - altezza;
    for (let i = 0; i <= (sx > 1 ? PASSI : 0); i++) for (let j = 0; j <= (sy > 1 ? PASSI : 0); j++) {
      const ox = (sx * i) / PASSI, oy = (sy * j) / PASSI;
      const inPagina = (b) => ({ x: b.x * fw - ox, y: b.y * fh - oy, w: b.w * fw, h: b.h * fh });
      const m = Math.min(larghezza, altezza) * 0.015;
      if (!principali.every((p) => { const r = inPagina(p); if (p.alBordo && Math.abs(r.y) < 1) { r.y += m; r.h -= m; } return dentro(r, larghezza, altezza, m) && !ostacoli.some((o) => tocca(r, o)); })) continue;
      if (libera && sottoHeader.some((b) => b[1] * fh - oy < libera)) continue;
      if (!minori.every((v) => { if (v.alto * fh < 70) return true; const r = inPagina(v.b); return fuori(r, larghezza, altezza) || (dentro(r, larghezza, altezza, 0) && !ostacoli.some((o) => tocca(r, o))); })) continue;
      const c = { x: centro.x * fw - ox, y: centro.y * fh - oy };
      const costo = Math.hypot((c.x - meta.x) / larghezza, (c.y - meta.y) / altezza) + (zoom - 1) * 0.8;
      if (!meglio || costo < meglio.costo - 1e-9) meglio = { costo, x: ox / fw, y: oy / fh, w: larghezza / fw, h: altezza / fh, scala: +k.toFixed(3) };
    }
  }
  if (!meglio) return null;
  const { costo, ...t } = meglio;
  return t;
}

/**
 * Perché una foto non regge il riquadro, col confine superato in pixel della pagina (per il log): si misura al taglio più largo possibile,
 * col soggetto messo il più in alto possibile nella zona libera. `box` = il riquadro in pagina, `libera` = y della pagina.
 */
export function confiniSuperati(a, box, { tieni = [], libera = box.y, ingrandimentoMax = 2, giaTagliata = false } = {}) {
  const k = Math.max(box.w / a.w, box.h / a.h), fw = a.w * k, fh = a.h * k, basso = box.y + box.h, destra = box.x + box.w;
  if (k > ingrandimentoMax) return [`foto troppo piccola (andrebbe ingrandita ${k.toFixed(1)} volte)`];
  const massimo = Math.max(0, ...(a.volti || []).map((v) => v[2] * v[3]));
  const r = [];
  for (const v of (a.volti || []).filter((x) => x[2] * x[3] >= massimo * 0.25)) { const t = testaVera(v, giaTagliata); r.push({ nome: 'volto', x: t.x, w: t.w, cima: v[1], testa: t.y, fondo: t.y + t.h }); }
  for (const [x, y, w, h] of tieni) r.push({ nome: 'prodotto', x, w, cima: y, testa: y, fondo: y + h });
  if (!r.length) return ['nessun volto e nessun prodotto riconosciuto'];
  const limita = (n, max) => Math.min(Math.max(0, max), Math.max(0, n));
  const oy = limita(Math.min(...r.map((b) => b.cima)) * fh - (libera - box.y), fh - box.h);
  const sx = Math.min(...r.map((b) => b.x)), dx = Math.max(...r.map((b) => b.x + b.w));
  const ox = limita(((sx + dx) / 2) * fw - box.w / 2, fw - box.w);
  const e = [];
  for (const b of r) {
    const y = (n) => Math.round(box.y + n * fh - oy), x = (n) => Math.round(box.x + n * fw - ox);
    if (y(b.cima) < libera) e.push(`${b.nome} sopra y ${libera} (parte da y ${y(b.cima)})`);
    if (y(b.testa) < box.y) e.push(`${b.nome} tagliato in alto (parte da y ${y(b.testa)})`);
    if (y(b.fondo) > basso) e.push(`${b.nome} sotto y ${basso} (arriva a y ${y(b.fondo)})`);
    if (x(b.x) < box.x) e.push(`${b.nome} oltre x ${box.x} (parte da x ${x(b.x)})`);
    if (x(b.x + b.w) > destra) e.push(`${b.nome} oltre x ${destra} (arriva a x ${x(b.x + b.w)})`);
  }
  return e.length ? e : ['coperto dall\'header, troppo vicino al bordo, o un altro volto verrebbe tagliato'];
}

/** L'altezza in pixel della pagina del volto più grande che si vede in quel taglio (0 = nessun volto misurato). */
export const voltoMaggiore = (a, t) => (!t?.scala ? 0 : Math.max(0, ...(a?.volti || []).filter(([x, y, w, h]) => x + w > t.x && y + h > t.y && x < t.x + t.w && y < t.y + t.h).map((v) => v[3] * a.h * t.scala)));

/** Lo stile dell'<img> dentro il suo riquadro (overflow nascosto) per mostrare esattamente quel taglio. */
export const stileTaglio = (t) => `left:${(-t.x / t.w * 100).toFixed(3)}%;top:${(-t.y / t.h * 100).toFixed(3)}%;width:${(100 / t.w).toFixed(3)}%;height:${(100 / t.h).toFixed(3)}%`;

/** I riquadri (volti interi e prodotto) in pixel della pagina, dentro la foto messa in `box`: li ricontrolla la guardia prima dell'export. */
export function riquadriInPagina(a, taglio, box, tieni = [], giaTagliata = false) {
  const massimo = Math.max(0, ...(a?.volti || []).map((v) => v[2] * v[3]));
  const lista = [...(a?.volti || []).filter((v) => v[2] * v[3] >= massimo * 0.25).map((v) => testaVera(v, giaTagliata)), ...tieni.map(([x, y, w, h]) => ({ x, y, w, h }))];
  return lista.map((r) => ({ x: Math.round(box.x + ((r.x - taglio.x) / taglio.w) * box.w), y: Math.round(box.y + ((r.y - taglio.y) / taglio.h) * box.h), w: Math.round((r.w / taglio.w) * box.w), h: Math.round((r.h / taglio.h) * box.h) }));
}

// ── ritaglio del prodotto da una schermata Shop ──────────────────────────────
/**
 * Il riquadro del prodotto dato da Gemini [ymin, xmin, ymax, xmax] (0–1000) → riquadro usabile, o il motivo del rifiuto.
 * Mai la schermata intera: un riquadro che la copre quasi tutta non è un prodotto. Le fasce di stato e dei tasti si tolgono sempre.
 */
export const FASCE_APP = { alto: 60, basso: 900 }; // sopra: orario, batteria, rete; sotto: tasti e barra dell'app
export function boxProdotto(b) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every((v) => Number.isFinite(v) && v >= 0 && v <= 1000) || b[2] <= b[0] || b[3] <= b[1]) return { motivo: 'prodotto non trovato nella schermata' };
  const area = (y0, x0, y1, x1) => Math.max(0, y1 - y0) * Math.max(0, x1 - x0) / 1e6;
  if (area(...b) > 0.6) return { motivo: 'il riquadro è quasi tutta la schermata' };
  const c = [Math.max(b[0], FASCE_APP.alto), b[1], Math.min(b[2], FASCE_APP.basso), b[3]];
  if (area(...c) < area(...b) * 0.9) return { motivo: 'il riquadro prende le barre del telefono o dell\'app' };
  if (area(...c) < 0.02) return { motivo: 'prodotto troppo piccolo nella schermata' };
  return { box: c };
}

/** Il secondo sguardo di Gemini su OGNI immagine Shop, già ritagliata: se non risponde l'immagine è bocciata. */
export const PROMPT_PULITA = (n) => `Guarda ${n > 1 ? `le ${n} immagini (nell'ordine 1…${n})` : "l'immagine"}. Devono andare su un carosello pubblico di un negozio.
Rispondi solo JSON: {"immagini":[{"n":1,"interfaccia":true|false,"commissioni":true|false,"sovrascritte":true|false,"scritte_confezione":true|false,"prodotto_intero":true|false,"box_prodotto":[ymin,xmin,ymax,xmax]|null}, …]} con UNA voce per immagine.
- "interfaccia": si vede anche un solo elemento di un'app o del telefono (orario, batteria, rete, tasti, icone, cuori, carrello, frecce, prezzi, stelle, contatore delle foto, barra di ricerca).
- "commissioni": si leggono commissioni, guadagni, percentuali di affiliazione, campioni gratuiti o dati del pannello creator.
- "sovrascritte": scritte, sottotitoli, bollini o loghi aggiunti sopra la foto. Le scritte stampate sul prodotto o sulla confezione NON contano.
- "scritte_confezione": true se le scritte che si leggono sono stampate sul prodotto, sull'etichetta o sulla scatola; false se non ce ne sono o se stanno altrove.
- "prodotto_intero": il prodotto è riconoscibile e non tagliato dai bordi.
- "box_prodotto": il riquadro stretto del prodotto, coordinate 0–1000; null se non si vede.`;

/** La risposta del secondo sguardo → un esito per immagine. Chiuso per difetto: voce mancante o campo non booleano = bocciata. */
export function esitiPulita(j, n) {
  const voci = Array.isArray(j?.immagini) ? j.immagini : [];
  return Array.from({ length: n }, (_, i) => {
    const v = voci.find((x) => Number(x?.n) === i + 1);
    if (!v || ['interfaccia', 'commissioni', 'sovrascritte', 'prodotto_intero'].some((k) => typeof v[k] !== 'boolean')) return { ok: false, motivo: 'controllo visivo senza risposta' };
    if (v.commissioni) return { ok: false, motivo: 'commissioni o pannello creator visibili' };
    if (v.interfaccia) return { ok: false, motivo: 'elementi dell\'app visibili' };
    if (v.sovrascritte) return { ok: false, motivo: 'scritte sovrapposte' };
    if (!v.prodotto_intero) return { ok: false, senzaProdotto: true, motivo: 'prodotto tagliato o non riconoscibile' };
    const b = v.box_prodotto;
    const valido = Array.isArray(b) && b.length === 4 && b.every((x) => Number.isFinite(x) && x >= 0 && x <= 1000) && b[2] > b[0] && b[3] > b[1];
    return { ok: true, motivo: '', confezione: v.scritte_confezione === true, prodotto: valido ? [b[1] / 1000, b[0] / 1000, (b[3] - b[1]) / 1000, (b[2] - b[0]) / 1000] : null };
  });
}

/**
 * Le foto Shop che possono andare in pagina, in ordine: [{ immagine, analisi, prodotto, … }]. `candidate` = [{ immagine, … }].
 * Un fotogramma dei video (`video`) col volto resta anche senza prodotto intero: può servire solo da «solo volto».
 * tieniSimili: i doppioni non si scartano qui, ogni foto porta l'elenco delle sue simili (`simili`) e chi le assegna ne usa una.
 * 1. misure (dimensione, barra di stato) → 2. secondo sguardo di Gemini → 3. scritte fuori dal prodotto → 4. doppioni. `scarti` riceve { n, motivo }.
 */
export async function fotoPulite(candidate, { gemini, analizza = analizzaFoto, simili = coppieSimili, scarti = [], leggi = comeParte, tieniSimili = false } = {}) {
  const analisi = await analizza(candidate.map((c) => c.immagine));
  const via = (c, motivo) => scarti.push({ n: candidate.indexOf(c) + 1, motivo });
  let vive = candidate.map((c, i) => ({ c, analisi: analisi[i] })).filter(({ c, analisi: a }) => { const m = motivoMisure(a, { shop: true }); if (m) via(c, m); return !m; });
  if (!vive.length) return [];
  let risposta = null;
  try { risposta = await gemini(PROMPT_PULITA(vive.length), { temperatura: 0, immagini: vive.map(({ c }) => leggi(c.immagine)) }); } catch { /* nessuna risposta = tutte bocciate */ }
  const esiti = esitiPulita(risposta, vive.length);
  vive = vive.map((v, i) => ({ ...v, e: esiti[i] }))
    .map((v) => (v.e.senzaProdotto && v.c.video && v.analisi.volti?.length ? { ...v, e: { ok: true, motivo: '', confezione: false, prodotto: null } } : v))
    .filter(({ c, analisi: a, e }) => { const m = e.ok ? scritteFuori(a, e.prodotto, e.confezione) : e.motivo; if (m) via(c, m); return !m; });
  const coppie = await simili(vive.map(({ c }) => c.immagine));
  const foto = (i) => ({ ...vive[i].c, pulita: true, analisi: vive[i].analisi, prodotto: vive[i].e.prodotto || vive[i].c.prodotto || null });
  if (tieniSimili) return vive.map((_, i) => ({ ...foto(i), simili: vive.filter((__, k) => k !== i && (!coppie || coppie.some(([x, y]) => (x === i && y === k) || (x === k && y === i)))).map((v) => v.c.immagine) }));
  const tenute = [];
  vive.forEach((v, i) => {
    // confronto non riuscito: resta solo la prima, meglio una foto in meno che la stessa due volte
    const doppia = coppie ? coppie.some(([a, b]) => b === i && tenute.includes(a)) : i > 0;
    if (doppia) via(v.c, 'foto uguale o quasi a un\'altra'); else tenute.push(i);
  });
  // `pulita` = passata da tutti i controlli: senza, renderizzaShop non la stampa
  return tenute.map(foto);
}

export function comeParte(f) {
  const m = /^data:([^;]+);base64,(.+)$/.exec(String(f));
  if (m) return { mime: m[1], dati: m[2] };
  const est = path.extname(f).toLowerCase();
  return { mime: est === '.png' ? 'image/png' : est === '.webp' ? 'image/webp' : 'image/jpeg', dati: fs.readFileSync(f).toString('base64') };
}
