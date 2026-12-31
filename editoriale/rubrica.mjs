// ⚖️ Editoriale: quanto pesa un errore sui fatti (31/12). Prima ogni rilievo fermava il carosello allo stesso modo, un «circa 90%» come un'accusa inventata.
// «blocco» = non si pubblica mai: copertina e titoli, senso cambiato, prezzi, date, nomi, fonti e citazioni inventate, temi delicati (accuse, salute, soldi).
// «imprecisione» = un arrotondamento o un dettaglio secondario: fino a MAX_IMPRECISIONI si pubblica, ma solo col tasto di Denis; oltre il carosello è da rifare.
// Funzioni pure, zero AI: nel dubbio è un blocco.
import { quantita, testiPubblici } from './scrittura.mjs';

export const MAX_IMPRECISIONI = 2;
export const ARROTONDA = 0.05; // «circa 1.200» per 1.187 sì, «1.300» no
const MESE = /^°?\s*(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)/iu;
const DELICATO = new RegExp(`(?<![\\p{L}])(?:${[
  'accus|indagat|indagin|inchiest|arrest|truff|frod|reat[oi]|condann|denunc|process[oi] (?:a|per|contro|penal)|colpevol|corruzion|rubat|furt[oi]|violenz|molest|abus|spi(?:a|ato|are|onaggio)|illegal|mort[eiao]|uccis|vittim',
  'salute|malatt|tumor|cancr|farmac|medicin|vaccin|sintom|terapi|dos[ei] |dosagg|guari|gravidanz|diagnos|suicid|depression',
  'invest|guadagn|rendiment|borsa|azionist|mutu[oi]|prestit|debit|fallit|falliment|bancarott|licenzi|stipend|tass[ea] |tasse|mult[ae] |sanzion|risarciment|rimbors',
].join('|')})`, 'iu');
const NEGA = /(?<![\p{L}])(?:non|né|mai|nessun\p{L}*|nulla|niente|senza|not|no|never|without|none)(?![\p{L}])/giu;

/** Accuse, salute e soldi: qui un errore piccolo non esiste. */
export const temaDelicato = (t) => DELICATO.test(`${t ?? ''} `);

const significative = (v) => String(v).replace(/^0\.?0*|\.|(?<!\.\d*)0+$/g, '').length;
/**
 * Il numero scritto è un arrotondamento di uno che la fonte riporta? Stesso tipo (percentuale con percentuale), stesso ordine di grandezza, più tondo dell'originale.
 * Mai per i prezzi, le date e gli anni: quelli o sono giusti o sono sbagliati.
 */
export function arrotondato(scritto, testo, fonte) {
  const q = quantita(String(testo || '')).filter((x) => `${x.scritto}${x.perc ? '%' : ''}` === scritto);
  return q.length > 0 && q.every((x) => {
    if (x.valuta || MESE.test(x.dopo) || (x.nudo && !x.perc && Number.isInteger(x.valore) && x.valore >= 1900 && x.valore <= 2100)) return false;
    return quantita(String(fonte || '')).some((y) => !y.valuta && y.perc === x.perc && !MESE.test(y.dopo) && y.valore > 0
      && Math.abs(y.valore - x.valore) / y.valore <= ARROTONDA && significative(x.valore) < significative(y.valore));
  });
}

/** `m` = un motivo di verifica.mjs, col testo della pagina in `contesto` e, per le frasi, la frase vera della fonte in `prova` e il parere sul peso in `peso`. */
export function pesa(m, { titolo = '', contesto = '', fonte = '', prova = '', peso = '' } = {}) {
  if (m.dove === 'pagina 1' || temaDelicato(contesto || m.testo)) return 'blocco';
  if (m.tipo === 'numero') return !titolo.includes(m.testo.replace(/%$/, '')) && arrotondato(m.testo, contesto, fonte) ? 'imprecisione' : 'blocco';
  if (m.tipo !== 'frase' || peso !== 'dettaglio' || !prova || temaDelicato(prova)) return 'blocco';
  if (titolo && (titolo.includes(m.testo) || m.testo.includes(titolo))) return 'blocco';
  if ((m.testo.match(NEGA) || []).length !== (prova.match(NEGA) || []).length) return 'blocco'; // un «non» in più o in meno ribalta il senso
  if (quantita(m.testo).some((x) => x.valuta || x.perc || x.valore > 10)) return 'blocco'; // le cifre le giudica la regola dei numeri
  if ((m.testo.match(/(?<=\S\s+)\p{Lu}[\p{L}\p{N}-]+/gu) || []).some((n) => !prova.includes(n))) return 'blocco'; // un nome che la frase della fonte non ha
  return 'imprecisione';
}

/**
 * All'ultimo tentativo di scrittura un arrotondamento innocuo non butta via il carosello: gli errori senza quelli ammessi. Se sono più di MAX_IMPRECISIONI restano tutti.
 * Gli errori hanno la forma di datiFuoriFonte: «slide 2: il numero «90%» nella fonte non c'è…».
 */
export function senzaArrotondamenti(errori, scaletta, fonte) {
  const testi = new Map(testiPubblici(scaletta).map(([d, t]) => [d, t]));
  const ammesso = (e) => {
    const m = /^(slide (\d+)|didascalia): il numero «(.+?)»/.exec(e);
    if (!m) return false;
    const x = scaletta.slide?.[Number(m[2]) - 1], titolo = x ? [x.numero, x.etichetta, x.titolo].filter(Boolean).join(' ') : '';
    return pesa({ tipo: 'numero', dove: m[2] ? `pagina ${m[2]}` : 'didascalia', testo: m[3] }, { titolo, contesto: testi.get(m[1]) || '', fonte }) === 'imprecisione';
  };
  const restano = errori.filter((e) => !ammesso(e));
  return errori.length - restano.length > MAX_IMPRECISIONI ? errori : restano;
}

/** Il verdetto su tutto il carosello: { esito: 'ok' | 'da guardare' | 'da rifare', blocchi, imprecisioni }. */
export function verdetto(motivi) {
  const blocchi = motivi.filter((m) => m.gravita !== 'imprecisione'), imprecisioni = motivi.filter((m) => m.gravita === 'imprecisione');
  return { esito: blocchi.length || imprecisioni.length > MAX_IMPRECISIONI ? 'da rifare' : imprecisioni.length ? 'da guardare' : 'ok', blocchi, imprecisioni };
}
