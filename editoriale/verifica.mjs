// 🔒 Editoriale News: il lasciapassare per Instagram. Dopo che le pagine sono disegnate si guardano i testi che escono DAVVERO (accorciati, ritoccati, didascalia
// compresa) e si chiede: ogni frase, numero, nome e fonte citata ha un riscontro nell'articolo letto? L'esito sta in qa.json («verifica») e pubblica-ig.mjs lo pretende:
// senza «verificato» non esce niente, né col tasto né a orario. Nato dal post del 24/12: un «91%» mai scritto da nessuno e una fonte mai aperta.
// Nel log pubblico vanno solo i conteggi; frasi e motivi stanno su Drive e su Telegram.
import { PROMPT_PROVE, affermazioni, attribuzioniFuoriFonte, bersaglioCambiato, esaminaProve, nomiFuoriFonte, numeriSenzaRiscontro, testiPubblici } from './scrittura.mjs';
import { MAX_IMPRECISIONI, pesa, verdetto } from './rubrica.mjs';

export const VERIFICATO = 'verificato', NON_VERIFICATO = 'non verificato';
const breve = (t, n) => { const x = String(t ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1).trim()}…` : x; };
const luogo = (n) => (Number(n) ? `pagina ${n}` : 'didascalia');
const uguale = (a, b) => String(a || '').replace(/^fonte:\s*/i, '').replace(/\s+/g, ' ').trim().toLowerCase() === String(b || '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * → { esito, fonte: { letta, citata, indirizzo }, frasi: { totale, provate }, motivi: [{ tipo, dove, testo, perche }], imprecisioni: [come i motivi] }
 * Un motivo pesa «blocco» o «imprecisione» (rubrica.mjs): fino a 2 imprecisioni il carosello resta verificato e le porta in `imprecisioni`, oltre finiscono tutte nei motivi.
 * scaletta.prove = le frasi già provate dal revisore; `fonti` = il testo che aveva davanti; `fonteLetta` = testata e data dell'articolo letto ('' = nessun articolo);
 * `testoDiDenis` = la fonte è il testo mandato da lui (29/12): vale come letta anche senza testata, ma non si cita niente che lui non abbia scritto;
 * `aperti` = rilievi sui fatti che il revisore non ha mai chiuso: bloccano sempre, anche se una seconda domanda desse un altro parere;
 * `chiedi(prompt)` = Gemini, usato una volta sola e solo per le frasi non ancora provate.
 */
export async function verificaFatti({ scaletta, caption = '', fonti = '', fonteLetta = '', indirizzo = '', completa = true, testoDiDenis = false, aperti = [], chiedi = null } = {}) {
  const motivi = [], slide = scaletta?.slide || [];
  const titoloDi = (dove) => { const x = slide[Number(/^pagina (\d+)$/.exec(dove)?.[1]) - 1]; return x ? [x.numero, x.etichetta, x.titolo].filter(Boolean).join(' ').replace(/\*+/g, '') : ''; };
  const aggiungi = (tipo, dove, testo, perche, x = {}) => {
    if (motivi.some((m) => m.tipo === tipo && m.dove === dove && m.testo === testo)) return;
    const m = { tipo, dove, testo: breve(testo, 300), perche: breve(perche, 400) };
    motivi.push({ ...m, gravita: pesa(m, { titolo: titoloDi(dove), fonte: fonti, ...x }) });
  };

  // 1. la fonte: un articolo letto per intero, ed è quello che si cita
  const letta = fonteLetta || (testoDiDenis && fonti.trim() ? 'il tuo testo' : '');
  if (!letta) aggiungi('fonte', 'carosello', '', 'nessun testo letto');
  else if (!completa) aggiungi('fonte', 'carosello', fonteLetta, 'articolo letto solo in parte');
  const riga = /^\s*fonte:\s*(.+)$/im.exec(caption)?.[1] || '';
  for (const [dove, citata] of [...slide.map((x, i) => [luogo(i + 1), x.fonte]), ['didascalia', riga]]) if (citata && !uguale(citata, fonteLetta)) aggiungi('attribuzione', dove, citata, fonteLetta ? `la fonte letta è «${fonteLetta}»` : 'fonte citata ma mai letta');

  // 2. numeri, nomi e fonti citate nei testi: li controlla il codice, senza Gemini
  for (const [dove, t] of [...testiPubblici(scaletta).map(([d, x]) => [d.replace('slide', 'pagina'), x]), ['didascalia', caption.replace(/^\s*fonte:.*$/gim, '').replace(/#\S+/g, '')]]) {
    for (const n of numeriSenzaRiscontro(t, fonti)) aggiungi('numero', dove, n, 'nell\'articolo questo numero non c\'è', { contesto: t.replace(/\*+/g, '') });
    for (const x of bersaglioCambiato(t, fonti)) aggiungi('frase', dove, x.testo, `cambia il senso: l'articolo dice «${x.fonte}»`);
    for (const n of attribuzioniFuoriFonte(t, fonti)) aggiungi('attribuzione', dove, n, 'citato come fonte, ma l\'articolo letto non lo nomina');
  }
  for (const e of nomiFuoriFonte(scaletta, fonti)) { const m = /^(?:slide (\d+)|didascalia): «(.+?)»/.exec(e); if (m) aggiungi('nome', luogo(m[1]), m[2], 'l\'articolo non lo nomina'); }

  for (const e of aperti) { const m = /^(?:slide (\d+)|didascalia): (.+)$/s.exec(e); aggiungi('frase', m ? luogo(m[1]) : 'carosello', '', m ? m[2] : e); }

  // 3. le frasi: valgono quelle provate con una citazione che nell'articolo c'è davvero. Le altre (testo cambiato dopo il controllo, risposta mancante) si provano ora
  const frasi = affermazioni(scaletta), provate = new Set((scaletta?.prove || []).filter((p) => p.regge && p.trovata).map((p) => `${p.slide}|${p.testo}`));
  const chiave = (f) => `${f.slide}|${f.testo}`;
  let resto = frasi.filter((f) => !provate.has(chiave(f)));
  if (resto.length && chiedi && fonti.trim()) {
    const esame = await Promise.resolve(chiedi(PROMPT_PROVE(resto, fonti))).then((j) => esaminaProve(j, resto, fonti)).catch(() => null);
    for (const p of esame?.elenco || []) {
      if (p.regge && p.trovata) { provate.add(chiave(p)); continue; }
      aggiungi('frase', luogo(p.slide), p.testo, p.fonte && p.trovata ? `l'articolo dice: «${p.fonte}»` : p.fonte ? 'la frase portata a sostegno nell\'articolo non c\'è' : 'nell\'articolo non c\'è', { peso: p.peso, prova: p.fonte && p.trovata ? p.fonte : '' });
    }
    const risposte = new Set((esame?.elenco || []).map(chiave));
    resto = resto.filter((f) => !risposte.has(chiave(f)));
  }
  for (const f of resto) if (!provate.has(chiave(f))) aggiungi('frase', luogo(f.slide), f.testo, MUTA);

  const { esito, blocchi, imprecisioni } = verdetto(motivi), rifare = esito === 'da rifare';
  return {
    esito: rifare ? NON_VERIFICATO : VERIFICATO,
    fonte: { letta, citata: riga, ...(indirizzo ? { indirizzo } : {}) },
    frasi: { totale: frasi.length, provate: frasi.filter((f) => provate.has(chiave(f))).length },
    motivi: rifare ? [...blocchi, ...imprecisioni] : [],
    imprecisioni: rifare ? [] : imprecisioni,
    ...(rifare && !blocchi.length ? { troppe: imprecisioni.length } : {}),
  };
}

/** Il blocco del publisher: '' = si può pubblicare, altrimenti il perché. Una cartella senza verifica (vecchia, fatta a mano o dal PC) vale come non verificata. */
export function motivoBlocco(qa) {
  if (!qa) return 'fatti non verificati: manca qa.json';
  if (!qa.verifica) return 'fatti non verificati: nessuno li ha confrontati con un articolo';
  const n = qa.verifica.motivi?.length || 0;
  if (qa.verifica.esito !== VERIFICATO || n || !qa.verifica.fonte?.letta) return `fatti non verificati: ${n || 'alcuni'} senza riscontro nell'articolo`;
  if ((qa.verifica.imprecisioni?.length || 0) > MAX_IMPRECISIONI) return 'troppe imprecisioni: carosello da rifare';
  return qa.esito === 'bloccato' ? 'controllo qualità non superato' : '';
}

const MUTA = 'nessuno l\'ha confrontata con l\'articolo'; // il revisore non ha risposto: non è un errore del testo
const html = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const TIPI = { fonte: 'fonte', attribuzione: 'fonte citata', numero: 'numero', nome: 'nome', frase: 'frase' };
/** I motivi uno per riga per Telegram: prima fonti e numeri, poi le frasi. Si ferma prima del limite del messaggio, mai a metà di una riga. */
export function elencoMotivi(verifica, { massimo = 2400 } = {}) {
  const ordine = Object.keys(TIPI), tutti = [...(verifica?.motivi || [])].sort((a, b) => ordine.indexOf(a.tipo) - ordine.indexOf(b.tipo)), righe = [];
  let lungo = 0;
  for (const m of tutti) {
    const riga = `• <b>${html(m.dove)}</b>, ${TIPI[m.tipo] || m.tipo}${m.testo ? `: «${html(breve(m.testo, 160))}»` : ''}\n   ${html(breve(m.perche, 180))}`;
    if (lungo + riga.length > massimo) break;
    righe.push(riga); lungo += riga.length + 1;
  }
  if (righe.length < tutti.length) righe.push(`…e altri ${tutti.length - righe.length} in qa.json`);
  return righe.join('\n');
}
/** Le imprecisioni ammesse, una riga ciascuna, per l'avviso «da guardare». */
export const righeImprecisioni = (verifica) => (verifica?.imprecisioni || []).map((m) => `${m.dove}: piccola imprecisione${m.testo ? `, «${breve(m.testo, 160)}»` : ''}: ${m.perche}`);
/** Fatti verificati, ma il revisore non era contento del resto: si pubblica solo se Denis preme il tasto. */
export const avvisoRiserve = (riserve) => `👀 <b>Carosello da guardare prima di pubblicare</b>
I fatti sono verificati. Non parte da solo: decidi tu se va bene.

${riserve.slice(0, 8).map((r) => `• ${html(breve(r.replace(/^slide (\d+)/, 'pagina $1'), 500))}`).join('\n')}`;
export const avvisoNonVerificato = (verifica, cartella = '') => `⛔ <b>Carosello NON verificato: non si può pubblicare</b>
Niente «Pubblica ora», e la pubblicazione lo rifiuta anche a orario.

${verifica?.troppe ? `Nessun errore grave, ma ${verifica.troppe} imprecisioni: il massimo è ${MAX_IMPRECISIONI}.\n\n` : ''}<b>Senza riscontro nella fonte (${verifica?.motivi?.length || 0}):</b>
${elencoMotivi(verifica)}

Fonte letta: ${verifica?.fonte?.letta ? html(verifica.fonte.letta) : 'nessuna'}. ${verifica?.motivi?.length && verifica.motivi.every((m) => m.perche === MUTA) ? 'Gemini non ha risposto al controllo: rilancia più tardi con lo stesso testo.' : 'Rimanda il testo con dentro anche questi dati.'}${cartella ? `\nCartella: <b>${html(cartella)}</b>` : ''}`;
