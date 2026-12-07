// 🙂 Schede lontane dal viso (Denis, 30/11). piano.viso = [t, x, y, s] sulla linea del tempo finale, misurato con YuNet sui
// pezzi che hanno una scheda sopra (scripts/regista.mjs, misuraViso): x, y centro del viso e s altezza del viso, in frazioni
// del fotogramma. Niente import della zona qui: la passa chi chiama (così le prove la usano senza Remotion).
export type Punto = [number, number, number, number];
export type Box = { alto: number; basso: number; sx: number; dx: number };
type Zona = { sicura: { x0: number; x1: number; y0: number; y1: number }; tasti: { x0: number; y0: number }; fasciaAlta: { y1: number } };

// ingombro del viso tra da e a (secondi), in px di un fotogramma w×h: come visoNelTempo di scripts/viso-zone.mjs
// (un quarto di viso sopra la fronte per i capelli, mento e collo corto sotto, larghezza 0,8 dell'altezza)
export function visoTra(viso: Punto[] | undefined, da: number, a: number, w = 1080, h = 1920): Box | null {
  const v = (viso || []).filter(([t]) => t >= da - 0.5 && t <= a + 0.5);
  if (!v.length) return null;
  return {
    alto: Math.min(...v.map(([, , y, s]) => (y - 0.75 * s) * h)),
    basso: Math.max(...v.map(([, , y, s]) => (y + 0.6 * s) * h)),
    sx: Math.min(...v.map(([, x, , s]) => x * w - 0.5 * s * h)),
    dx: Math.max(...v.map(([, x, , s]) => x * w + 0.5 * s * h)),
  };
}

// la scheda (ar = larghezza / altezza) nel posto libero più grande intorno al viso: sopra la testa, a sinistra o a destra
// della testa, sotto il mento; dentro la zona sicura, fuori dai tasti di Instagram e sopra `fondo` (dove cominciano i
// sottotitoli). Come postoFascia di Ultron. null = nessun posto largo almeno `minimo` px.
const MARGINE = 30;
export function postoScheda(box: Box, ar: number, z: Zona, fondo = z.sicura.y1, max = { w: 960, h: 1138 }, minimo = 200) {
  const s = z.sicura;
  const giu = Math.min(fondo, s.y1);
  // sotto la riga dei tasti (y0) a destra non si va oltre x0
  const destra = (y1: number) => (y1 > z.tasti.y0 ? Math.min(s.x1, z.tasti.x0) : s.x1);
  const posti = [
    { nome: 'sopra', x0: s.x0, y0: s.y0, x1: destra(Math.min(giu, box.alto - MARGINE)), y1: Math.min(giu, box.alto - MARGINE) },
    { nome: 'sinistra', x0: s.x0, y0: s.y0, x1: box.sx - MARGINE, y1: Math.min(giu, box.basso) },
    { nome: 'destra', x0: box.dx + MARGINE, y0: s.y0, x1: destra(Math.min(giu, box.basso)), y1: Math.min(giu, box.basso) },
    { nome: 'sotto', x0: s.x0, y0: box.basso + MARGINE, x1: destra(giu), y1: giu },
  ].map((p) => {
    const lw = p.x1 - p.x0, lh = p.y1 - p.y0;
    if (lw <= 0 || lh <= 0) return null;
    const w = Math.floor(Math.min(max.w, lw, lh * ar, max.h * ar));
    const h = Math.floor(w / ar);
    // sopra la testa la scheda sta in basso, vicina alla testa; altrove centrata nel suo spazio
    return { posto: p.nome, w, h, left: Math.round(p.x0 + (lw - w) / 2), top: Math.round(p.nome === 'sopra' ? p.y1 - h : p.y0 + (lh - h) / 2) };
  }).filter((p): p is NonNullable<typeof p> => Boolean(p && p.w >= minimo));
  return posti.sort((a, b) => b.w * b.h - a.w * a.h)[0] || null;
}

// card e immagini sul parlato (Denis 4/12, «seduto nel baule»: card e scritte sopra la persona): solo nella fascia alta
// (zone.json fasciaAlta, da y 240 a 520) e sopra la testa, mai sul viso né sul busto; larga quanto ci sta (forma ar).
// null = non ci sta (fascia troppo bassa per la testa, o scheda più stretta di `minimo`): chi chiama la mette a tutto schermo
const ARIA_TESTA = 60; // aria pulita tra il bordo basso della card (e la sua ombra) e i capelli (banco 4/12: con 30 px l'ombra toccava)
// minimo 480 px (Gita 4/12: l'Ultima Cena a 375 px sopra la testa non si leggeva): una 16:9 senza viso ci sta (498), più stretta va a tutto schermo
export function postoFasciaAlta(box: Box | null, ar: number, z: Zona, minimo = 480) {
  const y0 = z.sicura.y0, y1 = Math.min(z.fasciaAlta.y1, box ? box.alto - ARIA_TESTA : Infinity);
  const lw = z.sicura.x1 - z.sicura.x0, lh = y1 - y0;
  if (lh <= 0) return null;
  const w = Math.floor(Math.min(960, lw, lh * ar));
  const h = Math.floor(w / ar);
  if (w < minimo) return null;
  // vicina alla testa, centrata in larghezza
  return { posto: 'sopra', w, h, left: Math.round(z.sicura.x0 + (lw - w) / 2), top: Math.round(y1 - h) };
}

// schermate (Denis 4/12, «seduto nel baule»: schermate sopra la persona): disegnate per `area` (y 240–640), sul parlato stanno
// nella fascia alta (zone.json fasciaAlta) e sopra la testa misurata, rimpicciolite quanto serve (al massimo `massima`); sotto
// ×0,7 non si leggono più e vanno a tutto schermo come inserto staccato (fondo scuro, schermata intera, sopra i sottotitoli)
// a tutto schermo (Gita 4/12, fotogramma tutto nero a 19 s): il fondo era nero pieno dal primo fotogramma, mentre le strisce entrano
// dopo ed escono 7 fotogrammi prima della fine. Ora è un velo scuro che entra in 4 fotogrammi ed esce negli ultimi 7, con la schermata
export const veloPieno = (fr: number, len: number) => Math.max(0, Math.min(1, fr / 4, (len - fr) / 7));
export const SCALA_MIN_SCHERMATE = 0.7; // Gita 4/12: sotto ×0,7 liste e titoli diventano miniature (prima 0,6)
export function postoSchermata(box: Box | null, z: Zona, area: { top: number; bottom: number }, massima = 1, pieno = { da: 240, a: 1240 }) {
  const fondo = Math.min(z.fasciaAlta.y1, box ? box.alto - ARIA_TESTA : Infinity);
  const scala = Math.min(massima, (fondo - area.top) / (area.bottom - area.top));
  if (scala >= SCALA_MIN_SCHERMATE) return { scala: +scala.toFixed(3), dy: 0, pieno: false };
  // a tutto schermo: al centro della striscia sopra i sottotitoli in basso (y 240–1240), non sopra la loro riga
  return { scala: 1, dy: Math.round((pieno.da + pieno.a - area.top - area.bottom) / 2), pieno: true };
}

// titoli lontani dal viso (1/12): il titolo alto `alto` px voluto a `top`; se copre il viso va sopra la testa, se lì non ci
// sta sotto il mento (fino a `fondo`). Senza viso misurato resta dov'è. Se non ci sta da nessuna parte: null, il titolo non
// si mostra (Denis 4/12: mai una scritta sopra la faccia, nemmeno «dove copre meno»)
export function topLontanoDalViso(box: Box | null, top: number, alto: number, z: Zona, fondo = 1450): number | null {
  if (!box || top + alto <= box.alto || top >= box.basso) return top;
  const sopra = box.alto - MARGINE - alto, sotto = box.basso + MARGINE;
  if (sopra >= z.sicura.y0) return sopra;
  if (sotto + alto <= fondo) return sotto;
  return null;
}

// icone (4/12, Denis: «icone e inserti fuori dal viso»): di solito al centro in alto (540, 440, lato 260); se lì copre il viso
// va nel posto libero più grande intorno alla testa (come le schede), dentro la zona e sopra `fondo`. Senza viso misurato, o
// senza un posto largo almeno 140 px, resta dov'era
export const ICONA = { cx: 540, cy: 440, lato: 260 };
export function postoIcona(box: Box | null, z: Zona, fondo = z.sicura.y1) {
  const { cx, cy, lato } = ICONA;
  if (!box || cy + lato / 2 <= box.alto || cy - lato / 2 >= box.basso || cx + lato / 2 <= box.sx || cx - lato / 2 >= box.dx) return { ...ICONA };
  const p = postoScheda(box, 1, z, fondo, { w: lato, h: lato }, 140);
  return p ? { cx: p.left + p.w / 2, cy: p.top + p.h / 2, lato: p.w } : { ...ICONA };
}

// 🔤 sottotitoli (Denis 7/12, Gita: parole sulla faccia nello split-screen e sul bordo delle card): sempre nella fascia bassa,
// sotto volto, busto e card, sopra i tasti. Il blocco (alto `alto` px) ha il centro a y ≈ 1450 (75,5% dell'altezza; Denis: 73–78%,
// più in basso della Style Guide 3.2, 1180–1320); se il mento è più giù scende sotto il mento con `aria`, mai oltre il fondo della
// zona sicura (y 1530, zone.json). Ritorna la y del bordo basso del blocco
export const SOTTOTITOLI = { centro: 1450, aria: 40 };
// ombra e contorno stretto scuro (Style Guide 3.2, il contorno più deciso: leggibili anche su card e cieli chiari)
export const OMBRA_SOTTOTITOLI = '0 0 2px rgba(0,0,0,0.85), 0 0 1px rgba(0,0,0,0.9), 0 2px 8px rgba(0,0,0,0.6), 0 3px 16px rgba(0,0,0,0.45)';
export function fondoSottotitoli(alto: number, mento: number | null, z: { sicura: { y1: number } }): number {
  const giu = z.sicura.y1;
  let fondo = SOTTOTITOLI.centro + alto / 2;
  if (mento != null && fondo - alto < mento + SOTTOTITOLI.aria) fondo = mento + SOTTOTITOLI.aria + alto;
  return Math.round(Math.min(giu, fondo));
}
