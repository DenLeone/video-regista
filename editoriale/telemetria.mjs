// ⏱ Modelli bloccati, tempi e costi dell'Editoriale (28/12). Stesso formato del Regista: una riga `[ai] {json}` per ogni chiamata, riuscita o no.
// Nel log pubblico solo fase, modello, esito, secondi e token: mai testi.

// Senza EDITORIALE_MODELLI restano gli alias di prima, che Google sposta da solo sul modello nuovo. I workflow passano l'elenco fisso.
const DI_BASE = ['gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
export const modelli = (env = process.env) => { const m = String(env.EDITORIALE_MODELLI || '').split(',').map((x) => x.trim()).filter(Boolean); return m.length ? m : DI_BASE; };

// $ per milione di token, chiave a pagamento (ai.google.dev/pricing, 28/12/2026): [input, output]. Dal 1/1/2027 i Flash raddoppiano. È una stima, non la fattura.
const FLASH = [['', 0.75, 3.75], ['2027-01-01', 1.5, 7.5]];
const PREZZI = { 'gemini-3.8-flash': FLASH, 'gemini-3.7-flash': FLASH, 'gemini-3.6-flash': FLASH, 'gemini-flash-latest': FLASH, 'gemini-3.5-flash-lite': [['', 0.3, 2.5]] };
/** Il costo di una chiamata, o null se il prezzo del modello non è in tabella (mai inventato). */
export function costo(modello, input, output, quando = new Date()) {
  const p = PREZZI[modello]?.filter(([da]) => da <= quando.toISOString().slice(0, 10)).at(-1);
  return p ? (input * p[1] + output * p[2]) / 1e6 : null;
}

export function registro({ log = () => {}, adesso = Date.now } = {}) {
  const chiamate = [], fasi = [];
  let aperta = null;
  const chiudi = () => { if (aperta) { fasi.push({ fase: aperta.nome, secondi: Math.round((adesso() - aperta.da) / 1000) }); aperta = null; } };
  return {
    fase(nome) { chiudi(); aperta = { nome, da: adesso() }; },
    segna({ modello, esito, ms, uso = null, gratuita = false, motivo = '' }) {
      const input = uso?.promptTokenCount || 0, output = (uso?.candidatesTokenCount || 0) + (uso?.thoughtsTokenCount || 0);
      const e = { fase: aperta?.nome || 'altro', modello, esito, attesa_s: +(ms / 1000).toFixed(1), ...(motivo ? { motivo } : {}), ...(input || output ? { input, output } : {}), chiave: gratuita ? 'gratuita' : 'a pagamento' };
      chiamate.push(e);
      log(`[ai] ${JSON.stringify(e)}`);
    },
    /** Per stato.json: secondi per fase, chiamate, token e dollari (solo la chiave a pagamento). `senzaPrezzo` = chiamate che la stima non conta. */
    riassunto() {
      const pagate = chiamate.filter((c) => c.chiave !== 'gratuita' && c.input), costi = pagate.map((c) => costo(c.modello, c.input, c.output, new Date(adesso())));
      const somma = (l, k) => l.reduce((t, c) => t + (c[k] || 0), 0), perModello = {};
      for (const c of chiamate) perModello[c.modello] = { ...perModello[c.modello], [c.esito]: (perModello[c.modello]?.[c.esito] || 0) + 1 };
      return {
        fasi: [...fasi, ...(aperta ? [{ fase: aperta.nome, secondi: Math.round((adesso() - aperta.da) / 1000) }] : [])].map((f) => ({ ...f, ai: Math.round(somma(chiamate.filter((c) => c.fase === f.fase), 'attesa_s')) })),
        chiamate: chiamate.length, perModello, token: { input: somma(chiamate, 'input'), output: somma(chiamate, 'output') },
        dollari: +costi.reduce((t, c) => t + (c || 0), 0).toFixed(4), senzaPrezzo: costi.filter((c) => c === null).length,
      };
    },
  };
}
const n = (x, d = 1) => x.toFixed(d).replace('.', ',');
/** «tempi: testi 5,8 min (AI 4,1), foto 7,5 min (AI 6,2)» e la riga dei costi */
export function righe(r) {
  return [`tempi: ${r.fasi.map((f) => `${f.fase} ${n(f.secondi / 60)} min${f.ai ? ` (AI ${n(f.ai / 60)})` : ''}`).join(', ')}`,
    `AI: ${r.chiamate} chiamate, ${r.token.input} + ${r.token.output} token, circa ${n(r.dollari, 3)} $ sulla chiave a pagamento${r.senzaPrezzo ? ` (${r.senzaPrezzo} chiamate senza prezzo in tabella)` : ''}`];
}
