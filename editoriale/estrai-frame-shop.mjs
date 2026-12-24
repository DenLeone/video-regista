// 🛍 Editoriale Shop (8/12): i fotogrammi del girato di Denis per le slide.
// 1. elenca i .mp4/.mov della cartella Drive (link di Denis, anche B-roll/) e scarica tutto il B-roll (entro un limite
//    di peso), poi il parlato (il video più pesante fuori da B-roll/); mai i montaggi «FINALE»
// 2. ogni clip è parlato o B-roll (tipoClip: cartella, durata, quanta voce c'è)
// 3. ffmpeg: un fotogramma al secondo, HDR → SDR come il Regista (mai altre correzioni di colore)
// 4. scarta neri, transizioni e mossi/sfocati (varianza del Laplaciano, prima di Gemini: tieniFrame è una regola pura)
// 5. Gemini Vision: via ogni fotogramma con sottotitoli, scritte o grafiche; copertina solo dal parlato (Denis col
//    prodotto in mano, in una pausa), dettagli dal B-roll (prodotto riconoscibile almeno al 60%, a fuoco, senza riflessi)
// Senza cartella, senza video o senza fotogrammi puliti: la foto del prodotto dalle schermate (fotoShop in shop.mjs).
// Nei log solo numeri (repo pubblico): mai nomi di file.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { perFiltro } from '../scripts/colore.mjs';

export const PASSO_S = 1;
export const CANDIDATI_COPERTINA = 8;
export const DETTAGLI = 6;
export const DETTAGLI_BIS = 8; // dal secondo lotto
export const SECONDO_LOTTO = 54;
// in byte: una clip di B-roll, tutto il B-roll, tutto il giro (un video alla volta sul disco: il limite è il tempo, 30 minuti). altri = video oltre a B-roll e parlato
export const LIMITI_VIDEO = { clip: 3e9, broll: 8e9, byte: 12e9, altri: 2, frameVideo: 90, candidati: 48 };
// nitidezza: varianza del Laplaciano su grigio 320×320 (prova 8/12 su testsrc2 1080p: nitido 329, boxblur=2 173,
// boxblur=4 72, boxblur=6 31). Minimo assoluto basso; conta soprattutto il confronto con la mediana dello stesso video
export const SOGLIE = { nero: 22, nitidezza: 20, relativa: 0.45, scena: 0.45 };
export const LATO_GRIGIO = 320;
// parlato: almeno 20 s e voce per almeno il 40% del tempo; B-roll: cartella B-roll/, sotto i 15 s, muto o poca voce
export const CLIP = { parlatoS: 20, brollS: 15, voce: 0.4 };
const REMOTE = () => process.env.RCLONE_REMOTE || 'gdrive';
const VIDEO = /\.(mp4|mov)$/i;
const run = (cmd, args) => String(execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));

// ID della cartella da un link di Drive (…/folders/<id>, ?id=<id>) o l'ID nudo; '' se non si capisce
export function idCartella(link) {
  const t = String(link || '').trim();
  const m = /\/folders\/([\w-]{10,})/.exec(t) || /[?&]id=([\w-]{10,})/.exec(t);
  if (m) return m[1];
  return /^[\w-]{20,}$/.test(t) ? t : '';
}

const inBroll = (v) => /(^|\/)b-?roll\//i.test(v.Path || v.Name);

// un montaggio già finito ha scritte, tagli e musica: mai una fonte di foto («… - FINALE.mp4», «finale-v2.mp4»)
const FINALE = /(^|[^\p{L}])finale(?![\p{L}])/iu;
const GB = (n) => `${(n / 1e9).toFixed(1).replace('.', ',')} GB`;

// quali video scaricare: prima TUTTO il B-roll (dal più leggero, entro il peso per clip e in totale), poi il parlato più pesante che ci sta
// (serve alla copertina), poi gli altri dal più leggero. `saltati` = B-roll lasciato fuori per peso; `finali` = montaggi esclusi
export function videoDaScaricare(voci, lim = LIMITI_VIDEO) {
  const video = voci.filter((v) => !v.IsDir && VIDEO.test(v.Name) && v.Size > 0).sort((a, b) => a.Size - b.Size);
  const ok = video.filter((v) => !FINALE.test(v.Path || v.Name));
  const scelti = [], saltati = [];
  let tot = 0;
  const prendi = (v) => { scelti.push(v); tot += v.Size; };
  for (const v of ok.filter(inBroll)) {
    if (v.Size > lim.clip || tot + v.Size > lim.broll) saltati.push(v); else prendi(v);
  }
  const altri = ok.filter((v) => !inBroll(v));
  const parlato = altri.filter((v) => tot + v.Size <= lim.byte).pop();
  if (parlato) prendi(parlato);
  for (const v of altri.filter((x) => x !== parlato).slice(0, lim.altri)) if (tot + v.Size <= lim.byte) prendi(v);
  return { scelti, saltati, finali: video.length - ok.length };
}

// l'uscita di `metadata=print` di ffmpeg → [{ n, valori: { chiave: numero } }] in ordine di fotogramma
export function leggiMetadati(testo) {
  const out = [];
  for (const riga of String(testo || '').split('\n')) {
    if (/^frame:\d+/.test(riga)) out.push({ n: Number(/^frame:(\d+)/.exec(riga)[1]), valori: {} });
    else if (out.length) {
      const m = /^lavfi\.([\w.]+)=(-?[\d.]+)/.exec(riga.trim());
      if (m) out[out.length - 1].valori[m[1]] = Number(m[2]);
    }
  }
  return out;
}

// parlato o B-roll (pura): percorso su Drive, durata in s, voce = quota del tempo non silenzioso (0–1, null = senza audio)
export function tipoClip({ percorso = '', durata = 0, voce = null } = {}) {
  if (inBroll({ Path: percorso })) return 'broll';
  if (voce === null || durata < CLIP.brollS) return 'broll';
  return durata >= CLIP.parlatoS && voce >= CLIP.voce ? 'parlato' : 'broll';
}

// quota di voce dall'uscita di silencedetect (ametadata print o stderr): 1 − silenzio/durata; null se il video non ha audio
export function quotaVoce(testo, durata) {
  const t = String(testo || '');
  if (!(durata > 0) || /does not contain any stream|matches no streams/i.test(t)) return null;
  const silenzio = [...t.matchAll(/silence_duration[:=]\s*([\d.]+)/g)].reduce((a, m) => a + Number(m[1]), 0);
  const aperto = /silence_start[:=]\s*([\d.]+)(?![\s\S]*silence_end)/.exec(t); // silenzio fino alla fine
  const tot = silenzio + (aperto ? Math.max(0, durata - Number(aperto[1])) : 0);
  return Math.max(0, Math.min(1, 1 - tot / durata));
}

// varianza del Laplaciano (4 vicini) di un'immagine grigia w×h: alta = bordi netti, bassa = mosso o sfocato (pura)
export function varianzaLaplaciano(px, w, h) {
  let s = 0, q = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = px[i - 1] + px[i + 1] + px[i - w] + px[i + w] - 4 * px[i];
      s += v; q += v * v; n++;
    }
  }
  return n ? q / n - (s / n) ** 2 : 0;
}

// tieni o scarta un fotogramma (pura): luma = luminosità media 0–255, nitidezza = varianza del Laplaciano,
// scena/scenaDopo = quanto cambia rispetto al fotogramma prima e a quello dopo (0–1). Una transizione (dissolvenza,
// colpo di frusta, flash) è diversa sia da chi viene prima sia da chi viene dopo; un taglio netto no.
export function tieniFrame({ luma, nitidezza, scena = 0, scenaDopo = 0 }, s = SOGLIE) {
  if (!(luma >= s.nero)) return 'nero';
  if (!(nitidezza >= s.nitidezza)) return 'sfocato';
  if (scena > s.scena && scenaDopo > s.scena) return 'transizione';
  return '';
}

// unisce luma e scena (ffmpeg) con la nitidezza (varianza del Laplaciano per fotogramma) e applica tieniFrame;
// la nitidezza minima sale a una quota della mediana del video: un fotogramma molto più morbido degli altri è mosso
export function valutaFrame(prima, nitidezze) {
  const nit = nitidezze.filter(Number.isFinite).sort((a, b) => a - b);
  const mediana = nit.length ? nit[Math.floor(nit.length / 2)] : 0;
  const s = { ...SOGLIE, nitidezza: Math.max(SOGLIE.nitidezza, SOGLIE.relativa * mediana) };
  return prima.map((f, i) => {
    const st = { luma: f.valori['signalstats.YAVG'], nitidezza: nitidezze[i],
      scena: i ? (f.valori.scene_score ?? 0) : 0, scenaDopo: prima[i + 1]?.valori.scene_score ?? 0 };
    return { i, ...st, scarto: tieniFrame(st, s) };
  });
}

// al massimo `max` elementi presi a distanza regolare (per Vision: richiesta sotto i 20 MB)
export function sparsi(lista, max) {
  if (lista.length <= max) return lista;
  return Array.from({ length: max }, (_, k) => lista[Math.floor((k * lista.length) / max)]);
}

// come `sparsi`, ma ogni clip ha la sua parte: una ripresa di 3 secondi non sparisce dietro una di un minuto
export function sparsiPerClip(lista, max) {
  const clip = [...Map.groupBy(lista, (f) => f.clip).values()].sort((a, b) => a.length - b.length);
  const out = [];
  clip.forEach((c, k) => out.push(...sparsi(c, Math.floor((max - out.length) / (clip.length - k)))));
  return lista.filter((f) => out.includes(f));
}

/**
 * Il secondo lotto: al massimo `max` fotogrammi mai visti, i più lontani nel tempo da quelli già visti (e fra loro), una parte per ogni clip.
 * Nessun caso: la stessa cartella dà sempre lo stesso lotto.
 */
export function lontani(lista, visti, max) {
  const clip = [...Map.groupBy(lista, (f) => f.clip).values()].sort((a, b) => a.length - b.length), presi = new Set();
  clip.forEach((c, k) => {
    const fermi = c.flatMap((f, i) => (visti.has(f.file) ? [i] : [])), quota = Math.floor((max - presi.size) / (clip.length - k));
    for (let n = 0; n < quota; n++) {
      let meglio = -1, dist = 0;
      c.forEach((f, i) => { const d = fermi.length ? Math.min(...fermi.map((x) => Math.abs(x - i))) : c.length - Math.abs(i - (c.length - 1) / 2); if (d > dist) { dist = d; meglio = i; } });
      if (meglio < 0) break;
      fermi.push(meglio); presi.add(c[meglio].file);
    }
  });
  return lista.filter((f) => presi.has(f.file));
}

// il piccolo (512 px) accanto al grande: quello che va a Gemini
export const piccolo = (f) => f.replace(/\.jpg$/, '_p.jpg');

// la nitidezza di ogni fotogramma da un file grigio grezzo (LATO_GRIGIO², uno dopo l'altro)
export function nitidezzeGrezze(buf, lato = LATO_GRIGIO) {
  const passo = lato * lato, out = [];
  for (let o = 0; o + passo <= buf.length; o += passo) out.push(varianzaLaplaciano(buf.subarray(o, o + passo), lato, lato));
  return out;
}

// estrae i fotogrammi di un video in dir/<tag>_NNNN.jpg (lato corto 1080, per le slide) e dir/<tag>_NNNN_p.jpg
// (512 px, per Gemini), li valuta e restituisce i grandi da tenere
export function estraiFrame(file, dir, tag, { exec = run, filtroColore = null } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const tec = filtroColore ? filtroColore(file) : 'format=yuv420p';
  const schema = path.join(dir, `${tag}_%04d.jpg`);
  exec('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `${tec},fps=1/${PASSO_S},scale='if(gt(iw,ih),-2,1080)':'if(gt(iw,ih),1080,-2)'`,
    '-frames:v', String(LIMITI_VIDEO.frameVideo), '-q:v', '3', schema]);
  exec('ffmpeg', ['-v', 'error', '-y', '-i', schema, '-vf', 'scale=512:-2', '-q:v', '5', path.join(dir, `${tag}_%04d_p.jpg`)]);
  const fA = path.join(dir, `${tag}_a.txt`), fG = path.join(dir, `${tag}_g.raw`);
  // luma e cambio scena sui piccoli; nitidezza sui grandi (q3: i blocchi del JPEG piccolo falsano il Laplaciano)
  exec('ffmpeg', ['-v', 'error', '-y', '-i', path.join(dir, `${tag}_%04d_p.jpg`), '-vf',
    `select='gte(scene,0)',signalstats,metadata=print:file='${perFiltro(fA)}'`, '-f', 'null', '-']);
  exec('ffmpeg', ['-v', 'error', '-y', '-i', schema, '-vf', `scale=${LATO_GRIGIO}:${LATO_GRIGIO},format=gray`, '-f', 'rawvideo', fG]);
  const prima = leggiMetadati(fs.existsSync(fA) ? fs.readFileSync(fA, 'utf8') : '');
  const voti = valutaFrame(prima, fs.existsSync(fG) ? nitidezzeGrezze(fs.readFileSync(fG)) : []);
  fs.rmSync(fG, { force: true });
  const grande = (i) => path.join(dir, `${tag}_${String(i + 1).padStart(4, '0')}.jpg`);
  return { tenuti: voti.filter((v) => !v.scarto).map((v) => grande(v.i)).filter((f) => fs.existsSync(f)), motivi: voti.filter((v) => v.scarto).reduce((m, v) => ({ ...m, [v.scarto]: (m[v.scarto] || 0) + 1 }), {}) };
}

export const PROMPT_FRAME = (tipi) => {
  const elenco = (t) => tipi.map((x, k) => (x === t ? k : -1)).filter((k) => k >= 0).join(', ') || 'nessuno';
  return `Sei il photo editor di itsblackden. Ti mando ${tipi.length} fotogrammi (numerati da 0 nell'ordine) del girato di un video su un prodotto.
Dal parlato (Denis parla in camera): ${elenco('parlato')}. Dal B-roll (riprese del prodotto): ${elenco('broll')}.
REGOLA ASSOLUTA: scarta ogni fotogramma con sottotitoli, scritte sovrapposte, didascalie, loghi o grafiche di CapCut/TikTok (anche piccoli, anche in un angolo). Mettili tutti in "con_testo" e non sceglierli mai.
Scegli:
- "frame_copertina": da 6 a 8 fotogrammi candidati, dal migliore al peggiore, di momenti diversi (mai due quasi uguali). Meno di 6 solo se gli altri non rispettano le regole; [] se nessuno va bene.
  IL TAGLIO: la copertina mostra una finestra larga 1080 e alta 920 pixel, e la parte alta (fino a y 340) è coperta dall'intestazione. Volto e prodotto devono stare INTERI fra y 340 e y 920, cioè in una fascia di 1080×580.
  In un fotogramma VERTICALE (1080×1920) quella fascia è larga quanto il fotogramma e alta solo il 30% della sua altezza: volto e prodotto vicini, piccoli, e almeno il 18% di spazio sopra la fronte. In uno ORIZZONTALE (1920×1080) la fascia è larga il 66% e va dal 37% dell'altezza fino al fondo: la fronte sotto quella linea.
  Mai primi piani stretti, mai la testa in cima al fotogramma, mai un prodotto più grande della fascia.
  ORDINE DI PREFERENZA: 1) volto e prodotto insieme, interi, il prodotto non copre il volto, bocca chiusa o quasi; 2) prodotto in mano o in uso SENZA volto; 3) solo volto intero. Includi se puoi almeno due candidati del tipo 2.
- "frame_dettaglio": ${DETTAGLI} foto del prodotto dal B-roll, dalla migliore, di momenti e inquadrature diverse (mai due quasi uguali tra loro né a un candidato da copertina). Meno di ${DETTAGLI} solo se gli altri non rispettano le regole; [] se nessuna va bene.
  IL TAGLIO DI PAGINA 2: una finestra larga 1080 e alta 1000 pixel, con l'intestazione fino a y 300. Il prodotto deve stare INTERO fra y 300 e y 1000, cioè in una fascia di 1080×700.
  In un fotogramma VERTICALE quella fascia è alta il 36% della sua altezza: il prodotto occupa meglio un terzo dell'altezza e mai più di due terzi, con aria attorno. In uno ORIZZONTALE occupa al massimo il 65% dell'altezza e metà della larghezza.
  Preferisci le riprese larghe (prodotto sul tavolo, in mano, in uso) ai primi piani stretti: un prodotto che riempie il fotogramma verrebbe tagliato. A fuoco, senza riflessi che lo coprono, senza mani che lo nascondono, senza volti.
Mai fotogrammi mossi, sfocati, bui o a metà di una transizione.
Rispondi solo JSON: {"con_testo": [<numeri>], "frame_copertina": [<numeri, dal migliore>], "frame_dettaglio": [<numeri>], "motivo": "<breve>"}`;
};

export const PROMPT_DETTAGLI = (n) => `Sei il photo editor di itsblackden. Ti mando ${n} fotogrammi (numerati da 0 nell'ordine) del girato di un video su un prodotto. Mi serve la foto di pagina 2: il PRODOTTO, INTERO. Un primo gruppo di fotogrammi non ne aveva nessuna buona: era sempre tagliato o troppo grande.
Scarta e metti in "con_testo" ogni fotogramma con sottotitoli, scritte sovrapposte, loghi o grafiche (anche piccoli).
"frame_dettaglio": da 6 a ${DETTAGLI_BIS} fotogrammi, dal migliore, di inquadrature diverse. Per ognuno controlla i quattro bordi del prodotto: se uno esce dal fotogramma o è nascosto da una mano, non sceglierlo.
Vince il prodotto con più aria attorno. In un fotogramma VERTICALE il prodotto occupa al massimo due terzi dell'altezza; in uno ORIZZONTALE tutta l'altezza meno un margine. A fuoco, senza riflessi che lo coprono, senza volti. Meno di 6 solo se gli altri non rispettano le regole; [] se nessuno va bene.
Rispondi solo JSON: {"con_testo": [<numeri>], "frame_dettaglio": [<numeri, dal migliore>], "motivo": "<breve>"}`;

// la risposta di Gemini → indici validi (pura): mai un fotogramma con testo; copertina = fino a 8 candidati in ordine, dal parlato o dal B-roll,
// dettagli dal B-roll (dal parlato solo se di B-roll non ce n'è), al massimo 6, mai un candidato da copertina
export function sceltaValida(r, tipi, max = DETTAGLI) {
  const ok = (n) => Number.isInteger(n) && n >= 0 && n < tipi.length;
  const testo = new Set((Array.isArray(r?.con_testo) ? r.con_testo : []).filter(ok));
  const pulito = (n) => ok(n) && !testo.has(n);
  const copertine = [...new Set([r?.frame_copertina].flat().filter(pulito))].slice(0, CANDIDATI_COPERTINA);
  const fonte = tipi.includes('broll') ? 'broll' : 'parlato';
  const dettagli = [...new Set((Array.isArray(r?.frame_dettaglio) ? r.frame_dettaglio : [])
    .filter((n) => pulito(n) && !copertine.includes(n) && tipi[n] === fonte))].slice(0, max);
  return { copertine, dettagli, conTesto: testo.size };
}

// Gemini sceglie fra i candidati ({ file, tipo }); se risponde male niente fotogrammi (senza Vision non si può
// escludere un sottotitolo): le slide usano la foto del prodotto dalle schermate
export async function scegliFrame(candidati, { gemini, leggiFile = (f) => fs.readFileSync(fs.existsSync(piccolo(f)) ? piccolo(f) : f) } = {}) {
  const vuoto = { copertine: [], dettagli: [], conTesto: 0 };
  if (!candidati.length) return vuoto;
  const tipi = candidati.map((c) => c.tipo);
  let r = null;
  try {
    r = await gemini(PROMPT_FRAME(tipi), { temperatura: 0, immagini: candidati.map((c) => ({ mime: 'image/jpeg', dati: leggiFile(c.file).toString('base64') })) });
  } catch { return vuoto; }
  const v = sceltaValida(r, tipi);
  return { copertine: v.copertine.map((n) => candidati[n].file), dettagli: v.dettagli.map((n) => candidati[n].file), conTesto: v.conTesto };
}

// durata e quota di voce di un video scaricato (ffprobe + silencedetect); senza audio voce = null
export function misuraClip(file, dir, tag, { exec = run } = {}) {
  let durata = 0, voce = null;
  try { durata = Number(String(exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])).trim()) || 0; } catch { /* resta 0 */ }
  const fS = path.join(dir, `${tag}_s.txt`);
  try {
    exec('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vn', '-af', `silencedetect=noise=-35dB:d=0.6,ametadata=mode=print:file='${perFiltro(fS)}'`, '-f', 'null', '-']);
    voce = quotaVoce(fs.existsSync(fS) ? fs.readFileSync(fS, 'utf8') : '', durata);
  } catch { voce = null; } // niente traccia audio: ffmpeg si ferma
  return { durata, voce };
}

// tutto il giro: cartella Drive → { copertine, dettagli } (percorsi locali) oppure null se non c'è niente da usare
// rclone, exec, gemini e probe si passano da fuori (prove con finti)
export async function frameShop({ cartella, tmp, rclone, exec = run, gemini, filtroColore = null, log = () => {} }) {
  const id = idCartella(cartella);
  if (!id) { log('cartella: nessuna, uso le schermate'); return null; }
  let voci = [];
  try { voci = JSON.parse(rclone('lsjson', `${REMOTE()}:`, '--drive-root-folder-id', id, '--files-only', '-R', '--max-depth', '2')); } catch { log('cartella: non leggibile, uso le schermate'); return null; }
  const { scelti, saltati, finali } = videoDaScaricare(voci);
  const nBroll = scelti.filter(inBroll).length;
  log(`video nella cartella: ${voci.filter((v) => VIDEO.test(v.Name)).length}; da leggere: ${nBroll} B-roll e ${scelti.length - nBroll} altri (${GB(scelti.reduce((n, v) => n + v.Size, 0))}); montaggi FINALE esclusi: ${finali}`);
  log(`B-roll saltato per peso: ${saltati.length ? `${saltati.length} clip (${saltati.map((v) => GB(v.Size)).join(', ')}; limite ${GB(LIMITI_VIDEO.clip)} a clip, ${GB(LIMITI_VIDEO.broll)} in tutto)` : 'nessuno'}`);
  if (!scelti.length) return null;
  const dirV = path.join(tmp, 'video'), dirF = path.join(tmp, 'frame');
  fs.mkdirSync(dirV, { recursive: true });
  fs.mkdirSync(dirF, { recursive: true });
  const per = { parlato: [], broll: [] };
  const scartati = {};
  for (const [k, v] of scelti.entries()) {
    const locale = path.join(dirV, `v${k}${path.extname(v.Name).toLowerCase()}`);
    try {
      rclone('copyto', `${REMOTE()}:${v.Path || v.Name}`, locale, '--drive-root-folder-id', id);
      const tipo = tipoClip({ percorso: v.Path || v.Name, ...misuraClip(locale, dirF, `v${k}`, { exec }) });
      const e = estraiFrame(locale, dirF, `v${k}`, { exec, filtroColore });
      per[tipo].push(...e.tenuti.map((file) => ({ file, tipo, clip: k }))); for (const [m, n] of Object.entries(e.motivi)) scartati[m] = (scartati[m] || 0) + n;
    } catch { log(`video ${k + 1}: fotogrammi non estratti`); }
    fs.rmSync(locale, { force: true }); // via subito: il disco del runner è poco
  }
  log(`fotogrammi buoni: parlato ${per.parlato.length}, B-roll ${per.broll.length}; scartati: ${Object.entries(scartati).map(([m, n]) => `${n} ${m}`).join(', ') || 'nessuno'}`);
  // metà dei posti a ciascun tipo (quelli che avanzano all'altro), distribuiti su tutto il video
  const metaP = Math.min(per.parlato.length, Math.max(LIMITI_VIDEO.candidati / 2, LIMITI_VIDEO.candidati - per.broll.length));
  const candidati = [...sparsi(per.parlato, metaP), ...sparsiPerClip(per.broll, LIMITI_VIDEO.candidati - metaP)];
  if (!candidati.length) return null;
  const r = await scegliFrame(candidati, { gemini });
  log(`fotogrammi visti da Gemini: ${candidati.length}, con scritte o sottotitoli: ${r.conTesto}`);
  log(`scelti: candidati copertina ${r.copertine.length}, dettagli ${r.dettagli.length}`);
  // il secondo lotto parte solo se lo chiede generaShop: nessuna foto del primo regge pagina 2
  r.secondoLotto = async ({ gemelle = async () => [] } = {}) => {
    const visti = new Set(candidati.map((c) => c.file)), fonte = per.broll.length ? per.broll : per.parlato;
    const lotto = lontani(fonte, visti, SECONDO_LOTTO), fila = [...candidati.filter((c) => c.tipo === fonte[0]?.tipo), ...lotto].map((c) => c.file);
    const via = new Set();
    for (const [a, b] of await gemelle(fila.map((f) => (fs.existsSync(piccolo(f)) ? piccolo(f) : f)))) if (!via.has(a) && !visti.has(fila[b])) via.add(b);
    const nuovi = lotto.filter((c) => !via.has(fila.indexOf(c.file)));
    log(`secondo lotto: ${nuovi.length} fotogrammi mai visti su ${fonte.length} (${via.size} quasi identici tolti)`);
    if (!nuovi.length) return [];
    let scelta = null;
    try { scelta = await gemini(PROMPT_DETTAGLI(nuovi.length), { temperatura: 0, immagini: nuovi.map((c) => ({ mime: 'image/jpeg', dati: fs.readFileSync(fs.existsSync(piccolo(c.file)) ? piccolo(c.file) : c.file).toString('base64') })) }); } catch { log('secondo lotto: Gemini non risponde'); return []; }
    const v = sceltaValida(scelta, nuovi.map((c) => c.tipo), DETTAGLI_BIS);
    log(`secondo lotto: scelti ${v.dettagli.length}, con scritte ${v.conTesto}`);
    return v.dettagli.map((n) => nuovi[n].file);
  };
  return r;
}
