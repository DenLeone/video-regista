// 🩺 Controllo dell'audio (31/12), con riparazione: bordi delle parole, clic ai giunti, pausa più lunga, volume, picchi, chiusura, scarto audio/video.
// Al massimo 2 giri: un bordo dove si sente ancora la voce si allarga di uno o due fotogrammi (33–66 ms), un clic si cuce con una sfumatura più lunga.
// Il rapporto (qa-audio-report.json) è anonimo: video_id, numeri e secondi, mai parole o nomi. Niente rete, niente AI.
import { execFileSync } from 'node:child_process';
import { misuraLoudness } from './mix-finale.mjs';
import { eVideo } from './produzione.mjs';
import { ascolta, taglioFine } from './taglio-fine.mjs';
import { cuciVoce, giuntiVoce, MASTER, SR } from './voce-montata.mjs';

export const SOGLIE_AUDIO = { bordoDb: 12, pausaMax: 0.36, clicDb: -50, lufs: -14, lufsScarto: 1, truePeak: -1, scartoFotogrammi: 1, chiusuraDb: -45, attaccati: 3, giri: 2 };

/** I bordi dove negli ultimi (o primi) 20 ms si sente ancora la voce: [{ chiave, s, sopra, muro }] */
export function bordiAperti(bordi, voci, S = SOGLIE_AUDIO) {
  return bordi.map((b) => {
    const o = ascolta(voci[b.file].pcm, b.s - 2.5, b.s + 2.5), c = b.s + (b.lato === 'a' ? 0.01 : -0.01); // il centro dei 20 ms dentro il taglio
    return { ...b, sopra: +o.piena(o.i(c)).toFixed(1) };
  }).filter((b) => b.sopra > S.bordoDb);
}
/** taglio fine + controllo dei bordi, al massimo 2 riparazioni → { piano, registro, bordi, aperti, riparazioni } */
export function taglioControllato(piano, voci, opz = {}, S = SOGLIE_AUDIO) {
  const allarga = {}, riparazioni = [];
  let r = taglioFine(piano, voci, { ...opz, allarga }), aperti = bordiAperti(r.bordi, voci, S);
  for (let giro = 1; giro <= S.giri && aperti.some((b) => !b.muro); giro++) {
    for (const b of aperti) if (!b.muro) { allarga[b.chiave] = (allarga[b.chiave] || 0) + 1; riparazioni.push({ giro, tipo: 'bordo', sorgente_s: +b.s.toFixed(3), azione: 'allargato di un fotogramma' }); }
    r = taglioFine(piano, voci, { ...opz, allarga }); aperti = bordiAperti(r.bordi, voci, S);
  }
  return { ...r, aperti, riparazioni };
}

/** Salti di onda ai giunti: due campioni vicini lontani fra loro molto più di quanto lo siano lì intorno */
export function clic(pcm, giunti, S = SOGLIE_AUDIO) {
  const salto = (i) => Math.abs(pcm[i] - pcm[i - 1]), out = [];
  for (const t of giunti) {
    const c = Math.round(t * SR), m = Math.round(0.013 * SR), da = Math.max(1, c - m), a = Math.min(pcm.length - 1, c + m), vicino = [];
    let max = 0; for (let i = da; i <= a; i++) max = Math.max(max, salto(i));
    for (let i = Math.max(1, da - 2 * m); i <= Math.min(pcm.length - 1, a + 2 * m); i++) if (i < da || i > a) vicino.push(salto(i));
    vicino.sort((x, y) => x - y);
    if (max > 10 ** (S.clicDb / 20) && max > 2.5 * (vicino[Math.floor(vicino.length * 0.99)] || 0)) out.push({ at: t, db: +(20 * Math.log10(max)).toFixed(1) });
  }
  return out;
}
/** Cuce la voce e allunga la sfumatura dove resta un clic: 15 → 25 → 40 ms */
export function cuciControllata(clips, dove, { fps = 30 } = {}, S = SOGLIE_AUDIO) {
  const giunti = giuntiVoce(clips, fps), sfume = {}, riparazioni = [];
  let pcm = cuciVoce(clips, dove, { fps }), male = clic(pcm, giunti, S);
  for (let giro = 1; giro <= S.giri && male.length; giro++) {
    for (const x of male) { sfume[x.at] = giro === 1 ? 0.025 : 0.04; riparazioni.push({ giro, tipo: 'clic', at: x.at, azione: `sfumatura ${sfume[x.at] * 1000} ms` }); }
    pcm = cuciVoce(clips, dove, { fps, sfume }); male = clic(pcm, giunti, S);
  }
  return { pcm, giunti, clic: male, riparazioni };
}
/** La pausa più lunga dentro il parlato: { max, at }. L'aria prima della prima parola e dopo l'ultima non conta */
export function pausaMassima(pcm, sr = SR, volute = []) { // `volute`: tratti senza voce apposta (clip mute, Denis che guarda la clip di un altro)
  const n = Math.round(sr * 0.01), k = Math.floor(pcm.length / n), db = new Float32Array(k);
  for (let i = 0; i < k; i++) { let s = 0; for (let j = 0; j < n; j++) s += pcm[i * n + j] ** 2; db[i] = 10 * Math.log10(s / n + 1e-12); }
  const o = Float32Array.from(db).sort(), fondo = o[Math.floor(k * 0.05)] ?? -120, voce = o[Math.floor(k * 0.9)] ?? -120, soglia = Math.max(fondo + 6, voce - 32);
  let ultimo = -1, max = 0, at = 0;
  for (let i = 0; i < k; i++) if (volute.some(([a, b]) => i * 0.01 >= a && i * 0.01 < b)) ultimo = i; else if (db[i] > soglia) { if (ultimo >= 0 && i - ultimo - 1 > max) { max = i - ultimo - 1; at = ultimo + 1; } ultimo = i; }
  return { max: +(max * 0.01).toFixed(2), at: +(at * 0.01).toFixed(2) };
}
/** Quanto si spostano audio e immagine al punto peggiore, in fotogrammi: il fotogramma che si vede contro il campione che si sente */
export const scartoAV = (clips, fps) => +Math.max(0, ...clips.filter((c) => c.audio).map((c) => { const v = (c.start * fps) % 1, a = (c.audio.start * fps) % 1, d = Math.abs(v - a); return Math.min(d, 1 - d); })).toFixed(3);

/** Durata vera di audio e video dentro il file finito (secondi) */
export function durateAV(file) {
  try {
    const s = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).streams;
    const d = (t) => Number(s.find((x) => x.codec_type === t)?.duration); return Number.isFinite(d('audio')) ? { audio: d('audio'), video: d('video') } : null;
  } catch { return null; }
}
const riga = (nome, valore, soglia, ok, grave) => ({ nome, valore, soglia, esito: ok ? 'PASS' : grave ? 'FAIL' : 'WARN' });
/**
 * Il rapporto finale. `mix` = il video finito (volume, picchi, chiusura); senza, quelle righe mancano e l'esito non può essere PASS
 * esito: FAIL = non pubblicare senza guardare; WARN = si può, ma c'è qualcosa; PASS = tutto dentro
 */
export function rapportoAudio({ video_id = null, clips = [], fps = 30, pcm = null, clicRimasti = [], aperti = [], tolte = [], riparazioni = [], mix = null, coda = null, scarto = null }, S = SOGLIE_AUDIO) {
  const c = [];
  let t = 0; const volute = clips.map((x) => [t, (t += x.end - x.start), x]).filter(([, , x]) => x.muto || !x.audio).map(([a, b]) => [a, b]);
  if (pcm) { const p = pausaMassima(pcm, SR, volute); c.push(riga('pausa_massima_s', p.max, S.pausaMax, S.pausaMax == null || p.max <= S.pausaMax, p.max > S.pausaMax * 2)); } // senza soglia (gli altri stili) è solo un numero
  if (aperti) {
    const liberi = aperti.filter((x) => !x.muro).length;
    c.push(riga('bordi_con_voce', liberi, 0, !liberi, liberi > 2));
    c.push(riga('bordi_attaccati', aperti.length - liberi, S.attaccati, aperti.length - liberi <= S.attaccati, false)); // parole dette senza respiro: lì non c'è posto per allargare
  }
  if (clicRimasti) c.push(riga('clic_ai_giunti', clicRimasti.length, 0, !clicRimasti.length, clicRimasti.some((x) => x.db > -30)));
  const s = scarto ?? scartoAV(clips, fps); c.push(riga('scarto_audio_video_fotogrammi', s, S.scartoFotogrammi, s < S.scartoFotogrammi, true));
  if (mix) { const d = durateAV(mix), x = d && +(Math.abs(d.audio - clips.reduce((n, y) => n + Math.round((y.end - y.start) * fps), 0) / fps) * fps).toFixed(1); c.push(riga('durata_audio_contro_piano_fotogrammi', x, 2, x != null && x <= 2, x != null && x > 6)); }
  const l = mix && misuraLoudness(mix);
  if (l) {
    c.push(riga('lufs', l.input_i, S.lufs, Math.abs(l.input_i - S.lufs) <= S.lufsScarto, Math.abs(l.input_i - S.lufs) > 3));
    c.push(riga('true_peak_dbtp', l.input_tp, S.truePeak, l.input_tp <= S.truePeak, l.input_tp > 0));
  } else c.push(riga('lufs', null, S.lufs, false, false));
  if (coda != null) c.push(riga('chiusura_db', coda, S.chiusuraDb, coda <= S.chiusuraDb, false));
  const esito = c.some((x) => x.esito === 'FAIL') ? 'FAIL' : c.some((x) => x.esito === 'WARN') ? 'WARN' : 'PASS';
  return { versione: 1, video_id: eVideo(video_id) ? video_id : null, esito, controlli: c, tolte, riparazioni, master: MASTER };
}
export const rigaAudio = (r) => `QA audio: ${r.esito}${r.controlli.filter((x) => x.esito !== 'PASS').map((x) => ` · ${x.nome} ${x.valore}`).join('')} (${r.tolte.length} tagli di parola, ${r.riparazioni.length} riparazioni)`;
/** Picco degli ultimi 5 ms del video, in dBFS: se è alto il video finisce con uno scatto */
export function codaDi(file) {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-sseof', '-0.2', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))).slice(-Math.round(0.005 * SR));
  return +(20 * Math.log10(x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) + 1e-6)).toFixed(1);
}
