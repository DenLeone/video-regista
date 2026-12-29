// 🥊 Sfida dei ganci (29/12, tasto nel bot, «Sfida ganci: sì» nel brief): lo stesso video con tre aperture. Si monta una volta sola.
//   A = il video di sempre, col gancio della regia
//   B = si apre con un'altra frase forte detta più avanti, sul viso
//   C = si apre con una terza frase, coperta da immagini veloci del girato
// B e C mettono 1,2–5 s in testa e poi parte lo stesso identico video senza il titolo del gancio di A: quello che cambia è solo l'apertura, e la
// frase torna al suo posto più avanti (il video mantiene quello che promette). Si rendono solo le due teste e i primi secondi del corpo senza
// titolo (uguali per B e C); il resto è il video già fatto. Diverso da «3 ganci» (ganci-matrice.mjs), dove la voce è la stessa in tutte.
import { paroleVietate } from '../editoriale/tema.ts';
import { RIMANDO } from './regia.mjs';

export const DURATA = { min: 1.2, max: 5 };
export const DOPO = 6;               // la frase deve stare almeno qui: prima si sentirebbe due volte di fila
const TITOLO = { parole: 6, lettere: 34, fino: 3.5 }; // Style Guide: scritta gancio 2–3,5 s
const RESPIRO = { prima: 0.08, dopo: 0.14 };
const IMMAGINE = { min: 0.7, quante: 4 };

export const vuoleSfida = (brief = '') => /\bsfida\s+(?:dei\s+)?ganci\s*:\s*s[iì](?![\p{L}])/iu.test(brief);

export const PROMPT_SFIDA = `## SFIDA DEI GANCI
Denis prova tre aperture dello stesso video. La prima è il tuo gancio di sempre. Scrivi in cima alla regia anche \`"sfida_ganci"\`: 3 aperture alternative, dalla più forte, ognuna presa da una frase che TIENI nella sequenza più avanti (dopo i primi 6 secondi, mai l'ultima frase):
\`"sfida_ganci": [{ "detto": "<da 4 a 14 parole di fila, copiate ESATTE dalla trascrizione, una frase intera che si capisce da sola>", "titolo": "<al massimo 6 parole>", "oro": "<una parola del titolo>" }]\`
- Tre idee diverse tra loro e dal gancio principale: per esempio un numero, un difetto, una sorpresa, un verdetto.
- «detto» non deve rimandare a qualcosa detto prima («questo», «quindi», «però»).
- Il titolo promette solo quello che il video dice e mostra. Le cifre del titolo devono essere dette nel video.`;

const nudo = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const cifre = (s) => String(s || '').match(/\d+(?:[.,]\d+)*/g) || [];
const q = (x) => +Number(x).toFixed(3);
const fine = (p) => p.at + p.dur;
const chiude = (p) => /[.!?…]["»”]?$/.test(p.w);

/** Le clip sulla linea del tempo: [{ i, da, a }] */
const linea = (clips) => { let t = 0; return clips.map((c, i) => { const da = t; t += c.end - c.start; return { i, da, a: t }; }); };

/** Dove è detta la frase nel montato, allargata fino a un punto o a una pausa vera: così il taglio non mozza una parola. */
export function trovaDetto(parole, detto) {
  const cerca = String(detto || '').split(/\s+/).map(nudo).filter(Boolean), w = parole.map((p) => nudo(p.w));
  if (cerca.length < 3) return null;
  const k = w.findIndex((_, i) => cerca.every((x, j) => w[i + j] === x));
  if (k < 0) return null;
  const pausa = (i) => i <= 0 || i >= parole.length || chiude(parole[i - 1]) || parole[i].at - fine(parole[i - 1]) >= 0.25; // tra i-1 e i
  let a = k, b = k + cerca.length;
  while (!pausa(a)) a--;
  while (!pausa(b)) b++;
  return { a, b };
}

/**
 * Le aperture B e C dal piano: { aperture: [{ lettera, tipo, da, a, titolo, oro, immagini }], avvisi } (avvisi senza testi: il log è pubblico).
 * Una proposta che non regge si salta e si passa alla dopo; `immagini` sono gli indici delle clip di B-roll da far scorrere sotto la voce.
 */
export function scegliAperture(piano, regia) {
  const parole = piano.parole || [], righe = linea(piano.clips || []), totale = righe.at(-1)?.a || 0;
  const dette = new Set(cifre(parole.map((p) => p.w).join(' ')));
  let ultima = parole.length - 1; // dove comincia l'ultima frase
  while (ultima > 0 && !chiude(parole[ultima - 1])) ultima--;
  const buone = [], avvisi = [], scarta = (n, perche) => avvisi.push(`proposta ${n} scartata: ${perche}`);
  (Array.isArray(regia?.sfida_ganci) ? regia.sfida_ganci : []).forEach((x, n) => {
    n++;
    const titolo = String(x?.titolo || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim(), voci = titolo.split(' ');
    const t = trovaDetto(parole, x?.detto);
    if (!t) return scarta(n, 'la frase non è nel montato');
    const p0 = parole[t.a], p1 = parole[t.b - 1];
    const da = q(Math.max(p0.at - RESPIRO.prima, t.a ? fine(parole[t.a - 1]) : 0, 0));
    const a = q(Math.min(fine(p1) + RESPIRO.dopo, parole[t.b]?.at ?? totale, totale));
    if (a - da < DURATA.min || a - da > DURATA.max) return scarta(n, `dura ${(a - da).toFixed(1)} s`);
    if (da < DOPO) return scarta(n, 'è già all\'inizio del video');
    if (t.b > ultima) return scarta(n, 'è la chiusura');
    if (RIMANDO.test(p0.w)) return scarta(n, 'rimanda a qualcosa detto prima');
    if (!titolo || voci.length > TITOLO.parole || titolo.length > TITOLO.lettere) return scarta(n, 'titolo mancante o troppo lungo');
    if (cifre(titolo).some((c) => !dette.has(c))) return scarta(n, 'il titolo ha una cifra che il video non dice');
    if (paroleVietate(titolo).length) return scarta(n, 'parola vietata nel titolo');
    if (buone.some((b) => da < b.a && a > b.da)) return scarta(n, 'stessa frase di un\'altra');
    const oro = voci.find((v) => nudo(v) && nudo(v) === nudo(x.oro)) || voci.find((v) => /\d/.test(v)) || voci.at(-1);
    buone.push({ da, a, titolo, oro });
  });
  const aperture = buone.slice(0, 2).map((b, i) => ({ lettera: 'BC'[i], tipo: 'frase', immagini: [], ...b }));
  // la C cambia anche quello che si vede: B-roll diversi, lunghi abbastanza, uno dopo l'altro
  const c = aperture[1];
  if (c) {
    const visti = new Set(), dur = c.a - c.da;
    const broll = righe.filter(({ i, da, a }) => { const k = piano.clips[i]; if (!k.broll || k.stock || a - da < IMMAGINE.min || visti.has(k.file)) return false; visti.add(k.file); return true; });
    for (let n = Math.min(IMMAGINE.quante, broll.length, Math.floor(dur / IMMAGINE.min)); n >= 1; n--) {
      const scelti = broll.filter(({ da, a }) => a - da >= dur / n - 0.001).slice(0, n);
      if (scelti.length === n) { c.immagini = scelti.map((x) => x.i); c.tipo = 'immagini'; break; }
    }
  }
  if (aperture.length < 2) avvisi.push(`solo ${aperture.length} aperture in più invece di 2`);
  return { aperture, avvisi };
}

/** Le clip che servono a rendere teste e inizio del corpo: chi riunisce i pezzi taglia solo queste. */
export function clipDellaSfida(piano, aperture, inizio = 4.5) {
  const out = new Set(aperture.flatMap((a) => a.immagini));
  for (const { i, da, a } of linea(piano.clips)) if (da < inizio || aperture.some((x) => da < x.a && a > x.da)) out.add(i);
  return out;
}

/** Perché con questi props la sfida non si può fare, o '' */
export const nonSiPuo = (props) => (props.gerarchia || props.tahrima || props.lockups?.length || !props.hook ? 'questo stile disegna l\'apertura in un altro modo' : '');

/** I props della testa: solo la frase scelta, col suo titolo; la voce è quella della frase anche sotto le immagini. */
export function propsTesta(props, ap) {
  const fps = props.fps || 30, frame = Math.round((ap.a - ap.da) * fps), durationSec = q(frame / fps), clips = [];
  const pezzo = (c, da, a, fromSec) => ({ ...c, start: q(c.start + da - c.fromSec), end: q(c.start + a - c.fromSec), fromSec: q(fromSec), durSec: q(a - da), jl: null, inserto: null, audio: c.audio ? { ...c.audio, start: q(c.audio.start + da - c.fromSec) } : null });
  for (const c of props.clips) {
    const da = Math.max(c.fromSec, ap.da), a = Math.min(c.fromSec + c.durSec, ap.da + durationSec);
    if (a - da > 0.5 / fps) clips.push(pezzo(c, da, a, da - ap.da));
  }
  let viste = clips;
  const immagini = ap.immagini.map((i) => props.clips.find((c) => c.index === i)).filter(Boolean);
  if (immagini.length) {
    // tagli ai fotogrammi interi; ogni immagine porta il suo tratto di voce (le clip di voce restano, ma senza immagine sopra non si vedono)
    const bordi = [...Array(immagini.length + 1).keys()].map((n) => Math.round((frame * n) / immagini.length) / fps);
    viste = [...clips, ...immagini.map((c, n) => ({ ...c, start: q(c.start), end: q(c.start + bordi[n + 1] - bordi[n]), fromSec: q(bordi[n]), durSec: q(bordi[n + 1] - bordi[n]), muto: true, jl: null, inserto: null }))];
  }
  const words = props.words.filter((w) => w.startSec >= ap.da - 0.02 && w.startSec < ap.a).map((w) => ({ ...w, startSec: q(Math.max(0, w.startSec - ap.da)), endSec: q(Math.min(durationSec, w.endSec - ap.da)) }));
  const { prove, inserti, ...resto } = props;
  return { ...resto, durationSec, clips: viste, words, cards: [], moduli: [], punchIns: [], musica: null, hook: { text: ap.titolo, accentWords: [ap.oro], startSec: 0, endSec: Math.min(durationSec, TITOLO.fino) } };
}

/** Il corpo senza il titolo del gancio, e quanti fotogrammi servono: da lì in poi è identico al video principale. */
export const propsCorpo = (props) => ({ props: { ...props, hook: { ...props.hook, startSec: 1e5, endSec: 1e5 } }, frame: Math.ceil(props.hook.endSec * (props.fps || 30) - 1e-6) });

/** ffmpeg: testa + inizio del corpo senza titolo + il video principale dal fotogramma `frame`. Il principale è quello prima della musica. */
export function argomentiSfida({ testa, frameTesta, corpo, frame, principale, out, fps = 30, bitrate = '40M' }) {
  const v = (n, da, a) => `[${n}:v]trim=start_frame=${da}${a ? `:end_frame=${a}` : ''},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[v${n}]`;
  const s = (n, da, a, coda = '') => `[${n}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=start=${(da / fps).toFixed(6)}${a ? `:end=${(a / fps).toFixed(6)}` : ''},asetpts=PTS-STARTPTS${coda}[a${n}]`;
  const sfuma = `,afade=t=out:st=${Math.max(0, frameTesta / fps - 0.03).toFixed(3)}:d=0.03`; // niente «clic» tra le due frasi
  return ['-y', '-v', 'error', '-i', testa, '-i', corpo, '-i', principale, '-filter_complex',
    [v(0, 0, frameTesta), v(1, 0, frame), v(2, frame), s(0, 0, frameTesta, sfuma), s(1, 0, frame), s(2, frame), '[v0][a0][v1][a1][v2][a2]concat=n=3:v=1:a=1[v][a]'].join(';'),
    '-map', '[v]', '-map', '[a]', '-r', String(fps), '-c:v', 'libx264', '-preset', 'fast', '-b:v', bitrate, '-maxrate', bitrate, '-bufsize', bitrate,
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', out];
}

/** La musica con la testa davanti: stessa curva, spostata, e il parlato comincia dalla testa. */
export const musicaSpostata = (m, d) => m && { ...m, parlato: m.parlato?.length ? [[0, q(d - 0.05)], ...m.parlato.map(([a, b]) => [q(a + d), q(b + d)])] : m.parlato };
/** La traccia dei suoni delle grafiche, con `d` secondi di silenzio davanti. */
export const argomentiSuoni = (sfx, d, out) => ['-y', '-v', 'error', '-i', sfx, '-af', `adelay=${Math.round(d * 1000)}:all=1`, out];
