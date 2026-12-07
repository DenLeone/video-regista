// 🎞️ Finishing pellicola (Denis 7/12): eccezione VOLUTA alla regola «NO COLOR CORRECTION» e alla Style Guide 5.1, solo per
// gli stili Cinematico e Ultra (spento negli altri), o dove il brief (o lo stile su misura) dice «Film look: sì». «Film look: no» lo spegne.
// Si applica al girato quando si tagliano i pezzi (filtroColore in regista.mjs), dopo la conversione tecnica e il look dello stile:
// sottotitoli, titoli e grafiche si disegnano dopo e restano coi loro colori esatti (Style Guide 3–4).
// Catena (tutta CPU, esce in yuv420p 8 bit: va bene per x264 e per h264_nvenc):
// 1. LUT di stampa (.cube dalla cartella LUT di Drive, accanto a Suoni; lut/film/ solo se Drive non risponde) mescolata all'originale con `intensita` (nel blend «normal» l'opacità
//    pesa il PRIMO ingresso: prima la LUT, poi l'originale); senza file .cube si salta
//    e i colori restano quelli del girato;
// 2. halation: alte luci estratte, tinte di rosso-arancio, sfocate e sommate in «screen» a bassa opacità;
// 3. grana 35 mm: rumore gaussiano che cambia a ogni fotogramma, solo sulla luminanza (crominanza intatta: gli incarnati
//    non si sporcano di puntini colorati) e debole, per non mangiare bitrate.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIR_ASSETS } from './cartelle.mjs';
import { perFiltro } from './colore.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// LUT su Drive (Denis 7/12): `LUT` accanto a `Suoni`, con sottocartelle; i file .cube non stanno nel repo pubblico
export const DIR_LUT = process.env.DIR_LUT || `${DIR_ASSETS}/LUT`;
export const CACHE_LUT = path.join(ROOT, '.cache', 'lut');            // tra un render e l'altro (in Actions: «Cache LUT»)
export const CARTELLA_LUT_FILM = path.join(ROOT, 'lut', 'film');      // riserva se Drive non risponde
// senza un nome nel brief: la prima che c'è, in qualsiasi sottocartella
export const LUT_PREDEFINITE = ['lut-cinematico.cube', 'Sony_ZV_E10_II_Cinema_Warm.cube'];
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

// nome per il confronto: minuscole, senza accenti né .cube, _ - . come spazi
const parole = (t) => norm(t).replace(/\.cube$/, '').replace(/[_\-.\s]+/g, ' ').trim();

// la LUT da un elenco di percorsi relativi ('Cinema/Warm.cube'). Con un nome: prima il nome del file, poi quello di una sua
// sottocartella (anche «cinemawarm» = «Cinema_Warm»), in ordine alfabetico; senza nome le LUT_PREDEFINITE. null = nessuna
export function scegliLut(elenco = [], nome = '') {
  const cube = elenco.map((p) => p.replace(/\\/g, '/')).filter((p) => /\.cube$/i.test(p)).sort();
  if (!parole(nome)) {
    for (const d of LUT_PREDEFINITE) { const f = cube.find((p) => path.posix.basename(p).toLowerCase() === d.toLowerCase()); if (f) return f; }
    return null;
  }
  const n = parole(nome), compatto = n.replace(/ /g, '');
  const combacia = (t) => { const w = parole(t); return w.includes(n) || w.replace(/ /g, '').includes(compatto); };
  return cube.find((p) => combacia(path.posix.basename(p))) || cube.find((p) => p.split('/').slice(0, -1).some(combacia)) || null;
}

// la riserva nel repo (lut/film/ e sottocartelle), stesse regole
export function trovaLutFilm(cartella = CARTELLA_LUT_FILM, nome = '') {
  let tutte = [];
  try { tutte = fs.readdirSync(cartella, { recursive: true }).map(String); } catch { return null; }
  const f = scegliLut(tutte, nome);
  return f ? path.join(cartella, f) : null;
}

// la LUT pronta sul disco, o null (solo halation e grana: il render non si ferma mai).
// elenca() = voci di `rclone lsjson -R --files-only` della cartella LUT ({ Path, Size, ModTime }); se lancia, Drive non
// risponde e vale lut/film/. scarica(percorso, file) copia una voce. La cache cambia nome se il file su Drive cambia.
export function preparaLutFilm({ nome = '', elenca, scarica, cache = CACHE_LUT, locale = CARTELLA_LUT_FILM, log = () => {} }) {
  let voci;
  try { voci = elenca().filter((v) => /\.cube$/i.test(v.Path || '')); } catch {
    const f = trovaLutFilm(locale, nome);
    log(`LUT: Drive non raggiungibile, ${f ? 'uso quella del repo' : 'niente LUT (solo halation e grana)'}`);
    return f;
  }
  const scelta = scegliLut(voci.map((v) => v.Path), nome);
  if (!scelta) { log(`LUT: nessuna ${nome ? 'col nome chiesto' : 'predefinita'} tra ${voci.length} su Drive, solo halation e grana`); return null; }
  const v = voci.find((x) => x.Path.replace(/\\/g, '/') === scelta);
  const chiave = crypto.createHash('md5').update(`${v.Path}|${v.Size}|${v.ModTime}`).digest('hex').slice(0, 12);
  const file = path.join(cache, `${chiave}-${path.posix.basename(scelta).replace(/[^\w.-]+/g, '_')}`);
  try { if (fs.statSync(file).size > 0) return file; } catch { /* non in cache */ }
  try {
    fs.mkdirSync(cache, { recursive: true });
    scarica(v.Path, `${file}.tmp`);
    if (!(fs.statSync(`${file}.tmp`).size > 0)) throw new Error('vuota');
    fs.renameSync(`${file}.tmp`, file);
    return file;
  } catch {
    fs.rmSync(`${file}.tmp`, { force: true });
    log('LUT: download non riuscito, solo halation e grana');
    return null;
  }
}

// il brief vince sullo stile su misura, che vince sull'elenco degli stili; null = spento.
// { nome, intensita }: nome = la LUT chiesta nel brief ('' = le predefinite), da passare a preparaLutFilm
export function sceltaFilm({ stile = '', brief = '', testoStile = '' } = {}) {
  const chiesto = leggiFilm(brief) || leggiFilm(testoStile);
  const acceso = chiesto ? chiesto.acceso : FILM.stili.includes(norm(stile));
  if (!acceso) return null;
  return { nome: chiesto?.lut || '', intensita: chiesto?.intensita ?? FILM.intensita };
}

// solo la LUT mescolata all'originale (ingresso in gbrp): la usa anche il controllo colori (scripts/lut-check.mjs)
export const filtroLut = (lut, intensita) =>
  `split=2[fo][fl0];[fl0]lut3d=file='${perFiltro(lut)}':interp=tetrahedral[fl];[fl][fo]blend=all_mode=normal:all_opacity=${+intensita.toFixed(2)}`;

// il pezzo di filtergraph (dentro un -vf: un ingresso, un'uscita), da mettere dopo i colori del pezzo
export function filtroFilm({ lut = null, intensita = FILM.intensita, halation = FILM.halation, grana = FILM.grana } = {}) {
  const h = halation;
  const parti = ['format=gbrp'];
  if (lut && intensita > 0) parti.push(filtroLut(lut, intensita));
  parti.push(`split=2[ho][hl0];[hl0]curves=all='0/0 ${h.soglia}/0 1/1',colorchannelmixer=rr=1:gg=0.35:bb=0.12,gblur=sigma=${h.sigma}[hl];[ho][hl]blend=all_mode=screen:all_opacity=${h.opacita}`);
  parti.push('format=yuv420p');
  if (grana > 0) parti.push(`noise=c0s=${grana}:c0f=t`);
  return parti.join(',');
}
