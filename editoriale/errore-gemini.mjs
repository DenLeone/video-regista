// 🔎 Perché Gemini risponde 429: quale contatore è scattato (al giorno, al minuto, spesa, credito).
// Il log è pubblico: escono solo i campi qui sotto, ripuliti da chiavi, indirizzi, progetto, email e testi del prompt.

const MESSAGGIO_MAX = 220;
const SIGLA = /^[\w./:-]{1,120}$/; // un identificativo, mai una frase
const norma = (t) => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Toglie da un testo di errore tutto ciò che non deve finire in un log pubblico. `segreti` = le chiavi in uso, qualunque forma abbiano. */
export function ripulisci(testo, { segreti = [], prompt = '' } = {}) {
  let t = String(testo ?? '').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();
  for (const s of segreti) if (String(s || '').length >= 8) t = t.replaceAll(s, '[chiave]');
  t = t.replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[url]')
    .replace(/\b(?:AIza|AQ\.)[\w.-]+/g, '[chiave]')
    .replace(/([?&]?\b(?:api[_-]?)?key\s*[=:]\s*)[^\s&,;)]+/gi, '$1[chiave]')
    .replace(/\bbearer\s+\S+/gi, '[chiave]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\b(projects?(?:[_ -]?(?:number|id))?['"]?\s*[/:=]?\s*['"]?)[\w-]*\d{5,}[\w-]*/gi, '$1[progetto]');
  // quattro parole di fila uguali a quelle del prompt: è un pezzo del nostro testo
  const p = ` ${norma(prompt)} `, parole = t.split(' '), n = Math.min(4, parole.length), via = new Set();
  if (p.trim() && t) for (let i = 0; i + n <= parole.length; i++) {
    const pezzo = norma(parole.slice(i, i + n).join(' '));
    if (pezzo && p.includes(` ${pezzo} `)) for (let j = i; j < i + n; j++) via.add(j);
  }
  return parole.flatMap((w, i) => (!via.has(i) ? [w] : via.has(i - 1) ? [] : ['[testo]'])).join(' ');
}

/** Il corpo di un 429 → una riga per il log. Spesa e credito possono non avere quotaId: restano reason e message. */
export function motivo429(corpo, opz = {}) {
  let j;
  try { j = JSON.parse(corpo); } catch { return 'nessun dettaglio leggibile nella risposta'; }
  const e = [j].flat()[0]?.error, dettagli = Array.isArray(e?.details) ? e.details : [];
  const di = (tipo) => dettagli.filter((d) => String(d?.['@type'] || '').endsWith(tipo));
  const sigla = (v) => { const s = ripulisci(v, { ...opz, prompt: '' }); return SIGLA.test(s) ? s.replace(/^[\w-]+(?:\.[\w-]+)+\//, '') : ''; };
  const info = di('ErrorInfo'), violazioni = di('QuotaFailure').flatMap((d) => (Array.isArray(d.violations) ? d.violations : []));
  const campi = {
    quotaId: [...violazioni.map((v) => v?.quotaId), ...info.map((d) => d.metadata?.quota_limit)],
    quotaMetric: [...violazioni.map((v) => v?.quotaMetric), ...info.map((d) => d.metadata?.quota_metric)],
    quotaValue: [...violazioni.map((v) => v?.quotaValue), ...info.map((d) => d.metadata?.quota_limit_value)],
    reason: info.map((d) => d.reason),
    retryDelay: di('RetryInfo').map((d) => d.retryDelay),
  };
  const righe = Object.entries(campi).map(([k, v]) => [k, [...new Set(v.map(sigla).filter(Boolean))].slice(0, 4).join(', ')]).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
  const m = ripulisci(e?.message, opz);
  if (m) righe.push(`message: «${m.length > MESSAGGIO_MAX ? `${m.slice(0, MESSAGGIO_MAX).trim()}…` : m}»`);
  return righe.join(' · ') || 'nessun dettaglio leggibile nella risposta';
}
