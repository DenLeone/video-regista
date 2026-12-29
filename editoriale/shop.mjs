// 🛍 Editoriale Shop (8/12): carosello di foto per TikTok (Photo Mode + Shop) su un prodotto che Denis ha provato.
//   1. dal bot Squadra (/shop): schermate della scheda prodotto, link della cartella Drive col girato, note.
//      Il workflow riceve solo una chiave; dati e schermate si chiedono al bot (/editoriale-shop-dati, -foto).
//      Oppure la Fabbrica (input «auto», 8/12): il prodotto più vecchio in 12 · Risorse/Shop da fare/<Prodotto>/
//      (schermate + un .txt facoltativo: link della cartella del video e note), max SHOP_AL_GIORNO al giorno.
//      Le cartelle di Denis non si toccano: i fatti si segnano in 00 · Preparazione/_shop-fatti.json (per ID).
//   2. Gemini Vision legge le schermate → scheda JSON (nome esatto, prezzo e sconto solo se si vedono, stelle,
//      recensioni, dati, pro e contro solo con una fonte). Tono oggettivo, niente hype.
//   3. fotogrammi del girato (estrai-frame-shop.mjs) e foto del prodotto ritagliata dalle schermate, tutte controllate (immagini.mjs).
//      Mai una schermata intera; nessuna foto pulita = errore «manca foto prodotto».
//   4. 3–6 pagine (shop-pagine.mjs) 1080×1920 (PNG, mai MP4) → 03 · Da pubblicare/Editoriale Shop - AAAA-MM-GG - <Slug>/ + caption.txt
//   5. le pagine (come file, senza ricompressione) e caption.txt a Denis su Telegram. Niente pubblicazione automatica.
// Zone: quelle tassative del verticale (zone.json) strette con quelle di TikTok (sopra 180, sotto 450, destra 120).
// Repo pubblico: nei log solo conteggi, mai prodotto, testi o nomi di file.
// Variabili: GEMINI_API_KEY_GRATIS / GEMINI_API_KEY, RCLONE_REMOTE, RISPOSTA, CHIAVE, NOTIFY_URL, NOTIFY_TOKEN

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { paroleVietate } from './tema.ts';
import { DATI_SCHEDA_MIN, FONT, RIGA_CARRELLO, titoloGenerico } from './design.ts';
import { controllaOpenCV, boxProdotto, comeParte, coppieGemelle, coppieSimili, fotoPulite } from './immagini.mjs';
import { erroriScritturaShop } from './scrittura.mjs';
import { campiShop } from './qa.mjs';
import { MANCA_FOTO, assegnaFoto, marchio, renderizzaShop, slideShop } from './shop-pagine.mjs';
import { gemini as geminiVero, oggiRoma, slugga } from './genera.mjs';
import { chiediSquadra, allaSquadra } from './squadra.mjs';
import { smista } from './smista-shop.mjs';
import { frameShop } from './estrai-frame-shop.mjs';
import { inputEvento } from './accoda.mjs';
import { perLog } from '../scripts/log-pubblico.mjs';
import { ZONA } from '../scripts/zone.mjs';
import { probe, filtroTecnico } from '../scripts/colore.mjs';
import { DIR_ASSETS, DIR_PUBBLICARE } from '../scripts/cartelle.mjs';
import { leggiJsonDrive } from '../scripts/drive-stato.mjs';
export { cssShop, htmlShop } from './shop-pagine.mjs';
export { MANCA_FOTO, assegnaFoto, marchio, renderizzaShop, slideShop };

export const DIR_SHOP = process.env.DIR_SHOP || '12 · Risorse/Shop da fare';
export const REGISTRO_SHOP = `${process.env.DIR_PREPARAZIONE || '00 · Preparazione'}/_shop-fatti.json`;
export const SHOP_AL_GIORNO = Number(process.env.SHOP_AL_GIORNO) || 4;
const IMMAGINE = /\.(jpe?g|png|webp)$/i;

// Fabbrica (pura): il prodotto più vecchio non ancora fatto (max 2 tentativi), fermo da almeno 30 minuti
// (Denis potrebbe star ancora caricando le schermate); «Da controllare» dello smistatore non è un prodotto
// i prodotti in coda, dal più vecchio; «senzaVideo» (niente copertina da 05, 9/12) si riprova dopo un giorno
export function prodottiInCoda(voci, registro = {}, adesso = Date.now()) {
  return voci
    .filter((v) => v.IsDir && v.ID && !/^Da controllare( \(\d+\))?$/.test(v.Name) && !registro[v.ID]?.data && (registro[v.ID]?.tentativi || 0) < 2)
    .filter((v) => !registro[v.ID]?.senzaVideo || adesso - Date.parse(registro[v.ID].senzaVideo) >= 24 * 3600e3)
    .filter((v) => adesso - Date.parse(v.ModTime) >= 30 * 60e3)
    .sort((a, b) => Date.parse(a.ModTime) - Date.parse(b.ModTime));
}
export const scegliProdotto = (voci, registro = {}, adesso = Date.now()) => prodottiInCoda(voci, registro, adesso)[0] || null;
// il .txt del prodotto (pura): il primo link di Drive è la cartella del video, il resto è la nota
export function leggiNotaShop(testo = '') {
  const link = String(testo).match(/https?:\/\/drive\.google\.com\/\S+/)?.[0] || '';
  return { cartella: link, nota: String(testo).replace(link, ' ').replace(/\s+/g, ' ').trim() };
}
// senza link nel .txt (9/12, Denis da iPhone non crea .txt): la cartella di 05 · Archivio col nome più simile (pura).
// Vale solo se contiene tutte le parole del prodotto (spazi ignorati: «Powerbank» = «Power Bank»); a pari merito la più corta.
export const DIR_ARCHIVIO = process.env.DIR_ARCHIVIO || '05 · Archivio';
const parole = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
export function cartellaArchivio(nome, cartelle = []) {
  const cerca = parole(nome);
  if (!cerca.length) return null;
  return cartelle
    .filter((c) => c?.ID && cerca.every((w) => parole(c.Name).join('').includes(w)))
    .sort((a, b) => parole(a.Name).join('').length - parole(b.Name).join('').length)[0] || null;
}
// se il nome non basta (Gemini dà nomi lunghi: «Fanttik NEX E1 Max» → «Fantikk E1 Max»), sceglie Gemini tra le cartelle.
// Vale solo un nome esatto della lista che contiene la marca (prima parola, lettere doppie ignorate)
// o le cui parole (almeno 2) sono tutte nel nome del prodotto: meglio nessun video che quello sbagliato.
const scempia = (w) => w.replace(/(.)\1+/g, '$1');
export function stessaMarca(prodotto, cartella) {
  const marca = scempia(parole(prodotto)[0] || '');
  const pc = parole(cartella), pp = parole(prodotto).map(scempia);
  if (pc.length >= 2 && pc.every((w) => pp.includes(scempia(w)))) return true; // «Luna Ultra» in «Insta360 Luna Ultra»
  return marca.length >= 3 && pc.some((w) => scempia(w).includes(marca) || (scempia(w).length >= 4 && marca.includes(scempia(w))));
}
export async function cartellaArchivioGemini(nome, cartelle = [], { gemini = geminiVero } = {}) {
  const valide = cartelle.filter((c) => c?.ID && c.Name && !c.Name.startsWith('_'));
  if (!valide.length || !parole(nome).length) return null;
  let r = null;
  try {
    r = await gemini(`Prodotto: «${nome}». Queste sono le cartelle dei video di un creator, una per prodotto o argomento:
${valide.map((c) => `- ${c.Name}`).join('\n')}
Quale cartella ha i video di QUESTO prodotto (stessa marca e stesso modello, anche se scritto diverso)?
Se nessuna, o se ne vanno bene due o più, rispondi null. Una cartella generica (es. «Smartwatch», «Tastiere») non vale.
Solo JSON: {"cartella": "<nome esatto dalla lista>" | null}`);
  } catch { return null; }
  const scelta = valide.find((c) => c.Name === r?.cartella);
  return scelta && stessaMarca(nome, scelta.Name) ? scelta : null;
}
export const fattiOggi = (registro, data) => Object.values(registro).filter((r) => r?.data === data).length;

const log = (...a) => console.log('[shop]', ...a);
const REMOTE = process.env.RCLONE_REMOTE || 'gdrive';
export const W = 1080, H = 1920;
export const prefissoShop = (data, prova = false) => `${prova ? 'Prova editoriale' : 'Editoriale'} Shop - ${data} - `;

// zone: le tassative del verticale (zone.json, si possono solo stringere) ∩ TikTok (sopra 180, sotto 450, destra 120)
export const ZONA_SHOP = {
  x0: ZONA.sicura.x0,
  x1: Math.min(ZONA.sicura.x1, W - 120),
  y0: Math.max(ZONA.sicura.y0, 180),
  y1: Math.min(ZONA.sicura.y1, H - 450),
  tasti: { y0: ZONA.tasti.y0, x1: Math.min(ZONA.tasti.x0, W - 120) },
};

// dentro le zone? (pura: la usa anche la pagina, ricopiata in ZONE_JS)
export function dentroShop({ x, y, w, h }, z = ZONA_SHOP) {
  const d = 0.5; // arrotondamenti del browser
  if (x < z.x0 - d || y < z.y0 - d || x + w > z.x1 + d || y + h > z.y1 + d) return false;
  if (y + h > z.tasti.y0 + d && x + w > z.tasti.x1 + d) return false;
  return true;
}

// ── testi ────────────────────────────────────────────────────────────────────
// testo semplice (caption.txt): niente marcatori
export const senzaMarcatori = (s) => marchio(String(s ?? '').replace(/\*+/g, ''));

// ── scheda prodotto (Gemini Vision sulle schermate) ───────────────────────────
const TIPI = ['cibo', 'elettronica', 'casa', 'cura', 'moda', 'altro'];
export const LIMITI_SHOP = { dati: 6, pro: 3, contro: 3, gancio: 60, titolo: 44, parole: 40, caption: 2200, nome: 48 };

export const PROMPT_SCHEDA = (n, nota = '', errori = [], bozza = null) => `Sei il redattore di itsblackden: schede di prodotti oneste, per TikTok Shop. Ti mando ${n} schermate della scheda di un prodotto (pagina del negozio, recensioni).${nota ? `\nNote di Denis (valgono più della scheda): ${nota}` : '\nDenis NON ha lasciato note: il prodotto non risulta provato, non scrivere mai come se lo fosse.'}
LEGGI
- SOLO quello che si vede. Prezzo, prezzo barrato, sconto, stelle e numero di recensioni: solo se si leggono, altrimenti "" o null. Mai inventare un numero.
- "prodotto" esatto come sulla scheda; "nome_pulito" è quello da mostrare: marca, modello e 1-2 dati chiave, max ${LIMITI_SHOP.nome} caratteri, mai il titolo SEO del negozio (niente UFFICIALE, NUOVO, elenchi di usi, virgole, parentesi, parole in maiuscolo), es. "Anker Laptop Power Bank 25.000 mAh · 165W".
- Solo unità metriche: cm, m, g, kg, ml (mai ft, in, oz, lbs). Numeri all'italiana (25.000 mAh, 1,5 kg).

SCRIVI per chi sta decidendo se comprarlo: che cosa ci fa, che cosa gli manca, quando non gli serve.
- Tutto in italiano: le scritte inglesi della scheda si traducono. Restano solo marca, modello e termini singoli.
- Niente brochure: «proposta interessante», «soluzione potente e completa», «ideale per», «design elegante», «alta qualità», «ottimo rapporto qualità prezzo», «compagno perfetto». Al loro posto il fatto.
- Mai descrivere la foto o la schermata («nella foto si vede…»).
- ${nota ? 'Il parere d\'uso è solo quello scritto nelle note di Denis: non aggiungerne altri.' : 'Nessuno l\'ha provato: mai «l\'ho provato», «dopo una settimana», «si sente la differenza», né giudizi come comodo, silenzioso, buono, resistente senza una recensione che lo dica.'}
- Niente che scade: mai «oggi», «solo per oggi», «fino a venerdì».
- Niente «salva», «segui», «commenta», «link in bio», e niente domande finali.
- OGNI CAMPO DICE UNA COSA SUA. "descrizione" = a che cosa serve e in che situazione, SENZA i numeri che stanno in "dati". "dati" = le cifre. "pro" e "contro" = che cosa comporta un dato o che cosa dicono le recensioni, mai il dato ricopiato. "verdetto" = a chi conviene E a chi no, con una situazione che nei pro e contro non c'è: ridire un pro con altre parole («fili inclusi» per «cavi integrati») è una ripetizione.
- IL LIMITE viene da una recensione o dalle note. Se non ci sono, scrivi per chi non è adatto partendo da un dato che si legge: il peso, il prezzo, le misure, una funzione che la scheda dichiara assente. Mai un difetto inventato.
- MAI SCRIVERE CHE MANCA QUALCOSA («non ha», «senza porte…», «solo uscite…») se la scheda o le note non lo dichiarano con una frase: una schermata che non ne parla non è una prova. Se c'è, copia la frase in "assenze".
- Un dato vale solo per ciò a cui la scheda lo riferisce: «100W per ogni USB-C» non diventa «100W su ogni porta». Un elenco (porte, pezzi nella scatola) si scrive solo se è completo.
- PORTE E CAVI: le porte sulla scocca non sono i cavi integrati, mai sommarli. Una riga per tipo di porta («Porte USB-C»: «1», «Porte USB-A»: «1») e una per i cavi («Cavi integrati»: «2 USB-C»). «Senza portare cavi» solo dicendo per chi: «se ricarichi in USB-C».
- TEMPI DI RICARICA E PROVE DI DURATA («50% in 33 minuti», «20.000 aperture») solo se la scheda li scrive: copia la frase identica in "citazioni". Senza frase, non scriverli.

ADATTATI AL PRODOTTO ("tipo")
- cibo: dati = gusto, peso, ingredienti, allergeni, conservazione, porzioni. Mai «come funziona», «prestazioni», «specifiche».
- elettronica: dati = quelli che cambiano l'uso (autonomia, potenza, porte, compatibilità, che cosa c'è nella scatola).
- casa: misure, materiale, capienza, montaggio, lavaggio. cura: formato, ingredienti principali, uso, durata. moda: materiale, taglie, vestibilità, lavaggio. altro: ciò che serve a decidere.
- Il titolo "prodotto" non è il nome (è già in copertina): di' che cosa ci fai. Un titolo cita solo ciò che la sua pagina mostra: «porte» solo se le porte sono in "dati". Mai titoli da modulo («Valutazione su…», «Specifiche di…», «Costo con…»).
- Un limite della scheda resta scritto ogni volta: «100W su una porta USB-C», mai «100W su singola porta». Un giudizio sul prezzo porta la cifra (la data la aggiunge il programma).
- Il titolo "prezzo" non ripete prezzo, prezzo pieno o sconto: la pagina li scrive già in grande. Di' che cosa compri con quei soldi.
- Titoli: una frase su QUESTO prodotto, che non andrebbe bene per un altro. Vietati «Come funziona», «Prezzo e voti», «Per chi è», «Il verdetto», «Pro e contro», «Caratteristiche», «Perché sceglierlo».
- Pro e contro solo da una recensione leggibile, da un dato della scheda o da una nota di Denis ("fonte_giudizi"). Se mancano, liste vuote: la pagina non si fa, ed è giusto così.
- Puoi mettere in **grassetto** UNA cosa importante per testo, o niente. Il marchio si scrive solo itsblackden.
Rispondi solo JSON:
{
 "prodotto": "<nome esatto>",
 "nome_pulito": "<nome breve da mostrare>",
 "categoria": "<2-3 parole>",
 "tipo": "cibo" | "elettronica" | "casa" | "cura" | "moda" | "altro",
 "prezzo": "<es. 39,99 €, o "">",
 "prezzo_barrato": "<o "">",
 "sconto": "<es. -25%, o "">",
 "stelle": <numero 0-5 o null>,
 "recensioni": <numero intero o null>,
 "gancio": "<frase di copertina, max ${LIMITI_SHOP.gancio} caratteri>",
 "evidenzia": "<una parola del gancio, o "">",
 "descrizione": "<che cos'è e a cosa serve, max ${LIMITI_SHOP.parole} parole, senza le cifre che stanno in dati>",
 "dati": [{"etichetta": "<es. Batteria; per il cibo: Gusto, Peso, Ingredienti, Conservazione>", "valore": "<es. 25.000 mAh>"}] (0-${LIMITI_SHOP.dati}, solo quelli che si leggono),
 "pro": ["<breve>"] (0-${LIMITI_SHOP.pro}),
 "contro": ["<breve e concreto>"] (0-${LIMITI_SHOP.contro}),
 "assenze": [{"cosa": "<che cosa manca>", "scritta": "<la frase identica della scheda o della nota>"}] ([] se nessuna frase lo dice),
 "citazioni": ["<frase identica della scheda con i tempi o le prove che scrivi in caption>"] ([] se non ne usi),
 "fonte_giudizi": ["recensioni" | "dati" | "nota"] (da dove vengono pro e contro, o []),
 "per_chi": "<facoltativo: una situazione d'uso concreta che NON è già nel verdetto, max ${LIMITI_SHOP.parole} parole, o "">",
 "prova_denis": "<la frase delle note di Denis che racconta come si è trovato usandolo, copiata identica; "" se non c'è>",
 "titoli": {"prodotto": "…", "scheda": "…", "prezzo": "…", "pro_contro": "…", "per_chi": "…", "chiusura": "…"} (max ${LIMITI_SHOP.titolo} caratteri l'uno),
 "verdetto": "<max 30 parole: a chi conviene e a chi no, solo da ciò che si legge${nota ? ' o dalle note' : ''}>",
 "caption": "<didascalia TikTok: 2-3 frasi con un'informazione che non è già nel verdetto né nella descrizione, poi 3-5 hashtag specifici>",
 "foto_prodotto": {"schermata": <indice da 0>, "box_2d": [ymin, xmin, ymax, xmax]}
}
"foto_prodotto": la foto principale del prodotto (quella grande della scheda), coordinate 0-1000, stretta sul prodotto: dentro niente prezzo, tasti, scritte o icone dell'app; null se non c'è.${errori.length ? `\nLa risposta precedente aveva questi errori, correggili senza crearne altri:\n- ${errori.join('\n- ')}${bozza ? `\nLA RISPOSTA DA CORREGGERE (tocca solo ciò che serve, il resto copialo identico):\n${JSON.stringify(bozza)}` : ''}` : ''}`;

const taglia = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n).trim();
const lista = (v, max) => (Array.isArray(v) ? v : []).map((x) => taglia(x, 90)).filter(Boolean).slice(0, max);
const numero = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return v !== null && v !== '' && Number.isFinite(n) ? n : null; };
const box = (b) => (Array.isArray(b) && b.length === 4 && b.every((x) => Number.isFinite(x) && x >= 0 && x <= 1000) && b[2] > b[0] && b[3] > b[1] ? b.map(Number) : null);

// unità imperiali → metriche, all'italiana (pura): ft/in → cm o m, oz → g, fl oz → ml, lb/lbs → kg.
// "3 in 1", "2 in parallelo": "in" vale pollici solo se dopo non viene una parola o un numero
const UNITA = [
  [/fl\.?\s?oz\b/i, 29.5735, 'ml'],
  [/(?:ft|feet|foot)\b/i, 30.48, 'cm'],
  [/(?:inch(?:es)?\b|in\b\.?(?!\s*[\p{L}\d])|″)/iu, 2.54, 'cm'], // mai " (nella prosa è una virgoletta)
  [/(?:oz|ounces?)\b/i, 28.3495, 'g'],
  [/(?:lbs?|pounds?)\b/i, 453.592, 'g'],
];
const NUM = String.raw`\d+(?:[.,]\d+)?`;
const it = (n, dec) => n.toFixed(dec).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').replace('.', ',');
function inMetrico(v, unita) {
  if (unita === 'cm' && v >= 100) return `${it(v / 100, 2)} m`;
  if (unita === 'cm') return `${it(v, v < 10 ? 1 : 0)} cm`;
  if (unita === 'g' && v >= 1000) return `${it(v / 1000, 2)} kg`;
  return `${it(v, v < 10 ? 1 : 0)} ${unita}`;
}
export function metrico(testo) {
  let t = String(testo ?? '');
  for (const [re, f, unita] of UNITA) {
    const tutto = new RegExp(String.raw`(${NUM}(?:\s?[x×]\s?${NUM})*)\s?(?:${re.source})`, re.flags.includes('u') ? 'giu' : 'gi');
    t = t.replace(tutto, (_, numeri) => numeri.split(/\s?[x×]\s?/).map((n) => inMetrico(Number(n.replace(',', '.')) * f, unita))
      .map((x, k, a) => (k < a.length - 1 ? x.replace(/ (cm|m|g|kg|ml)$/, '') : x)).join(' × '));
  }
  return t;
}

// il nome da mostrare (pura): nome_pulito di Gemini se c'è, se no il titolo del negozio ripulito; mai il titolo SEO
// troncato ("UFFICIALE …,"), mai oltre LIMITI_SHOP.nome caratteri (si taglia a fine parola, senza puntini)
const SEO = /\b(ufficiale|official|originale|original|nuovo|nuova|new|novità|hot|offerta|promo|bestseller|best seller|top|20\d\d)\b/gi;
const MINUSCOLE = new Set(['a', 'al', 'da', 'dal', 'di', 'del', 'e', 'in', 'con', 'per', 'su', 'tra', 'fra', 'il', 'la', 'lo', 'le', 'gli', 'un', 'una']);
export function pulisciNome(nomePulito, prodotto = '') {
  const pulito = String(nomePulito || '').trim();
  // nome_pulito di Gemini: si fida (niente tagli su virgole o parole tipo "New"); il titolo del negozio si ripulisce
  let t = pulito ? metrico(pulito).replace(/\s+/g, ' ') : metrico(String(prodotto || ''))
    .replace(/[【\[(（][^】\])）]*[】\])）]/g, ' ')
    .replace(SEO, ' ')
    .split(/\s*(?<!\d),(?!\d)\s*|\s*[|;]\s*|\s+[-–—]\s+/)[0]
    .replace(/(\.{2,}|…)\s*$/, '')
    .replace(/\s+/g, ' ').trim()
    .replace(/[\s,.;:·\-–—]+$/, '').replace(/^[\s,.;:·\-–—]+/, '');
  // tutto maiuscolo (titoli SEO): solo l'iniziale delle parole lunghe, sigle e numeri come sono
  if (!pulito && t.length > 8 && t === t.toUpperCase()) {
    t = t.split(' ').map((p) => (MINUSCOLE.has(p.toLowerCase()) ? p.toLowerCase() : p.length <= 3 ? p : p[0] + p.slice(1).toLowerCase())).join(' ');
  }
  if (t.length > LIMITI_SHOP.nome) t = t.slice(0, LIMITI_SHOP.nome + 1).replace(/\s+\S*$/, '').replace(/[\s,.;:·\-–—]+$/, '');
  return t;
}

// «provato» solo se la frase sta davvero nelle note di Denis (pura): il modello non può inventarsi una prova
const soloParole = (t) => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function provaVera(frase, nota = '') {
  const f = soloParole(frase);
  return f.split(' ').length >= 3 && ` ${soloParole(nota)} `.includes(` ${f} `) ? taglia(frase, 200) : '';
}

export function normalizzaScheda(j = {}, nSchermate = 0, nota = '') {
  const titolo = (k) => { const t = taglia(j.titoli?.[k], 80); return titoloGenerico(t) ? '' : t; };
  const stelle = numero(j.stelle), rec = numero(j.recensioni);
  const m = (x, n) => metrico(taglia(x, n));
  const lm = (v, max) => lista(v, max).map(metrico);
  const fp = { schermata: Number(j.foto_prodotto?.schermata), box: box(j.foto_prodotto?.box_2d) };
  return {
    prodotto: taglia(j.prodotto, 90),
    nomePulito: pulisciNome(taglia(j.nome_pulito, 90), taglia(j.prodotto, 90)),
    categoria: taglia(j.categoria, 40),
    tipo: TIPI.includes(j.tipo) ? j.tipo : 'altro',
    prezzo: taglia(j.prezzo, 20),
    prezzoBarrato: taglia(j.prezzo_barrato, 20),
    sconto: taglia(j.sconto, 12),
    stelle: stelle !== null && stelle > 0 && stelle <= 5 ? Math.round(stelle * 10) / 10 : null,
    recensioni: rec !== null && rec >= 0 ? Math.round(rec) : null,
    gancio: m(j.gancio, 120),
    evidenzia: taglia(j.evidenzia, 30) ? [taglia(j.evidenzia, 30)] : [],
    descrizione: m(j.descrizione, 400),
    dati: (Array.isArray(j.dati) ? j.dati : []).map((d) => ({ etichetta: taglia(d?.etichetta, 28), valore: m(d?.valore, 60) })).filter((d) => d.etichetta && d.valore).slice(0, LIMITI_SHOP.dati),
    pro: lm(j.pro, LIMITI_SHOP.pro),
    contro: lm(j.contro, LIMITI_SHOP.contro),
    assenze: (Array.isArray(j.assenze) ? j.assenze : []).map((a) => ({ cosa: taglia(a?.cosa, 60), scritta: taglia(a?.scritta, 200) })).filter((a) => a.cosa && a.scritta),
    citazioni: (Array.isArray(j.citazioni) ? j.citazioni : []).map((c) => taglia(c, 200)).filter(Boolean).slice(0, 4),
    fonteGiudizi: ['recensioni', 'dati', 'nota'].filter((f) => (Array.isArray(j.fonte_giudizi) ? j.fonte_giudizi : []).includes(f) && (f !== 'nota' || nota)),
    perChi: m(j.per_chi, 400),
    provaDenis: provaVera(j.prova_denis, nota),
    titoli: { prodotto: titolo('prodotto'), scheda: titolo('scheda'), prezzo: titolo('prezzo'), proContro: titolo('pro_contro'), perChi: titolo('per_chi'), chiusura: titolo('chiusura') },
    verdetto: m(j.verdetto, 300),
    caption: metrico(String(j.caption ?? '').trim()).slice(0, LIMITI_SHOP.caption),
    fotoProdotto: Number.isInteger(fp.schermata) && fp.schermata >= 0 && fp.schermata < nSchermate && fp.box ? fp : null,
  };
}

const conta = (s) => String(s || '').split(/\s+/).filter(Boolean).length;
// gli errori della scheda (vuota = va bene); un prezzo senza cifre è un prezzo inventato o letto male
export function validaScheda(s) {
  const e = [];
  if (!s.prodotto) e.push('manca il nome del prodotto');
  if (!s.nomePulito) e.push('manca nome_pulito');
  if (!s.gancio) e.push('manca il gancio');
  if (!s.verdetto) e.push('manca il verdetto');
  // un titolo serve solo alle pagine che ci saranno; quelli generici arrivano qui già vuoti
  const serve = { scheda: s.dati.length >= DATI_SCHEDA_MIN - 1, prodotto: s.descrizione, prezzo: s.prezzo && (s.sconto || s.prezzoBarrato || s.stelle !== null), proContro: s.pro.length && s.contro.length && s.fonteGiudizi.length, perChi: s.perChi, chiusura: true };
  for (const [k, si] of Object.entries(serve)) {
    if (si && !s.titoli[k]) e.push(`titoli.${k}: manca o è generico, deve parlare di questo prodotto`);
    if (s.titoli[k].length > LIMITI_SHOP.titolo) e.push(`titoli.${k}: ${s.titoli[k].length} caratteri (massimo ${LIMITI_SHOP.titolo})`);
  }
  if (s.gancio.length > LIMITI_SHOP.gancio) e.push(`gancio di ${s.gancio.length} caratteri (massimo ${LIMITI_SHOP.gancio})`);
  if ((s.pro.length || s.contro.length) && !s.fonteGiudizi.length) e.push('pro e contro senza fonte_giudizi: toglili se non vengono da recensioni, dati o note');
  for (const k of ['prezzo', 'prezzoBarrato']) if (s[k] && !/\d/.test(s[k])) e.push(`${k} senza cifre: lascialo vuoto se non si legge`);
  if (s.prezzoBarrato && !s.prezzo) e.push('prezzo barrato senza prezzo');
  if (conta(s.descrizione) > LIMITI_SHOP.parole) e.push(`descrizione oltre ${LIMITI_SHOP.parole} parole`);
  if (conta(s.perChi) > LIMITI_SHOP.parole) e.push(`per_chi oltre ${LIMITI_SHOP.parole} parole`);
  if (conta(s.verdetto) > 30) e.push('verdetto oltre 30 parole');
  const vietate = paroleVietate([s.gancio, s.descrizione, s.perChi, s.verdetto, s.caption, ...s.pro, ...s.contro, ...Object.values(s.titoli)].join('\n'));
  if (vietate.length) e.push(`parole vietate (blackden-v1): ${vietate.join(', ')}`);
  if (s.tipo === 'cibo') for (const [k, t] of Object.entries(s.titoli)) if (/funziona|prestazion|specific|tecnic/i.test(t)) e.push(`titoli.${k}: parla di un cibo come di un apparecchio`);
  e.push(...erroriScritturaShop(s)); // lingua, brochure, prove inventate, ripetizioni fra i campi (scrittura.mjs)
  return e;
}

// tipo dell'immagine dai primi byte (Telegram manda JPEG, ma una schermata può arrivare PNG o WEBP)
export function mimeDi(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  if (buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return 'image/jpeg';
}

// fino a 3 tentativi: gli errori di un giro tornano nel prompt del successivo
export async function leggiSchermate(schermate, nota = '', { gemini = geminiVero, errori: daCorreggere = [], bozza: daRivedere = null } = {}) {
  const immagini = schermate.map((b) => ({ mime: mimeDi(b), dati: b.toString('base64') }));
  let errori = daCorreggere, bozza = daRivedere;
  for (let t = 1; t <= 3; t++) {
    let s;
    try { const j = await gemini(PROMPT_SCHEDA(schermate.length, nota, errori, bozza), { immagini }); s = normalizzaScheda(j, schermate.length, nota); bozza = j; Object.defineProperty(s, 'grezza', { value: j }); } catch (e) { errori = ['risposta non valida']; continue; }
    errori = validaScheda(s);
    if (!errori.length) return s;
    log(`scheda: tentativo ${t}, errori ${errori.length}`);
  }
  throw new Error(`scheda prodotto non valida: ${errori.join('; ')}`);
}

// ── i fatti: i testi contro le schermate e le foto vere (Denis, 24/12: «senza USB-A», e la porta si vedeva nella foto) ──
export const PROMPT_FATTI = (campi, n, m) => `Controlla i FATTI di una scheda prodotto. Le prime ${n} immagini sono le schermate del negozio, le ultime ${m} sono foto del prodotto vero. Non riscrivere: di' solo che cosa è smentito.
TESTI:
${campi.map((c) => `- ${c.dove}: ${c.testo}`).join('\n')}

Rispondi solo JSON: {"smentite":[{"campo":"…","testo":"…","perche":"…"}],"mancanti":["…"],"ripetizioni":[{"campo":"…","uguale_a":"…"}]} (liste vuote se è tutto a posto).
"smentite": una voce per ogni affermazione che:
- una foto o una schermata contraddice: il testo nega una parte che si vede (porta, tasto, schermo, cavo), o dà un numero, un materiale o un colore diverso;
- dice o fa capire che manca qualcosa, e nessuna schermata lo scrive;
- estende a tutto un dato che vale solo per una parte (la potenza di una porta scritta per tutte);
- è un elenco presentato come completo (porte, pezzi) ma nelle immagini se ne vedono altri. Prima di rispondere guarda OGNI porta, tasto e connettore delle foto e dagli un nome;
- conta insieme porte sulla scocca e cavi integrati, o dice che non servono altri cavi a chi dovrebbe usarne uno (porta o dispositivo di un altro tipo);
- è una "citazione" che in nessuna schermata si legge, o un tempo di ricarica o una prova di durata che nessuna schermata scrive.
"mancanti": solo se i dati parlano di porte o cavi: i tipi di porta che si vedono e che nessun dato nomina (es. "1 porta USB-A").
"ripetizioni": solo se il verdetto o "per chi" ridice un pro o un contro con altre parole, senza aggiungere una situazione nuova: "campo" = chi ripete, "uguale_a" = che cosa (es. "pro 1").
Non segnalare lo stile, i giudizi, ciò che le schermate confermano, né ciò che le immagini non permettono di vedere.`;

/** I testi smentiti → errori per chi scrive (vuoto = a posto); `.ritocchi` = porte non nominate e ripetizioni, che si chiedono ma non fermano il giro. Una risposta illeggibile lancia: senza controllo non si esporta. */
export async function verificaFatti(s, schermate, foto, { gemini = geminiVero, leggi = comeParte } = {}) {
  const campi = [...campiShop(s), { dove: 'caption', testo: String(s.caption || '').replace(/#\S+/g, '') }, ...(s.citazioni || []).map((testo, i) => ({ dove: `citazione ${i + 1}`, testo }))].filter((c) => String(c.testo).trim());
  const j = await gemini(PROMPT_FATTI(campi, schermate.length, foto.length), { temperatura: 0, immagini: [...schermate.map((b) => ({ mime: mimeDi(b), dati: b.toString('base64') })), ...foto.map((f) => leggi(f))] });
  if (!Array.isArray(j?.smentite)) throw new Error('controllo dei fatti senza risposta');
  const noto = (campo) => campi.find((c) => c.dove === String(campo ?? '').trim())?.dove;
  const ritocchi = [...lista(j.mancanti, 3).map((x) => `dati: si vede «${x}» e nessun dato lo nomina: aggiungi una riga`),
    ...(Array.isArray(j.ripetizioni) ? j.ripetizioni : []).filter((x) => /^(?:verdetto|per chi)$/.test(noto(x?.campo) || '') && /^(?:pro|contro) \d$/.test(noto(x?.uguale_a) || '')).slice(0, 3).map((x) => `${noto(x.campo)}: ripete ${noto(x.uguale_a)} con altre parole: porta una situazione nuova`)];
  return Object.assign(j.smentite.filter((x) => x?.testo || x?.perche).map((x) => `${noto(x.campo) || 'testo'}: smentito dalle immagini: «${taglia(x.testo, 120)}»: ${taglia(x.perche, 200)}`), { ritocchi });
}

export const MINUTI_SECONDO_LOTTO = 22; // il giro si ferma a 30: dopo restano Gemini sui testi, il confronto e il render
export const GIRI_FATTI = 3;
/** Scheda → scheda coi fatti confermati (`verificata`). Le smentite tornano a chi scrive; se dopo GIRI_FATTI ce n'è ancora una, si ferma.
 *  I ritocchi si chiedono una volta sola: se la riscrittura va storta, esce l'ultima versione senza smentite. */
export async function schedaVera(s, schermate, foto, { nota = '', gemini = geminiVero, leggi = comeParte } = {}) {
  const corretti = []; // che cosa ha trovato il controllo: va in qa.json (Drive), mai nel log pubblico
  const voci = (t, l) => l.map((x) => ({ giro: t, dove: x.split(':')[0], errore: x.slice(x.indexOf(':') + 2) }));
  const restano = (l) => l.map((x) => ({ ...x, aperto: true, rimedio: 'nessuno: chiesto una volta, resta così in pagina' }));
  const dove = (l) => [...new Set(l.map((x) => x.split(':')[0]))].join(', ');
  const esce = (scheda, note) => Object.assign(scheda, { verificata: true, corretti: note });
  let chiesti = null, buona = null; // i ritocchi già chiesti; la versione senza smentite a cui tornare se riscriverla peggiora
  for (let t = 1; ; t++) {
    const e = await verificaFatti(s, schermate, foto, { gemini, leggi });
    log(`fatti: giro ${t}, ${e.length ? `${e.length} smentiti (${dove(e)})` : 'nessuna smentita'}${e.ritocchi.length ? `, ${e.ritocchi.length} ritocchi (${dove(e.ritocchi)})` : ''}`);
    if (!e.length && (chiesti || !e.ritocchi.length)) {
      const ancora = voci(t, e.ritocchi);
      return esce(s, [...corretti, ...(chiesti || []).filter((c) => !ancora.some((x) => x.dove === c.dove)), ...restano(ancora)]);
    }
    if (!e.length) buona = { scheda: s, note: [...corretti] };
    const ripiega = () => esce(buona.scheda, [...buona.note, ...restano(chiesti)]);
    if (t >= GIRI_FATTI) { if (buona && chiesti) return ripiega(); if (buona) return esce(s, [...corretti, ...restano(voci(t, e.ritocchi))]); throw new Error(`testi smentiti dalle foto o dalla scheda dopo ${GIRI_FATTI} giri: ${e.length}`); }
    const nuovi = chiesti ? [] : e.ritocchi;
    if (nuovi.length) chiesti = voci(t, nuovi);
    corretti.push(...voci(t, e));
    try { s = await leggiSchermate(schermate, nota, { gemini, errori: [...e, ...nuovi], bozza: s.grezza || null }); } catch (guasto) { if (buona) return ripiega(); throw guasto; }
  }
}

// ritaglio del prodotto da una schermata (box di Gemini 0–1000, con un po' di margine): filtro crop di ffmpeg
export function filtroRitaglio(b, margine = 40) {
  const [y0, x0, y1, x1] = [Math.max(0, b[0] - margine), Math.max(0, b[1] - margine), Math.min(1000, b[2] + margine), Math.min(1000, b[3] + margine)];
  const f = (v) => (v / 1000).toFixed(3);
  return `crop=iw*${f(x1 - x0)}:ih*${f(y1 - y0)}:iw*${f(x0)}:ih*${f(y0)}`;
}

// ── didascalia ───────────────────────────────────────────────────────────────
export function captionShop(s) {
  const righe = [senzaMarcatori(s.caption || `${s.gancio}\n\n${s.verdetto}`)];
  if (!/tiktok shop|carrello/i.test(righe[0])) righe.push(`${RIGA_CARRELLO}.`);
  return righe.join('\n\n').slice(0, LIMITI_SHOP.caption);
}

// ── giro ─────────────────────────────────────────────────────────────────────
const rclone = (...args) => String(execFileSync('rclone', args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));
const remote = (...parti) => `${REMOTE}:${parti.join('/')}`;

// cartella nuova: se il nome c'è già, « (2)», « (3)»… (mai sovrascrivere)
export function nomeLibero(base, esistenti) {
  const set = new Set(esistenti);
  if (!set.has(base)) return base;
  for (let k = 2; ; k++) if (!set.has(`${base} (${k})`)) return `${base} (${k})`;
}

function fontDiDenis(tmp) {
  fs.mkdirSync(tmp, { recursive: true });
  let n = 0;
  for (const f of FONT.drive) {
    try { rclone('copyto', remote(DIR_ASSETS, 'Fonts', f.file), path.join(tmp, f.file)); n++; } catch { /* resta Inter */ }
  }
  process.env.EDITORIALE_FONT_DIR = tmp;
  log(`font del marchio: ${n}/${FONT.drive.length}${n < FONT.drive.length ? ', ATTENZIONE: il logo esce in Inter' : ''}`);
}

// la foto del prodotto ritagliata dalla schermata. Se il riquadro manca, è sospetto o ffmpeg fallisce: niente foto ('').
// MAI la schermata intera: può avere orario, batteria, prezzi o commissioni.
export function fotoShop(s, file, dir, { exec = execFileSync } = {}) {
  const p = s.fotoProdotto;
  if (!p || !file[p.schermata]) { log('ritaglio: prodotto non trovato nelle schermate'); return ''; }
  const { box: b, motivo } = boxProdotto(p.box);
  if (motivo) { log(`ritaglio scartato: ${motivo}`); return ''; }
  const dest = path.join(dir, 'foto-prodotto.jpg');
  try {
    exec('ffmpeg', ['-v', 'error', '-y', '-i', file[p.schermata], '-vf', filtroRitaglio(b, 0), '-q:v', '2', dest]);
    return fs.existsSync(dest) ? dest : '';
  } catch { log('ritaglio non riuscito'); return ''; }
}

export async function inviaShop({ dir, cartella, fetchFn = globalThis.fetch, env = process.env }) {
  const f = new FormData();
  f.set('chiave', env.CHIAVE || '');
  f.set('cartella', cartella);
  for (const nome of fs.readdirSync(dir).filter((x) => /^\d\d\.png$/.test(x)).sort())
    f.append('foto', new Blob([fs.readFileSync(path.join(dir, nome))], { type: 'image/png' }), nome);
  f.set('caption', fs.readFileSync(path.join(dir, 'caption.txt'), 'utf8'));
  return allaSquadra('editoriale-shop-anteprima', f, { env, fetchFn });
}

async function avvisaShop(testo) {
  if (await allaSquadra('editoriale-shop-avviso', { testo, chiave: process.env.CHIAVE || '' })) return;
  if (!process.env.NOTIFY_URL) return;
  await fetch(process.env.NOTIFY_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-regista-token': process.env.NOTIFY_TOKEN || '' },
    body: JSON.stringify({ tipo: 'avviso', nome: 'Editoriale Shop', testo }), signal: AbortSignal.timeout(30_000) }).catch(() => {});
}

async function main() {
  await controllaOpenCV(); // senza, ci si ferma subito: mai un falso «manca foto prodotto» per colpa dell'ambiente
  const chiave = (process.env.CHIAVE = inputEvento('chiave') || process.env.CHIAVE || '');
  const auto = String(inputEvento('auto') || process.env.AUTO || '').trim();
  if (inputEvento('prova') === 'true') return provaShop(auto);
  if (!chiave && auto === 'ordina') return smistaSfusi(true);
  if (!chiave && auto) return fabbrica(auto);
  if (!/^[\w-]{4,64}$/.test(chiave)) throw new Error('chiave della richiesta mancante');
  const r = await chiediSquadra('editoriale-shop-dati', { chiave });
  if (!r?.ok) throw new Error('la Squadra non dà i dati della richiesta (scaduta?)');
  const dati = await r.json();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-'));
  const dirS = path.join(tmp, 'schermate');
  fs.mkdirSync(dirS, { recursive: true });
  const schermate = [];
  for (let n = 0; n < Math.min(Number(dati.foto) || 0, 10); n++) {
    const rf = await chiediSquadra('editoriale-shop-foto', { chiave, n });
    if (!rf?.ok) continue;
    const buf = Buffer.from(await rf.arrayBuffer());
    const f = path.join(dirS, `s${n}.jpg`);
    fs.writeFileSync(f, buf);
    schermate.push(f);
  }
  await generaShop({ schermate, cartellaVideo: dati.cartella, nota: dati.nota, tmp });
}

// screenshot sfusi in Shop da fare → una cartella per prodotto (smista-shop.mjs); miniature 540 px per Gemini
async function smistaSfusi(subito = false) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'smista-'));
  const cache = new Map();
  const miniatura = (f) => {
    if (!cache.has(f.Name)) {
      const src = path.join(tmp, `s${cache.size}${path.extname(f.Name).toLowerCase()}`), dest = `${src}.jpg`;
      rclone('copyto', remote(DIR_SHOP, f.Name), src);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', 'scale=540:-2', '-q:v', '4', dest]);
      cache.set(f.Name, { mime: 'image/jpeg', dati: fs.readFileSync(dest).toString('base64') });
    }
    return cache.get(f.Name);
  };
  try { return await smista({ dir: DIR_SHOP, rclone, remote, gemini: geminiVero, miniatura, log, subito }); }
  catch { log('smistamento non riuscito: le schermate restano sfuse'); return 0; }
}

// Prova: un prodotto solo, quello indicato. Su Drive scrive soltanto la cartella «Prova editoriale Shop»: niente smistamento,
// niente registro (il prodotto resta fatto o da fare com'era), niente prodotto successivo se questo non va
async function provaShop(auto) {
  const id = /^rifai:([\w-]{10,})$/.exec(auto)?.[1];
  if (!id) throw new Error('la prova vuole auto = rifai:<ID cartella del prodotto>');
  const p = JSON.parse(rclone('lsjson', remote(DIR_SHOP), '--dirs-only')).find((v) => v.ID === id);
  if (!p) throw new Error(`prova: il prodotto non è in ${DIR_SHOP}`);
  log('prova: un prodotto solo, registro e schermate sfuse non si toccano');
  await generaProdotto(p, { prova: true });
}

// da una cartella di Shop da fare al carosello su Drive; restituisce il nome della cartella
async function generaProdotto(p, { prova = false } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-'));
  const file = JSON.parse(rclone('lsjson', remote(DIR_SHOP, p.Name), '--files-only'));
  const txt = file.find((v) => /\.txt$/i.test(v.Name));
  let { cartella, nota } = leggiNotaShop(txt ? rclone('cat', remote(DIR_SHOP, p.Name, txt.Name)) : '');
  if (!cartella) {
    if (!archivio) { try { archivio = JSON.parse(rclone('lsjson', remote(DIR_ARCHIVIO), '--dirs-only')); } catch { archivio = []; } }
    const trovata = cartellaArchivio(p.Name, archivio) || await cartellaArchivioGemini(p.Name, archivio);
    log(`cartella video dal nome: ${trovata ? 'sì' : 'nessuna'}`);
    if (trovata) cartella = `https://drive.google.com/drive/folders/${trovata.ID}`;
  }
  const schermate = [], caricate = []; // il prezzo vale il giorno delle schermate, non quello del giro
  for (const f of file.filter((v) => IMMAGINE.test(v.Name)).sort((a, b) => a.Name.localeCompare(b.Name)).slice(0, 10)) {
    const dest = path.join(tmp, `s${schermate.length}${path.extname(f.Name).toLowerCase()}`);
    caricate.push(Date.parse(f.ModTime) || 0);
    rclone('copyto', remote(DIR_SHOP, p.Name, f.Name), dest);
    schermate.push(dest);
  }
  const ultima = Math.max(0, ...caricate);
  return generaShop({ schermate, cartellaVideo: cartella, nota, tmp, prova, prezzoDel: ultima ? oggiRoma(new Date(ultima)) : '' });
}
let archivio = null; // le cartelle di 05, lette una volta per giro

// Fabbrica: un prodotto da Shop da fare per giro; «auto» = numero del giro del giorno (solo al primo si avvisa se è vuota)
async function fabbrica(auto) {
  const oggi = oggiRoma();
  let registro = {};
  // 28/12: solo il file assente è il primo giro. Con Drive fermo si rifacevano prodotti già fatti e il registro si riscriveva quasi vuoto
  try { registro = leggiJsonDrive(() => rclone('cat', remote(REGISTRO_SHOP)), {}) || {}; } catch (e) {
    throw new Error(`il registro dei prodotti già fatti non si legge (${e.message}): non ho generato niente`);
  }
  const rifai = /^rifai:([\w-]{10,})$/.exec(auto)?.[1]; // a mano: «rifai:<ID cartella>» toglie il prodotto dal registro e lo rifà
  if (rifai) { delete registro[rifai]; log('rifaccio un prodotto: tolto dal registro'); }
  if (fattiOggi(registro, oggi) >= SHOP_AL_GIORNO) { log(`oggi già ${SHOP_AL_GIORNO}`); return; }
  await smistaSfusi();
  let voci = [];
  try { voci = JSON.parse(rclone('lsjson', remote(DIR_SHOP), '--dirs-only')); } catch { /* cartella assente */ }
  const coda = prodottiInCoda(voci, registro).sort((a, b) => (b.ID === rifai) - (a.ID === rifai)); // quello da rifare per primo
  log(`prodotti in attesa: ${voci.length}, in coda: ${coda.length}`);
  if (!coda.length) {
    if (auto === '1' && !voci.some((v) => !registro[v.ID]?.data)) await avvisaShop(`🛍 Fabbrica: niente prodotti nuovi in <b>${DIR_SHOP}</b> (una cartella per prodotto con le schermate).`);
    return;
  }
  const salvaRegistro = () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reg-')), 'r.json');
    fs.writeFileSync(f, JSON.stringify(registro, null, 2));
    rclone('copyto', f, remote(REGISTRO_SHOP));
  };
  // Denis (9/12): senza copertina dai video di 05 il carosello non vale → quel prodotto si salta (senza contarlo) e si prova il prossimo
  for (const p of coda.slice(0, 8)) {
    try {
      const fatta = await generaProdotto(p);
      registro[p.ID] = { nome: p.Name, data: oggi, cartella: fatta };
      salvaRegistro();
      return;
    } catch (e) {
      if (e instanceof SenzaVideo) {
        registro[p.ID] = { ...registro[p.ID], nome: p.Name, senzaVideo: new Date().toISOString() };
        try { salvaRegistro(); } catch { /* resta com'era */ }
        log('saltato: niente copertina dai video di 05, provo il prossimo');
        continue;
      }
      registro[p.ID] = { nome: p.Name, tentativi: (registro[p.ID]?.tentativi || 0) + 1 };
      try { salvaRegistro(); } catch { /* resta com'era */ }
      throw e;
    }
  }
  log('nessun prodotto con i video in 05 tra quelli in coda');
}

// la copertina deve venire dai video di 05 · Archivio (Denis, 9/12: «sennò non viene considerato»)
export class SenzaVideo extends Error {}

async function generaShop({ schermate, cartellaVideo = '', nota = '', tmp, prova = false, prezzoDel = '' }) {
  const dati = { cartella: cartellaVideo };
  log(`schermate: ${schermate.length}, cartella video: ${dati.cartella ? 'sì' : 'no'}`);
  if (!schermate.length) throw new Error('nessuna schermata del prodotto');

  let frame = null;
  try {
    frame = await frameShop({ cartella: dati.cartella, tmp, rclone, gemini: geminiVero, log,
      filtroColore: (f) => { try { return filtroTecnico(probe(f).colore); } catch { return 'format=yuv420p'; } } });
  } catch { log('fotogrammi: errore'); }
  const girato = [...new Set([...(frame?.copertine || []), ...(frame?.dettagli || [])])];
  if (!girato.length) throw new SenzaVideo('niente copertina dai video di 05 · Archivio (serve la cartella video del prodotto)');

  const notaBreve = String(nota || '').slice(0, 800), letteSchermate = schermate.map((f) => fs.readFileSync(f));
  let s = await leggiSchermate(letteSchermate, notaBreve);
  log(`scheda: dati ${s.dati.length}, pro ${s.pro.length}, contro ${s.contro.length}, prezzo ${s.prezzo ? 'sì' : 'no'}`);

  // ogni immagine passa gli stessi controlli, anche i fotogrammi del girato; le schermate intere non sono mai candidate
  const scarti = [];
  // `video`: solo queste possono fare la copertina. Il nome (video e numero del fotogramma) serve al log, senza nomi di prodotti
  const ritaglio = fotoShop(s, schermate, tmp);
  const candidate = [...girato.map((immagine) => ({ immagine, video: true, nome: `fotogramma ${path.basename(immagine).replace(/\.\w+$/, '')}` })), ...(ritaglio ? [{ immagine: ritaglio, nome: 'ritaglio dalla schermata' }] : [])];
  if (!ritaglio) log('ritaglio dalla schermata: nessuno pulito');
  const pulite = await fotoPulite(candidate, { gemini: geminiVero, scarti, tieniSimili: true });
  for (const x of scarti) log(`${candidate[x.n - 1].nome}: scartato, ${x.motivo}`);
  log(`foto pulite: ${pulite.length} su ${candidate.length}`);
  const diario = [];
  let posti = null, guasto = null;
  try { posti = assegnaFoto(pulite, diario); } catch (e) { guasto = e; }
  for (const r of diario) log(r);
  // nessuna foto per pagina 2: un secondo lotto mirato, una volta sola e solo se c'è ancora tempo
  const minuti = process.uptime() / 60;
  if (!posti?.prodotto && frame.secondoLotto && minuti < MINUTI_SECONDO_LOTTO) {
    log(`pagina 2 senza foto valida: secondo lotto (minuto ${Math.round(minuti)})`);
    const nuove = (await frame.secondoLotto({ gemelle: coppieGemelle })).map((immagine) => ({ immagine, video: true, nome: `fotogramma ${path.basename(immagine).replace(/\.\w+$/, '')}` }));
    const scartiBis = [], bis = nuove.length ? await fotoPulite(nuove, { gemini: geminiVero, scarti: scartiBis, tieniSimili: true }) : [];
    for (const x of scartiBis) log(`${nuove[x.n - 1].nome}: scartato, ${x.motivo}`);
    log(`foto pulite dal secondo lotto: ${bis.length} su ${nuove.length}`);
    if (bis.length) {
      const prime = new Set(pulite.map((f) => f.immagine));
      pulite.push(...bis);
      const coppie = await coppieSimili(pulite.map((f) => f.immagine));
      for (const [a, b] of coppie) if (prime.has(pulite[a].immagine) !== prime.has(pulite[b].immagine)) { (pulite[a].simili ||= []).push(pulite[b].immagine); (pulite[b].simili ||= []).push(pulite[a].immagine); }
      const secondo = [];
      try { posti = assegnaFoto(pulite, secondo); guasto = null; } catch (e) { guasto = e; }
      for (const r of secondo) log(r);
    }
  }
  if (guasto) throw guasto;
  // prima le foto in pagina, poi le altre dove il prodotto si vede: più lati si guardano, più smentite si trovano
  const viste = [...new Set([...Object.values(posti).map((p) => p.immagine), ...pulite.filter((f) => f.prodotto).map((f) => f.immagine)])].slice(0, 8);
  s = await schedaVera(s, letteSchermate, viste, { nota: notaBreve });
  s.prezzoDel = prezzoDel || oggiRoma(); // mandate adesso dal bot: è oggi
  const slides = slideShop(s, posti); // 0 foto pulite: si ferma qui con «manca foto prodotto»

  fontDiDenis(path.join(tmp, 'font'));
  const dir = path.join(tmp, 'uscita');
  const pagine = await renderizzaShop(slides, s, dir, { log });
  fs.writeFileSync(path.join(dir, 'caption.txt'), `${captionShop(s)}\n`);
  log(`pagine: ${pagine.length}`);

  let esistenti = [];
  try { esistenti = JSON.parse(rclone('lsjson', remote(DIR_PUBBLICARE), '--dirs-only')).map((v) => v.Name); } catch { /* cartella vuota o nuova */ }
  const cartella = nomeLibero(`${prefissoShop(oggiRoma(), prova)}${slugga(s.nomePulito) || 'Prodotto'}`, esistenti);
  rclone('copy', dir, remote(DIR_PUBBLICARE, cartella));
  log('salvato su Drive');
  if (!(await inviaShop({ dir, cartella }))) await avvisaShop(`🛍 ${prova ? 'Prova dell\'' : ''}Editoriale Shop pronto in <b>03 · Da pubblicare</b>, ma l'anteprima non è arrivata.`);
  return cartella;
}

export { main };
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(async (e) => {
    console.error('[shop] errore:', perLog(e));
    await avvisaShop(`🛍 Editoriale Shop non fatto: ${String(e.message).replace(/[<>&]/g, '')}${process.env.RUN_URL ? `\n${process.env.RUN_URL}` : ''}`);
    process.exit(1);
  });
}
