// Modalità esplicita `solo_sottotitoli: true` (default false):
// - bypassa analisi B-roll, tagli, zoom/crop/pan, AI regia, musica/SFX e grafiche invasive;
// - preserva video e audio originali intatti al 100%;
// - applica solo trascrizione + sottotitoli rispettando font, colori, ombre, animazioni e safe zone dello stile scelto.
// Modulo puro Node.js (zero dipendenze esterne: compatibile con `app:check`).

import path from 'node:path';
import { HDR, filtroTecnico } from './colore.mjs';
import { QUALITA } from './qualita.mjs';

const AUDIO_MP4_COMPAT = new Set(['aac', 'mp3', 'ac3', 'eac3', 'alac', 'opus']);
const TAG_709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

/**
 * Legge il flag booleano `solo_sottotitoli` (default false) dall'ambiente.
 */
export function isSoloSottotitoli(env = process.env) {
  const raw = env?.SOLO_SOTTOTITOLI;
  if (raw === true) return true;
  if (raw === false || raw == null) return false;
  return /^(1|true|si|sì|yes|on)$/i.test(String(raw).trim());
}

/**
 * Costruisce `regia` e `piano` per `solo_sottotitoli: true`:
 * - nessuna clip tagliata (ogni sorgente video resta 0 -> durata);
 * - nessuno zoom, punch-in, B-roll, microPush, zoomConcetti, SFX, musica o card;
 * - parole trascritte mappate sui timestamp esatti del video.
 */
export function costruisciPianoSoloSottotitoli({
  sorgenti = [],
  fps = 30,
  nome = 'Video',
  stileSuMisura = null,
} = {}) {
  const video = (sorgenti || []).filter((s) => s && s.tipo === 'video' && Number(s.durata) > 0);
  if (!video.length) throw new Error('solo_sottotitoli: nessun video trovato');

  const clips = [];
  const parole = [];
  let offset = 0;

  for (const s of video) {
    const dur = +Number(s.durata).toFixed(3);
    clips.push({
      file: s.file,
      sorgente: s.id,
      start: 0,
      end: dur,
      orient: s.orient === 'h' ? 'h' : 'v',
      punch: false,
      broll: false,
      muto: false,
      volume: 1,
      ...(s.driveId ? { driveId: s.driveId } : {}),
    });

    for (const p of Array.isArray(s.parole) ? s.parole : []) {
      const w = String(p?.w ?? p?.text ?? '').trim();
      const start = Number(p?.s ?? p?.at ?? p?.startSec);
      const end = Number(p?.e ?? (p?.dur != null ? start + Number(p.dur) : p?.endSec));
      if (!w || !Number.isFinite(start) || start < 0 || start >= dur) continue;
      const fine = Number.isFinite(end) && end > start ? Math.min(dur, end) : Math.min(dur, start + 0.25);
      parole.push({
        w,
        at: +(offset + start).toFixed(3),
        dur: +Math.max(0.06, fine - start).toFixed(3),
      });
    }
    offset += dur;
  }

  const testo = parole.map((p) => p.w).join(' ');
  const regia = {
    titolo: nome,
    soggetto: '',
    soloSottotitoli: true,
    sequenza: clips.map((c) => ({ file: c.file, start: c.start, end: c.end })),
    keywords: [],
    flickers: [],
    note: 'Modalità solo sottotitoli: video e audio originali intatti al 100%',
  };

  const piano = {
    titolo: nome,
    soloSottotitoli: true,
    fps: Number(fps) || 30,
    clips,
    parole,
    testo,
    keywords: [],
    flickers: [],
    schede: [],
    schermate: [],
    icone: [],
    moduli: [],
    sovrapposti: [],
    microPush: false,
    zoomConcetti: false,
    sfx: false,
    lampo: false,
    hollywood: false,
    note: 'Solo sottotitoli: video e audio originali intatti al 100% (nessun taglio, B-roll, zoom o crop)',
    ...(stileSuMisura?.grafica ? { grafica: sanitizzaGraficaSoloSottotitoli(stileSuMisura.grafica) } : {}),
  };

  return { regia, piano };
}

/**
 * Conserva font, colori, ombre, animazioni e safe zone dei sottotitoli di uno stile `Stili/<stile>/`,
 * rimuovendo effetti sul girato (look colore, vignetta, cornici, musica, chiusura).
 */
export function sanitizzaGraficaSoloSottotitoli(grafica = {}) {
  return {
    ...grafica,
    look: 'nessuno',
    biancoNero: 'no',
    vignetta: 0,
    fumo: false,
    rivela: false,
    tessere: false,
    dietro: false,
    chiusura: false,
    firma: '',
    musica: undefined,
    pellicola: undefined,
    cornicePellicola: undefined,
  };
}

/**
 * Genera gli argomenti ffmpeg per portare il video originale in `public/media/` in modalità `solo_sottotitoli`:
 * - ZERO crop, ZERO zoom, ZERO scale, ZERO LUT/look, ZERO alterazione audio;
 * - se già MP4 H.264 8-bit CFR non HDR → remux lossless (`-c copy`), 100% bit-exact;
 * - se VFR / 10-bit / HDR / HEVC / ProRes → transcode tecnico conservativo senza ritagli né zoom,
 *   con `-c:a copy` quando l'audio è già compatibile MP4.
 */
export function comandiVideoSoloSottotitoli(sorgente, out, { fps = 30 } = {}) {
  const ext = path.extname(String(sorgente.originale || '')).toLowerCase();
  const codec = String(sorgente.preventivo?.codec || sorgente.codec || '').toLowerCase();
  const pix = String(sorgente.colore?.pix || '').toLowerCase();
  const vfr = Boolean(sorgente.preventivo?.vfr || sorgente.vfr);
  const dieciBit = Boolean(sorgente.preventivo?.dieciBit || /10|12|p010|p016/.test(pix));
  const hdr = Boolean(sorgente.colore?.trc && HDR.includes(sorgente.colore.trc));
  const audioCodec = String(sorgente.audioCodec || '').toLowerCase();

  const videoCompatibile = ext === '.mp4' && codec === 'h264' && !vfr && !dieciBit && !hdr && (!pix || pix === 'yuv420p');
  const audioCopia = !sorgente.haAudio || !audioCodec || AUDIO_MP4_COMPAT.has(audioCodec);

  if (videoCompatibile && audioCopia) {
    return {
      modalita: 'copy',
      args: ['-y', '-v', 'error', '-i', sorgente.originale, '-map', '0:v:0', ...(sorgente.haAudio ? ['-map', '0:a:0?'] : ['-an']), '-c', 'copy', '-movflags', '+faststart', out],
    };
  }

  const filtri = [];
  if (hdr) filtri.push(filtroTecnico(sorgente.colore));
  else if (dieciBit) filtri.push('format=yuv420p');
  if (vfr) filtri.push(`fps=${fps}`, 'setpts=PTS-STARTPTS');

  const args = ['-y', '-v', 'error', '-i', sorgente.originale, '-map', '0:v:0'];
  if (sorgente.haAudio) args.push('-map', '0:a:0?');
  else args.push('-an');

  if (filtri.length) args.push('-vf', filtri.join(','));
  args.push(
    '-max_muxing_queue_size', '1024',
    '-threads', '2',
    '-c:v', 'libx264',
    '-preset', QUALITA.masterPreset,
    '-crf', QUALITA.masterCrf,
    '-pix_fmt', 'yuv420p',
    ...TAG_709,
  );
  if (sorgente.haAudio) {
    if (audioCopia) args.push('-c:a', 'copy');
    else args.push('-c:a', 'aac', '-b:a', QUALITA.masterAudio);
  }
  args.push('-movflags', '+faststart', out);
  return { modalita: 'transcode-conservativo', args };
}
