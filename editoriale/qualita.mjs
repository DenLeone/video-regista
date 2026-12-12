// 🧪 Controlli di qualità dei testi del carosello (12/12, dal caso MCU «Avengers: Doomsday»): cinque difetti strutturali che il solo schema
// non vede. Moduli puri (niente rete, niente Gemini): li usano genera.mjs (normalizzaScaletta, validaScaletta) e i test.
//   1. numero orfano in copertina (un «7» pescato da un'altra slide)
//   2. fatti ripetuti fra slide diverse
//   3. date che si contraddicono fra slide
//   4. promessa del titolo non mantenuta («guida minima» senza l'elenco)
import { LIMITI } from './tema.ts';

const senzaAccenti = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const PAROLA = /[\p{L}\p{N}][\p{L}\p{N}'’.&+-]*/gu;
const parole = (t) => (String(t ?? '').match(PAROLA) || []).map((p) => p.replace(/[.'’-]+$/, ''));
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GIORNI = ['lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato', 'domenica'];
const NUMERI_PAROLA = { due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12 };
// parole di servizio che non contano come «contenuto» quando si confrontano titoli, etichette e slide (italiano + inglese)
const SERVIZIO = new Set(('il lo la i gli le un uno una di a da in con su per tra fra e ed o ma se che chi cui non piu poi gia del dello della dei degli delle al allo alla ai agli alle dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle '
  + 'come quando dove perche cosa anche ancora molto tutto tutta tutti tutte ogni sempre mai solo quello quella questo questa questi queste loro sono era fu sara hanno ha ho the of to in on at for from by with and or but that this these those it its is are was were be been').split(' '));

// ───────────────────────── 1. numero orfano in copertina ─────────────────────────
/**
 * Il numero gigante della copertina c'è solo se è legato al titolo: (a) la cifra compare nel titolo o nel kicker («7 titoli», «sette film», «dal 2019»:
 * un elenco numerato coerente con quel numero) oppure (b) ha un'etichetta esplicita che condivide una parola piena con il titolo.
 * Altrimenti è un KPI orfano (il «7 anni» della slide 2 in copertina) e va tolto.
 */
export function numeroCopertinaCoerente(cop) {
  const numero = String(cop?.numero ?? '').trim();
  if (!numero) return { ok: true, motivo: '' };
  const cifre = [...numero.matchAll(/\d[\d.,]*/g)].map((m) => m[0].replace(/[.,]+$/, '').replace(/[.,]/g, ''));
  const testo = `${cop.kicker || ''} ${cop.titolo || ''}`;
  const token = parole(senzaAccenti(testo));
  const cifreNelTitolo = new Set(token.map((t) => (/^\d/.test(t) ? t.replace(/[.,]/g, '') : NUMERI_PAROLA[t] ? String(NUMERI_PAROLA[t]) : '')).filter(Boolean));
  if (cifre.some((c) => cifreNelTitolo.has(c))) return { ok: true, motivo: 'il numero è nel titolo' };
  const piene = (t) => new Set(parole(senzaAccenti(t)).filter((p) => p.length >= 4 && !SERVIZIO.has(p) && !/^\d/.test(p)));
  const et = piene(cop.etichetta || '');
  const tit = piene(testo);
  if (et.size && [...et].some((p) => tit.has(p))) return { ok: true, motivo: 'etichetta legata al titolo' };
  return { ok: false, motivo: cop.etichetta ? 'l\'etichetta del numero non c\'entra col titolo' : 'numero senza etichetta e non nel titolo' };
}

/** Toglie il numero orfano dalla copertina (e la sua etichetta). Restituisce il numero tolto o ''. Modifica la scaletta. */
export function togliNumeroOrfano(scaletta) {
  const cop = scaletta?.slide?.[0];
  if (!cop || cop.layout !== 'copertina' || !cop.numero) return '';
  if (numeroCopertinaCoerente(cop).ok) return '';
  const tolto = cop.numero;
  delete cop.numero;
  delete cop.etichetta;
  return tolto;
}

// ───────────────────────── entità e fatti ─────────────────────────
const MAIUSC = /^\p{Lu}/u;
const TUTTO_MAIUSC = /^[\p{Lu}\p{N}&+.'’-]+$/u;
const inizioFrase = (testo, i) => {
  const prima = testo.slice(0, i).replace(/[\s*"«“'(]+$/u, '');
  return !prima || /[.!?…:]$/.test(prima);
};

/**
 * Le entità di un testo (nomi propri, titoli, cifre con unità), in minuscolo senza accenti: sequenze di parole con la maiuscola («Endgame Encore»),
 * parole in CamelCase («VisionQuest»), sigle e cifre con unità («40 mln», «15%»). Una maiuscola a inizio frase da sola non conta.
 * `escludi` = parole del tema/titolo di copertina (l'argomento stesso è in tutte le slide, non è un doppione).
 */
export function entitaTesto(testo, escludi = new Set()) {
  const grezzo = String(testo ?? '');
  const t = grezzo.replace(/\*\*/g, '');
  const trovate = new Set();
  // le parole chiave in **grassetto** con una maiuscola o una cifra sono nomi, titoli o cifre scelti dalla redazione: entità esplicite
  for (const m of grezzo.matchAll(/\*\*([^*\n]+?)\*\*/g)) {
    const chiave = senzaAccenti(m[1].replace(/[.,;:!?»”…)\]\s]+$/u, '').trim());
    const parti = chiave.split(' ');
    if (/[\p{Lu}\d]/u.test(m[1]) && parti.length <= 4 && !parti.every((p) => escludi.has(p) || MESI.includes(p) || GIORNI.includes(p) || SERVIZIO.has(p))) trovate.add(chiave);
  }
  const toks = [...t.matchAll(PAROLA)].map((m) => ({ s: m[0].replace(/[.'’-]+$/, ''), i: m.index }));
  let corrente = [];
  const chiudi = () => {
    const run = corrente;
    if (run.length) {
      const chiave = senzaAccenti(run.map((c) => c.s).join(' '));
      const parti = chiave.split(' ');
      if (!parti.every((p) => escludi.has(p) || MESI.includes(p) || GIORNI.includes(p) || SERVIZIO.has(p))) trovate.add(chiave);
    }
    corrente = [];
  };
  for (const tk of toks) {
    const camel = /\p{Ll}\p{Lu}/u.test(tk.s);
    const cap = MAIUSC.test(tk.s) && tk.s.length >= 3 && (!TUTTO_MAIUSC.test(tk.s) || tk.s.length <= 5) && !/^\d/.test(tk.s);
    if (!cap) { chiudi(); continue; }
    // a inizio frase la maiuscola è normale: conta solo se CamelCase o se prosegue in una sequenza
    if (inizioFrase(t, tk.i) && !camel) { chiudi(); continue; } // «Sono», «Rivedere», «Con»: maiuscole di frase, non nomi
    corrente.push(tk);
  }
  chiudi();
  // una sola parola a inizio frase, senza seguito, non è un'entità: le «sequenze» di una parola sola valgono solo se non a inizio frase
  for (const m of t.matchAll(/\d[\d.,]*\s?(%|mln|mila|milioni|miliardi|mld|\$|€|anni|euro|dollari)(?![\p{L}])/giu)) trovate.add(senzaAccenti(m[0]).replace(/\s+/g, ' '));
  return [...trovate];
}

const testoSlide = (s) => [s.titolo, s.testo, ...(s.elenco || [])].filter(Boolean).join('. ');
const parolePiene = (t) => new Set(parole(senzaAccenti(t)).filter((p) => p.length >= 6 && !SERVIZIO.has(p) && !/^\d/.test(p)));
const intersezione = (a, b) => [...a].filter((x) => b.has(x));
const paroleTema = (scaletta) => new Set(parole(senzaAccenti(`${scaletta?.tema || ''} ${scaletta?.slide?.[0]?.titolo || ''} ${scaletta?.slide?.[0]?.kicker || ''} ${scaletta?.slide?.[0]?.parola || ''}`)).filter((p) => p.length >= 3));

// ───────────────────────── 2. fatti ripetuti ─────────────────────────
/**
 * Due slide di mezzo (dato/ritaglio) non possono portare gli stessi fatti: stesse entità chiave (≥ 2) o testo quasi uguale. Restituisce gli errori
 * (vuoto = va bene), nel formato che torna al prompt.
 */
export function fattiRipetuti(scaletta) {
  const slide = scaletta?.slide || [];
  const errori = [];
  const escludi = paroleTema(scaletta);
  const mezzo = slide.map((s, i) => ({ s, i })).filter(({ s, i }) => i > 0 && i < slide.length - 1 && ['dato', 'ritaglio'].includes(s.layout));
  const ent = mezzo.map(({ s }) => new Set(entitaTesto([s.testo, ...(s.elenco || [])].filter(Boolean).join('. '), escludi)));
  const piene = mezzo.map(({ s }) => parolePiene([s.testo, ...(s.elenco || [])].filter(Boolean).join(' ')));
  for (let a = 0; a < mezzo.length; a++) {
    for (let b = a + 1; b < mezzo.length; b++) {
      const comuni = intersezione(ent[a], ent[b]);
      const uniti = new Set([...piene[a], ...piene[b]]);
      const jac = uniti.size ? intersezione(piene[a], piene[b]).length / uniti.size : 0;
      if (comuni.length >= 2 || (jac >= 0.55 && piene[a].size >= 5 && piene[b].size >= 5)) {
        const dettaglio = comuni.length ? ` (${comuni.slice(0, 3).join(', ')})` : '';
        errori.push(`slide ${mezzo[a].i + 1} e ${mezzo[b].i + 1} ripetono gli stessi fatti${dettaglio}: ogni slide porta fatti, nomi e cifre DIVERSI dalle altre`);
      }
    }
  }
  return errori;
}

// ───────────────────────── 3. date che si contraddicono ─────────────────────────
const DATA_MESE = new RegExp(`(?:(\\d{1,2})\\s+)?(${MESI.join('|')})\\s+(20\\d\\d)`, 'iu');
/** Le date «mese anno» (con il giorno se c'è) scritte nel kicker e nella data di una slide. */
export function dateDellaSlide(s) {
  const fuori = [];
  for (const campo of [s.data, s.kicker]) {
    const m = DATA_MESE.exec(senzaAccenti(campo || ''));
    if (m) fuori.push({ giorno: m[1] ? Number(m[1]) : 0, mese: MESI.indexOf(m[2]), anno: Number(m[3]), testo: `${m[2]} ${m[3]}` });
  }
  return fuori;
}

/**
 * Lo stesso fatto ha UNA data in tutto il carosello: due slide che parlano della stessa cosa (stessa entità, o almeno 3 parole piene in comune) con
 * mesi diversi nello stesso anno si contraddicono («novembre 2026» sulla 2, «dicembre 2026» sulla 5).
 */
export function dateIncoerenti(scaletta) {
  const slide = scaletta?.slide || [];
  const errori = [];
  const escludi = paroleTema(scaletta);
  const info = slide.map((s) => ({ date: dateDellaSlide(s), ent: new Set(entitaTesto(testoSlide(s), escludi)), piene: parolePiene(testoSlide(s)) }));
  for (let a = 0; a < slide.length; a++) {
    for (let b = a + 1; b < slide.length; b++) {
      const stessoFatto = intersezione(info[a].ent, info[b].ent).length >= 1 || intersezione(info[a].piene, info[b].piene).length >= 3;
      if (!stessoFatto) continue;
      for (const x of info[a].date) {
        for (const y of info[b].date) {
          if (x.anno === y.anno && (x.mese !== y.mese || (x.giorno && y.giorno && x.giorno !== y.giorno))) {
            errori.push(`slide ${a + 1} e ${b + 1}: date diverse (${x.testo} / ${y.testo}) per lo stesso fatto: usa UNA data sola in tutto il carosello`);
          }
        }
      }
    }
  }
  return [...new Set(errori)];
}

// ───────────────────────── 4. promessa del titolo ─────────────────────────
const NUMERI = `\\d+|${Object.keys(NUMERI_PAROLA).join('|')}`;
export const PROMESSA = new RegExp(`(^|[^\\p{L}])(guida|selezione|elenco|lista|classifica|recuper\\p{L}*|cosa (?:vedere|guardare|recuperare|sapere|serve)|da (?:vedere|guardare|recuperare|sapere)|(?:${NUMERI})\\s+(?:titoli|film|serie|cose|motivi|passi|episodi|punti|regole|errori|tappe))(?![\\p{L}])`, 'iu');

/** La copertina o la tesi promettono una guida, una selezione, un elenco di titoli o punti? */
export function promettiElenco(scaletta) {
  const cop = scaletta?.slide?.[0] || {};
  return PROMESSA.test(senzaAccenti([cop.kicker, cop.titolo, cop.testo, scaletta?.tesi].filter(Boolean).join(' ')));
}

/** Una voce dell'elenco: una riga secca, niente Markdown né punti in coda. */
export const voceElencoOk = (v) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= LIMITI.caratteriVoceElenco && !/[*\n]/.test(v);

/** Errori dell'elenco: forma delle voci (3–4, una riga ciascuna) e, se la copertina promette un elenco, almeno una slide di mezzo che lo mantiene. */
export function erroriElenco(scaletta) {
  const slide = scaletta?.slide || [];
  const errori = [];
  slide.forEach((s, i) => {
    if (!s.elenco) return;
    if (!['dato', 'ritaglio'].includes(s.layout)) errori.push(`slide ${i + 1}: l'"elenco" va solo in "dato" o "ritaglio"`);
    if (!Array.isArray(s.elenco) || s.elenco.length < LIMITI.vociElencoMin || s.elenco.length > LIMITI.vociElencoMax) errori.push(`slide ${i + 1}: l'"elenco" vuole da ${LIMITI.vociElencoMin} a ${LIMITI.vociElencoMax} voci, sono ${s.elenco?.length ?? 0}`);
    else if (!s.elenco.every(voceElencoOk)) errori.push(`slide ${i + 1}: ogni voce dell'"elenco" è UNA riga secca (massimo ${LIMITI.caratteriVoceElenco} caratteri, niente asterischi)`);
  });
  if (promettiElenco(scaletta)) {
    const concreto = slide.slice(1, -1).some((s) => Array.isArray(s.elenco) && s.elenco.length >= LIMITI.vociElencoMin && s.elenco.length <= LIMITI.vociElencoMax && s.elenco.every(voceElencoOk));
    if (!concreto) errori.push(`la copertina promette una guida o una selezione: una slide di mezzo deve avere l'"elenco" concreto di ${LIMITI.vociElencoMin}–${LIMITI.vociElencoMax} voci (titoli o punti, una riga ciascuna), non solo il commento che la lista esiste`);
  }
  return errori;
}

/** Tutti i controlli di questo modulo, per validaScaletta. */
export const erroriQualita = (scaletta) => [...fattiRipetuti(scaletta), ...dateIncoerenti(scaletta), ...erroriElenco(scaletta)];
