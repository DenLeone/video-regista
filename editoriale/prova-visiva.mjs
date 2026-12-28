// 👁 Prova visiva di un carosello con dati e foto FINTI (28/12): disegna le foto, le fa scegliere dalla galleria vera, misura, taglia e impagina.
//   node --experimental-strip-types editoriale/prova-visiva.mjs [cartella]   → 01.png…, foglio.jpg, prova.json
// Niente Drive e niente AI: il voto del controllo visivo è finto (sempre buono), tutto il resto è il codice dei caroselli veri.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { aggiungiImmagini } from './genera.mjs';
import { GALLERIA } from './galleria.mjs';
import { schedaFoto } from './media.mjs';
import { boxFoto, renderizza } from './render.mjs';
import { layoutNews } from './design.ts';

const cielo = (a, b, w, h) => `<defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#c)"/>`;
const faro = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-60 0L-38 -420H38L60 0Z" fill="#f3efe6"/><path d="M-53 -130L-46 -260H46L53 -130Z" fill="#c43a2f"/><rect x="-52" y="-440" width="104" height="22" fill="#2b2b30"/><rect x="-34" y="-510" width="68" height="70" fill="#ffd76a"/><path d="M-46 -510L0 -570L46 -510Z" fill="#c43a2f"/></g>`;
// soggetto = [x, y, w, h] in frazioni della foto: è quello che il taglio non deve toccare
const FOTO = [
  { nome: 'faro-scogliera-tramonto', w: 2000, h: 1400, soggetto: [0.6, 0.17, 0.09, 0.55], svg: (w, h) => `${cielo('#274b73', '#e8935a', w, h)}<path d="M0 1130Q600 1080 2000 1120V1400H0Z" fill="#1d4259"/><path d="M880 1400Q1000 980 1290 990T2000 1100V1400Z" fill="#3a342f"/>${faro(1290, 1010, 1.35)}` },
  { nome: 'IMG_0412', w: 2000, h: 1300, soggetto: [0.24, 0.42, 0.37, 0.36], scheda: { oggetti: ['barca', 'pescatori'], concetti: ['pesca'], voto: 8 }, svg: (w, h) => `${cielo('#8fb6c9', '#dfe8e6', w, h)}<rect y="780" width="${w}" height="520" fill="#2f6377"/><path d="M500 820H1200L1090 1000H600Z" fill="#b5402f"/><path d="M830 820V560L1080 800Z" fill="#f2ead8"/>` },
  { nome: 'lanterna-vetro-faro', w: 1500, h: 2100, soggetto: [0.27, 0.12, 0.46, 0.33], svg: (w, h) => `${cielo('#101a2b', '#28415c', w, h)}<circle cx="750" cy="600" r="330" fill="#ffcf5a"/><circle cx="750" cy="600" r="210" fill="#fff3c4"/><path d="M420 260H1080V320H420ZM420 900H1080V960H420ZM735 300H765V920H735Z" fill="#39414f"/>` },
  { nome: 'porto-notte-luci', w: 2000, h: 1400, soggetto: [0.1, 0.35, 0.8, 0.2], svg: (w, h) => `${cielo('#0d1524', '#1d3350', w, h)}<rect y="820" width="${w}" height="580" fill="#122437"/>${Array.from({ length: 9 }, (_, i) => `<rect x="${200 + i * 180}" y="${560 + (i % 3) * 50}" width="130" height="${270 - (i % 3) * 50}" fill="#2c3b50"/><circle cx="${265 + i * 180}" cy="${640 + (i % 3) * 40}" r="14" fill="#ffcf5a"/>`).join('')}` },
  { nome: 'console-playstation-bianca', w: 2000, h: 1300, soggetto: [0, 0, 1, 1], svg: (w, h) => `${cielo('#ccc', '#eee', w, h)}<rect x="800" y="300" width="400" height="800" rx="60" fill="#fff"/>` }, // non deve entrare mai
];
const DECK = () => ({ tema: 'Il faro di Punta Finta', fonte: 'Gazzetta Finta, 1 gennaio 2026', slide: [
  { layout: 'copertina', titolo: 'Il faro finto resta acceso senza guardiano', evidenzia: ['guardiano'], cerca: 'lighthouse cliff' },
  { layout: 'testo', titolo: 'La barca torna prima di notte', testo: 'I pescatori di Punta Finta seguono la luce dal 1901. Il Comune ha tolto il guardiano, ma la lampada si accende da sola ogni sera.', evidenzia: ['barca'] },
  { layout: 'dato', numero: '24 miglia', titolo: 'La lanterna si vede da lontano', testo: 'È la portata misurata dopo il cambio della lampada, tre in più di prima.', evidenzia: ['lanterna'] },
  { layout: 'elenco', titolo: 'Tre cose cambiano per chi naviga', elenco: ['Luce · un lampo ogni 5 secondi', 'Radio · canale sempre aperto', 'Guasti · squadra in due ore'], evidenzia: ['naviga'] },
  { layout: 'chiusura', titolo: 'Il porto si fida della macchina', testo: 'Se la lampada si ferma, la squadra ha due ore per riaccenderla.', evidenzia: ['macchina'] },
] });

/** Il soggetto (frazioni della foto) sta tutto nel taglio? Restituisce la parte visibile, 0–1. */
export const visibile = ([x, y, w, h], t) => (Math.max(0, Math.min(x + w, t.x + t.w) - Math.max(x, t.x)) * Math.max(0, Math.min(y + h, t.y + t.h) - Math.max(y, t.y))) / (w * h);

export async function provaVisiva(dir, { log = () => {} } = {}) {
  fs.rmSync(path.join(dir, 'jpg'), { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const foto = FOTO.map((f, i) => ({ url: `galleria:md5-${i}`, chiave: `md5-${String(i).repeat(32)}`, percorso: `${f.nome}.jpg`, titolo: `${f.nome}.jpg`, descrizione: '', fonte: GALLERIA, ...(f.scheda ? { scheda: schedaFoto({ tipo: 'immagine', w: f.w, h: f.h, ...f.scheda }) } : {}) }));
  const prendi = async (c) => { const f = FOTO.find((x) => `${x.nome}.jpg` === c.percorso); return `data:image/jpeg;base64,${(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}">${f.svg(f.w, f.h)}</svg>`)).jpeg({ quality: 88 }).toBuffer()).toString('base64')}`; };
  const s = DECK(), rapporto = [], niente = async () => [];
  await aggiungiImmagini(s, { galleria: { foto, storico: {}, oggi: '2026-01-02', prendi }, rapporto, log, cerca: niente, stock: niente, tmdb: null, scegli: async (v) => v.map(() => []), situazioni: async () => new Map(),
    valuta: async (l) => l.map(() => ({ ok: true, motivo: '', punteggio: { pertinenza: 9, riconoscibile: 9 } })) });
  const file = await renderizza(s, dir, { log });
  const pagine = s.slide.map((x, i) => {
    const f = FOTO.find((y) => `${y.nome}.jpg` === x.fotoFile), box = boxFoto(layoutNews(x), x.fotoLarga, x.fotoAlta);
    return { pagina: i + 1, layout: layoutNews(x), foto: x.immagine ? x.fotoFile : null, ...(x.immagine && f ? { soggetto: +visibile(f.soggetto, x.taglio).toFixed(2), scala: +(box.w / (x.taglio.w * f.w)).toFixed(2) } : {}) };
  });
  const L = 432, A = 540, G = 24;
  const celle = await Promise.all(file.map(async (f, i) => ({ input: await sharp(path.join(dir, f)).resize(L, A).toBuffer(), left: G + i * (L + G), top: G })));
  await sharp({ create: { width: G + file.length * (L + G), height: A + G * 2, channels: 3, background: '#3a3a40' } }).composite(celle).jpeg({ quality: 92 }).toFile(path.join(dir, 'foglio.jpg'));
  const qa = JSON.parse(fs.readFileSync(path.join(dir, 'qa.json'), 'utf8')), esito = { qa: qa.esito, pagine, controlli: qa.controlli };
  fs.writeFileSync(path.join(dir, 'prova.json'), JSON.stringify(esito, null, 2));
  return esito;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const r = await provaVisiva(process.argv[2] || 'work/prova-visiva', { log: (...a) => console.log(...a) });
  console.log(`qa: ${r.qa}`); console.table(r.pagine);
}
