// 🗺️ Mappe verticali (3/12): prima del render si trovano le coordinate dei luoghi della regia (OpenStreetMap) e si ritagliano i
// confini dei paesi (Natural Earth, dominio pubblico, come pc/mappe.mjs) intorno a loro. Il piano porta già le forme pronte:
// Remotion (src/MappaVerticale.tsx) disegna e zooma senza andare in rete. Proiezione di Mercatore, coordinate in S unità.
// Repo pubblico: nel log solo conteggi, mai i nomi dei luoghi.
import fs from 'node:fs';
import path from 'node:path';

export const S = 100000; // il mondo intero è largo S unità
export const AR_MAPPA = 16 / 9; // riquadro 960×540
const CONFINI = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson';
const UA = { 'user-agent': 'video-regista/1.0 (mappe)' };

export const mx = (lon) => ((lon + 180) / 360) * S;
export const my = (lat) => { const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * S; };
const GRADO = S / 360;

function dentroAnello(x, y, anello) {
  let d = false;
  for (let i = 0, j = anello.length - 1; i < anello.length; j = i++) {
    const [xa, ya] = anello[i], [xb, yb] = anello[j];
    if ((ya > y) !== (yb > y) && x < xa + ((y - ya) * (xb - xa)) / (yb - ya)) d = !d;
  }
  return d;
}

// vista finale (a) e di partenza (da, 4 volte più larga): { cx, cy, w } con altezza w / AR_MAPPA
export function viste(punti) {
  const xs = punti.map((p) => p.x), ys = punti.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const larg = Math.max((Math.max(...xs) - Math.min(...xs)) * 1.6, (Math.max(...ys) - Math.min(...ys)) * 1.6 * AR_MAPPA, 6 * GRADO);
  const a = { cx: Math.round(cx), cy: Math.round(cy), w: Math.round(Math.min(larg, S * 0.6)) };
  return { a, da: { cx: a.cx, cy: a.cy, w: Math.round(Math.min(a.w * 4, S * 0.8)) } };
}

/** paesi: [{ poligoni: [[[lon, lat], …] anelli] … }]; luoghi: [{ nome, lat, lon }] → forme, punti e viste per il piano */
export function geometriaMappa(paesi, luoghi, { maxPunti = 20000 } = {}) {
  const punti = luoghi.map((l) => ({ nome: String(l.nome).slice(0, 24), x: Math.round(mx(l.lon)), y: Math.round(my(l.lat)) }));
  const v = viste(punti);
  const m = v.da.w * 0.1, h = v.da.w / AR_MAPPA;
  const box = { x0: v.da.cx - v.da.w / 2 - m, x1: v.da.cx + v.da.w / 2 + m, y0: v.da.cy - h / 2 - m, y1: v.da.cy + h / 2 + m };
  const tol = v.a.w / 500;
  const forme = [];
  let totale = 0;
  for (const paese of paesi) {
    const parti = [];
    let casa = false;
    for (const poligono of paese.poligoni) {
      const anello = poligono[0].map(([lon, lat]) => [mx(lon), my(lat)]);
      const xs = anello.map((p) => p[0]), ys = anello.map((p) => p[1]);
      if (Math.max(...xs) < box.x0 || Math.min(...xs) > box.x1 || Math.max(...ys) < box.y0 || Math.min(...ys) > box.y1) continue;
      if (punti.some((p) => dentroAnello(p.x, p.y, anello))) casa = true;
      const tenuti = [];
      for (const [x, y] of anello) {
        const u = tenuti[tenuti.length - 1];
        if (!u || Math.hypot(x - u[0], y - u[1]) >= tol) tenuti.push([Math.round(x), Math.round(y)]);
      }
      if (tenuti.length < 3) continue;
      totale += tenuti.length;
      parti.push(`M${tenuti.map(([x, y]) => `${x} ${y}`).join('L')}Z`);
    }
    if (parti.length && totale <= maxPunti) forme.push({ d: parti.join(''), ...(casa ? { casa: true } : {}) });
  }
  return { forme, punti, da: v.da, a: v.a };
}

const attesa = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function cerca(luogo, cache) {
  if (cache.has(luogo)) return cache.get(luogo);
  await attesa(1100); // OpenStreetMap: una richiesta al secondo
  let r = null;
  try {
    const q = new URLSearchParams({ q: luogo, format: 'jsonv2', limit: '1', 'accept-language': 'it' });
    const j = await (await fetch(`https://nominatim.openstreetmap.org/search?${q}`, { headers: UA, signal: AbortSignal.timeout(15_000) })).json();
    // un continente (rango < 4) è un punto in mezzo al niente: nella prova «Europa» era un rettangolo vuoto (23/12)
    r = j[0] && !(Number(j[0].place_rank) < 4) ? { nome: luogo, lat: Number(j[0].lat), lon: Number(j[0].lon) } : null;
  } catch { /* rete giù: niente mappa */ }
  cache.set(luogo, r);
  return r;
}
async function paesi(dir) {
  const f = path.join(dir, 'confini-50m.geojson');
  if (!fs.existsSync(f)) {
    const r = await fetch(CONFINI, { headers: UA, signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`confini non scaricati (${r.status})`);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return JSON.parse(fs.readFileSync(f, 'utf8')).features.map((x) => ({ poligoni: x.geometry.type === 'Polygon' ? [x.geometry.coordinates] : x.geometry.coordinates }));
}

// riempie piano.mappe (dalla regia: { at, dur, luoghi, rotta }) con le forme; quelle senza coordinate escono
export async function preparaMappe(piano, { dir, log = () => {}, trova = cerca, confini = paesi } = {}) {
  if (!piano.mappe?.length) return 0;
  const cache = new Map();
  let mondo = null;
  const pronte = [];
  for (const m of piano.mappe) {
    try {
      const luoghi = [];
      for (const l of m.luoghi) { const c = await trova(l, cache); if (c) luoghi.push(c); }
      if (luoghi.length !== m.luoghi.length) continue;
      mondo ||= await confini(dir);
      pronte.push({ at: m.at, dur: m.dur, rotta: Boolean(m.rotta), ...geometriaMappa(mondo, luoghi) });
    } catch { /* senza confini: niente mappa */ }
  }
  log(`mappe: ${pronte.length} pronte su ${piano.mappe.length}`);
  if (pronte.length) piano.mappe = pronte; else delete piano.mappe;
  return pronte.length;
}
