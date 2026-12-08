// 📰 Editoriale (7/12): il carosello Instagram del giorno, stile «Editoriale» di itsblackden.
//   1. tema: argomento a riga di comando, o TEMA (input del workflow / dal bot), o il piano su Drive
//      (00 · Preparazione/piano-editoriale.json: {"temi":[{"data":"2026-12-08","tema":"…","note":"…"}]} o una lista;
//      vince la voce con la data di oggi, sennò la prima senza data non ancora usata)
//   2. scaletta (Gemini, JSON): 6–9 slide con layout, titoli, parole in oro, testi, ricerche d'immagine, didascalia;
//      circa metà delle volte la copertina diventa «panorama»: un'immagine 2160×1350 tagliata nelle pagine 1 e 2
//   2b. fonti: voce di Wikipedia (it + en) sul tema, il testo va nel prompt
//   3. immagini libere da Wikimedia Commons: candidati dalle ricerche e dalla voce, Gemini sceglie (o nessuna)
//   4. pagine 1080×1350 (render.mjs) → 03 · Da pubblicare/Editoriale - AAAA-MM-GG - <Slug>/
//      01.png…, jpg/01.jpg…, caption.txt, stato.json
//   5. anteprima su Telegram con «Pubblica ora» / «Salta»; alle 13:30 pubblica-ig.mjs pubblica se non saltato.
// Repo pubblico: nei log solo conteggi, mai il tema, i testi o la didascalia.
// Variabili: GEMINI_API_KEY_GRATIS / GEMINI_API_KEY, RCLONE_REMOTE, NOTIFY_URL, NOTIFY_TOKEN, TEMA

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { LAYOUT, LIMITI, TEMA } from './tema.ts';
import { renderizza, senzaNumero } from './render.mjs';
import { animaPagine } from './anima.mjs';
import { DIR_ASSETS, DIR_PUBBLICARE } from '../scripts/cartelle.mjs';
import { trovaLink, estraiArticolo, fontiArticolo } from './estrai-articolo.mjs';
import { inputEvento } from './accoda.mjs';
import { avvisa, allaSquadra } from './squadra.mjs';
export { avvisa };

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const REMOTE = process.env.RCLONE_REMOTE || 'gdrive';
export const DIR_PREPARAZIONE = process.env.DIR_PREPARAZIONE || '00 · Preparazione';
export const PIANO = 'piano-editoriale.json';
export const USATI = '_editoriale-usati.json'; // lo scriviamo noi: il piano di Denis non si tocca mai
const log = (...a) => console.log('[editoriale]', ...a);
const PROVA = process.env.PROVA === 'true'; // giro di prova: cartella «Prova editoriale - …», niente anteprima né pubblicazione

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
// testo incollato: al massimo 20.000 caratteri; il tema (per il nome della cartella e i doppioni) è la
// prima riga, senza link (un link nel tema farebbe partire la modalità articolo)
export const TESTO_MAX = 20000;
export function temaDaTesto(testo) {
  const riga = String(testo || '').split('\n').map((r) => r.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim()).find(Boolean) || '';
  return riga.length > 120 ? `${riga.slice(0, 119).replace(/\s+\S*$/, '')}…` : riga;
}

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
// il blocco fonti: l'articolo mandato da Denis è vincolante; Wikipedia è la base, la ricerca Google aggiorna
function bloccoFonti(fonti, { articolo = false, ricerca = false, testo = false } = {}) {
  // il testo incollato da Denis nella Squadra (copione, appunti, una sua ricerca): la base da rielaborare
  if (testo) return `\nFONTE PRIMARIA E VINCOLANTE: il testo che ti manda Denis (copione, appunti o una sua ricerca). Rielaboralo in carosello: scegli l'idea forte, riordina, accorcia, riscrivi con parole tue. Usa SOLO fatti, cifre, nomi e date scritti qui; niente fatti che nel testo non ci sono, nemmeno se li conosci: potrebbero essere vecchi.\n"""\n${fonti}\n"""\n`;
  if (articolo) return `\nFONTE PRIMARIA E VINCOLANTE: l'articolo mandato da Denis. Usa SOLO fatti, cifre, nomi e date scritti qui, riscritti con parole tue (mai frasi copiate). Niente fatti che nell'articolo non ci sono, nemmeno se li conosci: potrebbero essere vecchi.\n"""\n${fonti}\n"""\n`;
  if (fonti) return `\nFONTI (Wikipedia: usa SOLO fatti che trovi qui${ricerca ? ' o nella ricerca Google' : ''}, riscritti con parole tue, mai frasi copiate)\n"""\n${fonti}\n"""\n${ricerca ? 'Wikipedia può essere indietro: per lo stato attuale (ultime versioni, prezzi, chi guida cosa) controlla con la ricerca Google e vale la notizia più recente.\n' : ''}`;
  return ricerca ? '\nFONTI: cerca con la ricerca Google e usa solo fatti che trovi lì, dando la precedenza alle notizie più recenti.\n' : '';
}

export const PROMPT = (tema, note, errori = [], fonti = '', max = LIMITI.slideMax, { oggi = oggiRoma(), articolo = false, ricerca = false, testo = false } = {}) => `Sei itsblackden: un creator italiano che racconta tecnologia, giochi e cultura pop come li racconterebbe a un amico sveglio. Scrivi un carosello «Editoriale»: una storia vera per immagini, con un'idea forte e un punto di vista.

VOCE (la cosa più importante)
- Diretta, tagliente, disincantata. Frasi brevi e concrete, ritmo incalzante: soggetto, verbo, fatto. Una frase, un'idea.
- Parli dei fatti, non intorno ai fatti: nomi, cifre, date, oggetti. Se una frase si potrebbe scrivere su qualsiasi altro tema, buttala.
- Mai tono da riassunto scolastico o da comunicato: VIETATI «anzitutto», «innanzitutto», «in primo luogo», «in conclusione», «insomma», «in sintesi», «vale la pena», «non solo… ma anche», «è importante notare», «chi guida la classifica», «scopriamo insieme», «andiamo a vedere», «nel panorama di».
- Niente domande retoriche, niente punti esclamativi, niente emoji.

Data odierna: ${oggi}
TEMA: ${tema}
${note ? `NOTE DI DENIS: ${note}\n` : ''}${bloccoFonti(fonti, { articolo, ricerca, testo })}
REGOLE
- OGGI È IL ${oggi}: racconta lo stato attuale. Mai presentare come attuali modelli, versioni, prodotti, prezzi o cariche superati: se un fatto è vecchio, dillo con la sua data («nel 2023…»). Se non sei sicuro di quale sia la versione più recente, non chiamare nessuna «l'ultima» o «la nuova».
- LUNGHEZZA: da ${LIMITI.slideMin} a ${max} slide, decisa dai fatti verificati che hai. Notizia secca o tema singolo: 6–7 slide. Articolo approfondito o cronologia con molte tappe: ${max - 1}–${max} slide. VIETATE le slide riempitive: se le fonti non hanno abbastanza fatti verificati per una slide in più, fai meno slide (mai sotto ${LIMITI.slideMin}). Ogni slide deve portare un fatto NUOVO, mai ripetere quello di un'altra.
- La prima ha layout "copertina", l'ultima "verdetto"; in mezzo alterna "dato" e "ritaglio" (almeno uno per tipo, MASSIMO 2 "dato" per carosello).
  · copertina: kicker (frase corsiva breve), titolo d'impatto, "testo" (il sottotitolo, al massimo 15 parole), "cerca" per la foto, "parola" (UNA parola chiave del tema, massimo ${LIMITI.caratteriParola} caratteri, es. "BITCOIN", "1996", "ZELDA": va gigante al centro) e "descrizione" (massimo ${LIMITI.paroleDescrizione} parole, con 1–2 **parole chiave**). Sottotitolo e descrizione NON ripetono MAI il titolo con altre parole: aggiungono il dettaglio concreto che il titolo non dice (una cifra, un nome, una data) o il paradosso della storia. Esempio: titolo «Il Walkman ha cambiato tutto» → sottotitolo «Sony non ci credeva: ne ordinò 30.000. Ne vendette 200 milioni.» (NON «Come il Walkman ha cambiato la musica»). Niente «scorri», «scopri», «ecco come».
  · dato: un fatto con una cifra (facoltativo "confronto": {"numero":"…","etichetta":"…"}, UN'altra cifra vera della stessa unità da mettere accanto, es. numero "200 mln" e confronto {"numero":"30.000","etichetta":"il primo ordine"}: diventa una barra a confronto; mettilo solo se il paragone è nelle fonti): "numero" (una QUANTITÀ vera: copie vendute, soldi, anni, persone, es. "150 $", "4 mln", "275 mila"; mai il numero di un capitolo o di un episodio; UNA riga corta, numero + al massimo una parola, es. "19+ ANNI", "18 MESI", "47 SU 120", mai una frase) e/o "data" (es. "22 marzo 1996"), titolo, testo, "cerca" per la foto di sfondo. Il numero appare GIGANTE sopra il titolo, quindi il titolo NON ripete il numero ma dice CHE COSA conta, es. numero "65.000" → titolo "spettatori sulle gradinate" (NON "65.000 spettatori").
  · ritaglio: un momento preciso (una persona, un oggetto, un luogo): "cerca" per la foto, kicker = didascalia breve, "data" se il momento ha una data, titolo, testo in 2–3 frasi (se manca la foto diventa una pagina di articolo).
  · verdetto: la tesi netta, argomentata dai fatti di prima: kicker, titolo forte, testo breve, "cerca" per la foto. Prendi posizione: niente «da una parte… dall'altra», niente «solo il tempo lo dirà», niente domande al lettore.
- chiusura (fuori da "slide"): l'ultima pagina del carosello. "punto" = il verdetto finale della storia in 3–7 parole, secco come un titolo di giornale e diverso dal titolo del verdetto (es. «Sony aveva torto. Per fortuna.»); "sintesi" = una frase sola, massimo 22 parole, che chiude il cerchio con un fatto (mai «seguimi», «salva il post», «grazie», mai una domanda).
- Racconta IL TEMA: se è «la storia di» una saga, un marchio o un prodotto, segui la sua storia dall'inizio (nascita, persone, svolte, numeri), non la trama di un singolo capitolo. Mai raccontare trame o finali (niente spoiler).
- OGNI slide porta almeno un fatto concreto e verificabile: un nome di persona, una data, una cifra, un luogo, un titolo di opera. Il lettore deve imparare qualcosa a ogni pagina.
- Racconta una storia con un filo: causa → svolta → conseguenza, non un elenco di capitoli.
- VIETATE le frasi fatte e i superlativi vuoti: «fenomeno culturale», «per sempre», «immortale», «leggendario», «iconico», «rivoluzione», «trionfo», «ha segnato un'epoca», «ridefinire», «pietra miliare», «nell'immaginario collettivo». Al loro posto: il fatto che lo dimostra.
- titolo: massimo ${LIMITI.caratteriTitolo} caratteri. kicker: massimo ${LIMITI.caratteriKicker}. numero: massimo ${LIMITI.caratteriNumero}. data: massimo ${LIMITI.caratteriData}.
- testo: italiano semplice, MASSIMO ${LIMITI.paroleTesto} parole per slide. Metti tra **doppi asterischi** 1–3 parole chiave del testo (un nome, una data, una cifra): andranno in grassetto.
- evidenzia: 1 o 2 parole chiave copiate identiche dal titolo (andranno in oro).
- cerca: in inglese, 2–5 parole per trovare una foto vera (Wikimedia Commons o foto stock) di ciò che la slide nomina (la persona per nome, l'oggetto col modello, il luogo). Se la slide parla di un'idea astratta, una cosa fotografabile che la mostra (es. "server room", "padlock on keyboard"), mai un concetto nudo.
- Solo fatti veri e verificabili. Se non sei sicuro di una cifra, non metterla.
- caption: la didascalia di Instagram in italiano, massimo 1800 caratteri: un attacco forte, 3–5 paragrafi brevi con fatti precisi, una chiusura netta che prende posizione (MAI una domanda ai lettori, mai «fatemi sapere nei commenti»), poi 5–8 hashtag. Stessa voce delle slide.${articolo ? ' Nomina la testata dell\'articolo nel testo (la riga «Fonte:» la aggiungiamo noi in fondo).' : ''}
- slug: il tema in 2–4 parole (per il nome della cartella).
${errori.length ? `\nIL TENTATIVO PRIMA AVEVA QUESTI ERRORI, CORREGGILI:\n- ${errori.join('\n- ')}\n` : ''}
Rispondi SOLO con JSON: {"slug":"…","slide":[{"layout":"copertina","kicker":"…","titolo":"…","evidenzia":["…"],"testo":"…","cerca":"…","parola":"…","descrizione":"…"},{"layout":"dato","data":"…","numero":"…","confronto":{"numero":"…","etichetta":"…"},"kicker":"…","titolo":"…","evidenzia":["…"],"testo":"…","cerca":"…"}],"chiusura":{"punto":"…","sintesi":"…"},"caption":"…"}`;

const taglia = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n).trim();
export function normalizzaScaletta(j, tema) {
  const slide = (Array.isArray(j?.slide) ? j.slide : []).map((s) => {
    const titolo = taglia(s?.titolo, 200);
    const out = { layout: String(s?.layout || '').trim().toLowerCase(), titolo };
    if (s?.kicker) out.kicker = taglia(s.kicker, LIMITI.caratteriKicker);
    if (s?.testo) out.testo = String(s.testo).replace(/\s+/g, ' ').trim();
    if (s?.data) out.data = taglia(s.data, LIMITI.caratteriData);
    if (s?.numero) out.numero = taglia(s.numero, LIMITI.caratteriNumero);
    if (out.layout === 'dato' && s?.confronto?.numero) out.confronto = { numero: taglia(s.confronto.numero, LIMITI.caratteriNumero), etichetta: taglia(s.confronto.etichetta, LIMITI.caratteriKicker) };
    if (out.layout === 'dato' && out.numero) out.titolo = senzaNumero(titolo, out.numero); // la cifra gigante c'è già
    if (s?.cerca) out.cerca = taglia(s.cerca, 80);
    if (s?.parola) out.parola = taglia(s.parola, LIMITI.caratteriParola);
    if (s?.descrizione) out.descrizione = String(s.descrizione).replace(/\s+/g, ' ').trim();
    // in oro solo parole che ci sono davvero nel titolo
    const ev = (Array.isArray(s?.evidenzia) ? s.evidenzia : [s?.evidenzia]).map((p) => String(p || '').trim()).filter((p) => p && out.titolo.toLowerCase().includes(p.toLowerCase()));
    if (ev.length) out.evidenzia = ev.slice(0, 3);
    return out;
  });
  const out = { tema, slug: slugga(j?.slug || tema), slide, caption: String(j?.caption || '').trim() };
  if (j?.chiusura?.punto) out.chiusura = { punto: taglia(j.chiusura.punto, LIMITI.caratteriTitolo), sintesi: String(j.chiusura.sintesi || '').replace(/\s+/g, ' ').trim() };
  return out;
}

// parole «piene» (4+ lettere) per capire se due frasi dicono la stessa cosa
const piene = (s) => new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{4,}/g) || []);
export function ripete(frase, titolo) {
  const a = piene(frase), b = piene(titolo);
  const comuni = [...a].filter((w) => b.has(w)).length;
  return a.size > 0 && comuni >= 2 && comuni / a.size > 0.5;
}
const domanda = (s) => /\?\s*$/.test(String(s || '').replace(/\*/g, ''));

// errori da correggere (vuoto = va bene)
// max: con la doppia pagina iniziale (panorama) una slide in meno, perché la copertina occupa due pagine
export function validaScaletta(s, max = LIMITI.slideMax) {
  const e = [];
  const n = s?.slide?.length || 0;
  if (n < LIMITI.slideMin || n > max) e.push(`servono da ${LIMITI.slideMin} a ${max} slide, sono ${n}`);
  if (n && s.slide[0].layout !== 'copertina') e.push('la prima slide deve essere "copertina"');
  if (n && s.slide[n - 1].layout !== 'verdetto') e.push('l\'ultima slide deve essere "verdetto"');
  (s?.slide || []).forEach((x, i) => {
    const k = `slide ${i + 1}`;
    if (!SCELTI.includes(x.layout)) e.push(`${k}: layout "${x.layout}" sconosciuto (${SCELTI.join(', ')})`);
    if (!x.titolo) e.push(`${k}: manca il titolo`);
    else if (x.titolo.length > LIMITI.caratteriTitolo) e.push(`${k}: titolo di ${x.titolo.length} caratteri (massimo ${LIMITI.caratteriTitolo})`);
    if (parole(x.testo) > LIMITI.paroleTesto) e.push(`${k}: testo di ${parole(x.testo)} parole (massimo ${LIMITI.paroleTesto})`);
    if (parole(x.descrizione) > LIMITI.paroleDescrizione) e.push(`${k}: descrizione di ${parole(x.descrizione)} parole (massimo ${LIMITI.paroleDescrizione})`);
    if (x.layout === 'dato' && !x.numero && !x.data) e.push(`${k}: un "dato" vuole "numero" o "data"`);
    // errori di voce: «stile:» = tornano a Gemini, ma all'ultimo tentativo non fermano il carosello
    if (x.layout === 'copertina') for (const c of ['testo', 'descrizione']) if (ripete(x[c], x.titolo)) e.push(`stile: ${k}: il ${c === 'testo' ? 'sottotitolo' : 'la descrizione'} ripete il titolo, deve aggiungere un fatto o il paradosso`);
    if (x.layout === 'verdetto' && (domanda(x.titolo) || domanda(x.testo))) e.push(`stile: ${k}: il verdetto finisce con una domanda, deve prendere posizione`);
  });
  const ultimo = s?.slide?.[n - 1];
  if (!s?.chiusura?.punto) e.push('stile: manca "chiusura" con "punto" e "sintesi"');
  else {
    const w = parole(s.chiusura.punto);
    if (w < 3 || w > 7) e.push(`stile: chiusura: "punto" di ${w} parole (da 3 a 7)`);
    if (domanda(s.chiusura.punto) || domanda(s.chiusura.sintesi)) e.push('stile: chiusura: niente domande, un verdetto netto');
    if (ultimo && ripete(s.chiusura.punto, ultimo.titolo)) e.push('stile: chiusura: "punto" ripete il titolo del verdetto');
  }
  const dati = (s?.slide || []).filter((x) => x.layout === 'dato').length;
  if (dati > 2) e.push(`massimo 2 slide "dato", sono ${dati}`);
  if (!s?.caption) e.push('manca la caption');
  else if (s.caption.length > LIMITI.caratteriCaption - 300) e.push(`caption di ${s.caption.length} caratteri (massimo ${LIMITI.caratteriCaption - 300})`);
  return e;
}

// l'ultima pagina (8/12): il punto e la sintesi scritti da Gemini; se mancano, titolo e testo del verdetto
export function paginaChiusura(scaletta, log = () => {}) {
  const c = scaletta.chiusura;
  if (c?.punto) return { layout: 'chiusura', titolo: c.punto, punto: c.punto, ...(c.sintesi ? { sintesi: c.sintesi } : {}) };
  const v = scaletta.slide.findLast((s) => s.layout === 'verdetto') || {};
  log('chiusura: niente punto da Gemini, uso il verdetto');
  return { layout: 'chiusura', titolo: v.titolo || '', punto: v.titolo || '', ...(v.testo ? { sintesi: v.testo } : {}) };
}

// panorama = copertina su due pagine (2160×1350 tagliata a metà): la sceglie genera, non Gemini.
// PANORAMA=si/no la forza (input del workflow); sennò nei giorni dispari del mese, cioè circa metà dei caroselli.
const SCELTI = LAYOUT.filter((l) => l !== 'panorama');
export function vuolePanorama(data, env = process.env) {
  const f = String(env.PANORAMA || '').trim().toLowerCase();
  if (['si', 'sì', 'true', '1'].includes(f)) return true;
  if (['no', 'false', '0'].includes(f)) return false;
  return Number(String(data).slice(8, 10)) % 2 === 1;
}

// prima Flash (chiave gratuita, poi quella a pagamento), Flash-Lite solo come ultima spiaggia: con Lite i
// testi vengono piatti (Resident Evil, 7/12). Su 429/503 (Gemini pieno) riprova lo stesso modello dopo un po'.
function giriGemini(env = process.env) {
  const g = env.GEMINI_API_KEY_GRATIS, p = env.GEMINI_API_KEY;
  return [
    ...(g ? [[g, 'gemini-flash-latest']] : []), ...(p ? [[p, 'gemini-flash-latest']] : []),
    ...(g ? [[g, 'gemini-flash-lite-latest']] : []), ...(p ? [[p, 'gemini-flash-lite-latest']] : []),
  ];
}
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// con la ricerca il JSON non si può imporre (responseMimeType non va insieme agli strumenti): si prende il
// primo oggetto {…} dalla risposta, anche se arriva dentro ```json
export function jsonDaTesto(t) {
  const s = String(t || '');
  try { return JSON.parse(s); } catch { /* sotto */ }
  const i = s.indexOf('{'), f = s.lastIndexOf('}');
  if (i < 0 || f <= i) throw new Error('niente JSON');
  return JSON.parse(s.slice(i, f + 1));
}

// ricerca: true = Gemini cerca su Google prima di rispondere (7/12: senza, scriveva di Claude 2 nel 2026). Se un
// modello di riserva non ha lo strumento (400) si riprova lo stesso modello senza. info.ricerca = la risposta usa la ricerca.
export async function gemini(testo, { fetch = globalThis.fetch, env = process.env, attese = [8_000, 20_000], ricerca = false, info = {} } = {}) {
  for (const [chiave, modello] of giriGemini(env)) {
    let conRicerca = ricerca;
    for (let t = 0; t <= attese.length; t++) {
      try {
        const body = conRicerca
          ? { contents: [{ role: 'user', parts: [{ text: testo }] }], tools: [{ googleSearch: {} }], generationConfig: { temperature: 0.7 } }
          : { contents: [{ role: 'user', parts: [{ text: testo }] }], generationConfig: { temperature: 0.7, responseMimeType: 'application/json' } };
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modello}:generateContent`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chiave }, signal: AbortSignal.timeout(120_000),
          body: JSON.stringify(body),
        });
        if (!r.ok) {
          log(`${modello}: ${r.status}`);
          if (r.status === 400 && conRicerca) { conRicerca = false; t--; log(`${modello}: riprovo senza ricerca`); continue; }
          if ([429, 500, 503].includes(r.status) && t < attese.length) { await pausa(attese[t]); continue; }
          break;
        }
        const j = await r.json();
        const cand = j.candidates?.[0];
        const out = jsonDaTesto((cand?.content?.parts || []).map((x) => x.text || '').join(''));
        const g = cand?.groundingMetadata;
        const ricerche = (g?.webSearchQueries || []).length;
        if (conRicerca) info.ricerca = Boolean(ricerche || (g?.groundingChunks || []).length);
        log(`risposta da ${modello}${conRicerca ? `, ricerche web: ${ricerche}` : ''}`);
        return out;
      } catch (e) { log(`${modello}: risposta non valida`); break; }
    }
  }
  throw new Error('Gemini non risponde (chiavi o modelli)');
}

// fino a 3 tentativi: a ogni giro gli errori del precedente tornano nel prompt
export async function chiediScaletta(tema, note = '', opz = {}) {
  if (!giriGemini(opz.env).length) throw new Error('manca GEMINI_API_KEY');
  let errori = [];
  for (let t = 1; t <= 3; t++) {
    const max = opz.panorama ? LIMITI.slideMax - 1 : LIMITI.slideMax;
    const s = normalizzaScaletta(await gemini(PROMPT(tema, note, errori, opz.fonti, max, { oggi: opz.oggi, articolo: opz.articolo, ricerca: opz.ricerca, testo: opz.testo }), opz), tema);
    errori = validaScaletta(s, max);
    if (!errori.length) return s;
    log(`scaletta: tentativo ${t}, ${errori.length} errori`);
    if (t === 3 && errori.every((x) => x.startsWith('stile:'))) { log('scaletta: restano solo errori di stile, la tengo'); return s; }
  }
  throw new Error(`scaletta non valida dopo 3 tentativi (${errori.length} errori)`);
}

// ── 3. immagini ──────────────────────────────────────────────────────────────────────────────────────
const UA = 'blackden-editoriale/1.0 (caroselli Instagram)';
const FONTI_MINIME = 800; // caratteri di Wikipedia sotto cui, se nemmeno la ricerca Google ha funzionato, il carosello non si fa
async function scaricaDataUri(url, fetchFn = globalThis.fetch) {
  const r = await fetchFn(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) return null;
  const tipo = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
  if (!/^image\/(jpeg|png|webp)$/.test(tipo)) return null;
  return `data:${tipo};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
}

// Wikimedia: solo licenze libere, foto vere (non disegni/loghi), almeno 700 px. Sulle Wikipedia le copertine e
// le schermate dei giochi sono file «non liberi» caricati in locale: si tengono solo quelli di Commons («shared»).
const LIBERA = /public domain|^pd\b|pd-|cc0|cc[- ]by(?:-sa)?(?:[- ]\d|$)/i;
const semplice = (h) => String(h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
async function api(base, params, fetchFn = globalThis.fetch) {
  const u = new URL(`${base}/w/api.php`);
  Object.entries({ format: 'json', formatversion: '2', ...params }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetchFn(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30_000) });
  return r.ok ? r.json() : null;
}
const PARAM_IMG = { prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: '1600' };
// suCommons: su Commons stesso ogni file è «local»; il filtro serve solo sulle Wikipedia (7/12: scartava tutto)
export function fotoLibere(pagine = [], { suCommons = false } = {}) {
  const fuori = [];
  for (const p of pagine) {
    const ii = p.imageinfo?.[0];
    if (!ii?.thumburl || (!suCommons && p.imagerepository === 'local') || !/^image\/(jpeg|png|webp)$/.test(ii.mime || '') || (ii.width || 0) < 700) continue;
    const m = ii.extmetadata || {};
    const lic = semplice(m.LicenseShortName?.value);
    if (!LIBERA.test(lic)) continue;
    const autore = semplice(m.Artist?.value).replace(/^(.+?)\s*\1$/, '$1').slice(0, 60) || 'Wikimedia Commons';
    fuori.push({ url: ii.thumburl, titolo: String(p.title || '').replace(/^File:/, ''), descrizione: semplice(m.ImageDescription?.value).slice(0, 220),
      anno: (/\b(1[89]\d\d|20\d\d)\b/.exec(semplice(m.DateTimeOriginal?.value)) || [])[1] || '', credito: `${autore} · ${lic}` });
  }
  return fuori;
}
// Pexels (7/12, Denis: «solo foto vere, parti con Pexels»): foto stock vere per le pagine astratte. Senza chiave si salta.
// Chiave nell'intestazione Authorization così com'è (niente «Bearer»); nel log solo i conteggi, mai indirizzi.
export async function cercaPexels(q, fetchFn = globalThis.fetch, chiave = process.env.PEXELS_API_KEY) {
  if (!chiave) return [];
  const u = new URL('https://api.pexels.com/v1/search');
  Object.entries({ query: q, per_page: '6', orientation: 'portrait' }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetchFn(u, { headers: { authorization: chiave }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) return [];
  return ((await r.json())?.photos || []).filter((f) => f?.src?.large2x).map((f) => ({
    url: f.src.large2x, titolo: `Pexels ${f.id}`, descrizione: String(f.alt || '').slice(0, 220), anno: '',
    credito: `${String(f.photographer || 'Pexels').slice(0, 60)} · Pexels`, fonte: 'Pexels',
  }));
}
// Pixabay (7/12): la chiave gratuita che Denis può avere (Pexels non ne dà più). La chiave va nell'indirizzo, quindi
// l'indirizzo non si scrive mai nel log. Le foto si scaricano (Pixabay non vuole link diretti alle sue immagini).
export async function cercaPixabay(q, fetchFn = globalThis.fetch, chiave = process.env.PIXABAY_API_KEY) {
  if (!chiave) return [];
  const u = new URL('https://pixabay.com/api/');
  Object.entries({ key: chiave, q: String(q).slice(0, 100), image_type: 'photo', orientation: 'vertical', safesearch: 'true', per_page: '6' }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetchFn(u, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) return [];
  return ((await r.json())?.hits || []).filter((f) => f?.largeImageURL).map((f) => ({
    url: f.largeImageURL, titolo: `Pixabay ${f.id}`, descrizione: String(f.tags || '').slice(0, 220), anno: '',
    credito: `${String(f.user || 'Pixabay').slice(0, 60)} · Pixabay`, fonte: 'Pixabay',
  }));
}
// foto stock: Pixabay se c'è la sua chiave, altrimenti Pexels (senza nessuna chiave: niente stock)
export const cercaStock = (q, fetchFn) => (process.env.PIXABAY_API_KEY ? cercaPixabay(q, fetchFn) : cercaPexels(q, fetchFn));
export async function cercaCommons(q, fetchFn) {
  const j = await api('https://commons.wikimedia.org', { action: 'query', generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '8', ...PARAM_IMG }, fetchFn);
  return fotoLibere((j?.query?.pages || []).sort((a, b) => (a.index || 0) - (b.index || 0)), { suCommons: true });
}

// la voce giusta tra i primi risultati: quella il cui titolo (senza la parte tra parentesi) sta tutto nel tema,
// la più lunga; se nessuna, la prima. «storia di Resident Evil» → «Resident Evil», non «Resident Evil Requiem» (7/12)
function voceContenuta(tema, titoli) {
  const parole = new Set(norma(tema).split(' '));
  const dentro = titoli.filter((t) => { const n = norma(String(t).replace(/\(.*?\)/g, '')); return n && n.split(' ').every((w) => parole.has(w)); });
  return dentro.sort((a, b) => norma(b).length - norma(a).length)[0] || null;
}
export function vocePerTema(tema, titoli) {
  return voceContenuta(tema, titoli) || titoli[0] || null;
}
// il soggetto del tema: la parte prima di «:», «?», «!» o « - ». «Crunchyroll: cos'è e come funziona» → «Crunchyroll» (7/12)
export function soggettoTema(tema) {
  return String(tema).split(/[:?!–—]| - /)[0].trim() || String(tema).trim();
}
// le fonti: la voce di Wikipedia italiana e inglese sul tema (testo + le sue foto libere)
export async function fontiWikipedia(tema, fetchFn) {
  let testo = '';
  const foto = [];
  for (const [lingua, max] of [['it', 7000], ['en', 9000]]) {
    try {
      const base = `https://${lingua}.wikipedia.org`;
      // prima il tema intero; se nessun titolo ci sta dentro, si cerca il solo soggetto (7/12: «Crunchyroll: cos'è…» dava Kamikatsu)
      const cerca = async (q) => ((await api(base, { action: 'query', list: 'search', srsearch: q, srlimit: '5' }, fetchFn))?.query?.search || []).map((r) => r.title);
      let titoli = await cerca(tema);
      let titolo = voceContenuta(tema, titoli);
      const sogg = soggettoTema(tema);
      if (!titolo && sogg !== tema) { titoli = await cerca(sogg); titolo = voceContenuta(sogg, titoli); }
      titolo ||= titoli[0] || null;
      if (!titolo) continue;
      const pag = (await api(base, { action: 'query', prop: 'extracts', explaintext: '1', titles: titolo }, fetchFn))?.query?.pages?.[0];
      if (pag?.extract) testo += `\n[Wikipedia ${lingua}]\n${pag.extract.replace(/\n{2,}/g, '\n').slice(0, max)}\n`;
      const img = await api(base, { action: 'query', generator: 'images', titles: titolo, gimlimit: '40', ...PARAM_IMG }, fetchFn);
      foto.push(...fotoLibere(img?.query?.pages || []));
    } catch { /* senza fonti: scrive lo stesso */ }
  }
  return { testo: testo.trim(), foto };
}

// chi sceglie: Gemini legge nome e descrizione di ogni foto e tiene solo quelle che mostrano ciò che la slide nomina
export const PROMPT_FOTO = (voci) => `Scegli le foto per un carosello Instagram. Per ogni slide hai delle foto: [Articolo] sono le foto dell'articolo da cui nasce il carosello, [Commons] sono file di Wikimedia Commons (nome del file e descrizione), [Pexels] e [Pixabay] sono foto stock vere (descrizione).
REGOLE
- Una foto [Articolo] va bene per la copertina e per le slide che parlano di ciò che mostra (vedi descrizione); preferiscila a [Commons], [Pexels] e [Pixabay] quando è in tema.
- Se la slide nomina una persona, un oggetto o modello preciso, un luogo preciso: solo una foto [Commons] che mostra ESATTAMENTE quello.
- Una persona va bene solo se il suo nome è nel nome del file o nella descrizione. Se ci sono più persone, solo se la descrizione dice chi è chi.
- Un luogo, un edificio o un'opera vanno bene anche per una slide su un fatto passato accaduto lì (es. il Colosseo di oggi per la sua inaugurazione), meglio se si vede il dettaglio di cui parla la slide.
- Una foto [Pexels] o [Pixabay] va bene quando la slide parla di un'idea, un settore o una cifra (es. sicurezza, codice, mercato, pubblico) e mostra proprio quel tema; mai al posto di una persona, un prodotto o un luogo preciso (un uomo qualsiasi per un nome, un telefono qualsiasi per un modello).
- Nelle slide "dato" e "verdetto" la foto va dietro al testo, scurita: basta che sia del tema giusto.
- Niente foto fuori tema solo per riempire: in quel caso "foto": null.
- Ogni foto al massimo una volta.
${voci.map((v) => `\nSLIDE ${v.n} (${v.slide.layout}): ${v.slide.titolo}. ${v.slide.testo || ''}\n${v.candidati.map((c, i) => `  F${i + 1} [${c.fonte || 'Commons'}]: ${c.titolo}${c.anno ? ` (${c.anno})` : ''} — ${c.descrizione || 'senza descrizione'}`).join('\n') || '  (nessun file)'}`).join('\n')}

Rispondi SOLO con JSON: {"scelte":[{"slide":1,"foto":"F2"},{"slide":3,"foto":null}]}`;
async function scegliConGemini(voci, opz) {
  const j = await gemini(PROMPT_FOTO(voci), opz);
  return voci.map((v) => {
    const f = (j?.scelte || []).find((x) => Number(x?.slide) === v.n)?.foto;
    const i = Number(/^F(\d+)$/i.exec(String(f || ''))?.[1]) - 1;
    return i >= 0 && i < v.candidati.length ? i : null;
  });
}

// per ogni pagina tranne la chiusura (7/12: anche dato e verdetto, foto scurita dietro il testo): candidati dalla sua ricerca
// su Commons (intera, poi più corta) + foto stock (Pixabay o Pexels) + le foto della voce di Wikipedia; sceglie il modello, senza scelta resta la grafica
// mie = le foto di Denis (data: URI, già in ordine di nome): vanno prima, senza credito
// articolo = le foto dell'articolo mandato da Denis: prime tra i candidati di ogni pagina, subito dopo le sue foto
export async function aggiungiImmagini(scaletta, { cerca = cercaCommons, stock = cercaStock, scarica = scaricaDataUri, scegli = scegliConGemini, pool = [], mie = [], articolo = [], opz = {}, log = () => {} } = {}) {
  const voci = [];
  let mia = 0;
  // le foto di Denis prima dove la foto è il soggetto (copertina, panorama, ritaglio), poi come sfondo di dato/verdetto
  const pagine = scaletta.slide.map((s, i) => ({ s, i })).filter(({ s }) => ['copertina', 'panorama', 'ritaglio', 'dato', 'verdetto'].includes(s.layout));
  const sfondo = ({ s }) => ['dato', 'verdetto'].includes(s.layout);
  for (const { s, i } of [...pagine.filter((p) => !sfondo(p)), ...pagine.filter(sfondo)]) {
    if (mia < mie.length) { Object.assign(s, { immagine: mie[mia].immagine, fotoFile: mie[mia].nome }); delete s.credito; mia++; continue; }
    voci.push({ n: i + 1, slide: s, candidati: [] });
  }
  voci.sort((a, b) => a.n - b.n);
  for (const v of voci) {
    const visti = new Set();
    for (const c of articolo) if (!visti.has(c.url)) { visti.add(c.url); v.candidati.push(c); }
    v.articolo = v.candidati.length;
    const p = String(v.slide.cerca || '').split(/\s+/).filter(Boolean);
    const query = p.length ? [p.join(' '), ...(p.length > 2 ? [p.slice(0, 2).join(' ')] : [])] : [];
    for (const q of query) {
      for (const c of (await cerca(q).catch(() => null)) || []) if (!visti.has(c.url)) { visti.add(c.url); v.candidati.push(c); }
    }
    // metà posti alla ricerca, il resto alle foto della voce Wikipedia (prima le ricerche riempivano tutto)
    v.candidati = v.candidati.slice(0, v.articolo + 7);
    v.ricerca = v.candidati.length - v.articolo;
    // stock: solo la ricerca intera, al massimo 4 (Pexels: 200 richieste l'ora col piano gratuito)
    for (const c of (query.length ? (await stock(query[0]).catch(() => null)) || [] : []).slice(0, 4)) if (!visti.has(c.url)) { visti.add(c.url); v.candidati.push(c); }
    v.pexels = v.candidati.length - v.articolo - v.ricerca;
    for (const c of pool) if (!visti.has(c.url)) { visti.add(c.url); v.candidati.push(c); }
    v.candidati = v.candidati.slice(0, 16);
  }
  const conCandidati = voci.filter((v) => v.candidati.length);
  if (!conCandidati.length) return mia;
  const scelte = await scegli(conCandidati, opz).catch(() => conCandidati.map(() => null));
  const usate = new Set();
  let trovate = mia;
  for (const [k, v] of conCandidati.entries()) {
    const c = scelte[k] == null ? null : v.candidati[scelte[k]];
    const img = c && !usate.has(c.url) ? await scarica(c.url).catch(() => null) : null;
    log(`foto pagina ${v.n}: ${v.articolo ? `${v.articolo} articolo + ` : ''}${v.ricerca} ricerca + ${v.pexels} stock + ${v.candidati.length - v.articolo - v.ricerca - v.pexels} voce, scelta ${c ? 'sì' : 'no'}, scaricata ${img ? 'sì' : 'no'}`);
    if (!img) continue;
    usate.add(c.url);
    Object.assign(v.slide, { immagine: img, credito: c.credito, fotoFile: c.titolo, fotoFonte: c.fonte || 'Commons' });
    trovate++;
  }
  return trovate;
}

// la didascalia con i crediti delle foto in fondo, entro il limite di Instagram
// articolo (se il carosello nasce da un link): la riga «Fonte: Testata, data» c'è sempre e non si accorcia mai
const dataLunga = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : '');
export function captionFinale(scaletta, articolo = null) {
  const di = (fonte) => [...new Set(scaletta.slide.filter((s) => s.credito && (s.fotoFonte || 'Commons') === fonte).map((s) => s.credito))];
  const commons = di('Commons'), stock = [...di('Pexels'), ...di('Pixabay')], dalPezzo = di('Articolo'); // i crediti stock finiscono già con «· Pexels»/«· Pixabay»
  const tutti = [...(commons.length ? [`${commons.join('; ')} (Wikimedia Commons)`] : []), ...stock, ...dalPezzo];
  const fonte = articolo ? `\n\nFonte: ${[articolo.testata, dataLunga(articolo.data)].filter(Boolean).join(', ')}` : '';
  const testo = scaletta.caption.slice(0, LIMITI.caratteriCaption - fonte.length) + fonte;
  let coda = tutti.length ? `${fonte ? '\n' : '\n\n'}Foto: ${tutti.join('; ')}` : '';
  // la caption (domanda e hashtag in fondo) resta intera: se non c'è posto si accorcia la riga dei
  // crediti, che sono comunque scritti in basso su ogni pagina
  const posto = LIMITI.caratteriCaption - testo.length;
  if (coda.length > posto) coda = posto > 12 ? `${coda.slice(0, posto - 1)}…` : '';
  return (testo + coda).slice(0, LIMITI.caratteriCaption);
}

// ── 4–5. Drive e Telegram ────────────────────────────────────────────────────────────────────────────
const rclone = (...args) => String(execFileSync('rclone', args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));
const remote = (...parti) => `${REMOTE}:${parti.join('/')}`;
const leggiJson = (percorso) => { try { return JSON.parse(rclone('cat', percorso)); } catch { return null; } };

// anteprima alla Squadra (rotta /editoriale-anteprima; se non risponde, al bot Regista su /editoriale): le
// pagine JPG come album (le pagine animate anche come video/NN.mp4, campo «video»: il bot li mette al posto
// della foto), poi i tasti Pubblica ora / Salta. true solo se il bot l'ha mandata davvero su Telegram.
export async function inviaAnteprima({ dir, data, cartella, caption, prova = false, fetchFn = globalThis.fetch, env = process.env }) {
  const f = new FormData();
  f.set('data', data);
  f.set('cartella', cartella);
  f.set('caption', caption);
  if (prova) f.set('prova', 'true'); // il bot la manda senza tasti
  for (const nome of fs.readdirSync(path.join(dir, 'jpg')).filter((x) => x.endsWith('.jpg')).sort())
    f.append('foto', new Blob([fs.readFileSync(path.join(dir, 'jpg', nome))], { type: 'image/jpeg' }), nome);
  const vdir = path.join(dir, 'video');
  for (const nome of (fs.existsSync(vdir) ? fs.readdirSync(vdir) : []).filter((x) => x.endsWith('.mp4')).sort())
    f.append('video', new Blob([fs.readFileSync(path.join(vdir, nome))], { type: 'video/mp4' }), nome);
  if (await allaSquadra('editoriale-anteprima', f, { env, fetchFn })) return true;
  if (!env.NOTIFY_URL) return false;
  const r = await fetchFn(env.NOTIFY_URL.replace(/\/notify$/, '/editoriale'), { method: 'POST', headers: { 'x-regista-token': env.NOTIFY_TOKEN || '' }, body: f }).catch(() => null);
  return Boolean(r?.ok);
}

// le foto di Denis per il tema: 00 · Preparazione/Editoriale foto/<cartella col nome del tema>
export const DIR_FOTO = 'Editoriale foto';
const norma = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// la cartella giusta: stesso nome del tema, o tutte le sue parole dentro il tema («Resident Evil» per «storia di Resident Evil»)
export function cartellaFoto(tema, cartelle) {
  const t = norma(tema), parole = new Set(t.split(' '));
  const ok = cartelle.filter((c) => { const n = norma(c); return n && (n === t || n.split(' ').every((w) => parole.has(w))); });
  return ok.sort((a, b) => norma(b).length - norma(a).length)[0] || null;
}
const FOTO_OK = /\.(jpe?g|png|webp)$/i;
function fotoDiDenis(tema, tmp) {
  const base = remote(DIR_PREPARAZIONE, DIR_FOTO);
  let cartelle = [];
  try { cartelle = JSON.parse(rclone('lsjson', base, '--dirs-only')).map((d) => d.Name); } catch { return []; }
  const c = cartellaFoto(tema, cartelle);
  if (!c) return [];
  const nomi = JSON.parse(rclone('lsjson', `${base}/${c}`, '--files-only')).map((f) => f.Name).sort((a, b) => a.localeCompare(b, 'it', { numeric: true }));
  const buone = nomi.filter((n) => FOTO_OK.test(n));
  if (buone.length < nomi.length) log(`${nomi.length - buone.length} file nella cartella foto non sono jpg/png/webp: saltati`);
  fs.mkdirSync(tmp, { recursive: true });
  const fuori = [];
  for (const [i, nome] of buone.entries()) {
    const orig = path.join(tmp, `o${i}${path.extname(nome).toLowerCase()}`), piccola = path.join(tmp, `f${i}.jpg`);
    try {
      rclone('copyto', `${base}/${c}/${nome}`, orig);
      // al massimo 1600 px di lato: basta per 1080×1350 e tiene leggera la pagina
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', orig, '-vf', "scale='min(1600,iw)':'min(1600,ih)':force_original_aspect_ratio=decrease", '-q:v', '3', piccola]);
      fuori.push({ nome, immagine: `data:image/jpeg;base64,${fs.readFileSync(piccola).toString('base64')}` });
    } catch { log(`una foto della cartella non si apre: saltata`); }
  }
  return fuori;
}

// i font del marchio da 12 · Risorse/Assets/Fonts (mai nel repo, è pubblico): in una cartella fuori da quella
// che va su Drive; se mancano, render.mjs usa Inter
function fontDiDenis(tmp) {
  fs.mkdirSync(tmp, { recursive: true });
  let n = 0;
  for (const f of TEMA.fontDrive) {
    try { rclone('copyto', remote(DIR_ASSETS, 'Fonts', f.file), path.join(tmp, f.file)); n++; } catch { /* resta Inter */ }
  }
  process.env.EDITORIALE_FONT_DIR = tmp;
  log(`font del marchio: ${n}/${TEMA.fontDrive.length}`);
}

async function main() {
  const oggi = oggiRoma();
  const pub = remote(DIR_PUBBLICARE);
  let cartelle = [];
  try { cartelle = JSON.parse(rclone('lsjson', pub, '--dirs-only')).map((d) => d.Name); } catch { /* cartella vuota o assente */ }
  if (!PROVA && cartelle.some((c) => c.startsWith(prefissoCartella(oggi)))) {
    log('il carosello di oggi c\'è già: non ne faccio un altro');
    await avvisa('📰 Il carosello di oggi è già in <b>03 · Da pubblicare</b>: non ne ho fatto un secondo.');
    return;
  }
  const usati = leggiJson(remote(DIR_PREPARAZIONE, USATI)) || [];
  // il testo incollato da Denis nella Squadra: anche lui dall'evento, mai in env né nel log (solo la lunghezza)
  const suo = inputEvento('testo').trim().slice(0, TESTO_MAX);
  // il tema dal bot arriva nell'evento del workflow, non in env: le env finiscono nell'intestazione del log pubblico
  const scelto = scegliTema({ diretto: process.argv.slice(2).join(' ') || inputEvento('tema') || temaDaTesto(suo) || process.env.TEMA, piano: leggiJson(remote(DIR_PREPARAZIONE, PIANO)), usati, oggi });
  if (!scelto) {
    log('nessun tema: niente carosello oggi');
    await avvisa(`📰 Nessun tema per oggi: aggiungilo in <b>${DIR_PREPARAZIONE}/${PIANO}</b> o premi <b>📰 Editoriale</b> nella Squadra.`);
    return;
  }

  // un link (mandato da Denis su Telegram) = l'articolo è la fonte unica; senza link Wikipedia + ricerca Google
  const link = suo ? null : trovaLink(scelto.tema);
  let articolo = null, fonti = { testo: '', foto: [] }, titolo = scelto.tema;
  const info = {};
  const panorama = vuolePanorama(oggi);
  let scaletta;
  if (suo) {
    log(`testo di Denis: ${suo.length} caratteri`);
    scaletta = await chiediScaletta(scelto.tema, scelto.note, { fonti: suo, panorama, oggi, testo: true });
  } else if (link) {
    articolo = await estraiArticolo(link.url);
    if (!articolo) {
      log('articolo non leggibile: niente carosello');
      await avvisa('📰 Non riesco a leggere l\'articolo del link (pagina chiusa o vuota): non scrivo a memoria. Prova un altro link o un tema.');
      return;
    }
    log(`articolo: ${articolo.testo.length} caratteri, ${articolo.immagini.length} foto, via ${articolo.via}`);
    titolo = articolo.titolo || link.url;
    const note = [scelto.note, link.nota].filter(Boolean).join(' · ');
    scaletta = await chiediScaletta(titolo, note, { fonti: fontiArticolo(articolo), panorama, oggi, articolo: true });
  } else {
    fonti = await fontiWikipedia(scelto.tema);
    log(`fonti: ${fonti.testo.length} caratteri, ${fonti.foto.length} foto libere`);
    scaletta = await chiediScaletta(scelto.tema, scelto.note, { fonti: fonti.testo, panorama, oggi, ricerca: true, info });
    // senza fonti il modello scrive a memoria: dati vecchi o inventati (7/12, Claude: prezzi del 2024). Meglio fermarsi.
    if (fonti.testo.length < FONTI_MINIME && !info.ricerca) {
      log('fonti troppo corte e ricerca non usata: niente carosello');
      await avvisa(`📰 Su «${String(scelto.tema).replace(/[<>&]/g, '')}» non ho trovato fonti (né Wikipedia né la ricerca Google): non scrivo a memoria. Mandami un link a un articolo o prova un tema col nome preciso.`);
      return;
    }
  }
  if (panorama) scaletta.slide[0].layout = 'panorama';
  log(`doppia pagina iniziale: ${panorama ? 'sì' : 'no'}`);
  fontDiDenis(path.join(ROOT, 'work', 'editoriale-font'));
  const mie = fotoDiDenis(titolo, path.join(ROOT, 'work', 'editoriale-foto'));
  log(`foto di Denis: ${mie.length}`);
  const trovate = await aggiungiImmagini(scaletta, { pool: fonti.foto, mie, articolo: articolo?.immagini || [], log });
  scaletta.slide.push(paginaChiusura(scaletta, log)); // ultima pagina: il punto, la sintesi, la firma (al massimo 10 pagine, il limite di Instagram)
  const cartella = `${PROVA ? 'Prova editoriale - ' + oggi + ' - ' : prefissoCartella(oggi)}${scaletta.slug}`;
  const dir = path.join(ROOT, 'work', 'editoriale', cartella);
  fs.rmSync(dir, { recursive: true, force: true });
  const pagine = await renderizza(scaletta, dir);
  // copertina, dato e pagine senza foto fino al 70% in movimento (la pagina che si compone); se qualcosa non va restano immagini
  let video = [];
  try { video = await animaPagine(scaletta, dir, { log }); } catch (e) { log(`animazioni saltate: ${String(e.message).split('\n')[0].slice(0, 160)}`); }
  const caption = captionFinale(scaletta, articolo);
  fs.writeFileSync(path.join(dir, 'caption.txt'), caption + '\n');
  // per capire dopo perché una foto è stata scelta: ricerche e nomi dei file (su Drive, non nel log)
  fs.writeFileSync(path.join(dir, 'scaletta.json'), JSON.stringify(scaletta.slide.map(({ immagine, ...r }) => r), null, 2));
  const stato = { stato: PROVA ? 'prova' : 'pronto', data: oggi, tema: scelto.tema, slide: pagine.length, video, anteprima_inviata: false };
  fs.writeFileSync(path.join(dir, 'stato.json'), JSON.stringify(stato, null, 2));
  // la regola del 70% (Denis 7/12: «solo foto vere»): pagine con una foto vera, la chiusura fissa non conta
  const contate = scaletta.slide.filter((s) => s.layout !== 'chiusura');
  const peso = (s) => (s.layout === 'panorama' ? 2 : 1);
  const vere = contate.filter((s) => s.immagine).reduce((t, s) => t + peso(s), 0);
  log(`${pagine.length} pagine, ${trovate} foto, ${video.length} video; foto vere: ${vere}/${contate.reduce((t, s) => t + peso(s), 0)} pagine (chiusura esclusa)`);

  // la prova riusa la cartella se il tema è lo stesso: sync toglie i file dei giri prima (nel cestino, 7/12)
  if (PROVA) rclone('sync', dir, remote(DIR_PUBBLICARE, cartella), '--drive-use-trash');
  else rclone('copy', dir, remote(DIR_PUBBLICARE, cartella));
  if (PROVA) { // la prova non tocca il piano e arriva su Telegram senza tasti: «Pubblica ora» pubblicherebbe il carosello vero di oggi
    const ok = await inviaAnteprima({ dir, data: oggi, cartella, caption, prova: true });
    log(ok ? 'prova: anteprima inviata (senza tasti)' : 'prova: anteprima non inviata');
    if (!ok) await avvisa(`📰 Prova pronta in <b>${DIR_PUBBLICARE}</b> (cartella «Prova editoriale»): non si pubblica.`);
    return;
  }
  // un link fatto subito da Telegram va segnato anche lui, così il giorno in cui è in coda non si rifà
  if (scelto.daPiano || link) {
    const f = path.join(dir, '..', USATI);
    fs.writeFileSync(f, JSON.stringify([...new Set([...usati, scelto.tema, ...(link ? [link.url] : [])])], null, 2));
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
