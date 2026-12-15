// 🛡️ Guardia prima del render (3/12): le scritte con una quota scelta (keywords[].top, dall'AI o dalla regia) si controllano
// sul piano finito, col viso misurato (piano.viso, scripts/regista.mjs misuraViso) e con zone.json: fuori dalla zona sicura
// rientrano, sopra la faccia si spostano nel posto libero più vicino (sopra la testa o sotto il mento). Così vale per ogni
// stile, anche per quelli che in Remotion non guardano il viso. Repo pubblico: fuori escono solo conteggi.
import { ZONA, topInZona } from './zone.mjs';
import { visoNelTempo } from './viso-zone.mjs';

export const ALTO_SCRITTA = 200; // ingombro verticale di una scritta grande (px su 1920), come in src/Cinematico.tsx
const MARGINE = 30;

// piano.viso = [t, x, y, s] → punti di viso-zone.mjs
const punti = (viso) => (viso || []).map(([t, x, y, s]) => ({ t, x, y, s }));

// la y libera più vicina a `top` per una scritta alta `alto`, fuori da `box` (viso) e dentro la zona sicura
export function topLibero(top, alto, box, zona = ZONA) {
  const dentro = topInZona(top, alto);
  if (!box || dentro + alto <= box.alto - MARGINE || dentro >= box.basso + MARGINE) return dentro;
  const candidati = [box.alto - MARGINE - alto, box.basso + MARGINE]
    .filter((y) => y >= zona.sicura.y0 && y + alto <= zona.sicura.y1);
  if (!candidati.length) return dentro; // la faccia occupa tutta la zona: lo stile decide (Remotion, topLontanoDalViso)
  return candidati.reduce((m, y) => (Math.abs(y - top) < Math.abs(m - top) ? y : m));
}

// conViso = false (macchine dei pezzi: ognuna misura il viso solo delle sue clip, una scritta a cavallo verrebbe spostata da
// una e non dall'altra): solo il rientro nella zona, uguale su tutte le macchine
export function guardiaZone(piano, { alto = ALTO_SCRITTA, conViso = true } = {}) {
  const esito = { controllate: 0, rientrate: 0, spostate: 0 };
  const p = conViso ? punti(piano?.viso) : [];
  for (const k of piano?.keywords || []) {
    if (!Number.isFinite(k.top)) continue; // senza quota la sceglie lo stile, già lontano dal viso
    esito.controllate++;
    const box = visoNelTempo(p, k.at, k.dur, ZONA.w, ZONA.h);
    const nuovo = topLibero(k.top, alto, box);
    if (nuovo === k.top) continue;
    if (box && nuovo !== topInZona(k.top, alto)) esito.spostate++; else esito.rientrate++;
    k.top = Math.round(nuovo);
  }
  return esito;
}

// 🙂 Titoli di Kal fuori dal viso (15/12: `src/Kal.tsx` li metteva sempre a 250 px, sopra la testa di chi parla). Kal legge `topViso` quando c'è.
// Il viso si misura UNA volta sulla sorgente (analizza, `sorgente.viso` = [[t, x, y, s]] in secondi della sorgente) e la quota si calcola qui dal piano:
// uguale su ogni macchina del render, anche con 8 pezzi. Per ogni titolo: i pezzi del piano che lo coprono → i tempi nella sorgente → il viso
// in quei tempi → la quota libera più vicina a 250 (sopra la testa o sotto il mento). Senza viso misurato non si tocca niente (resta al bordo alto della zona sicura, 240).
export const TOP_KAL = ZONA.sicura.y0, ALTO_TITOLO_KAL = 240; // 240: bordo alto della zona sicura (zone.json); sopra non si può, sono i tasti e la barra di Instagram
export function topVisoKal(piano, sorgenti) {
  const out = { controllati: 0, spostati: 0 };
  const perFile = new Map((sorgenti || []).filter((x) => x.viso?.length).map((x) => [x.file, x.viso.map(([t, x1, y, s]) => ({ t, x: x1, y, s }))]));
  if (!perFile.size) return out;
  const tratti = [];
  let t = 0;
  for (const c of piano?.clips || []) { const d = c.end - c.start; tratti.push({ c, da: t, a: t + d }); t += d; }
  for (const k of piano?.keywords || []) {
    out.controllati++;
    let box = null;
    for (const { c, da, a } of tratti) {
      const punti = perFile.get(c.file);
      if (!punti || a <= k.at || da >= k.at + k.dur) continue;
      const s0 = c.start + Math.max(0, k.at - da), s1 = c.start + Math.min(a, k.at + k.dur) - da;
      const b = visoNelTempo(punti, s0, Math.max(0.1, s1 - s0), ZONA.w, ZONA.h);
      if (b) box = box ? { ...box, alto: Math.min(box.alto, b.alto), basso: Math.max(box.basso, b.basso) } : b;
    }
    const nuovo = Math.round(topLibero(TOP_KAL, ALTO_TITOLO_KAL, box));
    if (box && nuovo !== TOP_KAL) { k.topViso = nuovo; out.spostati++; }
  }
  return out;
}
