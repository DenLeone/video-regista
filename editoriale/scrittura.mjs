// ✍️ Editoriale: come si scrive (News e Shop). Regole pure, senza rete: le usano i prompt (che le dicono) e i validatori (che le fanno rispettare).
// Ogni errore è una frase che torna al modello: dice dove, che cosa non va e che cosa fare. Nei messaggi c'è al massimo il pezzo di frase sbagliato.
import { domandaChiusa } from './tema.ts';
import { ARCHETIPI, archetipoDi } from './design.ts';
import { quoteNel } from './oggetti.mjs';

const piatto = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").toLowerCase();
const pulito = (t) => String(t ?? '').replace(/\*+/g, '');
export const contaParole = (t) => pulito(t).split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

// ───────────────────────── 1. inglese non tradotto ─────────────────────────
// parole inglesi che in italiano non esistono (fuori le ambigue: a, in, no, me, do, come, more, all, or, are, per)
const EN = new Set(('the of and with for from your you is was were this that these those its it will can has have been not now but what how why when who best than into by on to at be my we our they their there here just only even over under after before while because '
  + 'said says which would could should between through during against also such than faster better cheaper according including companies customers about new coming soon available release released launch launched free limited update updated watch must get gets make makes made every first last next most right back up out').split(' '));
// parole italiane di servizio: qui una sequenza inglese finisce di sicuro
const IT = new Set(('il lo la i gli le un uno una di a da in con su per tra fra e ed o ma se che chi cui non piu poi del dello della dei degli delle al allo alla ai agli alle dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle '
  + 'come quando dove perche anche ancora ogni solo quello quella questo questa sono era ha hanno ho si ci ne mai senza dopo prima').split(' '));
// le sole parole che un titolo inglese lascia minuscole («Lord of the Rings»): «Coming soon» non è un nome
const PICCOLE = new Set('the of and with for from to at by on into under over'.split(' '));
const maiuscola = (s) => /^[\p{Lu}\p{N}]/u.test(s);

/**
 * I pezzi di frase in inglese rimasti nel testo. Restano ammessi: nomi e titoli con le iniziali maiuscole («The Last of Us»), comandi e codice,
 * termini singoli («open source», «streaming») e ciò che è già scritto nel tema (`ammessi`).
 */
export function inglese(testo, ammessi = '') {
  // il tema scusa un pezzo in inglese solo se è scritto in italiano: il titolo di un articolo straniero non è un lasciapassare
  if (!(piatto(ammessi).match(/\p{L}+/gu) || []).some((p) => IT.has(p) && !['a', 'in', 'come'].includes(p))) ammessi = '';
  const noto = ` ${piatto(ammessi).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const t = pulito(testo).replace(/`[^`]*`|https?:\/\/\S+|\/[a-z][\w:-]*[^.;]*/gi, ' · ')
    .replace(/\b(?:npm|npx|pip|pip3|brew|git|curl|docker|sudo|claude|gh)\s+[^.;]*/g, ' · '); // comandi solo in minuscolo: «Claude is…» è una frase, non un comando
  const trovati = [];
  for (const frase of t.split(/[.!?;:()«»“”"·\n]+|\s[–—-]\s/)) {
    const p = [...frase.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’&-]*/gu)].map((m) => { const k = piatto(m[0]); return { s: m[0], k, en: EN.has(k) || /^(it's|don't|you're|we're|can't|i'm|that's|let's)$/.test(k), it: IT.has(k) }; });
    let gruppo = [];
    const chiudi = () => {
      while (gruppo.length && !gruppo.at(-1).en && !maiuscola(gruppo.at(-1).s)) gruppo.pop();
      const en = gruppo.filter((x) => x.en).length, altre = gruppo.filter((x) => !x.en);
      const nome = altre.length > 0 && maiuscola(gruppo[0].s) && altre.every((x) => maiuscola(x.s)) && gruppo.every((x) => !x.en || maiuscola(x.s) || PICCOLE.has(x.k));
      const pezzo = gruppo.map((x) => x.s).join(' ');
      if (en >= 2 && !nome && !noto.includes(` ${piatto(pezzo).replace(/[^\p{L}\p{N}]+/gu, ' ')} `)) trovati.push(pezzo);
      gruppo = [];
    };
    p.forEach((x, i) => {
      if (x.it) return chiudi();
      if (x.en || maiuscola(x.s)) return gruppo.push(x);
      // una parola minuscola sconosciuta fa parte della frase inglese solo se sta tra due parole inglesi («the best way to»)
      if (gruppo.at(-1)?.en && p[i + 1]?.en) gruppo.push(x); else chiudi();
    });
    chiudi();
  }
  return [...new Set(trovati)];
}

// ───────────────────────── 2. tempi che scadono ─────────────────────────
const GIORNO = '(?:lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)';
// «ancora oggi», «al giorno d'oggi», «oggi come allora» valgono anche fra un anno: si tolgono prima di cercare. Un'offerta no: «ancora oggi in sconto» scade
const SENZA_TEMPO = /(?<![\p{L}])(?:(?:ancora|tuttora) oggi(?! (?:in |a )?(?:offerta|sconto|promo))|al giorno d'oggi|a tutt'oggi|oggi(?:,)? come (?:allora|ieri|un tempo|una volta))(?![\p{L}])/gu;
const SCADE = [
  /(?<!d')(?<![\p{L}])(?:oggi|ieri|domani|dopodomani|stasera|stamattina|stamane|stanotte)(?![\p{L}])/gu,
  /(?:in|nelle) (?:queste|prossime|ultime) (?:\d+ )?ore|ultim'ora|ultima ora|poche ore|pochi giorni fa|da poche ore/gu,
  /(?<![\p{L}\d])(?:\d+|un|una|due|tre|qualche) (?:ore|ora|giorno|giorni) fa/gu,
  /(?<![\p{L}])(?:tra|fra) (?:\d+|un|una|due|tre|qualche|poche|pochi) (?:ore|ora|giorno|giorni)/gu,
  /(?:questa|prossima|scorsa) settimana|settimana (?:prossima|scorsa)|(?:questo|prossimo|scorso) (?:weekend|fine settimana)/gu,
  /(?<![\p{L}])appena (?:uscit|annunciat|arrivat|lanciat|rilasciat|pubblicat|presentat)[aeio]/gu,
  // «prima di giovedì», «esce venerdì»: sì; «giovedì 14 gennaio», «ogni domenica», «la domenica»: no
  new RegExp(`(?<!(?<![\\p{L}])(?:ogni|la|il|le|i) )(?<![\\p{L}])${GIORNO}(?![\\p{L}])(?! \\d)`, 'gu'),
];
/** Le espressioni di tempo che fra un giorno sono false. Il giorno della settimana vale solo con la data accanto. */
export function tempiCheScadono(testo, ammessi = '') {
  const t = piatto(pulito(testo)).replace(/\s+/g, ' ').replace(SENZA_TEMPO, ' · '), noto = piatto(ammessi);
  return [...new Set(SCADE.flatMap((re) => [...t.matchAll(re)].map((m) => m[0].trim())))].filter((x) => !noto.includes(x));
}

// ───────────────────────── 3. frasi fatte ─────────────────────────
const re = (s) => new RegExp(`(?<![\\p{L}])(?:${s})`, 'gu');
const BROCHURE = re([
  'proposta interessante', 'soluzione (?:\\p{L}+ e )?(?:potente|completa|ideale|perfetta|pratica|versatile|definitiva)', '(?:ideale|perfett[aoie]) per', 'compagn[oa] (?:ideale|perfett[oa])', '(?:ottimo|buon|eccellente) rapporto qualita',
  'design (?:elegante|moderno|accattivante|raffinato|minimal)', 'esperienza (?:unica|immersiva|completa|senza pari)', '(?:alta|altissima|ottima) qualita', 'prestazioni (?:elevate|eccellenti|al top|straordinarie)', "all'avanguardia", "di ultima generazione",
  'al livello successivo', 'non puo mancare', 'tutto cio (?:di cui|che)', "di(?:re|ci|')? addio a", 'fa la differenza', 'unisce \\p{L}+ e', 'coniuga', 'pensat[oa] per chi', 'a portata di mano', 'senza compromessi', 'porta con se', 'un must', 'must have', 'perche sceglier',
].join('|'));
const RASSEGNA = re([
  'fa(?:nno)? discutere', "cresce l'attesa", "c'e grande attesa", 'una cosa e certa', 'non e tutto', "c'e di piu", 'resta da vedere', 'staremo a vedere', 'segna (?:un|una) (?:passo avanti|svolta)', '(?:nel panorama|nel mondo) (?:de|di)', 'secondo quanto (?:riportat|trapelat)\\p{L}*',
  'stando a(?:l|i|lle)', 'si prepara a', 'sotto i riflettori', 'nel mirino', 'fan in delirio', 'il web (?:si|e) ', 'conquista (?:il pubblico|i fan|tutti)', 'un vero e proprio', 'una vera e propria', 'in un mondo in cui', 'non solo[^.;:]{2,60}ma anche', 'apre (?:nuovi scenari|nuovi orizzonti|un nuovo capitolo)', 'il futuro (?:e|di)',
].join('|'));
const SOCIAL = re([
  '(?:salva|condividi) (?:il|questo|per|con)(?: \\p{L}+)?(?: post| carosello| dopo| amic\\p{L})', 'salvalo', '(?:tagga|swipe|seguici|seguimi)(?![\\p{L}])', 'commenta (?:qui|sotto|con)', 'scorri (?:per|il|la|l)(?![\\p{L}])', 'segui (?:la pagina|per|il profilo|itsblackden)', 'nei commenti', 'dimmi la tua', 'dicci la tua', '(?:cosa|che) ne pens', 'fammi sapere', 'fateci sapere', 'link in bio', 'grazie per', 'e tu\\?', 'e voi\\?',
  "se ti e piaciut", 'non perdert', 'resta aggiornat', 'parte 2(?!\\d)', 'le prove(?=[.!]?$)',
].join('|'));
const NON_E = /(?<![\p{L}])non (?:e|sono|era) (?:solo |soltanto |semplicemente )?[^.,;:!?]{2,45}[,;:.—–] ?(?:e|sono|era) (?=\p{L})/gu;
const cerca = (t, r) => [...new Set([...piatto(pulito(t)).replace(/\s+/g, ' ').matchAll(r)].map((m) => m[0].trim()))];
/** Le frasi fatte di un testo: [{ tipo, frase }]. `social` si cerca ovunque: nessuna slide chiede like, salvataggi o commenti. */
export const frasiFatte = (t) => [
  ...cerca(t, BROCHURE).map((frase) => ({ tipo: 'da brochure', frase })), ...cerca(t, RASSEGNA).map((frase) => ({ tipo: 'da rassegna stampa', frase })),
  ...cerca(t, SOCIAL).map((frase) => ({ tipo: 'da manuale social', frase })), ...cerca(t, NON_E).map((frase) => ({ tipo: 'a effetto («non è X, è Y»)', frase })),
];

/** Le tre regole di lingua su un campo → errori pronti per il modello. */
export function erroriLingua(dove, testo, ammessi = '') {
  return [
    ...inglese(testo, ammessi).map((x) => `${dove}: inglese non tradotto («${x}»): dillo in italiano`),
    ...tempiCheScadono(testo, ammessi).map((x) => `${dove}: «${x}» domani è già falso: scrivi la data («14 gennaio») o togli il riferimento`),
    ...frasiFatte(testo).map(({ tipo, frase }) => `${dove}: frase ${tipo} («${frase}»): metti il fatto al suo posto`),
  ];
}

// numeri da 11 in su scritti in lettere («cinquemila pasti»). Fuori: secoli e nomi con la maiuscola (il Novecento), decenni («anni ottanta»), «cento per cento»
const UNITA = '(?:due|tre|quattro|cinque|sei|sette|otto|nove)';
const DECINE = '(?:venti|trenta|quaranta|cinquanta|sessanta|settanta|ottanta|novanta)';
const SOTTO_CENTO = `(?:${DECINE}(?:due|tre|quattro|cinque|sei|sette|nove)|(?:vent|trent|quarant|cinquant|sessant|settant|ottant|novant)(?:uno|otto)|trenta|quaranta|cinquanta|sessanta|settanta|ottanta|novanta|undici|dodici|tredici|quattordici|quindici|sedici|diciassette|diciotto|diciannove)`;
const IN_LETTERE = new RegExp(`(?<![\\p{L}])(?<!anni )(?:${UNITA}?cento${SOTTO_CENTO}|${UNITA}cento|(?:${UNITA}|dieci|venti|${SOTTO_CENTO}|${UNITA}?cento)mila|${SOTTO_CENTO})(?![\\p{L}])`, 'gu');
export const numeriInLettere = (t) => [...new Set([...pulito(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^\p{Lu}/u, (x) => x.toLowerCase()).matchAll(IN_LETTERE)].map((m) => m[0]))];

// la chiusura non è un comunicato stampa
export const PAROLE_CHIUSURA = 28; // il prompt ne chiede 20
const COMUNICATO = re(['rappresenta(?:no)? (?:un|il|la|lo|l)', 'si conferma(?:no)?', '(?:rimane|resta) il (?:centro|cuore|punto)', 'sul territorio', 'volt[aoie] a(?![\\p{L}])', "nell'ottica di", "in un'ottica", 'al fine di', 'a sostegno d', 'testimonia', 'mira a(?![\\p{L}])', 'si inserisce in', 'nel segno d', "all'insegna d"].join('|'));

// ───────────────────────── 4. ripetizioni ─────────────────────────
const VUOTE = new Set(('sono hanno viene essere avere fare molto tutto tutti tutte prima dopo sempre anche ancora quando quanto quello quella questo questa delle degli della dello dalla nella sulla perche senza circa oltre invece altri altre').split(' '));
/** Le parole piene di un testo ridotte alla radice (prime 5 lettere: «batteria/batterie», «carica/caricare») più i numeri. */
export const radici = (t) => new Set((piatto(pulito(t)).match(/\d[\d.,]*|\p{L}{4,}/gu) || []).filter((p) => !VUOTE.has(p)).map((p) => (/^\d/.test(p) ? p.replace(/[.,]/g, '') : p.slice(0, 5))));
/** Quanto il testo più corto è già dentro l'altro (0–1). Sotto `minimo` parole piene non si giudica. */
export function sovrapposizione(a, b, minimo = 3) {
  const x = radici(a), y = radici(b), corto = Math.min(x.size, y.size);
  return corto < minimo ? 0 : [...x].filter((p) => y.has(p)).length / corto;
}
/** Il titolo della slide 2 che ridice la copertina («Anthropic blocca l'aiuto…» due volte, prova del 24/12). */
export function titoloRipetuto(a, b) {
  const x = radici(a), y = radici(b), comuni = [...x].filter((p) => y.has(p)).length;
  return comuni >= 3 && comuni / Math.min(x.size, y.size) >= 0.6;
}
/** Due titoli di fila con la stessa espressione («primo addestramento» in copertina e a pagina 2). I nomi propri («Claude Opus») non contano. */
export function espressioneRipetuta(a, b) {
  const coppie = (t) => {
    const p = (pulito(t).match(/[\p{L}\p{N}.-]+/gu) || []).filter((w) => /^\p{L}{4,}/u.test(w) && !VUOTE.has(piatto(w)));
    return new Map(p.slice(1).map((w, i) => [p[i], w]).filter(([x, y]) => !(/^\p{Lu}/u.test(x) && /^\p{Lu}/u.test(y))).map(([x, y]) => [`${piatto(x).slice(0, 6)} ${piatto(y).slice(0, 6)}`, `${x} ${y}`]));
  };
  const x = coppie(a);
  for (const [k, v] of coppie(b)) if (x.has(k)) return v;
  return '';
}
const NOTE = new Set(['iphone', 'ipad', 'ios', 'macos', 'youtube', 'whatsapp', 'ebook', 'ecommerce']);
/**
 * Nomi di aziende e prodotti scritti a memoria: con un articolo valgono solo quelli che l'articolo riporta, non quelli scritti nel tema (prova del 24/12: «xAI», mai nominata).
 * Si guardano i nomi scritti con la maiuscola in mezzo (xAI, OpenAI) e i marchi conosciuti: gli altri nomi, spesso tradotti, li controlla il revisore. Didascalia, etichette e domande comprese.
 */
export function nomiFuoriFonte(s, fonte) {
  const f = piatto(fonte), e = [];
  if (!f.trim()) return e;
  for (const [dove, testo] of testiPubblici(s)) {
    const nomi = new Set((testo.match(/(?<![\p{L}\p{N}])\p{L}*\p{Ll}\p{Lu}\p{L}*(?![\p{L}\p{N}])/gu) || []).filter((n) => !NOTE.has(n.toLowerCase())));
    for (const n of nomi) if (!f.includes(piatto(n))) e.push(`${dove}: «${n}» non è nella fonte: chiamalo come lo chiama la fonte, o toglilo`);
  }
  return e;
}
// «fermare la Cina» e «fermare il contrabbando verso la Cina» sono due notizie diverse (copertina del 28/12, passata anche dal revisore)
const CONTRO = '(?<![\\p{L}])(?:ferm|blocc|colp|attacc|sfid|fren|combatt|viet|pun|boicott|limit)\\p{L}*', ARTICOLO = "(?:(?:il|lo|la|i|gli|le)\\s+|l['’]\\s*)?", NOME_SOLO = "\\p{Lu}[\\p{L}\\d]+(?![\\p{L}\\d])";
/**
 * Le frasi che se la prendono col soggetto sbagliato: [{ testo, fonte }]. Si segnala solo il caso certo: nella fonte lo stesso tipo di verbo colpisce
 * qualcosa CHE RIGUARDA quel nome («fermare il traffico verso la Cina») e mai il nome stesso.
 */
export function bersaglioCambiato(testo, fonte) {
  const f = pulito(fonte), fuori = [];
  for (const m of pulito(testo).matchAll(new RegExp(`${CONTRO}\\s+${ARTICOLO}(${NOME_SOLO})`, 'gu'))) {
    if (new RegExp(`${CONTRO}\\s+${ARTICOLO}${m[1]}(?![\\p{L}\\d])`, 'u').test(f)) continue;
    const vero = new RegExp(`${CONTRO}\\s+${ARTICOLO}(?:\\p{Ll}[\\p{L}'’]*\\s+){1,5}?(?:verso|contro|in|a|da|di|per|con|tra|(?:nel|al|dal|del|sul)(?:l[oae]?|l['’])?|[dn]e?i|[dn]egli|agli|dagli|[dn]elle|alle|dalle)\\s*${ARTICOLO}${m[1]}(?![\\p{L}\\d])`, 'u').exec(f);
    if (vero) fuori.push({ testo: m[0], fonte: vero[0].replace(/\s+/g, ' ') });
  }
  return fuori;
}
/**
 * Con un articolo o un testo come fonte: i numeri del grafico stanno scritti lì (mai calcolati o a memoria) e una frase tra virgolette l'ha detta qualcuno.
 * Le citazioni tradotte si controllano solo in un caso sicuro: la fonte non ha nessun virgolettato, quindi ogni frase tra virgolette è inventata. Il resto lo vede il revisore.
 */
export function datiFuoriFonte(s, fonte) {
  const e = [], f = String(fonte || '');
  if (!f.trim()) return e;
  for (const [dove, t] of testiPubblici(s)) {
    for (const n of numeriSenzaRiscontro(t, f)) e.push(`${dove}: il numero «${n}» nella fonte non c'è: usa solo numeri scritti lì, o toglilo`);
    for (const x of bersaglioCambiato(t, f)) e.push(`${dove}: più largo della fonte: «${x.testo}»: la fonte dice «${x.fonte}»: scrivi quello, è un'altra notizia`);
    for (const n of attribuzioniFuoriFonte(t, f)) e.push(`${dove}: «${n}» è citato come fonte, ma l'articolo letto non lo nomina: togli l'attribuzione`);
  }
  const numeri = new Set(numeriDi(f)), citazioni = /[«“”"„]\s*\p{L}/u.test(f);
  (s?.slide || []).forEach((x, i) => {
    for (const v of x.grafico?.voci || []) { const n = numeriDi(String(v?.valore ?? '').replace('.', ',')); if (n.length && !n.every((y) => numeri.has(y))) e.push(`slide ${i + 1}: nel grafico «${v.etichetta}» vale ${v.valore}, ma nella fonte questo numero non c'è: copia solo numeri scritti lì, mai calcolati`); }
    if (!citazioni) for (const m of [x.titolo, x.testo].filter(Boolean).join(' ').matchAll(/[«“"]([^»”"]{8,}?)[»”"]/gu)) if (contaParole(m[1]) >= 4) e.push(`slide ${i + 1}: virgolettato inventato: «${m[1].slice(0, 80)}»: nella fonte nessuno lo dice, scrivilo senza virgolette`);
  });
  return e;
}
/** Tutto ciò che si legge in pagina e in didascalia, col posto in cui sta. */
export const testiPubblici = (s) => [
  ...(s?.slide || []).map((x, i) => [`slide ${i + 1}`, [x.kicker, [x.numero, x.etichetta].filter(Boolean).join(' '), x.titolo, x.testo, ...(x.elenco || []), ...(x.grafico?.voci || []).map((v) => v?.etichetta), x.grafico?.nota, x.disegno?.frase, x.domanda].filter(Boolean).map(pulito).join('. ')]),
  ['didascalia', [s?.tesi, s?.fatti || s?.numero_chiave, s?.metodo].filter(Boolean).map(pulito).join(' ')],
].filter(([, t]) => t.trim());

const MESI = 'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(' ');
const CIFRE = Object.entries({ 11: 'undici eleven', 12: 'dodici twelve dozen', 13: 'tredici thirteen', 14: 'quattordici fourteen', 15: 'quindici fifteen', 16: 'sedici sixteen', 17: 'diciassette seventeen', 18: 'diciotto eighteen', 19: 'diciannove nineteen', 20: 'venti twenty', 30: 'trenta thirty', 40: 'quaranta forty', 50: 'cinquanta fifty', 60: 'sessanta sixty', 70: 'settanta seventy', 80: 'ottanta eighty', 90: 'novanta ninety', 100: 'cento hundred', 1000: 'mille thousand' }).flatMap(([n, p]) => p.split(' ').map((w) => [w, Number(n)]));
const NUMERO = /(?<![\d.,])(\d+(?:[.,]\d+)*)(\s?(?:mila|thousand|k|mln|milion[ei]|million|mld|miliard[oi]|billion|bn)(?![\p{L}]))?/giu;
const PER_CENTO = /^\s?(?:%|per\s?cento|percent|pct|punti percentuali|percentage points)|^\s?(?:[-–]|e|and|to|al?|o|or)\s?(?:il\s|l')?\d+(?:[.,]\d+)?\s?(?:%|per\s?cento|percent)/iu;
export function quantita(t) {
  return [...String(t || '').matchAll(NUMERO)].map((m) => {
    const n = /^\d{1,3}(?:[.,]\d{3})+$/.test(m[1]) ? Number(m[1].replace(/[.,]/g, '')) : Number(m[1].replace(/[.,](?=.*[.,])/g, '').replace(',', '.')), u = (m[2] || '').trim().toLowerCase();
    const per = /^(?:mila|thousand|k)$/.test(u) ? 1e3 : /^(?:mln|mil)/.test(u) && !/^miliard/.test(u) ? 1e6 : u ? 1e9 : 1, dopo = t.slice(m.index + m[0].length);
    return { scritto: m[0].trim(), cifre: m[1].replace(/[.,]/g, ''), valore: Math.round(n * per * 1e4) / 1e4, nudo: per === 1, perc: PER_CENTO.test(dopo), valuta: /^\s?(?:€|\$|£|euro|dollar)/iu.test(dopo) || /[€$£]\s?$/.test(t.slice(0, m.index)), dopo };
  });
}
/** La data dell'articolo, scritta nella prima riga che riceve Gemini. */
const dataFonte = (f) => /^\[Articolo:[^\]]*?(\d{4}-\d{2}-\d{2})\]/.exec(f)?.[1] || '';
/**
 * I numeri di un testo che la fonte non riporta (24/12: «riducendo del 91%», mai scritto da nessuno). Stessa cifra scritta in un altro modo va bene
 * (5.000, 5mila, 5 thousand). Una percentuale vale solo se anche nella fonte è una percentuale. Non contano: gli interi fino a 10 senza % o valuta
 * (li conta chi scrive: «3 porte»; li guarda il revisore) e i giorni a ridosso della data dell'articolo («venerdì» diventa «18 dicembre»).
 */
export function numeriSenzaRiscontro(testo, fonte) {
  const f = pulito(fonte), la = quantita(f), data = dataFonte(String(fonte || '')), piana = ` ${piatto(f).replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  const aParole = new Set(CIFRE.filter(([w]) => piana.includes(` ${w} `)).map(([, n]) => n));
  const vicina = (g, mese) => [-1, 0, 1].some((a) => Math.abs(Date.UTC(Number(data.slice(0, 4)) + a, mese, g) - Date.parse(data)) <= 10 * 86_400_000);
  const fuori = quantita(pulito(testo)).filter((q) => {
    if (q.perc) return !la.some((x) => x.perc && (x.valore === q.valore || x.cifre === q.cifre));
    if (la.some((x) => x.valore === q.valore || (q.nudo && x.cifre === q.cifre))) return false;
    if (aParole.has(q.valore)) return false;
    if (q.nudo && !q.valuta && Number.isInteger(q.valore) && q.valore <= 10 && !/[.,]/.test(q.scritto)) return false;
    if (data) {
      const mese = MESI.indexOf(/^°?\s+(\p{L}+)/u.exec(q.dopo)?.[1]?.toLowerCase());
      if (mese >= 0 && q.valore <= 31 && vicina(q.valore, mese)) return false;
      if (q.scritto === data.slice(0, 4)) return false;
    }
    return true;
  });
  return [...new Set(fuori.map((q) => `${q.scritto}${q.perc ? '%' : ''}`))];
}
const NOME_CITATO = "(\\p{Lu}[\\p{L}\\p{N}.&’'-]*(?:\\s+(?:(?:di|del|della|of|the|for|and|&)\\s+)?\\p{Lu}[\\p{L}\\p{N}.&’'-]*)*)", DI = "(?:di|del|dello|della|dei|degli|delle|da|dal|dalla)\\s+|dell[’']|dall[’']", ART = "(?:(?:il|lo|la|i|gli|le)\\s+|l[’'])?";
const ATTRIBUITO = [
  new RegExp(`(?<![\\p{L}])(?<!(?:[Ii]l|[Uu]n|[Dd]el|[Aa]l|[Nn]el)\\s)[Ss]econdo\\s+${ART}${NOME_CITATO}`, 'gu'),
  new RegExp(`(?<![\\p{L}])(?:[Dd]at[oi]|[Aa]nalis[i]|[Ss]tudio|[Rr]icerca|[Rr]apporto|[Rr]eport|[Ii]ndagine|[Ss]ondaggio|[Cc]lassifica|[Ss]time|[Mm]isurat[oaie]|[Cc]ontat[oaie]|[Rr]ilevat[oaie])\\s+(?:${DI})${NOME_CITATO}`, 'gu'),
  new RegExp(`(?<![\\p{L}])[Ff]ont[ei]\\s*:\\s*${ART}${NOME_CITATO}`, 'gu'),
  new RegExp(`(?<![\\p{L}])(?:[Ss]crive|[Rr]iporta|[Rr]iferisce|[Ll]o dice|[Ss]tando a)\\s+${ART}${NOME_CITATO}`, 'gu'),
];
/** Chi viene citato come fonte («secondo X», «dati di X», «fonte: X») ma nella fonte letta non compare (24/12: «Artificial Analysis», mai letta). */
export function attribuzioniFuoriFonte(testo, fonte) {
  const f = ` ${piatto(fonte).replace(/[^\p{L}\p{N}]+/gu, ' ')} `, t = pulito(testo);
  const nomi = ATTRIBUITO.flatMap((re) => [...t.matchAll(re)].map((m) => m[1].replace(/[.’'-]+$/, '')));
  return [...new Set(nomi)].filter((n) => (piatto(n).match(/[\p{L}\p{N}]{3,}/gu) || []).some((w) => !f.includes(` ${w} `)));
}
export const numeriDi = (t) => (pulito(t).match(/\d+(?:[.,]\d+)*/g) || []).map((x) => x.replace(/[.,]/g, ''));

// ───────────────────────── 5. News: promessa, filo, chiusura ─────────────────────────
// copertina da titolo di rubrica: dice di che si parla, non che cosa succede
const DESCRITTIVO = /^(?:le |la |una |tutte le |ecco (?:le |la )?)?(?:novita (?:su|di|del|della|dei|delle|per|in|da)|guida (?:a|al|alla|ai|alle|all|per|completa|pratica)|tutto (?:su|quello|cio)|cosa (?:c'e da )?sapere|cos'e|che cos'e|come funziona|alla scoperta|uno sguardo|focus|aggiornamenti (?:su|di)|panoramica)(?![\p{L}])/u;
const VAGO = /(?<![\p{L}])(?:interessant\p{L}*|curios\p{L}*|importante|attuale|di tendenza|fa riflettere|e una (?:novita|notizia)|per (?:informarsi|sapere|scoprire))(?![\p{L}])/u;
const CONTESTO = /^(?:negli ultimi (?:anni|mesi|tempi)|da (?:tempo|anni|sempre)|nel (?:mondo|panorama|settore)|al giorno d'oggi|fin dall|(?:\p{L}+ ){1,3}(?:e|sono) (?:un'azienda|una societa|un'impresa|una startup|un colosso|una piattaforma) )/u;
export const RITMO = { slide: 3, scarto: 8 }; // con almeno 3 testi, tra il più corto e il più lungo ci sono almeno 8 parole
const testoDi = (s) => [s.titolo, s.testo, ...(s.elenco || [])].filter(Boolean).join('. ');

/** Avvisi per il log: non bloccano e non tornano al modello, che allungherebbe o taglierebbe frasi buone per una soglia. */
/** I titoli hanno tutti la stessa lunghezza? Il consiglio per chi scrive, o ''. */
export function titoliUguali(s) {
  const n = (s?.slide || []).map((x) => contaParole(x.titolo));
  return n.length >= 4 && Math.max(...n) - Math.min(...n) < (n.length > 4 ? 3 : 2) ? `titoli tutti lunghi uguali (${n.join(', ')} parole): rendine uno molto più corto (3–4 parole) o uno più lungo (8–9), senza perdere chi fa che cosa e senza toccare i fatti` : '';
}

// i verbi con cui si fa un titolo: due volte nello stesso carosello e le pagine sembrano la stessa
const VERBI_TITOLO = /(?<![\p{L}])(rischi|blocc|ferm|perd|vinc|cambi|sfid|accus|attacc|lanci|cresc|croll|minacc|promett|rifiut|rinunc|consegn|arriv|vuole|vogliono|chied)\p{L}*/gu;
/** «rischia» in copertina e «rischiano» a pagina 3 (prova del 24/12) → il consiglio, o ''. */
export function verboRipetuto(s) {
  const viste = new Map();
  for (const [i, x] of (s?.slide || []).entries()) for (const m of piatto(pulito(x.titolo)).matchAll(VERBI_TITOLO)) {
    const p = viste.get(m[1]);
    if (p && p.n !== i + 1) return `stesso verbo in due titoli: «${p.v}» (slide ${p.n}) e «${m[0]}» (slide ${i + 1}): cambialo in uno dei due, senza dire più della fonte`;
    if (!p) viste.set(m[1], { n: i + 1, v: m[0] });
  }
  return '';
}
/** La stessa espressione due volte nella didascalia («a due posti», prova del 24/12) → il consiglio, o ''. I nomi propri non contano. */
export function didascaliaRipetuta(s) {
  const viste = new Set();
  for (const frase of pulito([s?.tesi, s?.fatti].filter(Boolean).join('\n')).split(/[.!?:;,\n]+/)) {
    const p = frase.match(/[\p{L}\p{N}'’-]+/gu) || [];
    for (let i = 0; i + 3 <= p.length; i++) {
      const tre = p.slice(i, i + 3), k = piatto(tre.join(' '));
      if (viste.has(k)) return `didascalia: «${tre.join(' ')}» c'è due volte: la seconda volta dì un altro fatto`;
      if (tre.some((w) => w.length >= 4 && !VUOTE.has(piatto(w))) && tre.filter((w) => /^\p{Lu}/u.test(w)).length < 2) viste.add(k);
    }
  }
  return '';
}
// il contrasto promesso in "perche_fermarsi": se il titolo ne dice una metà sola, l'altra resta nascosta a pagina 2 (prova del 24/12, regali di Natale)
const SVOLTA = /(?:,\s*)?(?<![\p{L}])(?:ma|pero|eppure|nonostante|anche se|invece)(?![\p{L}])/u;
const CONTRASTO = /(?<![\p{L}])(?:ma|pero|eppure|nonostante|anche se|invece|piu .+ meno|meno .+ piu|(?:sale|salgono|cresc\p{L}+) .+ (?:cala|calano|scend\p{L}+)|(?:cala|calano|scend\p{L}+) .+ (?:sale|salgono|cresc\p{L}+))(?![\p{L}])/u;
/** Il titolo di copertina dice solo una metà del contrasto → il consiglio, o ''. */
export function contrastoNascosto(s) {
  const titolo = piatto(pulito(s?.slide?.[0]?.titolo)), perche = pulito(s?.perche_fermarsi);
  if (archetipoDi(s?.archetipo) !== 'news' || !titolo || CONTRASTO.test(titolo)) return '';
  const m = SVOLTA.exec(piatto(perche));
  const meta = m ? [perche.slice(0, m.index), perche.slice(m.index + m[0].length)] : [], t = radici(titolo);
  const fuori = meta.length && meta.every((x) => radici(x).size >= 2) ? meta.find((x) => ![...radici(x)].some((p) => t.has(p))) : '';
  return fuori ? `copertina: il titolo dice solo metà della notizia: «${fuori.replace(/^[\s,.;:]+|[\s,.;:]+$/g, '').slice(0, 100)}» resta nascosto. Metti le due metà nel titolo («Più risparmi, meno regali»), ${ARCHETIPI.news.parole[0]}–${ARCHETIPI.news.parole[1]} parole, senza dire più della fonte` : '';
}
/** I ritocchi di stile: ognuno si chiede una volta sola, e se il ritocco va storto resta la versione già approvata. */
export const ritocchi = (s) => [['contrasto', contrastoNascosto(s)], ['titoli', titoliUguali(s)], ['verbo', verboRipetuto(s)], ['didascalia', didascaliaRipetuta(s)]].filter(([, t]) => t);

export function avvisiScrittura(s) {
  const lunghe = (s?.slide || []).slice(1).filter((x) => x.testo).map((x) => contaParole(x.testo));
  const titoli = (s?.slide || []).map((x) => contaParole(x.titolo)), [da] = ARCHETIPI[archetipoDi(s?.archetipo)].parole;
  return [
    ...(lunghe.length >= RITMO.slide && Math.max(...lunghe) - Math.min(...lunghe) < RITMO.scarto ? [`ritmo: testi tutti lunghi uguali (${lunghe.join(', ')} parole)`] : []),
    ...(titoliUguali(s) ? [`ritmo: titoli tutti lunghi uguali (${titoli.join(', ')} parole)`] : []),
    ...[verboRipetuto(s), didascaliaRipetuta(s)].filter(Boolean),
    ...(titoli.length && titoli[0] < da ? [`copertina: titolo di ${titoli[0]} parole, consigliate almeno ${da}`] : []),
  ];
}

// «il 21% degli italiani…» sotto il titolo «Chi compra aspetta solo le promozioni» (prova del 24/12): una parte non è tutti
const GENTE = 'italian[ie]|famigli[ae]|person[ae]|consumator[ie]|utent[ie]|cittadin[ie]|intervistat[ie]|giovan[ie]|lavorator[ie]|client[ie]|acquirent[ie]|aziend[ae]|impres[ae]|genitor[ie]|student[ie]|viaggiator[ie]|pensionat[ie]|donn[ae]|uomini|popolazione';
const QUOTA_DI = new RegExp(`(\\d{1,3}(?:,\\d+)?)\\s?%\\s+(?:(?:degli|delle|dei|di|della) (?:\\p{L}+ )?(?:${GENTE}|chi|coloro)(?![\\p{L}])|(?:ha|hanno|non|si|dice|dichiar\\p{L}+|compra\\p{L}*|rinunc\\p{L}+|aspett\\p{L}+|pensa|preved\\p{L}+)(?![\\p{L}]))`, 'gu');
const TUTTI = new RegExp(`^(?:chi (?!l'ha|ha deciso|paga|decide|vince|perde)\\p{L}+|(?:gli|le|i) (?:\\p{L}+ )?(?:${GENTE})|tutt[ie]|nessuno|ogni (?:\\p{L}+ )?(?:${GENTE}))(?![\\p{L}])`, 'u');
const PARTE = /\d|(?<![\p{L}])(?:su (?:due|tre|quattro|cinque|sei|sette|otto|nove|dieci)|quasi|poch[ie]|alcun[ie]|qualche|parte|meta|terzo|quarto|quinto|minoranza|sempre (?:piu|meno)|molt[ie]|tant[ie]|piu|meno)(?![\p{L}])/u;
/** Il titolo parla di tutti, il testo di una quota sotto la metà → la percentuale, o ''. */
export function quotaPerTutti(x = {}) {
  const t = piatto(pulito(x.titolo)).trim();
  if (!TUTTI.test(t) || PARTE.test(t)) return '';
  const q = [...piatto(pulito(`${x.numero && /%/.test(x.numero) ? `${x.numero} ${x.etichetta || ''}. ` : ''}${x.testo || ''}`)).matchAll(QUOTA_DI)].map((m) => m[1]);
  return q.length && q.every((v) => Number(v.replace(',', '.')) < 50) ? q[0] : '';
}
/** Le quote di persone dette in un testo, in percentuale: «il 26% rinuncia», «un italiano su quattro» → [26, 25]. */
export const quoteDi = (testo) => [...[...piatto(pulito(testo)).matchAll(QUOTA_DI)].map((m) => Number(m[1].replace(',', '.'))), ...quoteNel(pulito(testo)).map((q) => Math.round((q.parte / q.su) * 1000) / 10)];
// le parole che dicono la stessa cosa: un dono è un regalo, tagliare e rinunciare sono un «no»
const UGUALI = [[/^(?:don[oi]|regal|pacch)/, 'regalo'], [/^(?:rinun|tagli|smett|smess|cance|salta|elimi|nessu)/, 'no'], [/^(?:compr|acqui|spesa|spese|spend|shopp)/, 'spesa'], [/^(?:soldi|denar)/, 'soldi']];
const FONDO = new RegExp(`^(?:${GENTE}|natal\\p{L}*|quot[ae]|percentuale|dato|anno)$`, 'u'); // di chi e quando: non dicono di che cosa si parla
const soggetti = (t) => {
  const p = piatto(pulito(t)).match(/\p{L}{3,}/gu) || [];
  return new Set([...(p.includes('non') ? ['no'] : []), ...p.filter((w) => !FONDO.test(w)).flatMap((w) => { const u = UGUALI.find(([re]) => re.test(w))?.[1]; return u ? [u] : [...radici(w)]; })]);
};
const PEZZI = /[.;:!?]\s+|,\s+|\s+(?:ma|mentre|e)\s+/u;
/**
 * Lo stesso controllo su tutto il carosello: il titolo di una pagina dice «Le famiglie rinunciano ai doni», ma la quota (26%) sta scritta altrove
 * (prova del 24/12). Si confronta col pezzo che parla della stessa cosa (almeno due parole in comune); se lì la quota è la metà o più, va bene.
 * Un titolo con due verbi si guarda un pezzo alla volta: «preferiscono viaggiare e tagliano i doni» regge per i viaggi (50,6%), non per i doni (26%).
 * → { quota, dove } o null.
 */
export function quotaAltrove(s, i) {
  const slide = s?.slide || [], t = piatto(pulito(slide[i]?.titolo)).trim();
  if (!TUTTI.test(t) || PARTE.test(t)) return null;
  const interi = t.split(PEZZI);
  for (const p of interi.length > 1 ? [t, ...interi] : [t]) { const q = quotaDelPezzo(s, i, soggetti(p)); if (q) return q; }
  return null;
}
function quotaDelPezzo(s, i, mie) {
  const slide = s?.slide || [], pezzi = [];
  slide.forEach((x, k) => { if (k !== i) for (const p of [`${x.numero || ''} ${x.etichetta || ''}`, x.titolo, ...String(x.testo || '').split(PEZZI), ...(x.elenco || [])]) pezzi.push([p, `slide ${k + 1}`]); });
  for (const p of [s.tesi, s.fatti].flatMap((c) => String(c || '').split(PEZZI))) pezzi.push([p, 'didascalia']);
  const trovati = pezzi.flatMap(([p, dove]) => {
    const q = quoteDi(p), perc = [...pulito(p).matchAll(/(\d{1,3}(?:,\d+)?)\s?%/g)].map((m) => Number(m[1].replace(',', '.')));
    const comuni = [...soggetti(p)].filter((w) => mie.has(w)).length;
    return comuni >= 2 && (q.length || perc.length) ? [{ quota: Math.max(...q, ...perc), gente: q.length > 0, comuni, dove }] : [];
  });
  const piu = Math.max(0, ...trovati.map((x) => x.comuni)), migliori = trovati.filter((x) => x.comuni === piu);
  return migliori.length && migliori.every((x) => x.quota < 50) ? migliori.find((x) => x.gente) || null : null;
}

/** Errori di scrittura di una scaletta News (vuoto = va bene). */
export function erroriScrittura(s) {
  const e = [], slide = s?.slide || [];
  if (!slide.length) return e;
  const tema = s.tema || '';
  slide.forEach((x, i) => {
    const k = `slide ${i + 1}`;
    for (const c of ['kicker', 'titolo', 'testo', 'etichetta', 'domanda']) if (x[c]) e.push(...erroriLingua(`${k}, ${c}`, x[c], tema));
    [...(x.elenco || []), ...(x.grafico ? [x.grafico.nota, ...(x.grafico.voci || []).map((v) => v?.etichetta)] : [])].forEach((v, n) => e.push(...erroriLingua(`${k}, voce ${n + 1}`, v, tema)));
    for (const t of [x.kicker, x.titolo, x.testo, x.numero, x.etichetta, ...(x.elenco || [])]) for (const n of numeriInLettere(t)) e.push(`${k}: «${n}» va in cifre, con accanto che cosa conta`);
    if (x.disegno?.frase) e.push(...erroriLingua(`${k}, frase del disegno`, x.disegno.frase, tema));
    const quota = quotaPerTutti(x);
    if (quota) e.push(`${k}: il titolo parla di tutti, ma il testo dice ${quota}%: scrivi la quota nel titolo («Uno su cinque…»), o un titolo che resta vero per quel dato`);
    const altrove = quota ? null : quotaAltrove(s, i);
    if (altrove) e.push(`${k}: il titolo parla di tutti, ma il dato è ${String(altrove.quota).replace('.', ',')}% (${altrove.dove}): scrivi la quota nel titolo («Uno su quattro…»), o un titolo che resta vero per quel dato`);
    if (x.testo && radici(x.titolo).size >= 3 && [...radici(x.titolo)].every((p) => radici(x.testo).has(p))) e.push(`${k}: il testo ripete il titolo: parti da ciò che il titolo non dice`);
  });

  // copertina: una tensione, non un titolo di rubrica; e chi scrive sa dire perché uno sconosciuto dovrebbe fermarsi
  const rubrica = DESCRITTIVO.exec(piatto(pulito(slide[0]?.titolo)).trim())?.[0];
  if (rubrica) e.push(`slide 1: titolo da rubrica («${rubrica}…»): scrivi la tensione: chi perde, chi si scontra con chi, che cosa cambia`);
  if ('perche_fermarsi' in s) {
    if (contaParole(s.perche_fermarsi) < 5) e.push('manca "perche_fermarsi": perché uno sconosciuto dovrebbe fermarsi, scorrere e commentare?');
    else if (VAGO.test(piatto(s.perche_fermarsi)) && !/\d/.test(s.perche_fermarsi)) e.push('"perche_fermarsi": «è interessante» non ferma nessuno: riscrivi la copertina partendo da chi perde, chi si scontra o che cosa cambia');
  }
  const attacco = slide.length > 2 && CONTESTO.exec(piatto(pulito(slide[1]?.testo)).trim())?.[0];
  if (attacco) e.push(`slide 2: contesto generico («${attacco.trim()}…»): comincia dal fatto che ribalta la copertina`);

  if (titoloRipetuto(slide[0]?.titolo, slide[1]?.titolo)) e.push('slide 2: il titolo ripete la copertina: dì il passo dopo (chi l\'ha deciso, quale uso, perché)');

  slide.slice(1).forEach((x, i) => { const r = i || !titoloRipetuto(slide[0]?.titolo, x.titolo) ? espressioneRipetuta(slide[i].titolo, x.titolo) : ''; if (r) e.push(`slide ${i + 2}: il titolo riusa «${r}» del titolo prima: cambia parole`); });

  // un solo filo: la promessa della copertina, un passo diverso per ogni slide, la chiusura che risponde
  if ('promessa' in s) {
    if (contaParole(s.promessa) < 5) e.push('manca "promessa": una frase che dice che cosa saprà il lettore alla fine');
    const passi = slide.slice(1, -1).map((x, n) => ({ n: n + 2, passo: x.passo || '' }));
    for (const { n, passo } of passi) if (contaParole(passo) < 2) e.push(`slide ${n}: manca "passo" (che cosa aggiunge alla promessa). Se non sai dirlo, la slide è fuori filo: mettici un altro fatto della fonte`);
    if (s.archetipo !== 'lista') passi.forEach((a, i) => passi.slice(i + 1).forEach((b) => { if (sovrapposizione(a.passo, b.passo, 2) >= 0.75) e.push(`slide ${a.n} e ${b.n}: stesso "passo": uniscile o cambia la seconda`); }));
    const fine = slide.at(-1), inizio = `${tema} ${s.promessa} ${slide[0].titolo} ${slide[0].kicker || ''}`;
    if (slide.length > 1 && ![...radici(testoDi(fine))].some((p) => radici(inizio).has(p))) e.push('la chiusura non risponde alla copertina: riprendi la promessa e dai la risposta');
  }

  // un numero in una sola slide: «dato» non anticipa e non ripete il testo di un'altra
  slide.forEach((x, i) => {
    if (x.layout !== 'dato' || !x.numero) return;
    const n = numeriDi(x.numero).filter((v) => v.length >= 2);
    slide.forEach((y, j) => { if (j !== i && j > 0 && j < slide.length - 1 && n.length && n.every((v) => numeriDi(`${y.numero || ''} ${testoDi(y)}`).includes(v))) e.push(`slide ${i + 1}: il numero ${x.numero} è già nella slide ${j + 1}: sta in una sola delle due`); });
  });

  // la chiusura conclude, non riassume
  const fine = slide.at(-1);
  if (fine?.layout === 'chiusura') {
    for (const frase of cerca(`${fine.titolo}. ${fine.testo || ''}`, COMUNICATO)) e.push(`chiusura: tono da comunicato («${frase}»): di' chi fa che cosa, con parole tue`);
    if (contaParole(fine.testo) > PAROLE_CHIUSURA) e.push(`chiusura: ${contaParole(fine.testo)} parole sono troppe: una frase sola, massimo 20`);
    slide.slice(1, -1).forEach((x, i) => { if (sovrapposizione(fine.testo, testoDi(x), 4) >= 0.6) e.push(`la chiusura ripete la slide ${i + 2}: di' che cosa se ne ricava`); });
    if (fine.domanda) {
      if (domandaChiusa(fine.domanda)) e.push('domanda «X o Y?» forzata: chiedi una cosa sola e vera, oppure togli "domanda"');
      else if (contaParole(fine.domanda) < 5 || !/\?$/.test(fine.domanda.trim())) e.push('domanda troppo generica: una domanda precisa sul tema, oppure toglila');
    }
  }

  // didascalia: non è la fotocopia della copertina
  if (s.tesi) {
    e.push(...erroriLingua('tesi', s.tesi, tema));
    if (/^\s*(?:ecco|scopri|sapevi|lo sapevi|in questo|parliamo|tutto quello)/iu.test(s.tesi)) e.push('tesi: attacco fatto: comincia dal fatto');
    if (sovrapposizione(s.tesi, slide[0].titolo) >= 0.8) e.push('tesi: è il titolo della copertina: aggiungi un fatto che lì non c\'è');
  }
  for (const c of ['fatti', 'metodo']) if (s[c]) e.push(...erroriLingua(c, s[c], tema));
  if (s.tesi && s.fatti && sovrapposizione(s.tesi, s.fatti, 4) >= 0.8) e.push('fatti: ripete la prima riga della didascalia: porta nomi, cifre e date');
  return e;
}

// ── il secondo lettore: quello che le regole non vedono (filo, promessa) ──
/** Una slide già letta è la stessa se non cambia niente di ciò che si legge (foto e accento non contano). */
export const chiaveSlide = (x = {}) => JSON.stringify([x.layout, x.kicker, x.numero, x.titolo, x.testo, x.elenco, x.domanda, x.grafico, x.disegno?.frase].map((v) => v || ''));
/** Il termine è spiegato in quel testo? «il pretraining, cioè il primo addestramento», «il primo addestramento (pretraining)». */
export function spiegato(termine, testo) {
  const t = piatto(termine).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return Boolean(t) && new RegExp(`(?<![\\p{L}])${t}(?:\\W{0,4}(?:cioe|ovvero|ossia|vale a dire|la fase|il primo|la prima|e (?:la|il|l'|lo))(?![\\p{L}])|\\s*\\()|\\(\\s*(?:il |la |l'|detto |chiamato )?${t}\\s*\\)|(?:chiamat|dett)[oa] ${t}(?![\\p{L}])`, 'u').test(piatto(testo).replace(/\*+/g, ''));
}

// la frase che il revisore cita c'è davvero nella fonte? Senza prova il rilievo non vale
const spiana = (t) => piatto(t).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const nellaFonte = (frase, fonte) => { const f = spiana(frase); return f.length >= 12 && spiana(fonte).includes(f); };
/** Come nellaFonte, ma perdona una citazione accorciata o con una parola cambiata: tre quarti delle parole piene devono stare nella stessa frase (o in due di fila). */
export function sostenuta(frase, fonte) {
  if (nellaFonte(frase, fonte)) return true;
  const r = [...radici(frase)], pezzi = String(fonte || '').split(/(?<=[.!?…])\s+|\n+/).filter(Boolean);
  return r.length >= 3 && pezzi.some((p, i) => { const q = radici(`${p} ${pezzi[i + 1] || ''}`); return r.filter((x) => q.has(x)).length / r.length >= 0.75; });
}
/**
 * Due frasi citate insieme si controllano una per una. « | » separa le citazioni, ma anche le caselle di una tabella dell'articolo: una riga di prezzi citata
 * esatta veniva bocciata casella per casella («+30%» è troppo corto) e fermava un carosello giusto (26/12). Le caselle valgono solo di fila e dall'inizio
 * di una riga della tabella: mai il nome di una riga coi numeri di un'altra.
 */
export function citazioneTrovata(citata, fonte) {
  const p = String(citata || '').split(/\s*(?:\||\[…\]|\[\.\.\.\])\s*/).filter(Boolean);
  if (!p.length) return false;
  if (p.every((f) => sostenuta(f, fonte))) return true;
  const righe = String(fonte || '').split(/\n+|\|\s*\|/).filter((r) => r.includes('|')).map((r) => ` ${spiana(r)} `);
  const riga = (celle) => celle.length > 1 && righe.some((r) => r.startsWith(` ${spiana(celle.join(' '))} `));
  const frase = (f) => spiana(f).split(' ').length >= 5 && sostenuta(f, fonte);
  for (let i = 0; i < p.length;) {
    let j = p.length;
    while (j > i && !(riga(p.slice(i, j)) || (j === i + 1 && frase(p[i])))) j--;
    if (j === i) return false;
    i = j;
  }
  return true;
}
const FRASI = /(?<=[.!?…])\s+(?=[\p{Lu}\d«"“])/u;
/**
 * Le frasi da provare, una per riga e col loro codice («2b» = seconda frase della slide 2, «0a» = didascalia): [{ id, slide, testo, domanda }].
 * Le divide il codice: il revisore da solo prendeva la slide intera come una frase sola, sbagliava citazione e lasciava passare il resto (prova del 24/12, 10:44).
 */
export function affermazioni(s) {
  const di = (slide, voci) => voci.filter(([v]) => String(v || '').trim()).map(([v, domanda = false, campo = ''], i) => ({ id: `${slide}${String.fromCharCode(97 + i)}`, slide, testo: pulito(v).replace(/\s+/g, ' ').trim(), domanda, ...(campo ? { campo } : {}) }));
  return [
    ...(s?.slide || []).flatMap((x, i) => di(i + 1, [[[x.numero, x.titolo].filter(Boolean).join(' ')], ...String(x.testo || '').split(FRASI).map((f) => [f]), ...(x.elenco || []).map((f) => [f]), [x.disegno?.frase], [x.domanda, true],
      [x.etichetta && [x.numero, x.etichetta].filter(Boolean).join(' ')], ...(x.grafico?.voci || []).map((v) => [`${v.etichetta}: ${String(v.valore).replace('.', ',')} ${x.grafico.unita || ''}`]), [x.grafico?.nota]])),
    ...di(0, [...[s?.tesi, s?.fatti || s?.numero_chiave].flatMap((c) => String(c || '').split(FRASI)).map((f) => [f]), ...String(s?.metodo || '').split(FRASI).map((f) => [f, false, 'metodo'])]),
  ];
}
const proveDi = (j) => new Map((Array.isArray(j?.prove) ? j.prove : []).filter((x) => x && typeof x === 'object').map((x) => [String(x.id ?? '').toLowerCase().replace(/[^\da-z]/g, ''), x]));
/** Le frasi per cui il revisore non ha risposto. */
export const senzaProva = (j, frasi) => { const p = proveDi(j); return frasi.filter((f) => typeof p.get(f.id)?.regge !== 'boolean'); };
/**
 * Le frasi col loro supporto → { errori, dubbie, elenco }. Non si pretende il testo identico: si boccia solo ciò che dice DI PIÙ della fonte
 * («a destinazione» → «a casa», prova del 24/12) o che nessuna frase sostiene. dubbie = la frase citata dal revisore nella fonte non si trova: non blocca
 * chi scrive (l'errore è del revisore), ma resta in stato.json.
 */
export function esaminaProve(j, frasi, fonte = '') {
  const breve = (t, m = 300) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, m);
  const errori = [], dubbie = [], elenco = [], p = proveDi(j);
  for (const { id, slide, testo, campo } of frasi) {
    const x = p.get(id);
    if (typeof x?.regge !== 'boolean') continue;
    const dove = slide ? `slide ${slide}` : 'didascalia', coda = slide ? '' : campo ? `: correggi "${campo}"` : ': correggi "tesi" o "fatti"', citata = breve(x.fonte);
    const c = citazioneTrovata(citata, fonte);
    elenco.push({ slide, testo, fonte: citata || null, regge: x.regge, trovata: c, ...(x.peso === 'dettaglio' ? { peso: 'dettaglio' } : {}) }); // trovata = la frase citata nella fonte c'è davvero
    if (!citata && !x.regge) errori.push({ slide, testo, errore: `${dove}: non è nella fonte: «${breve(testo)}»: toglilo o correggilo${coda}` });
    else if (!c) dubbie.push(`${dove}: «${breve(testo)}»: ${citata ? `la frase citata nella fonte non si trova: «${citata}»` : 'nessuna frase citata'}`);
    else if (!x.regge) errori.push({ slide, testo, errore: `${dove}: dice più della fonte: «${breve(testo)}»: la fonte dice «${citata}»${x.scarto ? `: di troppo: ${breve(x.scarto, 200)}` : ''}: cambia solo questa frase, con la stessa forza della fonte${coda}` });
  }
  return { errori, dubbie, elenco };
}
const POSSIBILE = /(?<![\p{L}])(?:could|may|might|can|risks?|possibly|potentially|potrebb\p{L}+|puo|possono|rischia\p{L}*|forse)(?![\p{L}])/u;
/** Il limite («Claude Opus 5.6») è già scritto in copertina? Con una versione conta il numero, altrimenti una parola piena. */
const limiteScritto = (limite, x = {}) => {
  const testo = piatto([x.kicker, x.titolo, x.testo].filter(Boolean).join(' ')), versioni = String(limite).match(/\d+(?:[.,]\d+)*/g) || [];
  if (versioni.length) return versioni.some((v) => testo.includes(v));
  const r = radici(testo); return [...radici(limite)].some((p) => r.has(p));
};

const REGOLE_PROVE = `- "prove": IL CONTROLLO PIÙ IMPORTANTE, fallo per primo. Una voce per OGNI riga di FRASI DA PROVARE, col suo "id", nessuna saltata e mai due righe insieme. In "fonte" metti la frase della FONTE che la sostiene, copiata IDENTICA e nella lingua della FONTE (se ne servono due, separale con « | »); null se nessuna la sostiene. Prima di bocciare rileggi TUTTA la FONTE: il supporto può stare in un altro paragrafo.
  "regge": true se dice la stessa cosa con la stessa forza. NON servono le stesse parole: sintesi, sinonimi, traduzioni e dettagli tralasciati vanno bene («le norme variano stato per stato» regge «dipende dalle regole dei singoli stati»). Se chi legge si farebbe la stessa idea dei fatti, regge.
  "regge": false se dice DI PIÙ o un'altra cosa: un luogo, una causa o un tempo aggiunti («arrivata a destinazione» diventa «a casa»); una quantità o un esito più forti («fa poche strade, per ora» diventa «pochissime strade» o «resta ferma»); un «potrebbe» diventato certo; un «per ora» tolto quando cambia il senso; un bersaglio cambiato («fermare il contrabbando verso la Cina» diventa «fermare la Cina»: nel titolo accorcia il resto, mai la cosa che si vuole fermare); un confronto diventato un giudizio («gestire una flotta è un'altra cosa» diventa «è ancora tutta da costruire»); uno stato cambiato («in movimento» diventa «provvisoria»). «Rischia di» al posto di «potrebbe» va bene solo se ciò che si rischia è la stessa cosa. In "scarto" di' in poche parole che cosa c'è di troppo in QUELLA riga.
  Le righe [domanda] chiedono un parere a chi legge: bocciale solo se danno per vero un fatto che la FONTE non dice.
`;
/** Solo il confronto con la fonte, per le frasi che nessuno ha ancora provato (testo accorciato dopo il controllo, risposta mancante). */
export const PROMPT_PROVE = (frasi, fonte) => `Confronti le frasi di un carosello Instagram italiano con l'articolo da cui è nato. Non riscrivi e non giudichi lo stile.

FRASI DA PROVARE (0 = didascalia):
${frasi.map((f) => `${f.id}. ${f.domanda ? '[domanda] ' : ''}${f.testo}`).join('\n')}

FONTE (l'unica ammessa):
"""
${fonte}
"""

Rispondi solo JSON: {"prove":[{"id":"1a","fonte":"frase identica della FONTE"|null,"regge":true|false,"scarto":"…","peso":"dettaglio"|"sostanza"}]}
${REGOLE_PROVE}- "peso": solo quando "regge" è false. "dettaglio" = una sfumatura secondaria, chi legge capisce la stessa notizia; "sostanza" in tutti gli altri casi: senso diverso, chi ha fatto cosa, prezzi, nomi, date, accuse, salute, soldi. Nel dubbio "sostanza".
`;
export const PROMPT_REVISORE = (s, fonte = '', lette = []) => `Sei il revisore di un carosello Instagram italiano. Non riscrivi: dici solo che cosa non regge. Sii severo sul filo, non sullo stile. Controlla TUTTE le slide e segnala subito tutto ciò che non regge: chi scrive ha pochi giri per correggere.
TEMA: ${s.tema}
PROMESSA: ${s.promessa || ''}
PERCHÉ FERMARSI (lo dice chi scrive): ${s.perche_fermarsi || ''}
SLIDE:
${(s.slide || []).map((x, i) => `${i + 1}. [${x.layout}] ${pulito([x.kicker, x.numero, x.titolo, x.testo, ...(x.elenco || []), ...(x.grafico ? [...(x.grafico.voci || []).map((v) => `${v.etichetta}: ${v.valore} ${x.grafico.unita || ''}`.trim()), x.grafico.nota] : []), x.disegno?.frase, x.domanda].filter(Boolean).join(' | '))}`).join('\n')}${fonte && (s.tesi || s.fatti) ? `\nDIDASCALIA: ${pulito([s.tesi, s.fatti].filter(Boolean).join(' '))}` : ''}${fonte ? `\n\nFRASI DA PROVARE (0 = didascalia):\n${affermazioni(s).map((f) => `${f.id}. ${f.domanda ? '[domanda] ' : ''}${f.testo}`).join('\n')}\n\nFONTE (l'unica ammessa):\n"""\n${fonte}\n"""` : ''}${lette.length ? `\n\nHAI GIÀ LETTO, IDENTICHE, le slide ${lette.join(', ')}: su queste controlla solo i fatti e la fonte. Il giudizio su filo, termini e ripetizioni l\'hai già dato: non cambiarlo. "ferma" e "slide2_piatta" invece valutali sempre.` : ''}

Rispondi solo JSON: {"promessa_mantenuta":true|false,"perche":"…","fuori_filo":[{"slide":n,"motivo":"…"}],"non_italiano":[{"slide":n,"testo":"…"}],"numeri_vaghi":[{"slide":n,"testo":"…"}],"termini":[{"slide":n,"testo":"il termine","semplice":"l'equivalente comune"}],"titolo_oscuro":[{"slide":n,"testo":"…","motivo":"…"}],"chiusura_ripete":{"slide":n,"motivo":"…"}|null,"ferma":true|false,"ferma_perche":"…","slide2_piatta":"motivo"|null${fonte ? ',"prove":[{"id":"1a","fonte":"frase identica della FONTE"|null,"regge":true|false,"scarto":"…"}],"senza_fonte":[{"slide":n,"testo":"…"}],"virgolettati":[{"slide":n,"testo":"…"}],"piu_largo":[{"slide":n,"testo":"…","motivo":"che cosa dice davvero la fonte"}],"limite_copertina":{"limite":"…","fonte":"frase identica della FONTE"}|null,"certezza":[{"slide":n,"testo":"…","fonte":"frase identica della FONTE"}],"conflitto":[{"slide":n,"chi":"…","interesse":"…","fonte":"frase identica della FONTE"}],"didascalia":[{"testo":"…","motivo":"che cosa dice davvero la fonte"}]' : ''}}
${fonte ? REGOLE_PROVE : ''}- "promessa_mantenuta": chi legge solo la copertina e poi arriva in fondo ha avuto ciò che la copertina prometteva? Se promette un «perché», un «chi» o un «quanto», la risposta precisa (nome, causa, cifra) deve essere SCRITTA in una slide: se manca è false, e in "perche" di' che cosa manca.
- "fuori_filo": le slide che si possono togliere senza perdere niente della promessa, o che parlano di un'altra notizia sullo stesso marchio. La chiusura che tira le somme su ciò che il carosello ha mostrato NON è fuori filo. Vuoto se non ce ne sono.
- "non_italiano": frasi non italiane, tradotte male o senza senso. Nomi propri, titoli di opere, comandi e nomi ufficiali di prodotti e modelli vanno bene.
- "numeri_vaghi": numeri di cui non si capisce che cosa contano o di chi sono. I numeri di versione di un prodotto vanno bene.
- "termini": parole tecniche che un lettore curioso ma non del mestiere non capisce (es. pretraining, inferenza) e che né quella slide né una prima spiegano in poche parole. Nel titolo di copertina un termine è ammesso se la slide 2 lo spiega: in quel caso non segnalarlo. In "semplice" metti le parole comuni da usare al suo posto (es. «primo addestramento»). Nomi di prodotti e parole ormai comuni (AI, app, streaming, chatbot, open source) no.
- "titolo_oscuro": SOLO titoli che, letti da soli, non si capiscono: chi fa che cosa resta un mistero, o c'è un modo di dire senza senso («resta fuori dai comandi»). Un titolo semplice o che incuriosisce va bene.
- "chiusura_ripete": la slide di mezzo di cui l'ultima ripete la tesi, copiandone la frase o quasi. null se l'ultima aggiunge una conseguenza, oppure mette a confronto le posizioni emerse (che cosa sostiene l'azienda davanti alle critiche). Rispondere alla copertina non è ripetere.
- "ferma": uno sconosciuto che scorre si fermerebbe su questa copertina? true se dice una tensione concreta: chi perde, chi si scontra con chi, che cosa cambia, un numero che sorprende. false se annuncia un argomento e basta, e anche se il TITOLO dice solo il fatto mentre ciò che sorprende (il contrasto scritto in PERCHÉ FERMARSI o in un'altra slide) resta nascosto; in "ferma_perche" di' quale metà del contrasto manca nel titolo.
- "slide2_piatta": il motivo, se la slide 2 è contesto generico o ridice la copertina con altre parole: confronta i due TITOLI, «blocca l'aiuto al pretraining» e «rifiuta richieste sul primo addestramento» sono la stessa notizia. null se ribalta ciò che la copertina fa credere, aggiunge il dettaglio che cambia tutto, o dice che cosa significa per chi legge.${fonte ? '\n- "didascalia": frasi della DIDASCALIA che la FONTE non dice, o che danno per certo ciò che la FONTE dà solo come possibile. Solo fatti, non stile. Vuoto se è a posto.\n- "senza_fonte": fatti, cifre, nomi o date che nella FONTE non ci sono o sono diversi. Anche un\'azienda chiamata per nome quando la FONTE non la nomina, e un ruolo che la FONTE non dà («i rivali» se concorrente è uno solo dei citati). Anche uno scopo o un motivo dedotto da chi scrive («per evitare ostacoli alla ricerca») che la FONTE non dice. La spiegazione di un termine non è un fatto nuovo.\n- "virgolettati": frasi tra virgolette attribuite a qualcuno che nella FONTE non le dice. Una traduzione fedele va bene.\n- "piu_largo": titoli che promettono o affermano più di ciò che la FONTE sostiene: un limite tolto (solo un modello, solo un tipo di richiesta, «può» diventato «fa»), una scelta dell\'azienda attribuita a una persona sola, un bersaglio cambiato («fermare la Cina» se la FONTE vuole fermare il contrabbando verso la Cina), una quota che diventa tutti (il 21% che nel titolo diventa «chi compra» o «gli italiani»). Una semplificazione che resta vera va bene.\n- "limite_copertina": se la FONTE dice che il fatto della copertina vale solo per un modello, una versione, un Paese o un gruppo, scrivi quel nome in "limite" (es. «Claude Opus 5.6») e copia la frase. null se il limite non c\'è o se la copertina lo scrive già.\n- "certezza": SOLO i salti evidenti: la FONTE dice could, may, might, risks e la slide lo dà per certo, nel testo o nel TITOLO («porterà», «colpendo», «accetta di bloccare» per «some queries could trigger»). «Può», «potrebbe», «rischia di» vanno bene.\n- "conflitto": SOLO un interesse DICHIARATO NELLA FONTE (ha un\'azienda concorrente, ci ha investito) di una persona che la slide cita per il suo parere, se nessuna slide lo scrive. Mai dedurlo.\n- Una data ricavata dal giorno dell\'articolo («Friday» in un articolo di lunedì 21 = 18) è nella FONTE: è giusta.' : ''}`;

/**
 * Il parere del revisore → errori per il modello. null = risposta non leggibile (il chiamante lo scrive nel log e valgono le sole regole).
 * slide = il mazzo letto; lette = Map chiave della slide → Set dei rilievi di giudizio rimasti aperti: su una slide già letta e identica un giudizio
 * NUOVO (filo, termini, ripetizioni) non vale, così il revisore non cambia idea all'ultimo giro (prova del 23/12). Fatti, fonte e lingua valgono sempre.
 * `aperti` riceve { slide, tipo } dei giudizi tenuti, `ignorati` i testi di quelli lasciati cadere.
 * visti = i tipi già contestati nel giro: «copertina che non ferma» e «slide 2 piatta» la prima volta valgono anche su una slide già letta (Denis, 24/12); `riaperti` riceve i testi di questi.
 */
const PRIMA_VOLTA = ['ferma', 'piatta'];
export function erroriRevisore(j, n, { slide = [], lette = new Map(), aperti = [], ignorati = [], fonte = '', visti = new Set(), riaperti = [], frasi = [], prove = {} } = {}) {
  if (typeof j?.promessa_mantenuta !== 'boolean') return null;
  const breve = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const voci = (l) => (Array.isArray(l) ? l : []).filter((x) => Number(x?.slide) >= 1 && Number(x.slide) <= n);
  const giudizio = (tipo, l, frase, anche = () => true) => l.flatMap((x) => {
    const di = tipo === 'ripete' ? n : Number(x.slide), prima = lette.get(chiaveSlide(slide[di - 1])), testo = frase(x);
    if (slide[di - 1] && prima && !prima.has(tipo) && anche(x)) {
      if (!PRIMA_VOLTA.includes(tipo) || visti.has(tipo)) { ignorati.push(testo); return []; }
      riaperti.push(testo);
    }
    visti.add(tipo);
    aperti.push({ slide: di, tipo });
    return [testo];
  });
  // in copertina il termine passa se la slide 2 lo spiega davvero
  const termini = voci(j.termini).filter((x) => !(Number(x.slide) === 1 && slide[1] && spiegato(x.testo, `${slide[1].titolo || ''}. ${slide[1].testo || ''}`)));
  const limite = j.limite_copertina, generale = limite?.limite && nellaFonte(limite.fonte, fonte) && !limiteScritto(limite.limite, slide[0]);
  const certezza = voci(j.certezza).filter((x) => nellaFonte(x.fonte, fonte) && POSSIBILE.test(piatto(x.fonte)));
  const conflitto = voci(j.conflitto).filter((x) => x.chi && nellaFonte(x.fonte, fonte));
  const esame = Object.assign(prove, esaminaProve(j, frasi, fonte));
  // la stessa frase contestata due volte (con la prova e fra i «senza fonte») si dice una volta sola
  const nuovo = (x) => !esame.errori.some((p) => p.slide === Number(x.slide || 0) && (spiana(p.testo) === spiana(x.testo) || sovrapposizione(p.testo, x.testo, 2) >= 0.7));
  return [
    ...esame.errori.map((x) => x.errore),
    ...(generale ? [`slide 1: più largo della fonte: vale solo per «${breve(limite.limite)}»: scrivi quel nome nel titolo`] : []),
    ...giudizio('certezza', certezza.filter(nuovo), (x) => `slide ${x.slide}: possibilità data per certa: «${breve(x.testo)}»: la fonte dice «${breve(x.fonte)}», usa «può», «potrebbe» o «rischia di»`),
    ...giudizio('conflitto', conflitto, (x) => `slide ${x.slide}: interesse taciuto di ${breve(x.chi)}: ${breve(x.interesse)}: scrivilo in poche parole accanto al nome`),
    ...(j.promessa_mantenuta ? [] : [`la promessa della copertina non è mantenuta: ${breve(j.perche)}`]),
    ...giudizio('filo', voci(j.fuori_filo), (x) => `slide ${x.slide}: fuori filo: ${breve(x.motivo)}`),
    ...voci(j.non_italiano).map((x) => `slide ${x.slide}: italiano da rifare: «${breve(x.testo)}»`),
    ...voci(j.numeri_vaghi).map((x) => `slide ${x.slide}: numero senza soggetto chiaro: «${breve(x.testo)}»`),
    ...voci(j.senza_fonte).filter(nuovo).map((x) => `slide ${x.slide}: non è nella fonte: «${breve(x.testo)}»: toglilo o correggilo`),
    ...voci(j.virgolettati).map((x) => `slide ${x.slide}: virgolettato che nella fonte non c'è: «${breve(x.testo)}»: togli le virgolette o traduci la frase vera`),
    ...(Array.isArray(j.didascalia) ? j.didascalia : []).filter((x) => x?.testo && x?.motivo && nuovo({ testo: x.testo })).map((x) => `didascalia: non torna con la fonte: «${breve(x.testo)}»: ${breve(x.motivo)}: correggi "tesi" o "fatti"`),
    ...voci(j.piu_largo).filter(nuovo).map((x) => `slide ${x.slide}: più largo della fonte: «${breve(x.testo)}»: ${breve(x.motivo)}`),
    ...giudizio('termini', termini, (x) => `slide ${x.slide}: termine tecnico non spiegato: «${breve(x.testo)}»: ${Number(x.slide) === 1 ? `nel titolo SOSTITUISCILO con ${x.semplice ? `«${breve(x.semplice)}»` : 'l\'equivalente semplice'}, oppure spiegalo nel testo della slide 2 («…, cioè …»)` : `spiegalo in poche parole nel testo («…, cioè …») o usa ${x.semplice ? `«${breve(x.semplice)}»` : 'l\'equivalente comune'}`}`),
    ...giudizio('titolo', voci(j.titolo_oscuro), (x) => `slide ${x.slide}: titolo che da solo non si capisce: «${breve(x.testo)}»: ${breve(x.motivo)}: scrivi chi fa che cosa`),
    ...giudizio('ferma', j.ferma === false ? [{ slide: 1 }] : [], () => `slide 1: copertina che non ferma nessuno: ${breve(j.ferma_perche)}: metti nel titolo quella tensione con la stessa forza della fonte: se lì è «potrebbe», nel titolo è «può» o «potrebbe», mai certo`),
    ...giudizio('piatta', n > 2 && j.slide2_piatta && typeof j.slide2_piatta === 'string' ? [{ slide: 2 }] : [], () => `slide 2: non aggiunge niente alla copertina: ${breve(j.slide2_piatta)}: parti dal fatto che la ribalta`),
    ...giudizio('ripete', voci([j.chiusura_ripete]).filter((x) => Number(x.slide) > 1 && Number(x.slide) < n), (x) => `la chiusura ripete la slide ${x.slide}: ${breve(x.motivo)}: usa una conseguenza scritta nella fonte, o tira le somme fra le posizioni emerse con parole nuove; niente scenari inventati`,
      (x) => lette.has(chiaveSlide(slide[Number(x.slide) - 1]))),
  ];
}

/** Il tipo di rilievo senza testi: è l'unica cosa che può andare nel log pubblico. */
export const tipoRilievo = (e) => (/dice più della fonte/.test(e) ? `${e.split(':')[0]} dice più della fonte` : /^didascalia/.test(e) ? 'didascalia senza fonte' : /^la promessa/.test(e) ? 'promessa non mantenuta' : /fuori filo/.test(e) ? `${e.split(':')[0]} fuori filo` : /italiano da rifare/.test(e) ? `${e.split(':')[0]} italiano` : /numero senza soggetto|non è nella fonte/.test(e) ? `${e.split(':')[0]} ${/numero/.test(e) ? 'numero vago' : 'senza fonte'}` : /più largo/.test(e) ? `${e.split(':')[0]} più largo della fonte` : /termine tecnico/.test(e) ? `${e.split(':')[0]} termine non spiegato` : /possibilità data/.test(e) ? `${e.split(':')[0]} possibilità data per certa` : /titolo che da solo/.test(e) ? `${e.split(':')[0]} titolo oscuro` : /interesse taciuto/.test(e) ? `${e.split(':')[0]} interesse taciuto` : /la chiusura ripete/.test(e) ? 'chiusura che ripete' : /virgolettato/.test(e) ? `${e.split(':')[0]} virgolettato` : /non ferma nessuno/.test(e) ? 'copertina che non ferma' : /niente alla copertina/.test(e) ? 'slide 2 piatta' : 'altro');

// Il ripiego dell'ultimo tentativo (29/12): i testi già pagati non si buttano. Di gusto è solo ciò che sta in questo elenco; tutto il resto conta come un fatto da provare.
const DI_GUSTO = /^(?:la promessa della copertina|la chiusura ripete|slide \d+: (?:fuori filo|italiano da rifare|numero senza soggetto|termine tecnico|titolo che da solo|copertina che non ferma|non aggiunge niente))/;
export const diFatto = (e) => !DI_GUSTO.test(e);
/** Lo stesso mazzo senza le frasi contestate sui fatti: si toglie soltanto, mai si riscrive. Titoli e copertina non si toccano. `aperti` = i rilievi che non avevano una frase da togliere. */
export function togliFrasi(s, errori) {
  const s2 = structuredClone(s), tolte = [], aperti = [];
  for (const e of errori.filter(diFatto)) {
    const m = /^(?:slide (\d+)|didascalia): [^«]*«([^»]+)/.exec(e), frase = spiana(m?.[2]);
    const uguale = (f) => { const x = spiana(f); return x === frase || (frase.length > 100 && x.startsWith(frase)); }; // nei rilievi le frasi lunghe sono tagliate
    const buone = (l) => l.filter((f) => { const via = frase && uguale(f); if (via) tolte.push(pulito(f)); return !via; });
    const x = !m ? null : m[1] ? s2.slide[m[1] - 1] : s2;
    for (const k of m?.[1] ? ['testo'] : ['fatti', 'metodo']) if (x?.[k]) x[k] = buone(x[k].split(FRASI)).join(' ');
    if (m?.[1] && x?.elenco) x.elenco = buone(x.elenco);
    if (!frase || !tolte.some(uguale)) aperti.push(e);
  }
  return { s: s2, tolte, aperti };
}

// ───────────────────────── 6. Shop: niente brochure, niente giudizi inventati, niente ripetizioni ─────────────────────────
const FOTO = /(?<![\p{L}])(?:(?:nella|nelle|dalla|dalle) (?:foto|immagin\p{L}+|schermat\p{L}+)(?! (?:notturn|scattat|macro|di notte))|nell'immagine|(?:foto|immagin\p{L}+|schermat\p{L}+) (?:mostra|mostrano|raffigura)|si ved(?:e|ono)|come mostrato)/gu;
const PROVA = /(?<![\p{L}])(?:(?:l'ho|li ho|le ho|abbiamo|ho) (?:provat|testat|usat)[aeio]|provat[aeio] (?:da|per|in)|dopo (?:\d+|una|un|due|tre|qualche) (?:giorn|settiman|mes)\p{L}+ (?:di uso|d'uso|di prova|con)|mi (?:sono trovat|ha convint|e piaciut)|ci (?:ha convint|e piaciut)|nella mia esperienza|alla prova dei fatti|nell'uso (?:reale|quotidiano)|sul campo)/gu;
const GIUDIZI = /(?<![\p{L}])(?:comod|silenzios|robust|resistent|morbid|buon|ottim|gustos|veloc|affidabil|solid|precis|pratic|maneggevol|facil|intuitiv|delicat|saporit|cremos|potent|elegant)[aeio]{1,2}(?![\p{L}])|(?<![\p{L}])legger[oai](?![\p{L}])/gu;
export const HA_LIMITE = /(?<![\p{L}])(?:non|se|solo|evita\p{L}*|meglio|invece|no|manca|senza|purche|niente|nessun\p{L}*|troppo)(?![\p{L}])/u;

// «non ha», «senza porte USB-A», «unicamente uscite USB-C»: dire che manca qualcosa vuole la frase della scheda che lo dice (prova del 23/12: la porta c'era)
const ASSENZE = /(?<![\p{L}])(?:non (?:ha|hanno|c'e|ci sono|inclus\p{L}+|include|dispone|supporta|prevede|offre|integra|comprende)|manca(?:no)?|priv[oaie] di|sprovvist\p{L}+|assen(?:te|ti|za di)|unicamente|esclusivamente|(?:solo|soltanto) (?:port[ae]|uscit[ae]|ingress[oi]|connettor[ei]|pres[ae])|senza (?:\p{L}+ )?(?:port[ae]|pres[ae]|uscit[ae]|ingress[oi]|connettor[ei]|display|schermo|batteri[ae]|custodia|app|bluetooth|wi-?fi|wireless|caricator[ei]|garanzia|telecomando|adattator[ei]))(?![\p{L}])/gu;
const COSE = /(?<![\p{L}])(?:porte(?= |$)|cav[oi]|batteri[ae]|display|schermo|peso|prezzo|potenza|capacit[aà]|gust[oi]|ingredienti|material[ei]|misure|taglie|autonomia|vot[oi]|recensioni|sconto)(?![\p{L}])/giu;
const radice = (p) => [...radici(p)][0] || piatto(p);
// i quattro ritocchi del 24/12: «3 porte USB-C» (una porta più due cavi, e la USB-A taciuta), «senza portare cavi», tempi e prove mai letti
const PORTA = /(?<![\p{L}])port[ae](?![\p{L}])/iu, INTEGRATI = /(?<![\p{L}])cav\p{L}+[^.]*(?:integrat|incorporat)|(?:integrat|incorporat)\p{L}+[^.]*(?<![\p{L}])cav[oi]/iu;
const SENZA_CAVI = /(?<![\p{L}])(?:senza (?:dover )?(?:portar|aggiunger|comprar)\p{L}* (?:\p{L}+ ){0,2}cav\p{L}+|senza altri cav\p{L}+|cav(?:i|etti) (?:separat|extra|aggiuntiv|in piu)\p{L}*|(?:addio|basta) (?:ai )?cav\p{L}+)/gu;
const MISURE_USO = /\d+(?:[.,]\d+)*\s?(?:%|(?:minut[oi]|min|or[ae]|second[oi]|cicl[oi]|retrazion[ei]|piegatur[ae]|apertur[ae]|volte|giorn[oi]|mes[ei]|ann[oi])(?![\p{L}]))/gu;
const QUALI = /usb-[ac]|wireless|magsafe|lightning/giu;
export const assenzeDette = (t) => cerca(String(t || ''), ASSENZE);

/** Errori di scrittura di una scheda Shop già normalizzata (vuoto = va bene). */
export function erroriScritturaShop(s) {
  const e = [], nome = `${s.prodotto} ${s.nomePulito}`;
  const campi = [['gancio', s.gancio], ['descrizione', s.descrizione], ['per_chi', s.perChi], ['verdetto', s.verdetto], ['caption', String(s.caption || '').replace(/#\S+/g, '')],
    ...s.pro.map((v, i) => [`pro ${i + 1}`, v]), ...s.contro.map((v, i) => [`contro ${i + 1}`, v]), ...s.dati.map((d) => [`dato «${d.etichetta}»`, `${d.etichetta}: ${d.valore}`]), ...Object.entries(s.titoli).map(([k, v]) => [`titoli.${k}`, v])];
  for (const [k, t] of campi) {
    if (!t) continue;
    e.push(...erroriLingua(k, t, nome));
    for (const x of cerca(t, FOTO)) e.push(`${k}: descrive la foto («${x}»): di' che cosa fa o che cosa manca al prodotto`);
    if (!s.assenze?.length) for (const x of assenzeDette(t)) e.push(`${k}: dice che manca qualcosa («${x}»), ma in "assenze" non c'è la frase della scheda che lo dichiara: toglilo, o parti da un dato che si legge`);
    if (!s.provaDenis) for (const x of cerca(t, PROVA)) e.push(`${k}: racconta una prova che non c'è («${x}»)`);
  }
  // un giudizio vuole chi l'ha dato: senza recensioni né nota restano i dati, con la cifra o il nome della cosa
  const soloDati = s.fonteGiudizi.length && !s.fonteGiudizi.includes('recensioni') && !s.fonteGiudizi.includes('nota');
  if (soloDati) for (const [k, l] of [['pro', s.pro], ['contro', s.contro]]) l.forEach((v, i) => { const g = cerca(v, GIUDIZI); if (g.length && !/\d/.test(v)) e.push(`${k} ${i + 1}: giudizio senza fonte («${g[0]}»): nessuno l'ha provato, scrivi il dato che lo dimostra o toglilo`); });
  if (s.fonteGiudizi.includes('recensioni') && s.stelle === null && s.recensioni === null) e.push('fonte_giudizi dice "recensioni", ma nella scheda non si leggono voti né recensioni');

  // il titolo di pagina 2 non è il nome del prodotto, già in copertina; e ogni titolo cita solo ciò che la sua pagina mostra (pagina 2 ha la foto: lì no)
  if (s.titoli.prodotto && sovrapposizione(s.titoli.prodotto, s.nomePulito, 2) >= 0.7) e.push('titoli.prodotto: ripete il nome del prodotto, già in copertina: scrivi che cosa ci fai');
  const pagine = { scheda: s.dati.map((d) => `${d.etichetta} ${d.valore}`).join('. '), prezzo: 'prezzo costo sconto voto voti recensioni euro', proContro: [...s.pro, ...s.contro].join('. '), perChi: s.perChi };
  for (const [k, mostra] of Object.entries(pagine)) if (s.titoli[k] && mostra) for (const x of cerca(s.titoli[k], COSE)) if (!radici(mostra.replace(/(?<![\p{L}])porta(?![\p{L}])/giu, 'porte').replace(/€/g, ' prezzo ')).has(radice(x))) e.push(`titoli.${k}: promette «${x}», ma la pagina non lo mostra: cambia titolo`);
  // il limite scritto nella scheda («100W» solo USB-C) resta ovunque si ripeta quel numero
  for (const [k, t] of campi) {
    if (!t || k.startsWith('dato ')) continue;
    for (const n of new Set(numeriDi(t).filter((v) => v.length >= 2))) {
      const suoi = s.dati.map((d) => `${d.etichetta} ${d.valore}`).filter((d) => numeriDi(d).includes(n));
      const limiti = suoi.map((d) => cerca(d, QUALI)[0]?.toLowerCase());
      if (suoi.length && limiti.every(Boolean) && !limiti.some((l) => piatto(t).includes(l))) e.push(`${k}: «${n}» nella scheda vale solo per ${limiti[0].toUpperCase()}: scrivilo`);
    }
  }
  for (const [i, v] of s.contro.entries()) if (/prezzo (?:impegnativ|alt|elevat|important|salat)|costos[oa]|car[oa](?![\p{L}])/iu.test(v) && !/\d/.test(v)) e.push(`contro ${i + 1}: giudizio sul prezzo senza la cifra: scrivila`);

  // porte sulla scocca e cavi attaccati sono cose diverse, e ogni tipo di porta ha la sua riga
  for (const d of s.dati) {
    const t = `${d.etichetta} ${d.valore}`;
    if (!PORTA.test(t)) continue;
    if (INTEGRATI.test(t)) e.push(`dato «${d.etichetta}»: conta insieme porte e cavi integrati: una riga per le porte sulla scocca, una per i cavi`);
    else if (cerca(t, /usb-[ac]/gu).length > 1) e.push(`dato «${d.etichetta}»: due tipi di porta in una riga: una riga per tipo («Porte USB-C», «Porte USB-A»)`);
  }
  for (const [k, t] of campi) if (t && !k.startsWith('dato ')) for (const x of cerca(t, SENZA_CAVI)) if (!cerca(t, QUALI).length || !s.dati.some((d) => INTEGRATI.test(`${d.etichetta} ${d.valore}`))) e.push(`${k}: «${x}» vale solo per chi usa il tipo di cavo integrato: scrivi quale («se ricarichi in USB-C»), o toglilo`);
  // la cifra è già scritta in grande nella pagina del prezzo
  if (s.prezzo && (s.sconto || s.prezzoBarrato || s.stelle !== null)) {
    const gia = numeriDi([s.prezzo, s.prezzoBarrato, /%/.test(s.titoli.prezzo) ? s.sconto : ''].join(' '));
    if (numeriDi(s.titoli.prezzo).some((n) => gia.includes(n))) e.push('titoli.prezzo: ripete una cifra che la pagina scrive già in grande: di\' che cosa compri con quei soldi');
  }
  for (const [k, l] of [['pro', s.pro], ['contro', s.contro]]) l.forEach((v, i) => { if (sovrapposizione(v, s.verdetto, 3) >= 0.7) e.push(`verdetto: ripete ${k} ${i + 1}: di' a chi conviene con una situazione nuova`); });
  // tempi di ricarica e prove di durata: solo se la scheda li scrive
  const letti = new Set(numeriDi([...s.dati.map((d) => d.valore), s.sconto, ...(s.citazioni || [])].join(' ')));
  for (const x of cerca(String(s.caption || '').replace(/#\S+/g, ''), MISURE_USO)) if (!letti.has(numeriDi(x)[0])) e.push(`caption: «${x}» non è nei dati: toglilo, o copia in "citazioni" la frase della scheda che lo dice`);

  // la descrizione dice a che cosa serve; i numeri stanno nella scheda, una volta sola
  const cifre = new Set(s.dati.flatMap((d) => numeriDi(d.valore)).filter((n) => n.length >= 2));
  const doppie = numeriDi(s.descrizione).filter((n) => cifre.has(n));
  if (doppie.length) e.push(`descrizione: ripete i numeri della scheda (${[...new Set(doppie)].join(', ')}): di' a che cosa serve, le cifre stanno in "dati"`);
  const elenco = s.dati.map((d) => `${d.etichetta} ${d.valore}`).join('. ');
  if (sovrapposizione(s.descrizione, elenco, 4) >= 0.6) e.push('descrizione: è l\'elenco dei dati scritto a parole: spiega l\'uso, non le caratteristiche');
  for (const [k, l] of [['pro', s.pro], ['contro', s.contro]]) l.forEach((v, i) => { if (s.dati.some((d) => sovrapposizione(v, `${d.etichetta} ${d.valore}`, 2) >= 1 && radici(v).size <= radici(`${d.etichetta} ${d.valore}`).size)) e.push(`${k} ${i + 1}: è un dato ricopiato: scrivi che cosa cambia per chi compra`); });
  const testi = [['descrizione', s.descrizione], ['per_chi', s.perChi], ['verdetto', s.verdetto], ['caption', String(s.caption || '').replace(/#\S+/g, '')]];
  testi.forEach(([a, x], i) => testi.slice(i + 1).forEach(([b, y]) => { if (sovrapposizione(x, y, 4) >= 0.7) e.push(`${a} e ${b} dicono la stessa cosa: ognuno porta un'informazione sua`); }));

  if (s.verdetto && !HA_LIMITE.test(piatto(s.verdetto))) e.push('verdetto: manca il limite: di\' anche per chi non è adatto, partendo da un dato della scheda (peso, prezzo, una funzione che la scheda dichiara assente). Non inventare un difetto');
  return e;
}
