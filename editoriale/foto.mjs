// 📰 Editoriale: trattamento unico delle foto di un carosello (prima di render e animazioni).
//   · stesso aspetto su tutte le slide: se nel deck ci sono foto a colori E foto virate (seppia) o in bianco e nero,
//     tutte diventano bianco e nero, mai un mix casuale;
//   · News (24/12): tono freddo e un po' spento su tutte; se una ha colori accesi che litigano col fondo scuro (il fucsia di un palco) tutte in bianco e nero;
//   · foto scure (scena notturna impastata): recupero leggero e a tetto di esposizione e contrasto.
// Le foto sono pixel veri (non CSS) perché le pagine animate le disegnano in WebGL: il filtro CSS non le raggiungerebbe.
// Le decisioni sono funzioni pure (testate); solo analizza/applica girano nel browser.
import { comeDataUri } from './pagina.mjs';

export const LUM_MIN = 0.3; // sotto questa luminanza media (0–1) la foto è «impastata»: si recupera fino a qui
export const GAIN_MAX = 1.6; // tetto dell'esposizione (mai bruciare)
export const CONTRASTO_MAX = 1.15; // tetto del contrasto
export const SD_MIN = 0.14; // sotto questa deviazione standard della luminanza la foto è «piatta» (solo per chi lo chiede: Shop)
export const ALTE_MAX = 0.98; // le luci (98° percentile) dopo il recupero stanno sotto: una foto scura con zone già chiare non si schiarisce, si brucerebbe
export const LATO_MAX = 2000; // lato lungo massimo della foto rimandata alla pagina

// Statistiche da pixel RGBA (campione piccolo): luminanza media, saturazione media e «tipo» della foto.
export function statistiche(rgba) {
  const massimi = [];
  let lum = 0, lum2 = 0, sat = 0, n = 0, croma = 0, sepia = 0, accesi = 0;
  for (let k = 0; k + 3 < rgba.length; k += 4) {
    if (rgba[k + 3] < 8) continue;
    const r = rgba[k] / 255, g = rgba[k + 1] / 255, b = rgba[k + 2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum += y; lum2 += y * y;
    massimi.push(mx);
    sat += mx ? d / mx : 0;
    n++;
    if (d > 0.04 && mx > 0.08) { // pixel con un colore riconoscibile: il tono sta tra l'arancio e il giallo? (virata seppia)
      croma++;
      let h = d === 0 ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
      if (h >= 15 && h <= 55) sepia++;
      if (mx > 0.3 && d / mx > 0.55 && ((h >= 280 && h <= 348) || (h >= 75 && h <= 150)) || (mx > 0.45 && d / mx > 0.8 && (h > 348 || h < 12))) accesi++; // fucsia, viola, verde e rosso pieni: mai la pelle
    }
  }
  if (!n) return { lum: 0.5, sd: 0.3, sat: 0, accesi: 0, tipo: 'colore' };
  const lumM = lum / n, satM = sat / n, sd = Math.sqrt(Math.max(0, lum2 / n - lumM * lumM));
  const tipo = satM < 0.06 ? 'grigia' : satM < 0.5 && croma > 0 && sepia / croma >= 0.75 ? 'virata' : 'colore';
  massimi.sort((a, b) => a - b);
  return { lum: lumM, sd, sat: satM, accesi: accesi / n, tipo, alte: massimi[Math.floor((n - 1) * 0.98)] };
}

// Cosa fare di ogni foto, in base a tutte le foto del deck.
//   · uniforma (Editoriale): deck con colori e seppia/grigi → tutte in bianco e nero. Mai per i prodotti (Shop): i colori veri non si toccano.
//   · piatte (Shop): una foto con poco contrasto prende un leggero aumento di contrasto, a tetto.
export const ACCESI_MAX = 0.12; // oltre questa quota di pixel la foto stona su #141416
export function decidiTrattamento(stat, { uniforma = true, piatte = false, tono = false } = {}) {
  const tipi = new Set(stat.map((s) => s.tipo));
  const mix = (uniforma && tipi.has('colore') && (tipi.has('virata') || tipi.has('grigia'))) || (tono && stat.some((s) => (s.accesi || 0) > ACCESI_MAX)); // colori insieme a seppia/b-n, o colori che stonano
  return stat.map((s) => {
    const buia = s.lum < LUM_MIN, piatta = piatte && s.sd !== undefined && s.sd < SD_MIN;
    const margine = s.alte ? Math.max(1, ALTE_MAX / s.alte) : GAIN_MAX;
    const gain = buia ? Math.min(GAIN_MAX, margine, LUM_MIN / Math.max(s.lum, 0.02)) : 1;
    const contrasto = Math.min(CONTRASTO_MAX, (buia && gain > 1 ? 1 + (LUM_MIN - s.lum) : 1) + (piatta ? (SD_MIN - s.sd) : 0));
    const c = +Math.max(1, contrasto).toFixed(3);
    return { grigio: mix, ...(tono && !mix ? { freddo: true } : {}), gain: +gain.toFixed(3), contrasto: c, recuperata: gain > 1 || c > 1 };
  });
}

const ANALIZZA = async (uri) => {
  const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = uri; });
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 48, 48);
  return Array.from(g.getImageData(0, 0, 48, 48).data);
};
const APPLICA = async ([uri, t, lato]) => {
  const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = uri; });
  const k = Math.min(1, lato / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d');
  g.filter = `${t.grigio ? 'grayscale(1) ' : t.freddo ? 'saturate(0.68) ' : ''}brightness(${t.gain}) contrast(${t.contrasto})`;
  g.drawImage(img, 0, 0, c.width, c.height);
  if (t.freddo) { g.filter = 'none'; g.globalCompositeOperation = 'multiply'; g.fillStyle = '#D6E3EA'; g.fillRect(0, 0, c.width, c.height); }
  return c.toDataURL('image/jpeg', 0.92);
};

// Sostituisce .immagine (in place) di ogni voce con la foto trattata; restituisce un riassunto per il log.
// `pagina` = una pagina Playwright qualsiasi (si usa solo il canvas). `salta(voce)` esclude una voce (es. schermate dello shop).
export async function preparaImmagini(voci, pagina, { uniforma = true, piatte = false, tono = false, salta = () => false } = {}) {
  const con = voci.map((s, i) => ({ s, i, uri: salta(s) ? '' : comeDataUri(s.immagine) })).filter((x) => x.uri);
  if (!con.length) return { foto: 0, grigio: false, recuperate: [] };
  const stat = [];
  for (const x of con) stat.push(statistiche(await pagina.evaluate(ANALIZZA, x.uri)));
  const tratt = decidiTrattamento(stat, { uniforma, piatte, tono });
  for (const [k, x] of con.entries()) if (tratt[k].grigio || tratt[k].freddo || tratt[k].recuperata) x.s.immagine = await pagina.evaluate(APPLICA, [x.uri, tratt[k], LATO_MAX]);
  return { foto: con.length, grigio: tratt[0].grigio, tipi: stat.map((s) => s.tipo), recuperate: con.filter((_, k) => tratt[k].recuperata).map((x) => x.i) };
}

// Editoriale: tutte le foto del carosello con lo stesso aspetto
export const preparaFoto = (scaletta, pagina) => preparaImmagini(scaletta.slide, pagina, { tono: true });
