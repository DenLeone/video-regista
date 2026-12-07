// 🎚️ Mix finale (4/12): la musica sotto la voce con un sidechain vero, dopo il render. Il render di Remotion esce senza musica
// (piano.musica.sidechain, src/comune.tsx MusicaSotto); qui ffmpeg prende la musica con la sua curva (livello, alzate nelle
// pause, ingresso 0,5 s, sfumata di 0,4 s che finisce con l'ultima parola: la stessa di src/volumi.ts),
// la abbassa con un compressore guidato dall'audio del render (la voce: attacco 5 ms, rilascio 250 ms, soglia morbida), la
// somma e chiude con un limiter a −1 dBTP (Style Guide 5.4), sovracampionato ×4 per prendere anche i picchi tra i campioni.
// Senza musica resta solo il limiter. Il video non si ricodifica (-c:v copy). Niente nomi nei log (repo pubblico).
// 7/12: gli SFX delle grafiche 3D (traccia a parte di scripts/ultron.mjs) passano nello stesso compressore della musica, così
// scendono anch'essi di 6–8 dB mentre parla; poi `loudnorm` porta il mix a −14 LUFS (Style Guide 5.4), in modo lineare
// (due passate: misura, poi un guadagno unico), solo se il mix è fuori di oltre 1 LU. Il limiter resta l'ultimo passo.

import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

// gli stessi numeri di src/volumi.ts (scripts/mix-finale.test.mjs controlla che restino uguali): qui gira node senza .ts
export const RAMPA = 0.3;
export const ALZATA = { min: 1.2, guadagno: 2, anticipo: 0.15 };
export const VUOTO = 0.4;
export const INGRESSO = 0.5, USCITA = 2;
export const SOTTO_VOCE = 0.4;
// «Voice-First» (Denis 7/12): voce a −14 LUFS (misurata con ebur128, poi una compressione leggera per le sillabe basse) e musica
// 21 dB sotto, col guadagno calcolato sulla sua loudness misurata. LIVELLO_MUSICA = la partenza per il brano a −18 LUFS (≈ −35)
export const VOCE_LUFS = -14, DISTACCO_MUSICA = 21;
export const LIVELLO_MUSICA = 0.141;
export const USCITA_VOCE = 0.4;
export const COMPRESSORE_VOCE = 'acompressor=threshold=0.1:ratio=2:attack=10:release=150:knee=4:makeup=1';
// 7/12 (Denis): più reattivo, la musica si toglie dalla prima sillaba (5 ms) e risale in modo naturale (250 ms)
export const SIDECHAIN = { attacco: 5, rilascio: 250, soglia: 0.05, rapporto: 3, ginocchio: 4 };
export const TRUE_PEAK = -1;
export const LUFS = -14, TOLLERANZA_LU = 1;

const n = (x) => +Number(x).toFixed(3);

// le pause lunghe tra due tratti parlati (alzate di src/volumi.ts)
export function alzate(parlato = [], min = ALZATA.min) {
  const out = [];
  for (let i = 1; i < parlato.length; i++) if (parlato[i][0] - parlato[i - 1][1] > min) out.push([parlato[i - 1][1], parlato[i][0]]);
  return out;
}

// la fine della musica col parlato (fineMusica di src/volumi.ts): l'ultima parola, mai dopo la fine del video
export const fineMusica = (parlato, totale) => Math.min(totale, parlato[parlato.length - 1][1]);

// guadagno della voce (dB) verso −14 LUFS, dalla loudness misurata del render (senza musica); entro −12/+20 dB
export const guadagnoVoce = (lufs) => +Math.max(-12, Math.min(20, VOCE_LUFS - lufs)).toFixed(2);
// volume della musica (0–0,5) che la mette DISTACCO_MUSICA dB sotto la voce, dalla sua loudness misurata
// la voce: guadagno verso −14, la compressione leggera, poi il ritocco (la compressione abbassa la loudness di 1–3 dB)
export const catenaVoce = (g1, g2 = 0) => `volume=${g1}dB,${COMPRESSORE_VOCE}${g2 ? `,volume=${g2}dB` : ''}`;
export const volumeMusicaMisurata = (lufs) => +Math.min(0.5, 10 ** ((VOCE_LUFS - DISTACCO_MUSICA - lufs) / 20)).toFixed(4);

// la curva della musica come espressione del filtro volume di ffmpeg (t = secondi dall'inizio del video): uguale a
// volumeMusica di src/volumi.ts con sidechain (livello × alzate, mai oltre 1, ingresso 0,5 s, zero dal taglio in poi).
// Le alzate non si sovrappongono (pause distinte), quindi la somma è uguale al massimo di volumi.ts
export function curvaMusica(m, totale) {
  // senza voce (7/12): niente taglio secco, sfuma negli ultimi USCITA secondi
  if (!m.parlato?.length) return `min(1,${n(m.volume)})*min(1,t/${INGRESSO})*max(0,min(1,(${n(totale)}-t)/${USCITA}))`;
  const fine = fineMusica(m.parlato, totale);
  const su = alzate(m.parlato).map(([a, b]) => `max(0,min(min((t-${n(a)})/${RAMPA},(${n(b - ALZATA.anticipo)}-t)/${RAMPA}),1))`);
  const livello = su.length ? `${n(m.volume)}*(1+${ALZATA.guadagno - 1}*(${su.join('+')}))` : `${n(m.volume)}`;
  return `lt(t,${n(fine)})*min(1,${livello})*min(1,t/${INGRESSO})*min(1,(${n(fine)}-t)/${USCITA_VOCE})`;
}

// il limiter tiene 0,5 dB sotto: la codifica AAC dopo rialza qualche picco (misurato: −1,5 → −0,8 senza margine)
const MARGINE_AAC = 0.5;
const LIMITER = `aresample=192000,alimiter=limit=${n(10 ** ((TRUE_PEAK - MARGINE_AAC) / 20))}:level=0:latency=1:attack=5:release=50,aresample=48000`;
const STEREO = 'aformat=sample_rates=48000:channel_layouts=stereo';

// argomenti di ffmpeg: video (con l'audio del render) → fuori. musica = { file, da, volume, parlato } o null.
// sfx = traccia .wav degli SFX (lunga quanto il video) o null: va sotto lo stesso compressore della musica.
// ripiego = true: niente compressore, musica fissa al 40% (−8 dB) sotto tutto (solo se il filtro vero non va)
// voce = la catena della voce (catenaVoce: guadagno, compressione leggera, guadagno di ritocco) o null, prima del sidechain
export function argomentiMix(video, fuori, { musica = null, sfx = null, totale = 0, voce = null, ripiego = false } = {}) {
  const testa = ['-y', '-v', 'error', '-i', video];
  const coda = ['-map', '0:v?', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', fuori];
  if (!musica && !sfx) return [...testa, '-filter_complex', `[0:a]${STEREO},${LIMITER}[a]`, ...coda];
  const s = SIDECHAIN;
  const ingressi = [...(musica ? ['-stream_loop', '-1', '-i', musica.file] : []), ...(sfx ? ['-i', sfx] : [])];
  const m = musica && `[1:a]atrim=start=${n(musica.da || 0)}:duration=${n(totale)},asetpts=PTS-STARTPTS,${STEREO},asetnsamples=n=480,`
    + `volume='${curvaMusica(musica, totale)}':eval=frame${ripiego ? `,volume=${SOTTO_VOCE}` : ''}`;
  const f = sfx && `[${musica ? 2 : 1}:a]${STEREO}`;
  // il «sotto»: musica, SFX, o tutti e due sommati
  const sotto = musica && sfx ? `${m}[m0];${f}[f0];[m0][f0]amix=inputs=2:duration=first:normalize=0` : (m || f);
  const v = voce ? `,${voce}` : '';
  const grafo = ripiego
    ? `[0:a]${STEREO}${v}[voce];${sotto}[giu];`
    : `[0:a]${STEREO}${v},asplit=2[voce][chiave];${sotto}[mus];`
      + `[mus][chiave]sidechaincompress=threshold=${s.soglia}:ratio=${s.rapporto}:attack=${s.attacco}:release=${s.rilascio}:knee=${s.ginocchio}:makeup=1[giu];`;
  return [...testa, ...ingressi, '-filter_complex', `${grafo}[voce][giu]amix=inputs=2:duration=first:normalize=0,${LIMITER}[a]`, ...coda];
}

// prima passata: misura il mix con ebur128 (integrata, soglia, LRA, true peak); il misuratore di loudnorm sbaglia sui
// file corti (10 s: −14,5 invece di −12,9). null se non si riesce
// filtro = la catena da misurare prima di ebur128 (la voce dopo guadagno e compressore)
export function misuraLoudness(file, { da = 0, durata = 0, filtro = '' } = {}) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...(da > 0 ? ['-ss', String(da)] : []), ...(durata > 0 ? ['-t', String(durata)] : []), '-i', file, '-map', '0:a:0', '-af', `${filtro ? `${filtro},` : ''}ebur128=peak=true`, '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const riassunto = (r.stderr || '').split('Summary:').pop();
  const num = (re) => Number(re.exec(riassunto)?.[1]);
  const x = { input_i: num(/I:\s*(-?[\d.]+) LUFS/), input_thresh: num(/I:[^\n]*\n\s*Threshold:\s*(-?[\d.]+)/), input_lra: num(/LRA:\s*(-?[\d.]+) LU/), input_tp: num(/Peak:\s*(-?[\d.]+)/) };
  return r.status === 0 && Object.values(x).every(Number.isFinite) ? x : null;
}

// seconda passata: guadagno lineare (linear=true con i valori misurati) verso −14 LUFS, poi il limiter
export function argomentiLoudnorm(video, fuori, x) {
  const ln = `loudnorm=I=${LUFS}:TP=${TRUE_PEAK}:LRA=50:measured_I=${x.input_i}:measured_TP=${x.input_tp}:measured_LRA=${x.input_lra}:measured_thresh=${x.input_thresh}:linear=true`;
  return ['-y', '-v', 'error', '-i', video, '-map', '0:v?', '-map', '0:a:0', '-af', `${ln},${LIMITER}`, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', fuori];
}

// −14 LUFS sul file già mixato; se è già dentro ±1 LU o qualcosa non va, resta com'era. Ritorna i LUFS di partenza o null
function normalizza(video, run, log) {
  const x = misuraLoudness(video);
  if (!x) return null;
  if (Math.abs(+x.input_i - LUFS) <= TOLLERANZA_LU) return +x.input_i;
  const tmp = video.replace(/(\.mp4|\.mov)?$/i, '.lufs$1');
  try {
    run('ffmpeg', argomentiLoudnorm(video, tmp, x));
    fs.renameSync(tmp, video);
    log(`mix finale: loudnorm da ${(+x.input_i).toFixed(1)} a ${LUFS} LUFS`);
    return +x.input_i;
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    log(`mix finale: loudnorm non riuscito (uscita ${e.status ?? '?'}), resta il mix col limiter`);
    return null;
  }
}

/** Mixa sul posto. deps: run(cmd, args), log. Ritorna 'sidechain', 'ripiego', 'limiter' o null (video lasciato com'era) */
export function mixFinale(video, { musica = null, sfx = null, totale = 0, run, log, misura = misuraLoudness }) {
  const tmp = video.replace(/(\.mp4)?$/i, '.mix.mp4');
  if (sfx && !fs.existsSync(sfx)) sfx = null;
  // Voice-First: prima la voce (il render è senza musica), poi il pezzo di musica che va sotto; se una misura non riesce, i valori di partenza
  const ok = (x) => x && Number.isFinite(+x.input_i) && +x.input_i > -70;
  const mv = misura(video);
  let voce = null, g = null;
  if (ok(mv)) {
    g = guadagnoVoce(+mv.input_i);
    const dopo = misura(video, { filtro: catenaVoce(g) });
    const ritocco = ok(dopo) ? +Math.max(-6, Math.min(6, VOCE_LUFS - +dopo.input_i)).toFixed(2) : 0;
    voce = catenaVoce(g, ritocco);
    g = +(g + ritocco).toFixed(2);
  }
  if (musica && musica.parlato?.length) {
    const mm = misura(musica.file, { da: musica.da || 0, durata: totale });
    if (mm && +mm.input_i > -70) musica = { ...musica, volume: volumeMusicaMisurata(+mm.input_i) };
  }
  if (voce != null || musica) log(`mix finale: voce ${g != null ? `${g > 0 ? '+' : ''}${g} dB verso ${VOCE_LUFS} LUFS` : 'non misurata'}${musica?.parlato?.length ? `, musica a ${musica.volume} (${DISTACCO_MUSICA} dB sotto la voce)` : ''}`);
  for (const ripiego of musica || sfx ? [false, true] : [false]) {
    try {
      run('ffmpeg', argomentiMix(video, tmp, { musica, sfx, totale, voce, ripiego }));
      fs.renameSync(tmp, video);
      const come = !musica && !sfx ? 'limiter' : ripiego ? 'ripiego' : 'sidechain';
      const cosa = [musica && 'musica', sfx && 'SFX'].filter(Boolean).join(' e ');
      log(`mix finale: ${come === 'sidechain' ? `${cosa} con sidechain sulla voce + ` : come === 'ripiego' ? `${musica ? 'musica fissa a −8 dB' : 'SFX'} senza sidechain (non riuscito) + ` : ''}limiter ${TRUE_PEAK} dBTP`);
      normalizza(video, run, log);
      return come;
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      // solo il codice d'uscita: il messaggio di ffmpeg ha i percorsi, cioè il nome del video (repo pubblico)
      log(`mix finale${ripiego ? ' (ripiego)' : ''} non riuscito (uscita ${e.status ?? '?'})`);
    }
  }
  return null;
}
