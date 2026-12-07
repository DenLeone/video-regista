// 📰 Editoriale (7/12): il carosello Instagram del giorno, stile «Editoriale» di itsblackden.
//   1. tema: argomento a riga di comando, o TEMA (input del workflow / dal bot), o il piano su Drive
//      (00 · Preparazione/piano-editoriale.json: {"temi":[{"data":"2026-12-08","tema":"…","note":"…"}]} o una lista;
//      vince la voce con la data di oggi, sennò la prima senza data non ancora usata)
//   2. scaletta (Gemini, JSON): 6–8 slide con layout, titoli, parole in oro, testi, ricerche d'immagine, didascalia
//   3. immagini libere da Wikimedia Commons (stessa ricerca del Documentario), con il credito
//   4. pagine 1080×1350 (render.mjs) → 03 · Da pubblicare/Editoriale - AAAA-MM-GG - <Slug>/
//      01.png…, jpg/01.jpg…, caption.txt, stato.json
//   5. anteprima su Telegram con «Pubblica ora» / «Salta»; alle 13:30 pubblica-ig.mjs pubblica se non saltato.
// Repo pubblico: nei log solo conteggi, mai il tema, i testi o la didascalia.
// Variabili: GEMINI_API_KEY_GRATIS / GEMINI_API_KEY, RCLONE_REMOTE, NOTIFY_URL, NOTIFY_TOKEN, TEMA

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { LAYOUT, LIMITI } from './tema.ts';
import { renderizza } from './render.mjs';
import { DIR_PUBBLICARE } from '../scripts/cartelle.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const REMOTE = process.env.RCLONE_REMOTE || 'gdrive';
export const DIR_PREPARAZIONE = process.env.DIR_PREPARAZIONE || '00 · Preparazione';
export const PIANO = 'piano-editoriale.json';
export const USATI = '_editoriale-usati.json'; // lo scriviamo noi: il piano di Denis non si tocca mai
const log = (...a) => console.log('[editoriale]', ...a);

// data di oggi in Italia (il runner è in UTC)
export const oggiRoma = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const prefissoCartella = (data) => `Editoriale - ${data} - `;
// slug leggibile per il nome della cartella su Drive: niente caratteri vietati, al massimo 40 lettere
export function slugga(s) {
  const t = String(s || '').normalize('NFC').replace(/[\\/:*?"<>|#%{}~&]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
  return t || 'Senza titolo';
}
const parole = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

// ── 1. tema ──────────────────────────────────────────────────────────────────────────────────────────
export function scegliTema({ diretto, piano, usati = [], oggi }) {
  if (String(diretto || '').trim()) return { tema: String(diretto).trim(), note: '', daPiano: false };
  const voci = (Array.isArray(piano) ? piano : piano?.temi || [])
    .map((v) => (typeof v === 'string' ? { tema: v } : v))
    .filter((v) => String(v?.tema || '').trim());
  const fatti = new Set(usati.map((u) => String(u).trim().toLowerCase()));
  const libera = (v) => !fatti.has(String(v.tema).trim().toLowerCase());
  const scelta = voci.find((v) => v.data === oggi && libera(v)) || voci.find((v) => !v.data && libera(v));
  return scelta ? { tema: String(scelta.tema).trim(), note: String(scelta.note || '').trim(), daPiano: true } : null;
}

// ── 2. scaletta ──────────────────────────────────────────────────────────────────────────────────────
export const PROMPT = (tema, note, errori = []) => `Sei il caporedattore di itsblackden, pagina Instagram italiana. Scrivi un carosello in stile «Editoriale»: un racconto giornalistico per immagini, preciso e asciutto, con un'idea forte.

TEMA: ${tema}
${note ? `NOTE DI DENIS: ${note}\n` : ''}
REGOLE
- Da ${LIMITI.slideMin} a ${LIMITI.slideMax} slide. La prima ha layout "copertina", l'ultima "verdetto"; in mezzo alterna "dato" e "ritaglio" (almeno uno per tipo).
  · copertina: kicker (frase corsiva breve), titolo d'impatto, niente testo o al massimo 15 parole, "cerca" per la foto.
  · dato: un fatto con una cifra: "numero" (la cifra chiave, es. "150 $", "1979", "4 mln") e/o "data" (es. "1 luglio 1979"), titolo, testo.
  · ritaglio: una foto d'epoca o un articolo: "cerca" per la foto, kicker = didascalia breve, titolo, testo.
  · verdetto: la chiusura editoriale, una tesi netta: kicker, titolo forte, testo breve.
- titolo: massimo ${LIMITI.caratteriTitolo} caratteri. kicker: massimo ${LIMITI.caratteriKicker}. numero: massimo ${LIMITI.caratteriNumero}. data: massimo ${LIMITI.caratteriData}.
- testo: italiano semplice, MASSIMO ${LIMITI.paroleTesto} parole per slide.
- evidenzia: 1 o 2 parole chiave copiate identiche dal titolo (andranno in oro).
- cerca: in inglese, 2–5 parole concrete da cercare su Wikimedia Commons (nomi propri, oggetti, luoghi, anni). Niente concetti astratti.
- Solo fatti veri e verificabili. Se non sei sicuro di una cifra, non metterla.
- caption: la didascalia di Instagram in italiano, massimo 1800 caratteri: un attacco forte, 3–5 paragrafi brevi, una domanda ai lettori, poi 5–8 hashtag.
- slug: il tema in 2–4 parole (per il nome della cartella).
${errori.length ? `\nIL TENTATIVO PRIMA AVEVA QUESTI ERRORI, CORREGGILI:\n- ${errori.join('\n- ')}\n` : ''}
Rispondi SOLO con JSON: {"slug":"…","slide":[{"layout":"copertina","kicker":"…","titolo":"…","evidenzia":["…"],"testo":"…","cerca":"…"},{"layout":"dato","data":"…","numero":"…","kicker":"…","titolo":"…","evidenzia":["…"],"testo":"…"}],"caption":"…"}`;

const taglia = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n).trim();
export function normalizzaScaletta(j, tema) {
  const slide = (Array.isArray(j?.slide) ? j.slide : []).map((s) => {
    const titolo = taglia(s?.titolo, 200);
    const out = { layout: String(s?.layout || '').trim().toLowerCase(), titolo };
    if (s?.kicker) out.kicker = taglia(s.kicker, LIMITI.caratteriKicker);
    if (s?.testo) out.testo = String(s.testo).replace(/\s+/g, ' ').trim();
    if (s?.data) out.data = taglia(s.data, LIMITI.caratteriData);
    if (s?.numero) out.numero = taglia(s.numero, LIMITI.caratteriNumero);
    if (s?.cerca) out.cerca = taglia(s.cerca, 80);
    // in oro solo parole che ci sono davvero nel titolo
    const ev = (Array.isArray(s?.evidenzia) ? s.evidenzia : [s?.evidenzia]).map((p) => String(p || '').trim()).filter((p) => p && titolo.toLowerCase().includes(p.toLowerCase()));
    if (ev.length) out.evidenzia = ev.slice(0, 3);
    return out;
  });
  return { tema, slug: slugga(j?.slug || tema), slide, caption: String(j?.caption || '').trim() };
}

// errori da correggere (vuoto = va bene)
export function validaScaletta(s) {
  const e = [];
  const n = s?.slide?.length || 0;
  if (n < LIMITI.slideMin || n > LIMITI.slideMax) e.push(`servono da ${LIMITI.slideMin} a ${LIMITI.slideMax} slide, sono ${n}`);
  if (n && s.slide[0].layout !== 'copertina') e.push('la prima slide deve essere "copertina"');
  if (n && s.slide[n - 1].layout !== 'verdetto') e.push('l\'ultima slide deve essere "verdetto"');
  (s?.slide || []).forEach((x, i) => {
    const k = `slide ${i + 1}`;
    if (!LAYOUT.includes(x.layout)) e.push(`${k}: layout "${x.layout}" sconosciuto (${LAYOUT.join(', ')})`);
    if (!x.titolo) e.push(`${k}: manca il titolo`);
    else if (x.titolo.length > LIMITI.caratteriTitolo) e.push(`${k}: titolo di ${x.titolo.length} caratteri (massimo ${LIMITI.caratteriTitolo})`);
    if (parole(x.testo) > LIMITI.paroleTesto) e.push(`${k}: testo di ${parole(x.testo)} parole (massimo ${LIMITI.paroleTesto})`);
    if (x.layout === 'dato' && !x.numero && !x.data) e.push(`${k}: un "dato" vuole "numero" o "data"`);
  });
  if (!s?.caption) e.push('manca la caption');
  else if (s.caption.length > LIMITI.caratteriCaption - 300) e.push(`caption di ${s.caption.length} caratteri (massimo ${LIMITI.caratteriCaption - 300})`);
  return e;
}

// lavoro facile (solo testo): chiave gratuita con Flash e Flash-Lite, poi quella a pagamento con Flash-Lite
function giriGemini(env = process.env) {
  return [
    ...(env.GEMINI_API_KEY_GRATIS ? (env.EDITORIALE_MODELLI || 'gemini-flash-latest,gemini-flash-lite-latest').split(',').map((m) => [env.GEMINI_API_KEY_GRATIS, m.trim()]) : []),
    ...(env.GEMINI_API_KEY ? [[env.GEMINI_API_KEY, 'gemini-flash-lite-latest']] : []),
  ];
}

async function gemini(testo, { fetch = globalThis.fetch, env = process.env } = {}) {
  for (const [chiave, modello] of giriGemini(env)) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modello}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chiave }, signal: AbortSignal.timeout(120_000),
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: testo }] }], generationConfig: { temperature: 0.7, responseMimeType: 'application/json' } }),
      });
      if (!r.ok) { log(`${modello}: ${r.status}`); continue; }
      const j = await r.json();
      return JSON.parse((j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join(''));
    } catch (e) { log(`${modello}: risposta non valida`); }
  }
  throw new Error('Gemini non risponde (chiavi o modelli)');
}

// fino a 3 tentativi: a ogni giro gli errori del precedente tornano nel prompt
export async function chiediScaletta(tema, note = '', opz = {}) {
  if (!giriGemini(opz.env).length) throw new Error('manca GEMINI_API_KEY');
  let errori = [];
  for (let t = 1; t <= 3; t++) {
    const s = normalizzaScaletta(await gemini(PROMPT(tema, note, errori), opz), tema);
    errori = validaScaletta(s);
    if (!errori.length) return s;
    log(`scaletta: tentativo ${t}, ${errori.length} errori`);
  }
  throw new Error(`scaletta non valida dopo 3 tentativi (${errori.length} errori)`);
}

// ── 3. immagini ──────────────────────────────────────────────────────────────────────────────────────
const UA = 'blackden-editoriale/1.0 (caroselli Instagram)';
async function scaricaDataUri(url, fetchFn = globalThis.fetch) {
  const r = await fetchFn(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) return null;
  const tipo = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
  if (!/^image\/(jpeg|png|webp)$/.test(tipo)) return null;
  return `data:${tipo};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
}

// per ogni copertina/ritaglio con «cerca»: ricerca intera, poi con meno parole; senza foto resta la grafica
export async function aggiungiImmagini(scaletta, { cerca, scarica = scaricaDataUri } = {}) {
  if (!cerca) cerca = (await import('../scripts/doc169.mjs')).cercaArchivio;
  const viste = new Set();
  let trovate = 0;
  for (const s of scaletta.slide) {
    if (!s.cerca || !['copertina', 'ritaglio'].includes(s.layout)) continue;
    const p = s.cerca.split(/\s+/);
    for (let k = p.length; k >= Math.min(2, p.length); k--) {
      const r = await cerca(p.slice(0, k).join(' ')).catch(() => null);
      if (!r || viste.has(r.url)) continue;
      const img = await scarica(r.url).catch(() => null);
      if (!img) continue;
      viste.add(r.url);
      Object.assign(s, { immagine: img, credito: r.credito });
      trovate++;
      break;
    }
  }
  return trovate;
}

// la didascalia con i crediti delle foto in fondo, entro il limite di Instagram
export function captionFinale(scaletta) {
  const crediti = [...new Set(scaletta.slide.map((s) => s.credito).filter(Boolean))];
  const coda = crediti.length ? `\n\nFoto: ${crediti.join('; ')} (Wikimedia Commons)` : '';
  return (scaletta.caption.slice(0, LIMITI.caratteriCaption - coda.length) + coda).slice(0, LIMITI.caratteriCaption);
}

// ── 4–5. Drive e Telegram ────────────────────────────────────────────────────────────────────────────
const rclone = (...args) => String(execFileSync('rclone', args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));
const remote = (...parti) => `${REMOTE}:${parti.join('/')}`;
const leggiJson = (percorso) => { try { return JSON.parse(rclone('cat', percorso)); } catch { return null; } };

export async function avvisa(testo, fetchFn = globalThis.fetch) {
  if (!process.env.NOTIFY_URL) return;
  await fetchFn(process.env.NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-regista-token': process.env.NOTIFY_TOKEN || '' },
    body: JSON.stringify({ tipo: 'avviso', nome: 'Editoriale', testo }) }).catch(() => {});
}

// anteprima al bot (rotta /editoriale): le pagine JPG come album, poi i tasti Pubblica ora / Salta
export async function inviaAnteprima({ dir, data, cartella, caption, fetchFn = globalThis.fetch }) {
  if (!process.env.NOTIFY_URL) return false;
  const f = new FormData();
  f.set('data', data);
  f.set('cartella', cartella);
  f.set('caption', caption);
  for (const nome of fs.readdirSync(path.join(dir, 'jpg')).filter((x) => x.endsWith('.jpg')).sort())
    f.append('foto', new Blob([fs.readFileSync(path.join(dir, 'jpg', nome))], { type: 'image/jpeg' }), nome);
  const r = await fetchFn(process.env.NOTIFY_URL.replace(/\/notify$/, '/editoriale'), { method: 'POST', headers: { 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, body: f }).catch(() => null);
  return Boolean(r?.ok);
}

async function main() {
  const oggi = oggiRoma();
  const pub = remote(DIR_PUBBLICARE);
  let cartelle = [];
  try { cartelle = JSON.parse(rclone('lsjson', pub, '--dirs-only')).map((d) => d.Name); } catch { /* cartella vuota o assente */ }
  if (cartelle.some((c) => c.startsWith(prefissoCartella(oggi)))) {
    log('il carosello di oggi c\'è già: non ne faccio un altro');
    await avvisa('📰 Il carosello di oggi è già in <b>03 · Da pubblicare</b>: non ne ho fatto un secondo.');
    return;
  }
  const usati = leggiJson(remote(DIR_PREPARAZIONE, USATI)) || [];
  const scelto = scegliTema({ diretto: process.argv.slice(2).join(' ') || process.env.TEMA, piano: leggiJson(remote(DIR_PREPARAZIONE, PIANO)), usati, oggi });
  if (!scelto) {
    log('nessun tema: niente carosello oggi');
    await avvisa(`📰 Nessun tema per oggi: aggiungilo in <b>${DIR_PREPARAZIONE}/${PIANO}</b> o scrivi al bot <b>/editoriale tema</b>.`);
    return;
  }

  const scaletta = await chiediScaletta(scelto.tema, scelto.note);
  const trovate = await aggiungiImmagini(scaletta);
  const cartella = `${prefissoCartella(oggi)}${scaletta.slug}`;
  const dir = path.join(ROOT, 'work', 'editoriale', cartella);
  fs.rmSync(dir, { recursive: true, force: true });
  const pagine = await renderizza(scaletta, dir);
  const caption = captionFinale(scaletta);
  fs.writeFileSync(path.join(dir, 'caption.txt'), caption + '\n');
  const stato = { stato: 'pronto', data: oggi, tema: scelto.tema, slide: pagine.length, anteprima_inviata: false };
  fs.writeFileSync(path.join(dir, 'stato.json'), JSON.stringify(stato, null, 2));
  log(`${pagine.length} pagine, ${trovate} foto`);

  rclone('copy', dir, remote(DIR_PUBBLICARE, cartella));
  if (scelto.daPiano) {
    const f = path.join(dir, '..', USATI);
    fs.writeFileSync(f, JSON.stringify([...usati, scelto.tema], null, 2));
    rclone('copyto', f, remote(DIR_PREPARAZIONE, USATI));
  }
  // senza anteprima su Telegram niente pubblicazione automatica: Denis deve poter dire «Salta»
  if (await inviaAnteprima({ dir, data: oggi, cartella, caption })) {
    stato.anteprima_inviata = true;
    fs.writeFileSync(path.join(dir, 'stato.json'), JSON.stringify(stato, null, 2));
    rclone('copyto', path.join(dir, 'stato.json'), remote(DIR_PUBBLICARE, cartella, 'stato.json'));
    log('anteprima inviata');
  } else {
    log('anteprima non inviata: niente pubblicazione automatica');
    await avvisa('📰 Carosello pronto in <b>03 · Da pubblicare</b>, ma l\'anteprima non è partita: alle 13:30 non lo pubblico.');
  }
}

export { main };
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(async (e) => {
    console.error('[editoriale] errore:', e.message);
    await avvisa(`📰 Carosello di oggi non fatto: ${String(e.message).replace(/[<>&]/g, '')}${process.env.RUN_URL ? `\n${process.env.RUN_URL}` : ''}`);
    process.exit(1);
  });
}
