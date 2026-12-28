// Schermate informative per l'Elaborato (Denis, 28/11: «informativo e intrattenente, meno statico; integra le parti che rendono Ultron
// capace di cercare e creare»). Gemini nella regia ne mette poche (4 in 230 s): qui un secondo passaggio dedicato, con Claude Opus
// (o Gemini se Claude non c'è), legge il parlato e propone una schermata ogni 7–9 s ancorata alle frasi (F012 + ritardo). Si salva nella
// regia (regia.schermate), così tutte le macchine del render vedono le stesse. Mai un errore: se non risponde, resta la regia com'era.
import { claude, claudePronto, gemini } from './motion-ai.mjs';

export const TIPI_INFO = new Set(['titolo', 'numeri', 'lista', 'primadopo', 'parola', 'chat', 'terminale', 'lineatempo', 'versus']);

export const PROMPT_SCHERMATE = (testoMateriale, presenti = []) => `Sei l'autore delle schermate informative di un video verticale di un creator italiano (@itsblackden). Denis parla a ripresa unica e il video deve INFORMARE e INTRATTENERE: ogni 15–20 secondi di parlato (non di più: poche schermate, ma che aggiungono qualcosa) compare, sopra la sua testa, una schermata animata che mostra l'informazione che sta dicendo, così arriva anche a chi guarda senza audio.

Ti do il materiale: le frasi di Denis con il loro numero (F001, F002…) e i tempi. Rispondi SOLO con un array JSON, niente altro. Ogni elemento:
{"frase": "F012", "ritardo": 0.3, "dur": 3, "tipo": "titolo", "titolo": "…", "testo": "…", "voci": ["…"]}
- \`frase\`: la frase in cui Denis dice quella cosa; \`ritardo\`: secondi dopo l'inizio della frase (0–3); \`dur\`: 2,5–4.
- Tipi (SOLO questi):
  - \`titolo\`: un nome (persona, luogo, organizzazione, legge, prodotto, concetto) → \`testo\` = il nome in maiuscolo con la parola chiave tra asterischi (es. "LA *NAKBA*", max 26 caratteri), \`titolo\` = 2–4 parole che dicono cos'è (es. "esodo palestinese del 1948", "disegno di legge", "definizione", "dichiarazione") SOLO se sei sicuro al 100% e non è controverso; la riga piccola è NEUTRA: mai etichette di giudizio come "propaganda", "disinformazione", "fake", "crimine" (se è un'opinione di Denis, scrivi "dichiarazione" o niente); altrimenti \`titolo\` vuoto.
  - \`numeri\`: dati detti da Denis → \`voci\`: 2–3 elementi «numero + parola» ("1920", "oggi").
  - \`lista\`: Denis elenca 2–4 cose → \`voci\` brevi (max 24 caratteri l'una).
  - \`primadopo\`: un confronto «da X a Y» → \`voci\`: [prima, dopo] con numeri detti da Denis.
  - \`parola\`: la frase più forte del momento in 1–3 parole (max 22 caratteri), \`testo\` con la parola chiave tra asterischi.
  - \`lineatempo\`: Denis ripercorre date o tappe (2–4) → \`voci\`: ["1920 inizio", "1948 …", "oggi"] (anno detto da Denis + 1–2 parole, oppure «oggi»).
  - \`versus\`: SOLO se Denis contrappone esplicitamente due cose (due posizioni, due parti, un prima e un dopo) con le sue parole; mai due frasi qualunque → \`voci\`: ["A", "B"] (max 20 caratteri l'una, parole sue).
  - \`chat\` / \`terminale\`: solo se Denis parla di scrivere a un'AI o di un comando.
- Varia i tipi: almeno 4 diversi, mai lo stesso tipo due volte di fila. Mai nei primi 3 secondi. Una schermata ogni 15–20 s circa su tutto il video, solo dove c'è un dato, un nome, un elenco, una cronologia o un confronto che Denis dice davvero; mai per ripetere una frase. NON usare \`parola\` (le parole giganti ci sono già), escluse l'ultima frase e queste già presenti: ${presenti.length ? presenti.map((s) => `${s.tipo}@${s.frase || s.at}`).join(', ') : 'nessuna'}.
- REGOLE: solo informazioni dette da Denis o certe e non controverse; MAI numeri, date o nomi che Denis non ha detto (salvo la didascalia sicura del \`titolo\`); mai giudizi, accuse o insulti scritti come fatti: se Denis dà un'opinione forte, usa \`parola\` con le sue parole. Se la trascrizione ha sbagliato un nome, scrivilo giusto. Se in un punto non c'è niente di informativo da mostrare, salta.

MATERIALE:
${testoMateriale}`;

const ha = (testoMateriale, s) => s.replace(/[^\d]/g, ' ').split(/\s+/).filter((n) => n.length >= 2).every((n) => testoMateriale.includes(n));

/** testo della risposta → schermate valide (le cifre devono comparire nel parlato; frasi esistenti; tipi ammessi). */
export function leggiSchermateAI(risposta, testoMateriale) {
  const m = /\[[\s\S]*\]/.exec(String(risposta || ''));
  let lista = [];
  try { lista = JSON.parse(m ? m[0] : '[]'); } catch { return []; }
  const frasi = new Set(String(testoMateriale).match(/\bF\d{3}\b/g) || []);
  const out = [];
  for (const k of Array.isArray(lista) ? lista : []) {
    const tipo = String(k?.tipo || '').toLowerCase();
    if (!TIPI_INFO.has(tipo) || !frasi.has(String(k.frase))) continue;
    const voci = (Array.isArray(k.voci) ? k.voci : []).map((v) => String(v).slice(0, 28)).filter(Boolean);
    const campi = [k.titolo, k.testo, ...voci].map((x) => String(x || ''));
    // numeri inventati: ogni cifra scritta deve essere nel parlato (il titolo-didascalia di un nome può avere date sicure, ma non nei dati)
    if (tipo !== 'titolo' && !campi.every((c) => ha(testoMateriale, c))) continue;
    if (['numeri', 'lista', 'primadopo', 'lineatempo', 'versus'].includes(tipo)) { if (voci.length < 2) continue; }
    if ((tipo === 'titolo' || tipo === 'parola') && !String(k.testo || '').trim()) continue;
    out.push({ frase: String(k.frase), ritardo: Math.min(3, Math.max(0, Number(k.ritardo) || 0)), dur: Math.min(4, Math.max(2.5, Number(k.dur) || 3)), tipo,
      ...(k.titolo ? { titolo: String(k.titolo).slice(0, 40) } : {}), ...(k.testo ? { testo: String(k.testo).slice(0, 60) } : {}), ...(voci.length ? { voci: voci.slice(0, 4) } : {}) });
  }
  return out;
}

/** unisce quelle dell'AI della regia e le nuove: la stessa frase non ha due schermate, il tipo non si ripete di fila. */
export function unisciSchermate(esistenti = [], nuove = []) {
  const tutte = [...esistenti];
  for (const n of nuove) if (!tutte.some((e) => e.frase && e.frase === n.frase)) tutte.push(n);
  return tutte.sort((a, b) => String(a.frase).localeCompare(String(b.frase)));
}

export async function generaSchermateAI({ testoMateriale, regia, log = () => {} }) {
  const presenti = Array.isArray(regia?.schermate) ? regia.schermate : [];
  const prompt = PROMPT_SCHERMATE(testoMateriale, presenti);
  let testo = '';
  if (process.env.REGISTA_SCHERMATE_AI !== 'gemini' && claudePronto()) {
    const prima = process.env.MOTION_CLAUDE;
    process.env.MOTION_CLAUDE = process.env.SCHERMATE_CLAUDE || 'opus';
    try { testo = (await claude([{ text: prompt }], 'Rispondi solo con un array JSON.', 'schermate')).testo; log(`schermate informative: Claude ${process.env.MOTION_CLAUDE}`); }
    catch (e) { log(`schermate informative: Claude non ha risposto (${String(e.message).split('\n')[0]}), provo Gemini`); }
    finally { if (prima == null) delete process.env.MOTION_CLAUDE; else process.env.MOTION_CLAUDE = prima; }
  }
  if (!testo) { const r = await gemini([{ text: prompt }], 'Rispondi solo con un array JSON.', true, 'schermate'); testo = r.testo; log(`schermate informative: ${r.modello}`); }
  const nuove = leggiSchermateAI(testo, testoMateriale);
  log(`schermate informative: ${nuove.length} proposte valide`);
  return unisciSchermate(presenti, nuove);
}
