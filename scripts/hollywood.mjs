// 🎬 Hollywood layer, lato regia (3/12). Dalla regia ai tempi del montaggio:
// - `atti`: la regia a tre atti (Cold Open → Escalation → Verdetto, prompt-regista.md) scrive dove cominciano il 2° e il 3° atto
//   (`"atti": ["F010", "F025"]`); qui diventano secondi. Con «Hollywood: sì» lì la camera dà un colpo (src/Hollywood.tsx).
// - `vuoto`: Music Vacuum Drop, sempre acceso: musica e fondo della stanza a zero 0,40 s prima della frase finale, poi il viso
//   avanza piano fino a 104% (src/volumi.ts, src/hollywood.ts). Solo se la frase finale è corta (0,8–5 s) e il video ha un corpo.
// - «Hollywood: sì» (brief o stile): accende luce anamorfica e Camera Impact, che la Style Guide 1.3 di serie non vuole
//   (niente finto camera shake): per questo sono a richiesta.
const q = (x) => +Number(x).toFixed(3);
const id = (x) => String(x ?? '').trim().toUpperCase();

export const vuoleHollywood = (brief = '', grafica = null) => /\bhollywood\s*:?\s*(s[iì]|on)(?![a-z])/i.test(brief) || Boolean(grafica?.hollywood);

export function attiDaRegia(atti, sequenza = [], inizi = [], totale = 0, norm = id) {
  if (!Array.isArray(atti)) return [];
  const out = [];
  for (const a of atti.slice(0, 2)) {
    const i = sequenza.findIndex((it, k) => it?.frase && norm(it.frase) === norm(a) && inizi[k] != null);
    if (i < 0) continue;
    const t = q(inizi[i]);
    if (t >= 1 && t <= totale - 1 && (!out.length || t > out[out.length - 1] + 2)) out.push(t);
  }
  return out;
}

export function vuotoFinale(sequenza = [], inizi = [], totale = 0) {
  for (let i = sequenza.length - 1; i >= 0; i--) {
    if (!sequenza[i]?.frase || inizi[i] == null) continue;
    const at = q(inizi[i]), dur = q(totale - at);
    return at >= 3 && dur >= 0.8 && dur <= 5 ? { at, dur } : null;
  }
  return null;
}
