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
export const MIN_ALTO_KAL = 110; // sotto questo spazio sopra la testa il titolo va sotto il mento
export const TOP_KAL = ZONA.sicura.y0, ALTO_TITOLO_KAL = 240; // 240: bordo alto della zona sicura (zone.json); sopra non si può, sono i tasti e la barra di Instagram
export function topVisoKal(piano, sorgenti) {
  const out = { controllati: 0, spostati: 0, punti: 0 };
  const perFile = new Map((sorgenti || []).filter((x) => x.viso?.length).map((x) => [x.file, x.viso.map(([t, x1, y, s]) => ({ t, x: x1, y, s }))]));
  if (!perFile.size) return out;
  // 🙂 Luna Ultra 15/12: i campioni sono 6 su 3,6 GB, a ~22 s uno dall'altro: la finestra di ±0,5 s del viso non ne trovava quasi mai
  // uno, e 5 titoli su 6 restavano sul viso. Chi parla sta fermo: ogni mezzo secondo del clip prende il campione più vicino.
  // Sulla linea del tempo finale il risultato è anche piano.viso, quello che usano icone, loghi e badge (postoIcona).
  const tratti = [];
  let t = 0;
  for (const c of piano?.clips || []) { const d = c.end - c.start; tratti.push({ c, da: t, a: t + d }); t += d; }
  const denso = [];
  for (const { c, da, a } of tratti) {
    const punti = perFile.get(c.file);
    if (!punti) continue;
    for (let tt = da; tt < a; tt += 0.5) {
      const sorg = c.start + (tt - da);
      const p = punti.reduce((m, x) => (Math.abs(x.t - sorg) < Math.abs(m.t - sorg) ? x : m));
      denso.push({ t: +tt.toFixed(2), x: p.x, y: p.y, s: p.s });
    }
  }
  out.punti = denso.length;
  if (denso.length && !piano.viso?.length) piano.viso = denso.map((p) => [p.t, +p.x.toFixed(4), +p.y.toFixed(4), +p.s.toFixed(4)]);
  for (const k of piano?.keywords || []) {
    out.controllati++;
    const box = visoNelTempo(denso, k.at, k.dur, ZONA.w, ZONA.h);
    if (!box) continue;
    // sopra la testa ci sta il titolo a una riga? altrimenti sotto il mento, se no una riga più piccola nello spazio che resta
    const spazio = box.alto - MARGINE - TOP_KAL;
    if (spazio >= ALTO_TITOLO_KAL) { const nuovo = Math.round(topLibero(TOP_KAL, ALTO_TITOLO_KAL, box)); if (nuovo !== TOP_KAL) { k.topViso = nuovo; out.spostati++; } continue; }
    const sotto = Math.round(box.basso + MARGINE);
    if (spazio < MIN_ALTO_KAL && sotto + ALTO_TITOLO_KAL <= ZONA.sicura.y1) { k.topViso = sotto; k.altoMax = ALTO_TITOLO_KAL; out.spostati++; }
    else { k.topViso = TOP_KAL; k.altoMax = Math.max(60, Math.round(spazio)); out.spostati++; }
  }
  return out;
}
