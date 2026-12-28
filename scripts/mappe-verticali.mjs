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
// `gradi` = larghezza minima della vista di arrivo: 6° bastano per una città, per «Cina» no (preparaMappe allarga)
export function viste(punti, gradi = 6) {
  const xs = punti.map((p) => p.x), ys = punti.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const larg = Math.max((Math.max(...xs) - Math.min(...xs)) * 1.6, (Math.max(...ys) - Math.min(...ys)) * 1.6 * AR_MAPPA, gradi * GRADO);
  // il tetto cede solo a una rotta da un capo all'altro del mondo: a 0,6 i due luoghi restavano fuori dal riquadro (28/12)
  const serve = Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * AR_MAPPA) * 1.25;
  const a = { cx: Math.round(cx), cy: Math.round(cy), w: Math.round(Math.min(larg, Math.max(S * 0.6, serve))) };
  return { a, da: { cx: a.cx, cy: a.cy, w: Math.round(Math.max(a.w, Math.min(a.w * 4, S * 0.8))) } };
}

/** paesi: [{ poligoni: [[[lon, lat], …] anelli] … }]; luoghi: [{ nome, lat, lon }] → forme, punti e viste per il piano */
export function geometriaMappa(paesi, luoghi, { maxPunti = 20000, gradi = 6, grana = 500 } = {}) {
  const punti = luoghi.map((l) => ({ nome: String(l.nome).slice(0, 24), x: Math.round(mx(l.lon)), y: Math.round(my(l.lat)) }));
  const v = viste(punti, gradi);
  const m = v.da.w * 0.1, h = v.da.w / AR_MAPPA;
  const box = { x0: v.da.cx - v.da.w / 2 - m, x1: v.da.cx + v.da.w / 2 + m, y0: v.da.cy - h / 2 - m, y1: v.da.cy + h / 2 + m };
  const tol = v.a.w / grana;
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
    if (parti.length) forme.push({ d: parti.join(''), ...(casa ? { casa: true } : {}) });
  }
  // troppi punti: confini un po' più semplici. Prima i paesi oltre il tetto sparivano, a volte proprio quello del luogo (28/12)
  if (totale > maxPunti && grana > 60) return geometriaMappa(paesi, luoghi, { maxPunti, gradi, grana: grana / 1.6 });
  return { forme, punti, da: v.da, a: v.a };
}

// ---------- Controllo prima del render (28/12): una mappa «pronta» poteva essere un rettangolo di un colore solo (il centro di un paese grande,
// il mare aperto), avere un luogo fuori dal riquadro (una rotta da un capo all'altro del mondo) o confini senza numeri. Qui si guarda la geometria del
// piano, senza browser: se basta allargare la vista si allarga, se no la mappa esce. Funzioni pure.

const N = { x: 32, y: 18 }; // punti guardati nella vista
export const VARIETA_MIN = 0.04; // quota del riquadro che deve avere un colore diverso dal resto (mare/terra o un altro paese)
const BORDO = { x: 0.04, y: 0.08 }; // un luogo sta almeno così dentro il riquadro

const anelli = (d) => String(d).split('Z').filter(Boolean).map((a) => a.replace(/^M/, '').split('L').map((p) => p.trim().split(/\s+/).map(Number)));

/** Quota del riquadro che non è del colore più presente: 0 = rettangolo tutto uguale. `paesi` = forme lette da `leggiForme`. */
export function varieta(paesi, v) {
  const h = v.w / AR_MAPPA, conta = new Map();
  for (let i = 0; i < N.x; i++) for (let j = 0; j < N.y; j++) {
    const x = v.cx - v.w / 2 + (v.w * (i + 0.5)) / N.x, y = v.cy - h / 2 + (h * (j + 0.5)) / N.y;
    const k = paesi.findIndex((p) => x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1 && p.anelli.some((a) => dentroAnello(x, y, a)));
    conta.set(k, (conta.get(k) || 0) + 1);
  }
  return 1 - Math.max(...conta.values()) / (N.x * N.y);
}
const leggiForme = (forme) => forme.map((f) => {
  const a = anelli(f.d), xs = a.flatMap((r) => r.map((p) => p[0])), ys = a.flatMap((r) => r.map((p) => p[1]));
  return { anelli: a, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
});
const numeri = (o, campi) => o && campi.every((k) => Number.isFinite(o[k]));
const nelRiquadro = (p, v) => Math.abs(p.x - v.cx) <= v.w * (0.5 - BORDO.x) && Math.abs(p.y - v.cy) <= (v.w / AR_MAPPA) * (0.5 - BORDO.y);

/** { mappa, motivo } = com'è (motivo null) o corretta; { mappa: null, motivo } = da togliere. */
export function controllaMappa(m) {
  const via = (motivo) => ({ mappa: null, motivo });
  if (!m?.punti?.length || !m.punti.every((p) => numeri(p, ['x', 'y']))) return via('luogo senza coordinate');
  if (!numeri(m.da, ['cx', 'cy', 'w']) || !numeri(m.a, ['cx', 'cy', 'w']) || m.a.w <= 0 || m.da.w <= 0) return via('vista senza misure');
  const forme = (m.forme || []).filter((f) => typeof f?.d === 'string' && /^M/.test(f.d) && !/NaN|undefined|Infinity/.test(f.d));
  if (!forme.length) return via('senza confini');
  const paesi = leggiForme(forme);
  // dalla vista di arrivo in su: la prima in cui i luoghi ci sono tutti e si distingue qualcosa. I confini ritagliati coprono la vista di partenza, non oltre
  const max = Math.max(m.da.w, m.a.w);
  for (let w = m.a.w, dentroTutti = false; ; w = Math.min(max, w * 1.3)) {
    const v = { cx: m.a.cx, cy: m.a.cy, w: Math.round(w) };
    const ok = m.punti.every((p) => nelRiquadro(p, v));
    dentroTutti ||= ok;
    if (ok && varieta(paesi, v) >= VARIETA_MIN) {
      const giusta = v.w === m.a.w && forme.length === m.forme.length;
      return giusta ? { mappa: m, motivo: null } : { mappa: { ...m, forme, a: v }, motivo: v.w === m.a.w ? 'confini rotti tolti' : 'vista allargata' };
    }
    if (w >= max) return via(dentroTutti ? 'un solo colore: non si capisce dove siamo' : 'luogo fuori dal riquadro');
  }
}

// la mappa più stretta in cui si capisce dove siamo: «Cina» o il centro degli Stati Uniti a 6° erano un rettangolo di un colore solo
export function mappaLeggibile(paesi, luoghi) {
  let riserva = null;
  for (const gradi of [6, 14, 32, 70]) {
    const m = geometriaMappa(paesi, luoghi, { gradi }), c = controllaMappa(m);
    if (c.mappa && !c.motivo) return m;
    riserva ||= c.mappa;
  }
  return riserva;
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

// riempie piano.mappe (dalla regia: { at, dur, luoghi, rotta }) con le forme; quelle senza coordinate o che resterebbero vuote escono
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
      const geo = mappaLeggibile(mondo, luoghi);
      if (geo) pronte.push({ at: m.at, dur: m.dur, rotta: Boolean(m.rotta), ...geo });
    } catch { /* senza confini: niente mappa */ }
  }
  log(`mappe: ${pronte.length} pronte su ${piano.mappe.length}`);
  if (pronte.length) piano.mappe = pronte; else delete piano.mappe;
  return pronte.length;
}
