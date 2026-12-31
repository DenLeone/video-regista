// 📏 Misure del parlato montato contro la verità della voce finta. Tutto in secondi della sorgente o della linea del tempo.
import { SR } from './voce-finta.mjs';

const tagliClip = (clips) => { let t = 0; return clips.map((c) => { const d = c.end - c.start, r = { t, d, da: c.audio.start, a: c.audio.start + d }; t += d; return r; }); };
const coperto = (tr, s, e) => tr.reduce((x, c) => x + Math.max(0, Math.min(c.a, e) - Math.max(c.da, s)), 0);

export function misuraTaglio(clips, parole, { tolleranza = 0.01 } = {}) {
  const tr = tagliClip(clips);
  const buone = parole.filter((p) => !p.scarto), scarti = parole.filter((p) => p.scarto);
  const persa = (p) => p.e - p.s - Math.min(p.e - p.s, coperto(tr, p.s, p.e));
  const mozzate = buone.filter((p) => persa(p) > tolleranza && persa(p) < (p.e - p.s) * 0.5), sparite = buone.filter((p) => persa(p) >= (p.e - p.s) * 0.5);
  const intrusi = parole.filter((p) => persa(p) >= (p.e - p.s) * 0.5 && p.e - p.s - persa(p) > 0.015);
  const rimasti = scarti.filter((p) => persa(p) < (p.e - p.s) * 0.5);
  // pause vere sulla linea del tempo: vuoto tra la fine di una parola e l'inizio della successiva
  const sulTempo = [];
  for (const c of tr) for (const p of parole) { const s = Math.max(p.s, c.da), e = Math.min(p.e, c.a); if (e - s > 0.02) sulTempo.push([c.t + s - c.da, c.t + e - c.da]); }
  sulTempo.sort((a, b) => a[0] - b[0]);
  const pause = [];
  for (let i = 1; i < sulTempo.length; i++) pause.push(sulTempo[i][0] - sulTempo[i - 1][1]);
  return { parole: buone.length, mozzate: mozzate.length, sparite: sparite.length, scarti: scarti.length, scartiRimasti: rimasti.length, intrusi: intrusi.length,
    mozzateMs: Math.round(1000 * mozzate.reduce((m, p) => Math.max(m, persa(p)), 0)), pausaMax: +Math.max(0, ...pause).toFixed(3), pauseOltre036: pause.filter((x) => x > 0.36).length, clip: clips.length, durata: +tr.reduce((t, c) => t + c.d, 0).toFixed(2) };
}
/** Scarto massimo tra audio e immagine, in fotogrammi: il video si taglia al punto esatto, l'audio parte dove dice il motore */
export const scartoSync = (clips, fps, esatto = false) => +Math.max(0, ...clips.map((c) => (esatto ? 0 : Math.abs(Math.round(c.audio.start * fps) / fps - c.audio.start) * fps))).toFixed(2);
/** Salti ai giunti: differenza tra campioni vicini al giunto oltre 4 volte quella tipica dei 20 ms intorno, e sopra −50 dBFS. Dà quanti e il peggiore in dBFS */
export function salti(pcm, giunti, sr = SR) {
  let n = 0, peggio = 0;
  for (const t of giunti) {
    const c = Math.round(t * sr), da = Math.max(1, c - Math.round(0.001 * sr)), a = Math.min(pcm.length - 1, c + Math.round(0.001 * sr));
    let m = 0; for (let i = da; i <= a; i++) m = Math.max(m, Math.abs(pcm[i] - pcm[i - 1]));
    const vicino = []; for (let i = Math.max(1, c - Math.round(0.012 * sr)); i < Math.min(pcm.length, c + Math.round(0.012 * sr)); i++) if (i < da || i > a) vicino.push(Math.abs(pcm[i] - pcm[i - 1]));
    vicino.sort((x, y) => x - y);
    const tipico = vicino[Math.floor(vicino.length * 0.99)] || 0;
    if (m > 10 ** (-50 / 20) && m > 1.5 * tipico) { n++; peggio = Math.max(peggio, m); }
  }
  return { n, peggioDb: peggio ? +(20 * Math.log10(peggio)).toFixed(1) : null };
}
export function giuntiDi(clips) { let t = 0; const g = []; clips.forEach((c, i) => { t += c.end - c.start; if (i < clips.length - 1) g.push(t); }); return g; }
