// Musica sotto i video (Denis, 29/10; SEMPRE dal 7/12, tranne «Musica: no» nel brief; dal 9/12 generata da ElevenLabs, la libreria
// della sua cartella (12 · Risorse/Assets/Suoni/Musica) con scegliMusica: brief → prefisso di mood nel nome del file
// (cinematico_, kal_, unboxing_, tech_, ultron_, neutro_, phonk…) → misure del catalogo → neutro_* → uno qualsiasi.
// Sta bassa sotto la voce e scende ancora mentre parla (scripts/mix-finale.mjs, sidechain).
// Il catalogo (durata, ritmo, energia, brillantezza, dove entra il brano) si calcola una volta per
// brano e si salva nella cartella stessa come _catalogo.json.
import { execFileSync } from 'node:child_process';

export const DIR_MUSICA = process.env.DIR_MUSICA || '12 · Risorse/Assets/Suoni/Musica';
export const ESTENSIONI_MUSICA = /\.(mp3|wav|m4a|aac|flac|ogg|aif|aiff)$/i;

/** musica SEMPRE (7/12): {} di base; "musica: Torque Mode" / "musica: cinematico" → { nome }; "Musica: no" / "senza musica" → null */
export function richiestaMusica(brief = '') {
  const t = String(brief);
  if (/\b(senza|niente|no)[ \t]+musica\b|\bmusica\s*:\s*no\b/i.test(t)) return null;
  const nome = (/\b(?:musica|mood)\s*:\s*([^\n.,;]+)/i.exec(t) || [])[1]?.trim();
  return nome && !/^s[iì]$/i.test(nome) ? { nome } : {};
}

/** musica da ElevenLabs SEMPRE (Denis, 9/12): brano generato su misura (scripts/sfx-cloud.mjs, generaMusica); la libreria solo
 *  se il brief nomina un brano o un mood («Musica: cinematico», «Musica: libreria») o se ElevenLabs non risponde */
export const vuoleElevenLabs = (richiesta) => !!richiesta && (!richiesta.nome || /\beleven\s*labs?\b/i.test(richiesta.nome));

// audio mono a 11025 Hz, i primi `max` secondi
function campioni(file, max = 240) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-t', String(max), '-i', file, '-ac', '1', '-ar', '11025', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
}

/** misure di un brano: { durata, bpm, energia (dB), brillantezza (0–1), entrata (s) } */
export function analizzaBrano(file) {
  const durata = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim()) || 0;
  const x = campioni(file);
  const passo = 110; // 10 ms
  const n = Math.floor(x.length / passo);
  const rms = new Float32Array(n);
  let incroci = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * passo; k < (i + 1) * passo; k++) { s += x[k] * x[k]; if (k && (x[k] >= 0) !== (x[k - 1] >= 0)) incroci++; }
    rms[i] = Math.sqrt(s / passo);
  }
  const ordinati = [...rms].sort((a, b) => a - b);
  const mediana = ordinati[Math.floor(n / 2)] || 1e-6;
  const energia = 20 * Math.log10(Math.max(1e-6, ordinati[Math.floor(n * 0.9)] || mediana));
  // dove il brano "entra": il primo punto con almeno metà del volume tipico (salta i silenzi iniziali)
  const entrata = Math.max(0, rms.findIndex((v) => v >= mediana * 0.5)) / 100;
  // ritmo: autocorrelazione della forza degli attacchi tra 70 e 170 BPM
  const att = new Float32Array(n);
  for (let i = 1; i < n; i++) att[i] = Math.max(0, rms[i] - rms[i - 1]);
  let migliore = 0, bpm = 0;
  for (let b = 70; b <= 170; b += 0.5) {
    const lag = Math.round(6000 / b);
    let s = 0;
    for (let i = lag; i < n; i++) s += att[i] * att[i - lag];
    if (s > migliore) { migliore = s; bpm = b; }
  }
  const brillantezza = Math.min(1, incroci / Math.max(1, x.length) / 0.15);
  return { durata: +durata.toFixed(1), bpm: Math.round(bpm), energia: +energia.toFixed(1), brillantezza: +brillantezza.toFixed(2), entrata: +entrata.toFixed(2) };
}

const fascia = (v, [a, b], nomi) => (v < a ? nomi[0] : v < b ? nomi[1] : nomi[2]);

/** righe del catalogo per il prompt dell'AI */
export function descriviCatalogo(catalogo) {
  return Object.entries(catalogo).map(([nome, m]) => `- "${nome}" · ${Math.round(m.durata)} s · ${m.bpm} BPM (${fascia(m.bpm, [95, 125], ['lento', 'medio', 'veloce'])}) · energia ${fascia(m.energia, [-16, -10], ['bassa', 'media', 'alta'])} · suono ${fascia(m.brillantezza, [0.3, 0.55], ['scuro/morbido', 'pieno', 'brillante'])}`).join('\n');
}

// 🎵 mood (7/12): prefissi nel nome del file e misure del catalogo che vanno con quel mood (null = qualsiasi)
const PROFILI = {
  calmo: { bpm: [60, 105], brillantezza: [0, 0.45] },
  energico: { bpm: [110, 170], energia: [-13, 0] },
  medio: { bpm: [95, 135] },
};
export const MOOD = {
  cinematico: { tag: ['cinematico'], profilo: 'calmo' },
  kal: { tag: ['kal', 'unboxing', 'tech'], profilo: 'energico' },
  unboxing: { tag: ['unboxing', 'kal'], profilo: 'energico' },
  tech: { tag: ['tech'], profilo: 'medio' },
  ultron: { tag: ['ultron', 'tech'], profilo: 'medio' },
  phonk: { tag: ['phonk'], profilo: 'energico' },
  neutro: { tag: ['neutro'], profilo: null },
};
// lo stile del video → il suo mood (stili su misura senza mood: il loro nome come prefisso, es. viral_)
const MOOD_STILE = { cinematico: 'cinematico', kal: 'kal', kalorizzontale: 'kal', ultron: 'ultron', ultra: 'tech' };
const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
const parole = (nome) => norm(nome).split(' ');
const dentro = (v, r) => !r || (v >= r[0] && v <= r[1]);
const distanza = (m, p) => Object.entries(p).reduce((d, [k, [a, b]]) => d + (m[k] == null ? 0 : Math.max(0, a - m[k], m[k] - b) / (b - a || 1)), 0);
function moodDi(t) {
  const k = norm(t).replace(/ /g, '');
  if (MOOD[k]) return { nome: k, ...MOOD[k] };
  if (MOOD_STILE[k]) return { nome: MOOD_STILE[k], ...MOOD[MOOD_STILE[k]] };
  return null;
}

/** { nome, come } — come: 'brief' (file chiesto), 'nome' (prefisso di mood), 'catalogo' (bpm/energia/brillantezza),
 *  'ai' (scelto dall'AI sul tono del parlato), 'riserva' (neutro_* o il più vicino a un'energia media). null = cartella vuota */
export function scegliMusica(catalogo, { richiesto, dellAI, stile } = {}) {
  const nomi = Object.keys(catalogo || {}).sort();
  if (!nomi.length) return null;
  const trova = (t) => t && (nomi.find((x) => norm(x) === norm(t)) || nomi.find((x) => norm(t).length > 3 && (norm(x).includes(norm(t)) || norm(t).includes(norm(x)))));
  // a) il brano chiesto nel brief per nome (se è una parola di mood, vale come mood: «Musica: cinematico»)
  const moodChiesto = moodDi(richiesto) || (richiesto && nomi.some((x) => parole(x).includes(norm(richiesto))) ? { nome: norm(richiesto), tag: [norm(richiesto)], profilo: null } : null);
  if (!moodChiesto && trova(richiesto)) return { nome: trova(richiesto), come: 'brief' };
  const mood = moodChiesto || moodDi(stile) || (stile ? { nome: norm(stile), tag: [norm(stile).replace(/ /g, '')], profilo: null } : null);
  const ai = trova(dellAI);
  const migliore = (lista, p) => (lista.includes(ai) ? ai : p ? lista.reduce((a, b) => (distanza(catalogo[b], p) < distanza(catalogo[a], p) ? b : a)) : lista[0]);
  if (mood) {
    // b) prefisso / parola di mood nel nome del file, incrociato col tono (l'AI) e con le misure
    const conTag = nomi.filter((x) => mood.tag.some((t) => parole(x).includes(t)));
    if (conTag.length) return { nome: migliore(conTag, PROFILI[mood.profilo]), come: 'nome' };
    // c) nessun file col prefisso: le misure del catalogo (bpm, energia, brillantezza) dentro il profilo del mood
    const p = PROFILI[mood.profilo];
    const giusti = p ? nomi.filter((x) => Object.entries(p).every(([k, r]) => dentro(catalogo[x][k], r))) : [];
    if (giusti.length) return { nome: migliore(giusti, p), come: 'catalogo' };
  }
  if (ai) return { nome: ai, come: 'ai' };
  // d) riserva: un neutro_*, se no il più vicino a un'energia media. Mai senza musica
  const neutri = nomi.filter((x) => parole(x)[0] === 'neutro');
  const scorta = neutri.length ? neutri : nomi;
  return { nome: scorta.reduce((a, b) => (Math.abs(catalogo[b].energia + 13) < Math.abs(catalogo[a].energia + 13) ? b : a)), come: 'riserva' };
}

/** il nome del brano da usare (vedi scegliMusica) */
export const scegliBrano = (catalogo, opz = {}) => scegliMusica(catalogo, opz)?.nome ?? null;

/** il catalogo dopo un elenco della cartella (rclone lsjson: Name, Size, ID): i rinominati tengono le misure (stesso ID di
 *  Drive, o stessa dimensione per le voci vecchie senza ID), i tolti escono, i nuovi o cambiati vanno analizzati */
export function aggiornaCatalogo(catalogo = {}, brani = []) {
  const vecchio = { ...catalogo }, nuovo = {}, daAnalizzare = [];
  let rinominati = 0;
  const nomiOra = new Set(brani.map((b) => b.Name));
  for (const b of brani) {
    const c = vecchio[b.Name];
    if (c && c.dimensione === b.Size) { nuovo[b.Name] = { ...c, ...(b.ID ? { id: b.ID } : {}) }; continue; }
    // rinominato su Drive: una voce che non ha più il suo file, con lo stesso ID (o la stessa dimensione, se senza ID)
    const prima = Object.keys(vecchio).find((k) => !nomiOra.has(k) && !Object.values(nuovo).includes(vecchio[k])
      && ((b.ID && vecchio[k].id === b.ID) || (!vecchio[k].id && vecchio[k].dimensione === b.Size)));
    if (prima) { nuovo[b.Name] = { ...vecchio[prima], ...(b.ID ? { id: b.ID } : {}) }; delete vecchio[prima]; rinominati++; continue; }
    daAnalizzare.push(b);
  }
  const tolti = Object.keys(catalogo).filter((k) => !nomiOra.has(k)).length - rinominati;
  return { catalogo: nuovo, daAnalizzare, rinominati, tolti };
}

// 🔁 il brano pronto sotto il video (7/12): parte da `entrata` (niente secondi di silenzio), se è più corto del video si
// ripete con una dissolvenza incrociata pulita (acrossfade, 2 s), poi si taglia a `serve` secondi e si porta a `lufs`
export const CROSSFADE = 2;
// 7/12 (Denis): sotto la voce la musica lascia spazio alle consonanti, −5 dB a 2200 Hz con Q 1 (≈ 1–4 kHz)
export const SCAVO_VOCE = { f: 2200, q: 1, g: -5 };
export const filtroScavo = (s = SCAVO_VOCE) => `equalizer=f=${s.f}:t=q:w=${s.q}:g=${s.g}`;
export function argomentiMusica({ sorgente, uscita, entrata = 0, durata = 0, serve, lufs = -18, voce = false }) {
  const L = Math.max(0.5, (durata || serve) - entrata);
  const xf = +Math.min(CROSSFADE, L / 3).toFixed(2);
  const copie = L >= serve ? 1 : Math.ceil((serve - L) / (L - xf)) + 1;
  // una copia = un ingresso a sé che parte da `entrata` (asplit + acrossfade sulla stessa sorgente perde audio: provato, 7/12)
  const formato = 'aformat=sample_rates=48000:channel_layouts=stereo';
  let grafo = Array.from({ length: copie }, (_, i) => `[${i}:a]${formato}[c${i}]`).join(';');
  let prima = 'c0';
  for (let i = 1; i < copie; i++) { grafo += `;[${prima}][c${i}]acrossfade=d=${xf}:c1=tri:c2=tri[x${i}]`; prima = `x${i}`; }
  grafo += `;[${prima}]atrim=duration=${serve},${voce ? `${filtroScavo()},` : ''}loudnorm=I=${lufs}:TP=-1.5:LRA=11,aresample=48000[a]`;
  const ingressi = Array.from({ length: copie }, () => [...(entrata > 0 ? ['-ss', String(entrata)] : []), '-i', sorgente]).flat();
  return { copie, xf, args: ['-y', '-v', 'error', ...ingressi, '-filter_complex', grafo, '-map', '[a]', '-vn', '-ac', '2', '-c:a', 'aac', '-b:a', '192k', uscita] };
}

/** momenti in cui Denis parla (sulla timeline del video): intervalli [da, a] uniti se la pausa è breve */
export function momentiParlati(parole = [], pausa = 0.45) {
  const out = [];
  for (const p of parole) {
    const a = p.at - 0.1, b = p.at + p.dur + 0.15;
    const u = out[out.length - 1];
    if (u && a - u[1] < pausa) u[1] = Math.max(u[1], b);
    else out.push([a, b]);
  }
  return out.map(([a, b]) => [+Math.max(0, a).toFixed(2), +b.toFixed(2)]);
}
