// 🎞️ Finishing pellicola (Denis 7/12): eccezione VOLUTA alla regola «NO COLOR CORRECTION» e alla Style Guide 5.1, solo per
// gli stili Cinematico e Ultra (spento negli altri), o dove il brief (o lo stile su misura) dice «Film look: sì». «Film look: no» lo spegne.
// Si applica al girato quando si tagliano i pezzi (filtroColore in regista.mjs), dopo la conversione tecnica e il look dello stile:
// sottotitoli, titoli e grafiche si disegnano dopo e restano coi loro colori esatti (Style Guide 3–4).
// Catena (tutta CPU, esce in yuv420p 8 bit: va bene per x264 e per h264_nvenc):
// 1. LUT di stampa (.cube in lut/film/, es. Kodak 2383) mescolata all'originale con `intensita` (nel blend «normal» l'opacità
//    pesa il PRIMO ingresso: prima la LUT, poi l'originale); senza file .cube si salta
//    e i colori restano quelli del girato;
// 2. halation: alte luci estratte, tinte di rosso-arancio, sfocate e sommate in «screen» a bassa opacità;
// 3. grana 35 mm: rumore gaussiano che cambia a ogni fotogramma, solo sulla luminanza (crominanza intatta: gli incarnati
//    non si sporcano di puntini colorati) e debole, per non mangiare bitrate.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { perFiltro } from './colore.mjs';

export const CARTELLA_LUT_FILM = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lut', 'film');
export const FILM = {
  stili: ['cinematico', 'ultra'],
  intensita: 0.5,                                   // quanto della LUT di stampa (0–1)
  halation: { soglia: 0.8, sigma: 16, opacita: 0.18 },
  // forza del rumore sulla luminanza (noise c0s). 3 = deviazione ~1,6 livelli che arriva intatta nel finale a 20 Mbps; a 4
  // il finale non la regge (2,3 → 1,6) e la grana ruba bit al dettaglio (misurato 7/12)
  grana: 3,
};

const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

// «Film look: …» nel testo: null se non c'è; { acceso, intensita?, lut? } se c'è
export function leggiFilm(testo = '') {
  const m = /film\s*look\s*:\s*([^\n.;]*)/i.exec(testo);
  if (!m) return null;
  const v = norm(m[1]);
  if (/^(no|off|spento|niente)\b/.test(v)) return { acceso: false };
  const p = /(\d{1,3})\s*%/.exec(v);
  const nome = v.replace(/^(si|on|acceso)\b[\s,]*/, '').replace(/,?\s*(intensita\s*)?\d{1,3}\s*%/, '').trim();
  return { acceso: true, ...(p ? { intensita: Math.min(1, Number(p[1]) / 100) } : {}), ...(nome ? { lut: nome } : {}) };
}

// la LUT di stampa: quella che ha il nome chiesto («Film look: kodak»), se no la prima in ordine; null se la cartella è vuota
export function trovaLutFilm(cartella = CARTELLA_LUT_FILM, nome = '') {
  let tutte = [];
  try { tutte = fs.readdirSync(cartella).filter((f) => /\.cube$/i.test(f)).sort(); } catch { return null; }
  const voluta = nome ? tutte.find((f) => norm(f).includes(norm(nome).replace(/\s+/g, ''))) || tutte.find((f) => norm(f).replace(/[_-]/g, ' ').includes(norm(nome))) : null;
  const f = voluta || tutte[0];
  return f ? path.join(cartella, f) : null;
}

// il brief vince sullo stile su misura, che vince sull'elenco degli stili; null = spento
export function sceltaFilm({ stile = '', brief = '', testoStile = '', cartella = CARTELLA_LUT_FILM } = {}) {
  const chiesto = leggiFilm(brief) || leggiFilm(testoStile);
  const acceso = chiesto ? chiesto.acceso : FILM.stili.includes(norm(stile));
  if (!acceso) return null;
  return { lut: trovaLutFilm(cartella, chiesto?.lut), intensita: chiesto?.intensita ?? FILM.intensita };
}

// il pezzo di filtergraph (dentro un -vf: un ingresso, un'uscita), da mettere dopo i colori del pezzo
export function filtroFilm({ lut = null, intensita = FILM.intensita, halation = FILM.halation, grana = FILM.grana } = {}) {
  const h = halation;
  const parti = ['format=gbrp'];
  if (lut && intensita > 0) {
    parti.push(`split=2[fo][fl0];[fl0]lut3d=file='${perFiltro(lut)}':interp=tetrahedral[fl];[fl][fo]blend=all_mode=normal:all_opacity=${+intensita.toFixed(2)}`);
  }
  parti.push(`split=2[ho][hl0];[hl0]curves=all='0/0 ${h.soglia}/0 1/1',colorchannelmixer=rr=1:gg=0.35:bb=0.12,gblur=sigma=${h.sigma}[hl];[ho][hl]blend=all_mode=screen:all_opacity=${h.opacita}`);
  parti.push('format=yuv420p');
  if (grana > 0) parti.push(`noise=c0s=${grana}:c0f=t`);
  return parti.join(',');
}
