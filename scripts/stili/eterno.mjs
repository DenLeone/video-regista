// 🎬 Regole editoriali di `eterno-v1` (31/12), accese dal blocco `editoriale` di style.json: gli altri stili non passano di qui.
// Ogni grafica è una prova o una battuta, poche, a schermo quanto serve per leggerle; la clip di un altro si ferma quando parla Denis;
// i sottotitoli solo sulle parole forti. Solo conti: disegna src/stili/ParametricReelComposition.tsx, coi posti di `metaScena` (stili/formato.ts).
import { metaScena } from '../../stili/formato.ts';

export const RUOLI = ['prova', 'battuta'];
const pulito = (t) => String(t ?? '').replace(/^\/\/\s*/, '').replace(/\s+/g, ' ').trim();
const conta = (t) => pulito(t).split(' ').filter(Boolean).length;
const giu = (x) => Math.round(x * 1000) / 1000;
/** Taglia a parola intera, mai a metà */
export function accorcia(t, max) { const s = pulito(t); if (s.length <= max) return s; const c = s.slice(0, max - 1); return `${c.slice(0, Math.max(c.lastIndexOf(' '), max / 2)).replace(/[\s,;:.]+$/, '')}…`; }

export const paroleScheda = (c) => conta(c.kicker) + conta(c.metric) + conta(c.title) + conta(c.body);
/** Secondi per leggere una scheda: 0,6 s a parola più 2 s per accorgersene. Una scheda grande mai sotto `grandeMin` (10–13 s, come nel montaggio di riferimento) */
export function secondiPerLeggere(c, G) {
  const t = 2 + 0.6 * paroleScheda(c);
  return giu(Math.min(G.secondiMax, Math.max(c.ruolo === 'battuta' ? G.battutaMin : c.grande ? G.grandeMin : G.secondiMin, t)));
}

/** Tutto quello che la regia vorrebbe a schermo, col suo ruolo. Senza ruolo scritto: un numero spiegato o una scheda con un testo è una prova, il resto è decorazione */
export function grafichePossibili(piano) {
  const out = [], metti = (x, c, seManca) => {
    const ruolo = x.ruolo === undefined ? seManca : x.ruolo;
    const at = Number(x.at); if (!Number.isFinite(at) || !(c.metric || c.title)) return;
    const s = { at, ruolo: RUOLI.includes(ruolo) ? ruolo : null, kicker: '', metric: '', title: '', body: '', ...c };
    out.push({ ...s, grande: paroleScheda(s) >= 12 });
  };
  for (const s of piano?.schede || []) {
    const sez = (s.sezioni || []).map((x) => [x.titolo, x.testo].map(pulito).filter(Boolean).join(': ')).join(' · '), testo = pulito(s.sintesi) || sez;
    metti(s, { title: accorcia(s.titolo, 90), body: accorcia(testo, 240) }, testo ? 'prova' : null);
  }
  for (const k of piano?.keywords || []) {
    if (k?.gancio) continue;
    const word = pulito(k.word), note = pulito(k.note), numero = /\d/.test(word);
    metti(k, numero && word.length <= 24 ? { kicker: accorcia(k.tag, 40), metric: word, title: accorcia(note, 90) } : { kicker: accorcia(k.tag, 40), title: accorcia(word, 90), body: accorcia(note, 240) }, numero && note ? 'prova' : null);
  }
  for (const s of piano?.schermate || []) if (!s?.gancio) metti(s, { metric: s.numero != null ? String(s.numero) : '', title: accorcia(s.titolo || s.testo, 90), body: s.titolo ? accorcia(s.testo, 240) : '' }, s.numero != null && (s.titolo || s.testo) ? 'prova' : null);
  for (const m of piano?.moduli || []) {
    if (m.tipo === 'callout') metti(m, { metric: pulito(m.valore), title: accorcia(m.etichetta, 90) }, m.etichetta ? 'prova' : null);
    else if (m.tipo === 'card-prodotto') metti(m, { metric: pulito(m.prezzo), title: accorcia(m.titolo, 90), body: accorcia(m.sottotitolo, 240) }, m.prezzo || m.sottotitolo ? 'prova' : null);
    else if (m.tipo === 'confronto') {
      const lato = (l) => `${pulito(l?.etichetta)}: ${(l?.voci || []).map((v) => pulito([v.testo, v.valore].filter((x) => x != null).join(' '))).join(', ')}`;
      metti(m, { title: accorcia(m.titolo || 'Confronto', 90), body: accorcia(`${lato(m.sinistra)} · ${lato(m.destra)}`, 240) }, 'prova');
    } // il capitolo separa e basta: decorazione
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * Le schede che restano: solo con un ruolo, al massimo `alMinuto`, una alla volta e mai sopra `occupati` (documenti, mappe, foto, clip di un altro).
 * Una scheda che non avrebbe il tempo per essere letta esce, non lampeggia. { cards, scartate: [{ at, motivo }] }, senza testi
 */
export function scegliSchede(possibili, G, { durationSec, inizio = 2.5, occupati = [] }) {
  const scartate = [], scelte = [], fuori = (c, motivo) => scartate.push({ at: giu(c.at), motivo });
  const tetto = Math.max(1, Math.round((G.alMinuto * durationSec) / 60)), fineVideo = durationSec - 1, ARIA = 0.5;
  // prima le prove, e tra le prove quella che dice di più
  const ordine = possibili.map((c, i) => ({ c, i })).sort((a, b) => (b.c.ruolo === 'prova') - (a.c.ruolo === 'prova') || paroleScheda(b.c) - paroleScheda(a.c) || a.i - b.i);
  for (const { c } of ordine) {
    if (!c.ruolo) { fuori(c, 'senza ruolo'); continue; }
    if (scelte.length >= tetto) { fuori(c, 'oltre il numero'); continue; }
    const serve = secondiPerLeggere(c, G), muri = [...occupati, ...scelte];
    let da = Math.max(c.at, inizio); // un secondo e mezzo di attesa al massimo: dopo, non è più la prova di quello che dice
    for (const m of [...muri].sort((a, b) => a.startSec - b.startSec)) if (da > m.startSec - ARIA && da < m.endSec + ARIA) da = m.endSec + ARIA;
    if (da > Math.max(c.at, inizio) + 1.5) { fuori(c, 'posto occupato'); continue; }
    const fine = Math.min(da + serve, fineVideo, ...muri.filter((m) => m.startSec > da).map((m) => m.startSec - ARIA));
    if (fine - da < serve * 0.85 || (c.grande && fine - da < G.grandeMin)) { fuori(c, 'poco tempo per leggerla'); continue; }
    const { at, ...resto } = c;
    scelte.push({ ...resto, startSec: giu(da), endSec: giu(fine) });
  }
  return { cards: scelte.sort((a, b) => a.startSec - b.startSec), scartate: scartate.sort((a, b) => a.at - b.at) };
}

/**
 * Reazione e blocco: quando Denis parla, la clip dell'altro resta ferma e muta sul fotogramma giusto (l'ultimo visto se è appena andata, se no quello
 * scelto dalla regia); quando parla l'altro la clip va e Denis si vede reagire. In tutti e due i casi lo schermo è diviso (`meta`).
 */
export function bloccaRiferimenti(clips) {
  let prima = null;
  return clips.map((c) => {
    const ins = c.inserto;
    if (!ins?.reazione || ins.tipo !== 'video') { prima = null; return c; }
    const inizio = ins.start || 0, parlaLui = Boolean(c.muto && ins.audio);
    if (parlaLui) { prima = { file: ins.file, fermo: Math.max(inizio, (ins.end ?? inizio + c.durSec) - 0.1) }; return { ...c, inserto: { ...ins, meta: true } }; }
    const start = giu(prima?.file === ins.file ? prima.fermo : inizio);
    prima = { file: ins.file, fermo: start };
    return { ...c, inserto: { ...ins, start, end: giu(start + c.durSec), fermo: true, audio: false, meta: true } };
  });
}

/** Quanto ingrandire una scheda nella metà sua: la più grande che ci sta, tra 1 e 1,5. `altezza(card, larghezza)` = altezzaCard dello stile */
export function postoGrande(card, formato, zona, altezza) {
  const s = metaScena(formato, zona).scena;
  for (let k = 1.5; k > 0.69; k -= 0.05) {
    const w = Math.floor(s.w / k), h = altezza(card, w) * k;
    if (h <= s.h) return { ...card, meta: true, scala: +k.toFixed(2), width: w, left: s.x, top: Math.round(s.y + (s.h - h) / 2) };
  }
  return null;
}

const norma = (t) => pulito(t).toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, '');
/** Le parole che restano come sottotitolo: solo quelle forti scelte dalla regia, dette da Denis e non già su una scheda; mai a schermo diviso */
export function paroleForti(words, keywords, E, { durationSec, inizio = 0, occupati = [] }) {
  if (E.sottotitoli === 'tutti') return words;
  if (E.sottotitoli === 'spenti') return [];
  const libera = (w) => w.startSec >= inizio && !occupati.some((o) => w.startSec < o.endSec && w.endSec > o.startSec);
  const tetto = Math.max(1, Math.round((E.enfasiAlMinuto * durationSec) / 60)), tenute = new Set();
  let n = 0;
  for (const k of keywords || []) {
    if (k?.gancio || n >= tetto) continue;
    const cerca = new Set(String(k.word || '').split(/\s+/).map(norma).filter(Boolean));
    const qui = words.filter((w) => w.startSec > k.at - 0.6 && w.startSec < k.at + (k.dur || 2) + 0.4 && cerca.has(norma(w.text)) && libera(w));
    if (qui.length && qui.length >= cerca.size / 2) { qui.slice(0, 5).forEach((w) => tenute.add(w)); n++; }
  }
  return words.filter((w) => tenute.has(w));
}

/** Per l'AI della regia: solo ruoli e quantità, i tempi li fa lo script */
export const PROMPT_ETERNO = (E) => `## GRAFICHE DI QUESTO STILE (vincono sulle altre regole di grafica)
Camera ferma, stacchi netti, poche grafiche. Ogni elemento di \`keywords\` e \`schede\` (gancio escluso) porta \`"ruolo"\`:
- \`"prova"\`: fa vedere che quello che dice Denis è vero (un prezzo, una misura, una frase di un documento). Un numero porta sempre \`"note"\` che dice cos'è;
- \`"battuta"\`: la scritta è la battuta o la punchline, al massimo una o due nel video.
Se non è né l'una né l'altra non scriverla. Al massimo ${E.grafiche.alMinuto} al minuto: lo script scarta il resto e decide quanto restano a schermo (fino a ${E.grafiche.secondiMax} s, si devono leggere con calma).
Quando Denis spiega dati, regole o condizioni usa una scheda grande: \`"schede": [{"frase":"F012","titolo":"…","sintesi":"una o due frasi, 12–30 parole, solo cose dette","ruolo":"prova"}]\`.
Niente \`moduli\`, niente zoom, niente icone. I sottotitoli non ci sono: compaiono solo le parole di \`keywords\` dette davvero, quindi sceglile tra le sue parole più forti.
Se c'è la clip di un altro, mettila come \`inserto\` anche sulle frasi in cui Denis la commenta: lì resta ferma sul fotogramma di \`inserto_da\`; scegli il fotogramma di cui parla.`;
