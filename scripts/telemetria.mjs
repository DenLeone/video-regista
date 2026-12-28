// 💶 Telemetria di un giro (28/12): token, secondi, modelli, ripieghi e costo stimato di ogni chiamata a pagamento. Il Regista la scrive in
// work/telemetria-giro.json e in _regista su Drive, e ne fa la tabella nel riepilogo di GitHub Actions.
// Repo pubblico: solo fasi, modelli, numeri e motivi tecnici. Mai nomi di file, titoli, prompt o testi.
import fs from 'node:fs';

// Listini letti il 28/12/2026. USD per milione di token [da quando, input, output]; l'output comprende i token di ragionamento.
//   ai.google.dev/gemini-api/docs/pricing · console.groq.com/docs/speech-to-text · elevenlabs.io/pricing/api
// Un modello che non è qui resta «senza prezzo» (costo.senzaPrezzo) e non si inventa: si aggiunge una riga.
export const PREZZI_AL = '2026-12-28';
const FLASH = [['2026-01-01', 0.75, 3.75], ['2027-01-01', 1.5, 7.5]]; // il 1° gennaio raddoppia
export const PREZZI_TOKEN = [
  [/^gemini-3\.[678]-flash(-preview)?$/, FLASH],
  [/^gemini-3\.5-flash(-preview)?$/, [['2026-01-01', 1.5, 9]]],
  [/^gemini-3\.5-flash-lite(-preview)?$/, [['2026-01-01', 0.3, 2.5]]],
  [/^gemini-3\.1-flash-lite(-preview)?$/, [['2026-01-01', 0.25, 1.5]]],
  // oltre 200.000 token in ingresso il prezzo è l'altro
  [/^gemini-3(\.1)?-pro(-preview)?$/, [['2026-01-01', 2, 12]], { oltre: 200_000, input: 4, output: 18 }],
];
// USD al secondo; Groq conta almeno 10 s a richiesta
export const PREZZI_SECONDO = {
  'whisper-large-v3': { usd: 0.111 / 3600, minimo: 10 },
  'whisper-large-v3-turbo': { usd: 0.04 / 3600, minimo: 10 },
  scribe_v2: { usd: 0.2 / 3600 },
  'audio-isolation': { usd: 0.12 / 60 },
  'sound-generation': { usd: 0.12 / 60 },
  music: { usd: 0.15 / 60 },
};

const giornoDi = (quando) => new Date(quando).toISOString().slice(0, 10);
/** USD di una chiamata a token, col listino del giorno; null se il modello non è in tabella */
export function costoToken(modello, { input = 0, output = 0 } = {}, quando = Date.now()) {
  const voce = PREZZI_TOKEN.find(([re]) => re.test(String(modello)));
  if (!voce) return null;
  const [, listini, lungo] = voce, giorno = giornoDi(quando);
  const [, i, o] = listini.filter(([da]) => da <= giorno).at(-1) || listini[0];
  const [pi, po] = lungo && input > lungo.oltre ? [lungo.input, lungo.output] : [i, o];
  return (input * pi + output * po) / 1e6;
}
export function costoSecondi(modello, secondi) {
  const p = PREZZI_SECONDO[modello];
  return p ? Math.max(p.minimo || 0, secondi) * p.usd : null;
}

// ---------- registro delle chiamate ----------
// Una voce: { fase, servizio, modello, chiesto?, esito, ms, input?, output?, secondi?, usd?, gratis?, abbonamento?, inputMandato?, motivo?, poi? }
export const VOCI = [];
/** `gratis` = chiave gratuita o crediti di prova; `abbonamento` = Claude con l'abbonamento (usd = quanto costerebbe con l'API) */
export function registra(voce) {
  const v = { quando: Date.now(), esito: 'ok', ...voce };
  VOCI.push(v);
  // processo figlio (Ultron in anticipo): le voci passano al Regista da un file
  if (process.env.REGISTA_TELEMETRIA_FILE) { try { fs.appendFileSync(process.env.REGISTA_TELEMETRIA_FILE, `${JSON.stringify(v)}\n`); } catch { /* senza telemetria si lavora lo stesso */ } }
  return v;
}
/** token di una risposta di Gemini: quelli di ragionamento si pagano come output */
export const tokenGemini = (u) => ({ input: (u?.promptTokenCount || 0) + (u?.toolUsePromptTokenCount || 0), output: (u?.candidatesTokenCount || 0) + (u?.thoughtsTokenCount || 0) });
/** risposta JSON del comando `claude` */
export const voceClaude = (j, modello) => ({ servizio: 'claude', modello: Object.keys(j?.modelUsage || {}).join('+') || modello, abbonamento: true, usd: j?.total_cost_usd ?? null,
  input: (j?.usage?.input_tokens || 0) + (j?.usage?.cache_creation_input_tokens || 0) + (j?.usage?.cache_read_input_tokens || 0), output: j?.usage?.output_tokens || 0 });
/** la fase la dice chi chiama, subito dopo (segnaAttesaAI): va all'ultima chiamata di quel modello ancora senza fase. `scarto` = pagata ma non usabile */
export function daiFase(fase, modello, scarto = null) {
  const v = VOCI.findLast((x) => !x.fase && x.chiesto === modello);
  if (v) Object.assign(v, { fase }, scarto ? { esito: 'scartata', motivo: String(scarto).slice(0, 120) } : {});
  return Boolean(v);
}
/** voci di un'altra macchina del giro */
export const aggiungi = (voci) => { VOCI.push(...voci); };
/** voci scritte da un altro processo (JSON a righe): si leggono una volta sola, il file resta vuoto. Una riga rovinata si salta */
export function raccogli(file) {
  let righe = [];
  try { righe = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); fs.writeFileSync(file, ''); } catch { return 0; }
  let n = 0;
  for (const r of righe) { try { VOCI.push(JSON.parse(r)); n++; } catch { /* riga a metà */ } }
  return n;
}

// ---------- riassunto ----------
const tondo = (n) => Math.round(n * 1e4) / 1e4;
const costoDi = (v) => (v.gratis || v.abbonamento ? 0 : v.usd ?? (v.secondi != null ? costoSecondi(v.modello, v.secondi) : ['ok', 'scartata'].includes(v.esito) ? costoToken(v.modello, v, v.quando) : 0));
export function riassunto(voci = VOCI, { durate = {}, giro = '', azione = '' } = {}) {
  const perFase = {}, senzaPrezzo = new Set();
  let totale = 0, abbonamento = 0, incerto = 0;
  for (const v of voci) {
    const f = perFase[v.fase || 'altro'] ||= { chiamate: 0, riuscite: 0, input: 0, output: 0, secondiAudio: 0, attesaS: 0, usd: 0, modelli: [] };
    const usd = costoDi(v);
    f.chiamate++; f.attesaS += (v.ms || 0) / 1000;
    if (v.esito === 'ok') { f.riuscite++; if (!f.modelli.includes(v.modello)) f.modelli.push(v.modello); }
    f.input += v.input || 0; f.output += v.output || 0; f.secondiAudio += v.secondi || 0;
    if (usd == null) senzaPrezzo.add(v.modello); else { f.usd += usd; totale += usd; }
    if (v.abbonamento) abbonamento += v.usd || 0;
    // annullata o scaduta: non si sa se Google la conta. Si mostra a parte il solo ingresso, mai nel totale
    if (v.esito !== 'ok' && v.inputMandato && !v.gratis) incerto += costoToken(v.modello, { input: v.inputMandato }, v.quando) || 0;
  }
  for (const f of Object.values(perFase)) { f.usd = tondo(f.usd); f.attesaS = Math.round(f.attesaS * 10) / 10; f.secondiAudio = Math.round(f.secondiAudio * 10) / 10; }
  const fallback = voci.map((v, i) => (v.esito === 'ok' ? null : { fase: v.fase || 'altro', da: v.modello, esito: v.esito, a: v.poi || voci.slice(i + 1).find((x) => x.fase === v.fase)?.modello || null,
    s: Math.round((v.ms || 0) / 100) / 10, motivo: String(v.motivo || '').slice(0, 120) })).filter(Boolean);
  return {
    schemaVersion: 1, giro, azione, quando: new Date().toISOString(),
    costo: { totaleUsd: tondo(totale), stimato: true, valuta: 'USD', listinoDel: PREZZI_AL, perFase: Object.fromEntries(Object.entries(perFase).map(([k, f]) => [k, f.usd])),
      senzaPrezzo: [...senzaPrezzo], forseInPiuUsd: tondo(incerto), claudeAbbonamentoUsd: tondo(abbonamento) },
    fasi: perFase, fallback, durate,
    chiamate: voci.map((v) => { const usd = costoDi(v); return { ...v, quando: new Date(v.quando || 0).toISOString(), costoUsd: usd == null ? null : Math.round(usd * 1e6) / 1e6 }; }),
  };
}
export const dollari = (n) => (n > 0 && n < 0.01 ? 'meno di 1 cent' : `$${n.toFixed(2).replace('.', ',')}`);

// tabella per $GITHUB_STEP_SUMMARY: si legge a colpo d'occhio, senza un nome né un testo
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export function riepilogoMarkdown(r, parziale = false) {
  const k = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n || '–'));
  const quanti = r.fallback.length;
  const righe = [`### 💶 Costo stimato ${dollari(r.costo.totaleUsd)} · ⏱️ ${r.durate.totale != null ? mmss(r.durate.totale) : '–'} · 🔁 ${quanti} ${quanti === 1 ? 'ripiego' : 'ripieghi'}${parziale ? ' (solo la prima macchina, il totale è in «unisci»)' : ''}`, ''];
  if (Object.keys(r.fasi).length) {
    righe.push('| Fase | Modello che ha risposto | Token letti / scritti | Audio | Attesa | Costo |', '|---|---|---|---|---|---|');
    for (const [nome, f] of Object.entries(r.fasi).sort((a, b) => b[1].usd - a[1].usd)) {
      righe.push(`| ${nome} | ${f.modelli.join(', ') || 'nessuno'}${f.chiamate > f.riuscite ? ` (${f.riuscite} su ${f.chiamate} chiamate)` : ''} | ${f.input || f.output ? `${k(f.input)} / ${k(f.output)}` : '–'} | ${f.secondiAudio ? `${Math.round(f.secondiAudio)} s` : '–'} | ${Math.round(f.attesaS)} s | ${dollari(f.usd)} |`);
    }
    righe.push('');
  }
  if (quanti) righe.push('**Ripieghi**', ...r.fallback.map((f) => `- ${f.fase}: ${f.da} ${f.esito} dopo ${Math.round(f.s)} s${f.a ? ` → ${f.a}` : ''}`), '');
  if (r.durate.tappe) righe.push(`**Tempi** ${Object.entries(r.durate.tappe).map(([n, s]) => `${n} ${mmss(s)}`).join(' · ')}`, '');
  const note = [
    r.costo.forseInPiuUsd > 0 ? `fino a ${dollari(r.costo.forseInPiuUsd)} in più se Google conta le chiamate annullate o scadute` : '',
    r.costo.claudeAbbonamentoUsd > 0 ? `Claude è nell'abbonamento (con l'API sarebbero ${dollari(r.costo.claudeAbbonamentoUsd)})` : '',
    r.costo.senzaPrezzo.length ? `senza prezzo in tabella: ${r.costo.senzaPrezzo.join(', ')}` : '',
    `listini del ${r.costo.listinoDel}`,
  ].filter(Boolean);
  righe.push(`_${note.join(' · ')}_`, '');
  return righe.join('\n');
}
