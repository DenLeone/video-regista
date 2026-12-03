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
