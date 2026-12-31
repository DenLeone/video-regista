// 🎞️ Controllo del video finito (31/12), tutto su questa macchina: solo ffmpeg e conti, niente rete e niente AI. Il fotogramma non esce mai da qui.
// Si leggono tutti i fotogrammi in piccolo (una passata) per trovare nero, blocchi non voluti e lampi di 1–2 fotogrammi ai tagli; le schede si guardano
// a misura vera. Un blocco dichiarato nel piano (clip di un altro ferma, foto a tutto schermo) non è un difetto. Rapporto anonimo: qa-video-report.json.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { eVideo } from './produzione.mjs';
import { ZONA } from './zone.mjs';

export const SOGLIE_VIDEO = { nero: 16, neroSec: 0.1, fermo: 3, fermoSec: 0.7, taglio: 18, lampo: 2, contrasto: 4.5, bitrateMin: 4e6, durataFotogrammi: 2, schedaSec: 2 };
const W = 72, H = 128; // la copia piccola: basta per nero, blocchi e tagli

const ff = (args, opz = {}) => execFileSync('ffmpeg', ['-v', 'error', ...args], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 30, ...opz });
export function datiVideo(file) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate,avg_frame_rate,duration,bit_rate:format=duration,bit_rate:packet=pts_time', '-of', 'json', file], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }));
  const s = j.streams[0], f = (x) => { const [a, b] = String(x).split('/').map(Number); return b ? a / b : a; };
  const pts = (j.packets || []).map((p) => Number(p.pts_time)).filter(Number.isFinite).sort((a, b) => a - b), passi = pts.slice(1).map((t, i) => t - pts[i]);
  const passo = passi.length ? [...passi].sort((a, b) => a - b)[passi.length >> 1] : 0;
  return { w: s.width, h: s.height, fps: +f(s.avg_frame_rate).toFixed(3), durata: Number(s.duration || j.format.duration), bitrate: Number(s.bit_rate || j.format.bit_rate) || null, irregolari: passi.filter((x) => Math.abs(x - passo) > passo * 0.25).length };
}

/** Una passata sui fotogrammi in piccolo: { nero: [[da, a]], fermi: [[da, a]], tagli: [s], lampi: [{ at, fotogrammi }] } */
export function guardaFotogrammi(file, fps, S = SOGLIE_VIDEO) {
  const b = ff(['-i', file, '-an', '-vf', `scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-']), n = W * H, k = Math.floor(b.length / n);
  const foto = (i) => b.subarray(i * n, i * n + n);
  const distanza = (i, j) => { const x = foto(i), y = foto(j); let s = 0; for (let p = 0; p < n; p++) s += Math.abs(x[p] - y[p]); return s / n; };
  const picco = (i, j) => { const x = foto(i), y = foto(j); let m = 0; for (let p = 0; p < n; p++) m = Math.max(m, Math.abs(x[p] - y[p])); return m; };
  const neri = [], uguali = [], tagli = [], lampi = [];
  for (let i = 0; i < k; i++) {
    const x = foto(i); let max = 0, s = 0; for (let p = 0; p < n; p++) { s += x[p]; max = Math.max(max, x[p]); }
    neri.push(s / n < S.nero + 4 && max < S.nero + 24);
    uguali.push(i > 0 && picco(i, i - 1) <= S.fermo);
    if (i && distanza(i, i - 1) > S.taglio) tagli.push(i);
  }
  const corse = (v, min) => { const out = []; let da = -1; for (let i = 0; i <= v.length; i++) { if (v[i] && da < 0) da = i; if (!v[i] && da >= 0) { if ((i - da) / fps >= min) out.push([+(da / fps).toFixed(3), +(i / fps).toFixed(3)]); da = -1; } } return out; };
  // due stacchi a 1–2 fotogrammi: un pezzo sfuggito al taglio, che si vede come un lampo
  tagli.forEach((i, j) => { const d = tagli[j + 1] - i; if (d <= S.lampo) lampi.push({ at: +(i / fps).toFixed(3), fotogrammi: d, torna: i > 0 && i + d < k && distanza(i - 1, i + d) < S.taglio / 2 }); });
  return { fotogrammi: k, nero: corse(neri, S.neroSec), fermi: corse(uguali.map((u, i) => u && !neri[i]), S.fermoSec), tagli: tagli.map((i) => +(i / fps).toFixed(3)), lampi };
}

const lineare = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** Contrasto WCAG misurato nel riquadro di una scheda, a misura vera: il testo (il 2% più lontano) contro il fondo (il colore più comune) */
export function contrastoRiquadro(file, t, { x, y, w, h }) {
  const [X, Y, L, A] = [x, y, w, h].map((v) => Math.max(0, Math.round(v))), b = ff(['-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=${L}:${A}:${X}:${Y},format=rgb24`, '-f', 'rawvideo', '-']);
  const lum = new Float64Array(b.length / 3), conta = new Uint32Array(64);
  for (let i = 0; i < lum.length; i++) { lum[i] = 0.2126 * lineare(b[i * 3]) + 0.7152 * lineare(b[i * 3 + 1]) + 0.0722 * lineare(b[i * 3 + 2]); conta[Math.min(63, Math.floor(Math.sqrt(lum[i]) * 64))]++; }
  if (!lum.length) return null;
  const c = conta.indexOf(Math.max(...conta)), dentro = lum.filter((v) => Math.floor(Math.sqrt(v) * 64) === c), fondo = dentro.reduce((s, v) => s + v, 0) / dentro.length;
  const rapporti = lum.map((v) => (Math.max(v, fondo) + 0.05) / (Math.min(v, fondo) + 0.05)).sort();
  return +rapporti[Math.floor(rapporti.length * 0.98)].toFixed(1);
}

/** Schede dei props con il riquadro vero sullo schermo. `altezza(card, larghezza)` = altezzaCard dello stile (scripts/stili/adatta-regia.mjs) */
export const riquadriSchede = (props, larghezza, altezza) => (props?.cards || []).map((c) => { const k = c.scala || 1, w = c.width || larghezza; return { da: c.startSec, a: c.endSec, ruolo: c.ruolo ?? null, x: c.left, y: c.top, w: w * k, h: altezza(c, w) * k, parole: [c.kicker, c.metric, c.title, c.body].join(' ').split(/\s+/).filter(Boolean).length }; });
/** I tratti fermi apposta: una clip bloccata, una foto senza movimento (a schermo diviso si muove Denis, ma non è detto) */
export const fermiDichiarati = (props) => (props?.inserti || []).filter((x) => x.fermo).map((x) => [x.fromSec, x.fromSec + x.durSec]);

const riga = (nome, valore, soglia, ok, grave) => ({ nome, valore, soglia, esito: ok ? 'PASS' : grave ? 'FAIL' : 'WARN' });
/** Il rapporto. `atteso` = { w, h, fps, durata }; `dir` = cartella temporanea dove lasciare i fotogrammi da guardare (mai nel repo né su Drive) */
export function rapportoVideo({ file, video_id = null, atteso, schede = [], fermi = [], dir = null }, S = SOGLIE_VIDEO) {
  const d = datiVideo(file), g = guardaFotogrammi(file, atteso.fps, S), c = [], F = 1 / atteso.fps;
  const coperto = ([a, b]) => fermi.some(([x, y]) => a >= x - 0.1 && b <= y + 0.1), voluti = g.fermi.filter(coperto), strani = g.fermi.filter((x) => !coperto(x));
  c.push(riga('risoluzione', `${d.w}x${d.h}`, `${atteso.w}x${atteso.h}`, d.w === atteso.w && d.h === atteso.h, true));
  c.push(riga('fotogrammi_al_secondo', d.fps, atteso.fps, Math.abs(d.fps - atteso.fps) < 0.01 && !d.irregolari, d.irregolari > 2 || Math.abs(d.fps - atteso.fps) >= 0.5));
  c.push(riga('durata_s', +d.durata.toFixed(2), +atteso.durata.toFixed(2), Math.abs(d.durata - atteso.durata) <= S.durataFotogrammi * F + 0.001, Math.abs(d.durata - atteso.durata) > 0.5));
  c.push(riga('bitrate_mbps', d.bitrate && +(d.bitrate / 1e6).toFixed(1), S.bitrateMin / 1e6, d.bitrate >= S.bitrateMin, false));
  c.push(riga('nero', g.nero.length, 0, !g.nero.length, g.nero.some(([a, b]) => b - a > 0.3)));
  c.push(riga('blocchi_non_voluti', strani.length, 0, !strani.length, strani.some(([a, b]) => b - a > 2)));
  c.push(riga('lampi', g.lampi.length, 0, !g.lampi.length, g.lampi.filter((x) => x.torna).length > 0));
  const z = ZONA.sicura, verticale = atteso.h > atteso.w, viste = schede.map((s) => {
    const fuori = verticale && (s.x < z.x0 - 1 || s.x + s.w > z.x1 + 1 || s.y < z.y0 - 1 || s.y + s.h > z.y1 + 1 || (s.y + s.h > ZONA.tasti.y0 + 1 && s.x + s.w > ZONA.tasti.x0 + 1));
    return { da: s.da, secondi: +(s.a - s.da).toFixed(2), ruolo: s.ruolo, parole: s.parole, contrasto: contrastoRiquadro(file, (s.da + s.a) / 2, s), fuori };
  });
  if (viste.length) {
    const misurati = viste.map((s) => s.contrasto).filter((x) => x != null), minC = misurati.length ? Math.min(...misurati) : null, corte = viste.filter((s) => s.secondi < Math.max(S.schedaSec, s.parole / 5)).length; // più di 5 parole al secondo non si leggono
    c.push(riga('contrasto_schede', minC, S.contrasto, minC != null && misurati.length === viste.length && minC >= S.contrasto, minC != null && minC < 3));
    c.push(riga('schede_fuori_zona', viste.filter((s) => s.fuori).length, 0, viste.every((s) => !s.fuori), true));
    c.push(riga('schede_troppo_brevi', corte, 0, !corte, false));
  }
  if (dir) {
    fs.mkdirSync(dir, { recursive: true });
    const momenti = [['inizio', 0], ['fine', Math.max(0, d.durata - 2 * F)], ...g.lampi.map((x) => ['lampo', x.at]), ...strani.map(([a]) => ['blocco', a]), ...viste.map((s) => ['scheda', s.da + s.secondi / 2]), ...g.tagli.filter((t, i) => i % Math.ceil(g.tagli.length / 12 || 1) === 0).map((t) => ['taglio', t])];
    for (const [cosa, t] of momenti.slice(0, 40)) ff(['-y', '-ss', String(+t.toFixed(3)), '-i', file, '-frames:v', '1', '-vf', 'scale=360:-2', path.join(dir, `${t.toFixed(2).padStart(7, '0')}-${cosa}.jpg`)]);
  }
  const esito = c.some((x) => x.esito === 'FAIL') ? 'FAIL' : c.some((x) => x.esito === 'WARN') ? 'WARN' : 'PASS';
  return { versione: 1, video_id: eVideo(video_id) ? video_id : null, esito, controlli: c, nero: g.nero, blocchi: { voluti, non_voluti: strani }, lampi: g.lampi, tagli: g.tagli, schede: viste };
}
export const rigaVideo = (r) => `QA video: ${r.esito}${r.controlli.filter((x) => x.esito !== 'PASS').map((x) => ` · ${x.nome} ${x.valore}`).join('')}`;

/**
 * telemetria-montaggio.json: tutto quello che serve per giudicare il montaggio secondo per secondo, senza parole, nomi o immagini. La leggono Den
 * (scheda del video) e il Test Cieco. `clips` = piano o props: solo tempi e tipo di inquadratura
 */
export function telemetriaMontaggio({ video_id = null, stile, fps = 30, clips = [], audio = null, video = null, props = null }) {
  let t = 0; const linea = clips.map((c) => { const da = t; t += c.end - c.start; return { da: +da.toFixed(3), a: +t.toFixed(3), tipo: c.inserto ? 'inserto' : c.broll ? 'broll' : 'viso', ...(c.muto || !c.audio ? { senza_voce: true } : {}) }; });
  const val = (r, nome) => r?.controlli.find((x) => x.nome === nome)?.valore ?? null, G = { PASS: 0, WARN: 1, FAIL: 2 };
  const esiti = [audio?.esito, video?.esito].filter(Boolean), esito = esiti.length ? esiti.reduce((a, b) => (G[b] > G[a] ? b : a)) : null;
  // punteggio da 0 a 100: 25 punti per ogni controllo fallito, 8 per ogni avviso. Serve a confrontare i video, non a decidere: decide l'esito
  const righe = [...(audio?.controlli || []), ...(video?.controlli || [])], punti = righe.length ? Math.max(0, 100 - 25 * righe.filter((x) => x.esito === 'FAIL').length - 8 * righe.filter((x) => x.esito === 'WARN').length) : null;
  return {
    schemaVersion: 1, video_id: eVideo(video_id) ? video_id : null, stile, fps, durata: +t.toFixed(3),
    qa: { esito, punti, audio: audio?.esito ?? null, video: video?.esito ?? null },
    numeri: { tagli: Math.max(0, linea.length - 1), pausa_massima_s: val(audio, 'pausa_massima_s'), lufs: val(audio, 'lufs'), true_peak_dbtp: val(audio, 'true_peak_dbtp'), tagli_di_parola: audio?.tolte?.length ?? null, riparazioni: audio?.riparazioni?.length ?? null, schede: props?.cards?.length ?? null, punch_in: props?.punchIns?.length ?? null, parole_sottotitolo: props?.words?.length ?? null },
    clips: linea, parole_tolte: audio?.tolte || [], controlli: { audio: audio?.controlli || [], video: video?.controlli || [] },
    schede: video?.schede || [], blocchi: video?.blocchi || { voluti: [], non_voluti: [] }, nero: video?.nero || [], lampi: video?.lampi || [],
  };
}
