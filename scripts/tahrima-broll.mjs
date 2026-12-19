// blackden-tahrima-v1, split_scene: B-roll dal pool della cartella (17/12). La regia può non mettere nessun B-roll nei primi secondi
// (o nessuno in tutto il video): lo split ne prende due brevi clip direttamente dalle sorgenti B-roll già scaricate in «prepara».
// Modulo puro: sceglie quali sorgenti e da dove tagliare; il taglio vero (stessa pipeline colore dei pezzi normali) è in regista.mjs.
export const DUR_SPLIT = 3.2;

/** Sorgenti B-roll usabili: video non parlati, non sincronizzati, non schermate né reazioni, con il file presente. */
export const eBrollDelPool = (s, esiste = () => true) => Boolean(s && s.tipo === 'video' && !s.principale && !s.sync && !s.schermo && !s.reazione && s.originale && esiste(s.originale) && s.durata >= 1.5);

/**
 * Fino a `max` clip da `dur` secondi, una per sorgente, in ordine stabile di id. Il punto di partenza è il primo tratto nitido e fermo
 * (hero frame) se c'è, se no un quarto della durata (mai l'attacco e mai la coda).
 */
export function scegliPoolBroll(sorgenti, { max = 3, dur = DUR_SPLIT, esiste = () => true } = {}) {
  return (sorgenti || [])
    .filter((s) => eBrollDelPool(s, esiste))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .slice(0, Math.max(0, max))
    .map((s) => {
      const d = Math.min(dur, s.durata - 0.3);
      const hero = s.hero?.migliori?.[0]?.[0];
      const sicuro = (t) => Number.isFinite(t) && t >= 0 && t + d <= s.durata - 0.1;
      const da = sicuro(hero) ? hero : Math.max(0, Math.min(s.durata * 0.25, s.durata - d - 0.2));
      return { id: s.id, da: +da.toFixed(2), dur: +d.toFixed(2) };
    });
}

/**
 * Con UNA sola sorgente B-roll utile lo split_scene scatta lo stesso: due finestre diverse della stessa sorgente, una per lato.
 * La seconda parte dopo la prima (con un respiro) se ci sta, se no prima. null se la sorgente è troppo corta per due finestre distinte.
 */
export function dueFinestreDaUnaSorgente(sorgente, prima, { dur = DUR_SPLIT } = {}) {
  const durata = Number(sorgente?.durata) || 0;
  const d = Math.min(dur, prima.dur, durata / 2 - 0.2);
  if (!(d >= 1)) return null;
  const respiro = 0.4;
  const dopo = prima.da + prima.dur + respiro;
  const avanti = dopo + d <= durata - 0.1;
  const da2 = avanti ? dopo : Math.max(0, prima.da - d - respiro);
  if (!avanti && prima.da - d - respiro < 0 && Math.abs(da2 - prima.da) < d) return null;
  return [{ ...prima, dur: +d.toFixed(2) }, { id: prima.id, da: +da2.toFixed(2), dur: +d.toFixed(2) }];
}
