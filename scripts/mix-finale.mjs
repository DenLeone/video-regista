// 🎚️ Mix finale (4/12): la musica sotto la voce con un sidechain vero, dopo il render. Il render di Remotion esce senza musica
// (piano.musica.sidechain, src/comune.tsx MusicaSotto); qui ffmpeg prende la musica con la sua curva (livello, alzate nelle
// pause, ingresso 0,2 s, Music Vacuum Drop prima della frase finale, taglio 1,5 s prima della fine: la stessa di src/volumi.ts),
// la abbassa con un compressore guidato dall'audio del render (la voce: attacco 30 ms, rilascio 350 ms, soglia morbida), la
// somma e chiude con un limiter a −1 dBTP (Style Guide 5.4), sovracampionato ×4 per prendere anche i picchi tra i campioni.
// Senza musica resta solo il limiter. Il video non si ricodifica (-c:v copy). Niente nomi nei log (repo pubblico).

import fs from 'node:fs';

// gli stessi numeri di src/volumi.ts (scripts/mix-finale.test.mjs controlla che restino uguali): qui gira node senza .ts
export const RAMPA = 0.3;
export const ALZATA = { min: 1.2, guadagno: 2, anticipo: 0.15 };
export const VUOTO = 0.4;
export const SOTTO_VOCE = 0.4;
export const SIDECHAIN = { attacco: 30, rilascio: 350, soglia: 0.05, rapporto: 3, ginocchio: 4 };
export const TRUE_PEAK = -1;

const n = (x) => +Number(x).toFixed(3);

// le pause lunghe tra due tratti parlati (alzate di src/volumi.ts)
export function alzate(parlato = [], min = ALZATA.min) {
  const out = [];
  for (let i = 1; i < parlato.length; i++) if (parlato[i][0] - parlato[i - 1][1] > min) out.push([parlato[i - 1][1], parlato[i][0]]);
  return out;
}

// la curva della musica come espressione del filtro volume di ffmpeg (t = secondi dall'inizio del video): uguale a
// volumeMusica di src/volumi.ts con sidechain (livello × alzate, mai oltre 1, ingresso 0,2 s, zero dal taglio in poi).
// Le alzate non si sovrappongono (pause distinte), quindi la somma è uguale al massimo di volumi.ts
export function curvaMusica(m, totale, vuoto) {
  const stop = vuoto != null ? Math.min(vuoto - VUOTO, totale - 1.5) : totale - 1.5;
  const su = alzate(m.parlato).map(([a, b]) => `max(0,min(min((t-${n(a)})/${RAMPA},(${n(b - ALZATA.anticipo)}-t)/${RAMPA}),1))`);
  const livello = su.length ? `${n(m.volume)}*(1+${ALZATA.guadagno - 1}*(${su.join('+')}))` : `${n(m.volume)}`;
  return `lt(t,${n(stop)})*min(1,${livello})*min(1,t/0.2)`;
}

// il limiter tiene 0,5 dB sotto: la codifica AAC dopo rialza qualche picco (misurato: −1,5 → −0,8 senza margine)
const MARGINE_AAC = 0.5;
const LIMITER = `aresample=192000,alimiter=limit=${n(10 ** ((TRUE_PEAK - MARGINE_AAC) / 20))}:level=0:latency=1:attack=5:release=50,aresample=48000`;
const STEREO = 'aformat=sample_rates=48000:channel_layouts=stereo';

// argomenti di ffmpeg: video (con l'audio del render) → fuori. musica = { file, da, volume, parlato } o null.
// ripiego = true: niente compressore, musica fissa al 40% (−8 dB) sotto tutto (solo se il filtro vero non va)
export function argomentiMix(video, fuori, { musica = null, totale = 0, vuoto, ripiego = false } = {}) {
  const testa = ['-y', '-v', 'error', '-i', video];
  const coda = ['-map', '0:v?', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', fuori];
  if (!musica) return [...testa, '-filter_complex', `[0:a]${STEREO},${LIMITER}[a]`, ...coda];
  const s = SIDECHAIN;
  const m = `[1:a]atrim=start=${n(musica.da || 0)}:duration=${n(totale)},asetpts=PTS-STARTPTS,${STEREO},asetnsamples=n=480,`
    + `volume='${curvaMusica(musica, totale, vuoto)}':eval=frame${ripiego ? `,volume=${SOTTO_VOCE}` : ''}`;
  const grafo = ripiego
    ? `[0:a]${STEREO}[voce];${m}[giu];`
    : `[0:a]${STEREO},asplit=2[voce][chiave];${m}[mus];`
      + `[mus][chiave]sidechaincompress=threshold=${s.soglia}:ratio=${s.rapporto}:attack=${s.attacco}:release=${s.rilascio}:knee=${s.ginocchio}:makeup=1[giu];`;
  return [...testa, '-stream_loop', '-1', '-i', musica.file, '-filter_complex', `${grafo}[voce][giu]amix=inputs=2:duration=first:normalize=0,${LIMITER}[a]`, ...coda];
}

/** Mixa sul posto. deps: run(cmd, args), log. Ritorna 'sidechain', 'ripiego', 'limiter' o null (video lasciato com'era) */
export function mixFinale(video, { musica = null, totale = 0, vuoto, run, log }) {
  const tmp = video.replace(/(\.mp4)?$/i, '.mix.mp4');
  for (const ripiego of musica ? [false, true] : [false]) {
    try {
      run('ffmpeg', argomentiMix(video, tmp, { musica, totale, vuoto, ripiego }));
      fs.renameSync(tmp, video);
      const come = !musica ? 'limiter' : ripiego ? 'ripiego' : 'sidechain';
      log(`mix finale: ${come === 'sidechain' ? 'musica con sidechain sulla voce + ' : come === 'ripiego' ? 'musica fissa a −8 dB (sidechain non riuscito) + ' : ''}limiter ${TRUE_PEAK} dBTP`);
      return come;
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      // solo il codice d'uscita: il messaggio di ffmpeg ha i percorsi, cioè il nome del video (repo pubblico)
      log(`mix finale${ripiego ? ' (ripiego)' : ''} non riuscito (uscita ${e.status ?? '?'})`);
    }
  }
  return null;
}
