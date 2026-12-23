// 🎞 Libreria B-roll di Denis su Drive (12/12): Assets/Sfondi e B-roll/{9-16,16-9}/<prefisso>_<nome>.mp4
// Funzioni pure (niente Drive, niente ffmpeg): scegliere cosa mostrare all'AI, ruotare, orientare. Le usa regista.mjs.
//   9-16/  → solo per i video 9:16
//   16-9/  → per 16:9, 4:3 e 9:16 (nel 9:16 si ritaglia al centro, come il repertorio orizzontale)
//   fuori da queste due cartelle (Video B-roll, Foto stock…) → come prima: solo nel 9:16
// Prefissi del nome: hook_ (apertura), stacco_ (cambio scena), tech_ (dato tecnico), shop_ (solo video Shop).
// Rotazione: _stock-usati.json in 00 · Preparazione, { "<percorso>": { n, ultimo } }; si aggiorna una volta a montaggio finito.

import { rigaCatalogo } from './catalogo-broll.mjs';

export const PREFISSI = ['hook', 'stacco', 'tech', 'shop'];
export const REGISTRO_STOCK = `${process.env.DIR_PREPARAZIONE || '00 · Preparazione'}/_stock-usati.json`;

const sotto = (p) => String(p || '').replace(/\\/g, '/').split('/')[0];
export const cartellaFormato = (p) => (sotto(p) === '9-16' ? '9:16' : sotto(p) === '16-9' ? '16:9' : null);
export const prefissoDi = (p) => {
  const m = /^(hook|stacco|tech|shop)_/i.exec(String(p || '').replace(/\\/g, '/').split('/').pop());
  return m ? m[1].toLowerCase() : 'altri';
};

// quali file può usare un video di questo formato ('9:16' | '16:9' | '4:3')
export function perFormato(percorsi, formato) {
  const orizz = formato === '16:9' || formato === '4:3';
  return percorsi.filter((p) => { const c = cartellaFormato(p); return orizz ? c === '16:9' : true; });
}

// hash stabile 0..1 per spareggiare i file con lo stesso uso (stesso video = stesso ordine, video diversi = ordine diverso)
const caso = (testo) => { let h = 2166136261; for (const ch of String(testo)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h >>> 0) % 100000) / 100000; };

// i meno usati prima; a parità il più vecchio; a parità ancora un ordine che cambia col seme (la cartella del video)
export function ordinaPerUso(percorsi, registro = {}, seme = '') {
  const u = (p) => registro[p] || { n: 0, ultimo: '' };
  return [...percorsi].sort((a, b) => u(a).n - u(b).n || String(u(a).ultimo).localeCompare(String(u(b).ultimo)) || caso(seme + a) - caso(seme + b) || a.localeCompare(b));
}

// all'AI: al massimo `perGruppo` nomi per prefisso e `totale` in tutto, già ruotati; shop_ solo se `conShop`
export function sceltaPerAI(percorsi, registro, { formato = '9:16', seme = '', conShop = false, perGruppo = 8, totale = 30 } = {}) {
  const ordinati = ordinaPerUso(perFormato(percorsi, formato), registro, seme)
    .filter((p) => /\.(mp4|mov|m4v|webm)$/i.test(p) || !cartellaFormato(p)); // nelle due cartelle nuove solo video
  const gruppi = {};
  for (const p of ordinati) {
    const g = prefissoDi(p);
    if (g === 'shop' && !conShop) continue;
    (gruppi[g] ||= []).push(p);
  }
  const out = {};
  let n = 0;
  for (const g of [...PREFISSI, 'altri']) for (const p of (gruppi[g] || []).slice(0, perGruppo)) { if (n >= totale) break; (out[g] ||= []).push(p); n++; }
  return out;
}

const nomeSenzaEstensione = (p) => String(p).replace(/\\/g, '/').split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, '');
// sezione del prompt di regia (per ogni motore): non ripete gli stili su misura, che hanno la loro
// 23/12: col catalogo (scripts/catalogo-broll.mjs) ogni nome ha accanto cosa si vede: l'AI sceglie dal contenuto, non dal nome del file
export function promptLibreria(scelta, { conShop = false, catalogo = null, registro = {}, verticale = true } = {}) {
  const tutti = Object.values(scelta).flat();
  if (!tutti.length) return '';
  if (tutti.some((p) => catalogo?.[p]?.mostra)) {
    const righe = tutti.map((p) => rigaCatalogo(p, catalogo[p], { usi: registro[p]?.n || 0, verticale })).filter(Boolean);
    return ['## B-roll della libreria di Denis',
      'Sono clip sue, si SOMMANO alle riprese della cartella. Su un elemento con `frase` puoi mettere `"stock": "<nome esatto>"` al posto di `camera`/`broll`: lo script mostra quella clip a tutto schermo, muta, sotto la voce. Accanto al nome c\'è COSA SI VEDE davvero nella clip: scegline una SOLO se mostra la cosa concreta che Denis nomina in quella frase (oggetto, luogo, gesto), e scrivi sull\'elemento `"stock_perche": "<la cosa detta che si vede>"`. Se nessuna la mostra, niente `stock`: mai riempitivi. `hook_…` solo nei primi secondi, `stacco_…` anche per un cambio di argomento netto. A parità preferisci quelle mai usate; la stessa clip una volta sola (o su due elementi di fila).',
      ...righe].join('\n');
  }
  const e = (g, testo) => (scelta[g]?.length ? [`- \`${g}_…\`: ${testo} Nomi: ${scelta[g].map(nomeSenzaEstensione).join(', ')}.`] : []);
  return ['## B-roll della libreria di Denis',
    'Sono clip sue (girate o scelte da lui), si SOMMANO alle riprese della cartella. Su un elemento con `frase` puoi mettere `"stock": "<nome esatto>"` al posto di `camera`/`broll`: lo script mostra quella clip a tutto schermo, muta, mentre Denis parla. Solo se illustra davvero quello che dice (niente riempitivi); mai due di fila; al massimo uno ogni 10–15 s; se il nome non c\'è nella lista, non usarlo. Sono già in ordine di rotazione: a parità di scelta prendi i primi.',
    ...e('hook', 'per l\'aggancio (primi 2,5 s), se mostra la promessa.'),
    ...e('stacco', 'per cambiare scena tra due frasi, o per tenere il ritmo.'),
    ...e('tech', 'quando Denis dice un dato tecnico o una funzione.'),
    ...(conShop ? e('shop', 'solo per video dello Shop.') : []),
    ...(scelta.altri?.length ? [`- Altri (senza prefisso): ${scelta.altri.map(nomeSenzaEstensione).join(', ')}.`] : []),
  ].join('\n');
}

// una clip della libreria nel formato del video: come va montata. null = non si usa.
//   9:16: l'orizzontale si ritaglia al centro (ritaglia916) e diventa verticale
//   16:9 / 4:3: solo orizzontali, a schermo pieno (il render fa «cover» centrato); un verticale in 16-9/ è un file messo male
export function orientaStock(formato, w, h) {
  const orizz = formato === '16:9' || formato === '4:3';
  if (!w || !h) return null;
  if (!orizz) return { orient: 'v', ritaglia916: w > h };
  return w > h ? { orient: 'h', ritaglia916: false } : null;
}

// dopo un montaggio vero: +1 per ogni file della libreria finito nel video
export function aggiornaUso(registro, usati, oggi) {
  const nuovo = { ...registro };
  for (const p of new Set(usati)) nuovo[p] = { n: (nuovo[p]?.n || 0) + 1, ultimo: oggi };
  return nuovo;
}
