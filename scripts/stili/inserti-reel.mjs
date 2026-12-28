// 🖼️ Foto e inserti del motore unico (28/12, Denis: «crop sicuro centrato sul soggetto, 100→105% lineare, viso mai coperto»). Prima ogni inserto
// era una scheda ferma e storta a y 360, sopra la faccia, e una foto della libreria si tagliava al centro qualunque cosa ci fosse.
// Tre modi, decisi qui e solo disegnati da src/stili/InsertoReel.tsx:
//   pieno   = la foto riempie lo schermo, tagliata sul soggetto: solo se il taglio è sicuro (`taglioSicuro`);
//   fascia  = scheda intera sopra la testa (Style Guide 4.3), solo col viso misurato e se è larga almeno 480 px;
//   schermo = scheda intera a tutto schermo su fondo scuro, sopra i sottotitoli.
// Nel dubbio (foto non misurata, viso non misurato) niente tagli e niente fascia: resta `schermo`.
import { calcolaTaglio, scritteFitte } from '../../editoriale/immagini.mjs';
import { postoFasciaAlta, visoTra } from '../../src/viso.ts';
import { dimensioni } from '../../stili/formato.ts';
import { ZONA } from '../zone.mjs';

export const ZOOM_FOTO = 1.05; // 100 → 105% lineare (Style Guide 4.4)
export const INGRANDITA = 1.1; // quanto si può ingrandire una foto a tutto schermo, zoom compreso
// quota dei dettagli che deve restare nel taglio. Tarata su 20 foto vere: a 0,82–0,92 il soggetto c'è tutto, a 0,71 un telefono usciva a metà.
// Con un volto il soggetto si sa (il volto, sempre intero): attorno basta meno
export const QUOTA = { oggetto: 0.8, volto: 0.6 };
// secondi a schermo: foto 1,2–3,5; una pagina da leggere fino a 4,5 come le prove visive; sul gancio 1,5 (Style Guide 2.2), poi torna il viso
export const DURATA_FOTO = { min: 1.2, max: 3.5, testo: 4.5, gancio: 1.5 };

/** Le misure di una foto (editoriale/analizza-foto.py) ridotte a quello che serve qui: stanno nel piano, accanto all'inserto. */
export const misureFoto = (a) => (a ? { w: a.w, h: a.h, volti: a.volti, fuoco: a.fuoco, fasce: a.fasce, testo: a.barraStato || scritteFitte(a) } : null);

// quota dei dettagli tra `da` e `da + larga` (frazioni della foto)
const quota = (fasce, da, larga) => fasce.reduce((t, q, k) => t + q * Math.max(0, Math.min((k + 1) / fasce.length, da + larga) - Math.max(k / fasce.length, da)) * fasce.length, 0);
function finestra(fasce, larga) {
  let meglio = { da: 0, q: -1 };
  for (let i = 0; i <= 100; i++) { const da = ((1 - larga) * i) / 100, q = quota(fasce, da, larga); if (q > meglio.q + 1e-9) meglio = { da, q }; }
  return meglio;
}

/**
 * Il taglio a tutto schermo di una foto, o null se non è sicuro: pagina di testo, foto da ingrandire oltre 1,1× (zoom compreso), volto tagliato o
 * coperto da titolo e sottotitoli (`ostacoli`, px dello schermo), soggetto che non ci sta. { x, y, w, h } in frazioni della foto + `fuoco` del soggetto.
 */
export function taglioSicuro(m, { w = 1080, h = 1920, ostacoli = [] } = {}) {
  if (!m || m.testo || !m.fasce || Math.max(w / m.w, h / m.h) * ZOOM_FOTO > INGRANDITA) return null;
  const k = Math.max(w / m.w, h / m.h), larga = Math.min(1, w / (m.w * k)), alta = Math.min(1, h / (m.h * k));
  if (m.volti?.length) {
    const t = calcolaTaglio(m, { larghezza: w, altezza: h, ostacoli, zoomMax: 1 });
    if (!t || quota(m.fasce.x, t.x, larga) * quota(m.fasce.y, t.y, alta) < QUOTA.volto) return null;
    const [vx, vy, vw, vh] = m.volti.reduce((a, b) => (b[2] * b[3] > a[2] * a[3] ? b : a));
    return { x: t.x, y: t.y, w: larga, h: alta, fuoco: [vx + vw / 2, vy + vh / 2] };
  }
  const fx = finestra(m.fasce.x, larga), fy = finestra(m.fasce.y, alta);
  if (fx.q * fy.q < QUOTA.oggetto) return null;
  return { x: +fx.da.toFixed(4), y: +fy.da.toFixed(4), w: larga, h: alta, fuoco: [Math.min(fx.da + larga, Math.max(fx.da, m.fuoco[0])), Math.min(fy.da + alta, Math.max(fy.da, m.fuoco[1]))] };
}

/** Come si vede una foto o un video inserito, tra `daSec` e `aSec`. `titolo` = c'è ancora il titolo del gancio: niente fascia alta (è la sua). */
export function modoInserto(ins, { daSec, aSec, viso = [], formato = '9:16', sottotitoliY = 1280, titolo = false } = {}) {
  const { width: w, height: h } = dimensioni(formato);
  const ar = ins.ar || (ins.misure ? ins.misure.w / ins.misure.h : ins.orient === 'h' ? 16 / 9 : 9 / 16);
  const testo = Boolean(ins.misure?.testo);
  if (ins.tipo === 'video') { if (ins.orient === (w > h ? 'h' : 'v')) return { modo: 'pieno' }; } // un video dello stesso formato riempie lo schermo senza tagli
  else {
    const ostacoli = [{ x: 0, y: sottotitoliY - 20, w, h: 200 }, ...(titolo ? [{ x: 0, y: ZONA.sicura.y0, w, h: 400 }] : [])];
    const t = taglioSicuro(ins.misure, { w, h, ostacoli });
    if (t) {
      const pct = (v, s) => +(s >= 1 ? 50 : (v / (1 - s)) * 100).toFixed(2), punto = (f, da, s) => +Math.min(80, Math.max(20, ((f - da) / s) * 100)).toFixed(1);
      return { modo: 'pieno', posizione: [pct(t.x, t.w), pct(t.y, t.h)], fuoco: [punto(t.fuoco[0], t.x, t.w), punto(t.fuoco[1], t.y, t.h)] };
    }
  }
  if (formato === '9:16' && !titolo && !testo) { // una pagina da leggere in 280 px non si legge
    const testa = visoTra(viso, daSec, aSec);
    const p = testa && postoFasciaAlta(testa, ar, ZONA);
    if (p) return { modo: 'fascia', ar, box: { left: p.left, top: p.top, w: p.w, h: p.h } };
  }
  return { modo: 'schermo', ar, ...(testo && ar < 1 ? { dallAlto: true } : {}) };
}

/**
 * Gli inserti del Reel sulla linea del tempo: clip di fila con la stessa foto = una sola (il movimento non riparte a ogni taglio), con durata e modo.
 * clips = quelle dei props (fromSec, durSec). `salta(clip)` = l'inserto lo disegna già la clip (card verticale di tahrima in 16:9); `stop` = inizi
 * delle altre cose a tutto schermo: la foto finisce prima; `allunga` = una foto su una frase brevissima può restare fino a 1,2 s sulla clip dopo.
 */
export function insertiDelReel(clips, { durationSec, fineGancio = 0, stop = [], allunga = true, salta = () => false, ...opz }) {
  const corse = [];
  for (const c of clips) {
    const ins = c.inserto;
    if (!ins?.file || salta(c)) continue;
    const prima = corse[corse.length - 1], foto = ins.tipo === 'immagine';
    const durSec = !foto && ins.end != null ? Math.min(c.durSec, ins.end - (ins.start || 0)) : c.durSec;
    if (foto && prima?.ins.file === ins.file && Math.abs(prima.fromSec + prima.durSec - c.fromSec) < 0.02) prima.durSec += durSec;
    else corse.push({ ins, fromSec: c.fromSec, durSec });
  }
  return corse.map(({ ins, fromSec, durSec }, i) => {
    const titolo = fromSec < fineGancio - 0.05;
    if (ins.tipo === 'immagine') {
      const D = DURATA_FOTO, fine = Math.min(durationSec, ...[corse[i + 1]?.fromSec, ...stop].filter((x) => x > fromSec));
      durSec = Math.min(fine - fromSec, Math.max(allunga ? D.min : 0, Math.min(durSec, titolo ? D.gancio : ins.misure?.testo ? D.testo : D.max)));
    }
    return {
      file: ins.file, tipo: ins.tipo, fromSec: +fromSec.toFixed(4), durSec: +durSec.toFixed(4), ...(ins.start ? { start: ins.start } : {}), ...(ins.audio ? { audio: true } : {}),
      ...(ins.continua ? { continua: true } : {}), ...(ins.stock ? { stock: true } : {}), ...(titolo ? { titolo: true } : {}),
      ...modoInserto(ins, { ...opz, daSec: fromSec, aSec: fromSec + durSec, titolo }),
    };
  });
}
