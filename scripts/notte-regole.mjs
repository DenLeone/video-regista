// 🎬 Regista di notte (30/12): le regole, tutte pure. Le usano il bot (telegram/src/notte.ts), il giro (regista-notte.mjs) e il PC (pc/storie.mjs).
// I gusti di Denis si ricavano ogni volta dai suoi ✅ e ❌: niente numeri nascosti, ogni riga si legge e si toglie dal bot.
/** @typedef {{ id: string, quando: string, prodotto: string, tipo: string, titolo: string, voto: 'si' | 'no', motivo?: string }} Voto */
/** @typedef {{ tipi: Record<string, number>, bloccati: string[], vecchio: number, montaggio: number }} Gusti */
/** @typedef {{ id: string, prodotto: string, tipo: string, titolo: string, voto: number, girato?: string, file: { md5: string }[] }} Storia */

/** @type {Record<string, string>} */
export const TIPI = { recensione: 'le recensioni', consiglio: 'i consigli', confronto: 'i confronti', opinione: 'le opinioni', racconto: 'i racconti', curiosita: 'le curiosità' };
/** Perché ❌. «argomento» e «pubblicato» chiudono la cartella, «vecchio» abbassa il girato di oltre un anno, «montaggio» non è colpa della storia. @type {Record<string, string>} */
export const MOTIVI = { storia: '📖 Storia debole', montaggio: '✂️ Montaggio', argomento: '🙅 Argomento', pubblicato: '♻️ Già pubblicato', vecchio: '🕰 Roba vecchia' };
export const A_NOTTE = 3, RISERVA = 9; // Reel al massimo per notte; storie pronte da tenere da parte per quando il PC è spento
export const VOTO_MINIMO = 7, ANNO = 365 * 86_400_000;

const chiude = (/** @type {Voto} */ v) => v.voto === 'no' && (v.motivo === 'argomento' || v.motivo === 'pubblicato');
/** @param {Voto[]} voti @returns {Gusti} */
export function gusti(voti) {
  /** @type {Record<string, number>} */ const tipi = {};
  // conta il giudizio sulla storia: un ❌ senza motivo vale come «storia debole», gli altri motivi hanno il loro effetto
  for (const v of voti) if (TIPI[v.tipo] && (v.voto === 'si' || !v.motivo || v.motivo === 'storia')) tipi[v.tipo] = Math.max(-3, Math.min(3, (tipi[v.tipo] || 0) + (v.voto === 'si' ? 1 : -1)));
  const quanti = (/** @type {string} */ m) => voti.filter((v) => v.voto === 'no' && v.motivo === m).length;
  return { tipi, bloccati: [...new Set(voti.filter(chiude).map((v) => v.prodotto))], vecchio: Math.min(3, quanti('vecchio')), montaggio: quanti('montaggio') };
}

/** Quello che il bot fa leggere a Denis: una riga per regola. @param {Voto[]} voti @returns {{ id: string, testo: string }[]} */
export function righeGusti(voti) {
  const g = gusti(voti);
  return [
    ...Object.entries(g.tipi).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ id: `t:${t}`, testo: `${n > 0 ? '👍 Ti piacciono' : '👎 Ti convincono poco'} ${TIPI[t]} (${n > 0 ? '+' : '−'}${Math.abs(n)})` })),
    ...(g.vecchio ? [{ id: 'v', testo: '🕰 Meglio il girato dell\'ultimo anno' }] : []),
    ...g.bloccati.map((p) => ({ id: `p:${p}`, testo: `🚫 Mai dalla cartella «${p}»` })),
  ];
}
/** Toglie una riga: spariscono i voti che l'hanno creata. @param {Voto[]} voti @param {string} id */
export function togliRiga(voti, id) {
  if (id === 'v') return voti.filter((v) => v.motivo !== 'vecchio');
  if (id.startsWith('p:')) return voti.filter((v) => !(chiude(v) && v.prodotto === id.slice(2)));
  return voti.filter((v) => !(`t:${v.tipo}` === id && (v.voto === 'si' || !v.motivo || v.motivo === 'storia')));
}

/** Voto dell'AI (1–10) corretto dai gusti. @param {Storia} s @param {Gusti} g @param {number} ora */
export function punteggio(s, g, ora) {
  const vecchia = s.girato && ora - Date.parse(s.girato) > ANNO;
  return s.voto + 0.7 * (g.tipi[s.tipo] || 0) - (vecchia ? g.vecchio : 0);
}
/**
 * Le storie da montare: dalla migliore, una per cartella, mai lo stesso file due volte, mai sotto il minimo. Se non ce n'è, nessuna.
 * @template {Storia} S @param {S[]} storie @param {{ gusti: Gusti, quante?: number, ora: number }} opz @returns {S[]}
 */
export function scegli(storie, { gusti: g, quante = A_NOTTE, ora }) {
  const prese = new Set(), cartelle = new Set(), out = [];
  for (const [s] of storie.map((x) => /** @type {[S, number]} */ ([x, punteggio(x, g, ora)])).filter(([x, p]) => p >= VOTO_MINIMO && !g.bloccati.includes(x.prodotto)).sort((a, b) => b[1] - a[1] || (a[0].id < b[0].id ? -1 : 1))) {
    if (out.length >= quante) break;
    if (cartelle.has(s.prodotto) || s.file.some((f) => prese.has(f.md5))) continue;
    cartelle.add(s.prodotto); for (const f of s.file) prese.add(f.md5);
    out.push(s);
  }
  return out;
}
