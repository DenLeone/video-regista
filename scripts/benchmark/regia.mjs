// 🧪 Benchmark della regia su materiale tutto finto (voce sintetica con verità nota): taglio del parlato, giunti, mix, grafica.
// Niente rete, Drive, AI o Chromium. Uso: node scripts/benchmark/regia.mjs [--stile=blackden-v1] [--json]
// `motore` prende il piano e la voce e ridà { clips, pcm, sync }: così la catena vecchia e quella nuova si misurano con lo stesso metro.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { misuraLoudness, mixFinale } from '../mix-finale.mjs';
import { cuciControllata, scartoAV, taglioControllato } from '../qa-audio.mjs';
import { leggiVoce } from '../taglio-fine.mjs';
import { masterVoce } from '../voce-montata.mjs';
import { adattaRegiaAParametricReel, caricaStileProduzione } from '../stili/adatta-regia.mjs';
import { comeVideo, FPS, leggiPcm, montaDiscorso, preparaMateriale, pulisci, suonaComeRemotion } from './catena.mjs';
import { giuntiDi, misuraTaglio, salti, scartoSync } from './misure.mjs';
import { caso, scriviWav, SR } from './voce-finta.mjs';

export const SCENARI = { pulita: {}, stanza: { fondoDb: -54, soffio: 0.12 }, ronzio: { ronzioDb: -46 }, trascrizione: { sfasa: 0.09, soffio: 0.12 } };
export const SEMI = [7, 11, 23];

export const motoreAttuale = ({ piano, pcm }) => ({ clips: piano.clips, pcm: suonaComeRemotion(piano.clips, pcm), sync: scartoSync(piano.clips, FPS) });

/** taglio fine, giunti cuciti e controllo con riparazione (stile eterno-v1) */
export const motoreFine = ({ piano, dir, analisi }) => {
  const wav = path.join(dir, 'voce.wav'), { clips } = taglioControllato(piano, { 'voce.wav': { pcm: leggiVoce(wav), parole: analisi.sorgenti[0].parole } }).piano;
  return { clips, pcm: cuciControllata(clips, () => wav).pcm, sync: scartoAV(clips, FPS) };
};
export const masterFine = (wav) => { masterVoce(wav, `${wav}.m.wav`); fs.renameSync(`${wav}.m.wav`, wav); };

export async function benchParlato(motore = motoreAttuale, { semi = SEMI, scenari = SCENARI } = {}) {
  const righe = [];
  for (const [nome, opz] of Object.entries(scenari)) {
    const somma = { parole: 0, mozzate: 0, sparite: 0, intrusi: 0, scarti: 0, scartiRimasti: 0, mozzateMs: 0, pausaMax: 0, pauseOltre036: 0, clic: 0, sync: 0, durata: 0 };
    for (const seme of semi) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));
      try {
        const m = preparaMateriale(dir, undefined, { ...opz, seme }), piano = montaDiscorso(m.analisi);
        const r = await motore({ piano, pcm: m.verita.pcm, dir, analisi: m.analisi }), t = misuraTaglio(r.clips, m.verita.parole), s = salti(r.pcm, giuntiDi(r.clips));
        for (const k of ['parole', 'mozzate', 'sparite', 'intrusi', 'scarti', 'scartiRimasti', 'pauseOltre036', 'durata']) somma[k] = +(somma[k] + t[k]).toFixed(2);
        for (const k of ['mozzateMs', 'pausaMax']) somma[k] = Math.max(somma[k], t[k]);
        somma.clic += s.n; somma.sync = Math.max(somma.sync, r.sync);
      } finally { pulisci(dir); }
    }
    righe.push({ scenario: nome, ...somma });
  }
  return righe;
}

/** livello (dBFS RMS) della banda sotto 60 Hz, con ffmpeg */
export function bassi(file) {
  const e = execFileSync('bash', ['-c', 'ffmpeg -hide_banner -nostats -i "$1" -af "lowpass=f=60:p=2,lowpass=f=60:p=2,astats=measure_perchannel=none:measure_overall=RMS_level" -f null - 2>&1', '_', file], { encoding: 'utf8' });
  return Number(/RMS level dB: (-?[\d.]+)/.exec(e)?.[1]);
}
/** Mix: voce troppo piano, voce che satura, musica troppo alta, rimbombo in basso */
export async function benchMix({ musicaVolume = 0.35, prepara = null, mix = mixFinale } = {}) {
  const righe = [], casi = { 'voce a -26 LUFS': { gain: 0.42 }, 'voce oltre 0 dBTP': { gain: 5 }, 'musica troppo alta': { gain: 1, musica: 1 }, 'rimbombo a 40 Hz': { gain: 1, rombo: 0.05 } };
  for (const [nome, c] of Object.entries(casi)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));
    try {
      const m = preparaMateriale(dir), piano = montaDiscorso(m.analisi), pcm = suonaComeRemotion(piano.clips, m.verita.pcm).map((v, i) => v * c.gain + (c.rombo ? c.rombo * Math.sin(2 * Math.PI * 40 * i / SR) : 0));
      const wav = path.join(dir, 'monta.wav'), mp4 = path.join(dir, 'v.mp4'), totale = pcm.length / SR;
      scriviWav(wav, pcm);
      if (prepara) await prepara(wav);
      comeVideo(wav, mp4, totale);
      let musica = null;
      if (c.musica) {
        const r = caso(5), n = SR * 8, mu = new Float32Array(n);
        for (let i = 0; i < n; i++) mu[i] = 0.35 * (Math.sin(2 * Math.PI * 110 * i / SR) + 0.6 * Math.sin(2 * Math.PI * 277 * i / SR)) * (0.7 + 0.3 * Math.sin(i / SR * 6)) + (r() - 0.5) * 0.02;
        musica = { file: path.join(dir, 'musica.wav'), da: 0, volume: musicaVolume, parlato: [[0.1, totale - 0.4]] };
        scriviWav(musica.file, mu);
      }
      mix(mp4, { musica, totale, run: (cmd, a) => execFileSync(cmd, a, { stdio: 'pipe' }), log: () => {} });
      const l = misuraLoudness(mp4), fine = leggiPcm(mp4).slice(-Math.round(0.002 * SR)).reduce((x, v) => Math.max(x, Math.abs(v)), 0);
      righe.push({ caso: nome, lufs: l?.input_i, truePeak: l?.input_tp, bassiDb: +bassi(mp4).toFixed(1), ultimi2msDb: +(20 * Math.log10(fine + 1e-6)).toFixed(1) });
    } finally { pulisci(dir); }
  }
  return righe;
}

/** Un piano finto con due schede, una corta e una lunga di testo: quanto restano, quanto si muove la camera, quante grafiche */
export const PIANO_GRAFICA = {
  fps: 30, clips: Array.from({ length: 10 }, (_, i) => ({ file: `seg_${i}.mp4`, start: 0, end: 6, orient: 'v', audio: { file: 'voce.wav', start: i * 7 } })),
  parole: Array.from({ length: 150 }, (_, i) => ({ at: +(i * 0.4).toFixed(2), dur: 0.3, w: `parola${i}` })),
  viso: Array.from({ length: 60 }, (_, i) => [i, 0.5, 0.42, 0.18]),
  keywords: [{ word: 'LAMPADA FINTA', at: 0, dur: 2.4, gancio: true }, { word: '45 €', at: 8, dur: 2, note: 'prezzo di listino', ruolo: 'prova' }, { word: 'ORO', at: 12, dur: 2 }, { word: '9 ORE', at: 20, dur: 2, note: 'di luce', ruolo: 'prova' }, { word: 'BELLA', at: 30, dur: 2 }, { word: 'MAGIA', at: 36, dur: 2 }],
  schede: [{ at: 40, dur: 6, titolo: 'Che cosa dice la confezione', sintesi: 'Luce regolabile, base in metallo, cavo da un metro e mezzo, garanzia di due anni, nessuna app da installare', ruolo: 'prova' }],
};
export function benchGrafica(slug) {
  const { style } = caricaStileProduzione(slug), { props } = adattaRegiaAParametricReel({ piano: structuredClone(PIANO_GRAFICA), style, regia: {} });
  const dur = props.cards.map((c) => c.endSec - c.startSec), m = props.style.motion;
  return { stile: slug, zoomMax: Math.max(m.pushInZoom ?? 1, props.punchIns.length ? m.punchInZoom : 1, ...m.jumpCutZooms.filter(() => m.pushInZoom == null)), punchIn: props.punchIns.length, schede: props.cards.length, schedaPiuCorta: +Math.min(...dur).toFixed(1), schedaPiuLunga: +Math.max(...dur).toFixed(1), parolePerSottotitolo: props.words.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d, stile = arg('stile', 'blackden-v1');
  const fine = Boolean(caricaStileProduzione(stile).style.parlato?.fine);
  const esito = { parlato: await benchParlato(fine ? motoreFine : motoreAttuale), mix: await benchMix(fine ? { prepara: masterFine } : {}), grafica: benchGrafica(stile) };
  if (process.argv.includes('--json')) console.log(JSON.stringify(esito, null, 1));
  else { console.table(esito.parlato); console.table(esito.mix); console.table([esito.grafica]); }
}
