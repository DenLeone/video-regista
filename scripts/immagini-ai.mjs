// 🖼️ Cosa far vedere mentre Denis parla (23/12). Nella regia completa l'AI quasi non mette immagini nei discorsi: su 8 discorsi veri il 3% del tempo,
// anche con le istruzioni nuove, perché il compito principale è «copia la sequenza togliendo solo…». Qui un secondo passaggio con un compito solo
// (come le schermate informative del 28/11): legge i pezzi già scelti, uno per uno, e per ognuno decide cosa si può vedere, o niente.
// Le regole di Denis le fa rispettare il codice: solo cifre e luoghi detti, mai sul gancio né sull'ultima frase, una cosa alla volta.
// Se l'AI non risponde la regia resta com'era.
import { rigaCatalogo } from './catalogo-broll.mjs';
import { brollPertinente, normFrase } from './regia.mjs';

export const REGOLE = { gancio: 2.5, pausa: 3, massimo: 0.45, voto: 8, scheda: 2.4 };
// una cifra a schermo si capisce da sola: ha l'unità («180 milioni €», «90%», «100x») o è un anno; «100» e basta no
const conUnita = (v) => /\p{L}|[€$£%]/u.test(v) || /^(19|20)\d\d$/.test(String(v).trim());
const TROPPO_GRANDE = /^(il |la )?(mondo|terra|pianeta|europa|asia|africa|oceania|americhe|(nord|sud) ?america|occidente|oriente)$/i;

const UNITA = { zero: 0, un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19 };
const DECINE = { venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90 };
/** «trecentocinquanta» → 350, «duemila» → 2000; null se non è un numero */
export function numeroInLettere(parola) {
  const w = String(parola).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!w) return null;
  if (w in UNITA) return UNITA[w];
  let m = /^(.*?)(mila|mille)(.*)$/.exec(w);
  if (m) { const a = m[1] ? numeroInLettere(m[1]) : 1, b = m[3] ? numeroInLettere(m[3]) : 0; return a == null || b == null ? null : a * 1000 + b; }
  m = /^(.*?)cento?(.*)$/.exec(w);
  if (m) { const a = m[1] ? UNITA[m[1]] : 1, b = m[2] ? numeroInLettere(m[2]) : 0; return a == null || b == null ? null : a * 100 + b; }
  for (const [d, v] of Object.entries(DECINE)) { const r = d.slice(0, -1); if (w === d) return v; if (w.startsWith(r)) { const u = UNITA[w.slice(d.length)] ?? UNITA[w.slice(r.length)]; if (u != null && u < 10) return v + u; } }
  return null;
}
/** tutti i numeri detti in un testo, in cifre o in lettere */
export function numeriDetti(testo) {
  const t = String(testo || ''), out = new Set();
  for (const c of t.match(/\d+(?:[.,]\d+)*/g) || []) { out.add(Number(c.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))); }
  for (const w of t.match(/\p{L}{3,}/gu) || []) { const n = numeroInLettere(w); if (n != null) out.add(n); }
  return out;
}
const cifre = (s) => [...numeriDetti(String(s ?? '').replace(/\p{L}+/gu, ' '))];

export function promptImmagini({ pezzi, libreria = [], immagini = [], prove = true, moduli = true, occupate = [], brief = '' }) {
  const conScheda = new Set(occupate.map(normFrase));
  const strumenti = [
    ...(prove || moduli ? ['Cifre, SOLO se Denis le dice:'] : []),
    ...(moduli ? ['- `{"tipo":"callout","valore":"400 € al mese","etichetta":"<2–4 parole che dice lì>"}`: scheda con UNA cifra che conta (prezzo, durata, percentuale, quantità, data). \`valore\` = cifra + unità per intero + al massimo 2 parole sue («180 milioni €», mai «180 M€» né «100» da solo).',
      '- `{"tipo":"confronto","titolo":"<2–4 parole>","variante":"pro-contro"|"prima-dopo","sinistra":{"etichetta":"…","voci":[{"testo":"…"}]},"destra":{"etichetta":"…","voci":[{"testo":"…"}]}}`: due cose messe a paragone da lui, con le sue parole (al massimo una volta).'] : []),
    ...(prove ? ['- `{"tipo":"grafico","forma":"barre"|"linea","titolo":"<2–4 parole>","unita":"€","valori":[{"etichetta":"…","valore":30},{"etichetta":"…","valore":45}]}`: due o più cifre dello stesso genere che dice lui.',
      '- `{"tipo":"mappa","luogo":"<città o paese, mai un continente>"}` oppure `{"tipo":"mappa","da":"…","a":"…"}`: un posto che nomina e che conta per la storia.'] : []),
    ...(immagini.length ? [`- \`{"tipo":"immagine","file":"<id>"${prove ? ',"evidenzia":"<parole esatte che legge>"' : ''}}\`: un'immagine della sua cartella, sulla frase in cui parla di quello che mostra. Ci sono: ${immagini.join(', ')}.`] : []),
    ...(libreria.length ? ['- `{"tipo":"clip","nome":"<nome esatto>","si_vede":"<la parola della frase che la clip mostra>","voto":<1–10>}`: una clip della sua libreria (elenco sotto). Il voto dice quanto la clip mostra PROPRIO la cosa nominata: 10 = la cosa stessa, 5 = stesso argomento, 1 = riempitivo. Leggi la descrizione, non il nome.'] : []),
  ];
  return `Sei il montatore di @itsblackden, creator italiano. Questo video verticale è solo la faccia di Denis che parla: per tenere chi guarda bisogna far VEDERE le cose che dice. Hai un compito solo: per OGNI pezzo decidi che cosa mostrare mentre lo dice, o niente.
${brief ? `\nBrief: ${String(brief).replace(/\s+/g, ' ').slice(0, 400)}\n` : ''}
STRUMENTI
${strumenti.join('\n')}

REGOLE DI DENIS
- Ogni immagine mostra ESATTAMENTE quello che sta dicendo in quell'istante. Mai riempitivi (gente che cammina, città a caso, mani su una tastiera): se niente lo mostra, null e resta la sua faccia.
- Null su opinioni, battute, domande a chi guarda, saluti, primo pezzo e ultimo pezzo: lì serve il volto.
- Mai inventare: cifre, luoghi e nomi solo se li dice in quel pezzo o in quello attaccato. Etichette corte, con le sue parole.
- Dove c'è davvero qualcosa da vedere, circa una cosa ogni 8–12 secondi. Varia gli strumenti.

PEZZI (id, secondi, testo)
${pezzi.map((p) => `[${p.frase}] ${p.dur.toFixed(1)} s${conScheda.has(p.frase) ? ' (ha già una scheda: null)' : ''}: ${p.testo}`).join('\n')}
${libreria.length ? `\nCLIP DELLA LIBRERIA (cosa si vede davvero)\n${libreria.join('\n')}\n` : ''}
Rispondi SOLO con un array JSON, un elemento per OGNI pezzo, nell'ordine: {"frase":"<id>","cosa":"<la cosa concreta, cifra o luogo che nomina, 1–6 parole, o niente>","mostra":<uno strumento o null>}`;
}

export function leggiRisposta(testo) {
  const m = /\[[\s\S]*\]/.exec(String(testo || ''));
  try { const v = JSON.parse(m ? m[0] : ''); return Array.isArray(v) ? v.filter((x) => x?.frase && x.mostra?.tipo) : null; } catch { return null; }
}

/** Le scelte che rispettano le regole, sui tempi del montaggio: { scelte: [{ frase, mostra }], scartate: { motivo: quante } } */
export function filtraScelte(voci, pezzi, { nomi = new Set(), immagini = [], prove = true, moduli = true, occupate = [] } = {}) {
  const scartate = {}, scelte = [], no = (k) => { scartate[k] = (scartate[k] || 0) + 1; };
  const tempo = new Map(); let t = 0; pezzi.forEach((p, i) => { tempo.set(p.frase, { i, da: t, a: t + p.dur }); t += p.dur; });
  // dove la regia ha già messo una scheda (keywords) non se ne aggiunge un'altra: nella prova la nuova, più piccola, toglieva quella buona
  const schede = occupate.map((f) => tempo.get(normFrase(f))?.da).filter((x) => x != null);
  const totale = t; let fine = -Infinity, coperto = 0; const usate = new Set(); let confronti = 0;
  const attorno = (i) => [pezzi[i - 1], pezzi[i], pezzi[i + 1]].filter(Boolean).map((p) => p.testo).join(' ');
  for (const v of [...voci].filter((x) => tempo.has(normFrase(x.frase))).sort((a, b) => tempo.get(normFrase(a.frase)).i - tempo.get(normFrase(b.frase)).i)) {
    const m = v.mostra, { i, da } = tempo.get(normFrase(v.frase)), p = pezzi[i], detti = numeriDetti(attorno(i)), dice = (s) => cifre(s).every((n) => detti.has(n));
    if (da < REGOLE.gancio || i === 0) { no('gancio'); continue; }
    if (i === pezzi.length - 1) { no('ultima frase'); continue; }
    const dur = { callout: REGOLE.scheda, confronto: 3, clip: Math.min(3.5, p.dur) }[m.tipo] ?? Math.min(4.5, p.dur);
    if (schede.some((s) => da < s + REGOLE.scheda + 0.5 && da + dur > s - 0.5)) { no('già una scheda'); continue; }
    if (da < fine + REGOLE.pausa) { no('troppo vicina'); continue; }
    if (coperto + dur > totale * REGOLE.massimo) { no('troppe'); continue; }
    if (![m.etichetta, m.titolo, m.sinistra?.etichetta, m.destra?.etichetta, ...(m.valori || []).map((x) => x?.etichetta)].every(dice)) { no('cifra non detta'); continue; }
    let ok = false;
    if (m.tipo === 'callout') ok = moduli && cifre(m.valore).length > 0 && conUnita(m.valore) && String(m.valore).length <= 24 && dice(m.valore);
    else if (m.tipo === 'confronto') ok = moduli && !confronti && [m.sinistra, m.destra].every((l) => l?.etichetta && l.voci?.length && l.voci.every((x) => dice(x?.testo)));
    else if (m.tipo === 'grafico') ok = prove && m.valori?.length >= 2 && m.valori.every((x) => Number.isFinite(Number(x?.valore)) && detti.has(Number(x.valore)));
    else if (m.tipo === 'mappa') ok = prove && [m.luogo, m.da, m.a].filter(Boolean).length > 0 && [m.luogo, m.da, m.a].filter(Boolean).every((l) => !TROPPO_GRANDE.test(l.trim()) && brollPertinente(l, attorno(i)));
    else if (m.tipo === 'immagine') ok = immagini.includes(String(m.file)) && !usate.has(m.file);
    else if (m.tipo === 'clip') {
      const perche = !nomi.has(String(m.nome)) ? 'clip inesistente' : usate.has(m.nome) ? 'clip ripetuta' : !(Number(m.voto) >= REGOLE.voto) ? 'clip voto basso' : !brollPertinente(m.si_vede, p.testo) ? 'clip parola non detta' : '';
      if (perche) { no(perche); continue; }
      ok = true;
    }
    if (!ok) { no(m.tipo); continue; }
    usate.add(m.file || m.nome); if (m.tipo === 'confronto') confronti++;
    fine = da + dur; coperto += dur; scelte.push({ frase: p.frase, mostra: m });
  }
  return { scelte, scartate };
}

/** Le scelte dentro la regia, coi campi che già conosce (sequenza: stock, grafico, mappa, inserto; moduli). Una frase con già un'immagine non si tocca */
export function applicaImmagini(regia, scelte, { schede = true } = {}) {
  const per = new Map(scelte.map((s) => [s.frase, s.mostra])), moduli = [...(Array.isArray(regia.moduli) ? regia.moduli : [])], keywords = [...(Array.isArray(regia.keywords) ? regia.keywords : [])];
  const sequenza = (regia.sequenza || []).map((it) => {
    const m = per.get(normFrase(it.frase)); if (!m || it.stock || it.broll || it.inserto || it.grafico || it.mappa) return it;
    per.delete(normFrase(it.frase)); // una frase divisa in due pezzi non mostra due volte la stessa cosa
    if (m.tipo === 'clip') return { ...it, stock: m.nome, stock_perche: m.si_vede };
    if (m.tipo === 'grafico') return { ...it, grafico: { forma: m.forma, titolo: m.titolo, unita: m.unita, valori: m.valori.map((x) => ({ etichetta: x.etichetta, valore: Number(x.valore) })) } };
    if (m.tipo === 'mappa') return { ...it, mappa: m.da && m.a ? { da: m.da, a: m.a } : { luogo: m.luogo || m.da || m.a } };
    if (m.tipo === 'immagine') return { ...it, inserto: m.file, ...(m.evidenzia ? { evidenzia: [{ parole: m.evidenzia }] } : {}) };
    // la cifra diventa la scheda che blackden-v1 ha già (metrica in oro): il badge del modulo è grande un terzo, sul telefono non si legge
    if (m.tipo === 'callout' && schede) { keywords.push({ frase: it.frase, word: String(m.valore).toUpperCase(), note: m.etichetta, dur: REGOLE.scheda }); return it; }
    const altri = m.tipo === 'callout' ? { valore: m.valore, etichetta: m.etichetta, dette: m.dette, dur: 2.2 } : { variante: m.variante === 'prima-dopo' ? 'prima-dopo' : 'pro-contro', titolo: m.titolo, sinistra: m.sinistra, destra: m.destra, dur: 3 };
    moduli.push({ tipo: m.tipo, frase: it.frase, ...altri });
    return it;
  });
  return { ...regia, sequenza, ...(moduli.length ? { moduli } : {}), ...(keywords.length ? { keywords } : {}) };
}

const nomeClip = (p) => String(p).replace(/\\/g, '/').split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, '');
/** Cerca e giudica: il codice trova le frasi che nominano una cosa che la clip mostra (i `temi` del catalogo), l'AI dice solo sì o no, coppia per coppia */
export function coppieClip(pezzi, catalogo, percorsi, { registro = {}, perPezzo = 4 } = {}) {
  const out = [];
  for (const [i, p] of pezzi.entries()) {
    if (i === 0 || i === pezzi.length - 1) continue;
    out.push(...percorsi.filter((c) => catalogo[c]?.mostra && catalogo[c].voto >= 5).map((c) => ({ c, tema: (catalogo[c].temi || []).find((t) => brollPertinente(t, p.testo)) }))
      .filter((x) => x.tema).sort((a, b) => (registro[a.c]?.n || 0) - (registro[b.c]?.n || 0) || catalogo[b.c].voto - catalogo[a.c].voto).slice(0, perPezzo)
      .map(({ c, tema }) => ({ frase: p.frase, testo: p.testo, prima: pezzi[i - 1].testo, nome: nomeClip(c), si_vede: tema, mostra: catalogo[c].mostra })));
  }
  return out;
}
export async function clipGiuste(coppie, chiedi) {
  if (!coppie.length) return [];
  let v = []; try { v = JSON.parse(await chiedi([{ text: `Un creator italiano parla in camera. Per ogni riga decidi se la CLIP può coprire la sua faccia mentre dice la FRASE.
- "giusta": la frase parla davvero di quella cosa concreta (oggetto, luogo, gesto, schermata) e la clip la fa vedere. Se nomina un prodotto o una marca precisa, la clip deve mostrare quello, o quella cosa in generale se lui parla in generale.
- "no": la parola è usata in senso figurato o di passaggio, la clip mostra un'altra cosa, oppure è solo lo stesso argomento.
Rispondi SOLO con un array JSON di stringhe, una per riga, nell'ordine.
${coppie.map((c, n) => `${n + 1}. PRIMA: «${c.prima}» FRASE: «${c.testo}» CLIP: ${c.mostra}`).join('\n')}` }])); } catch { v = []; }
  return v.length === coppie.length ? coppie.filter((_, n) => /^giust/i.test(String(v[n]))) : [];
}

// la regola d'oro di Denis: chi propone le clip si dà voti alti da solo (nella prova 3 su 8 erano solo «stesso argomento»), un secondo giudice le rivede
async function soloGiuste(scelte, pezzi, catalogo, chiedi) {
  const clip = scelte.filter((s) => s.mostra.tipo === 'clip'); if (!clip.length) return scelte;
  const mostra = (n) => Object.entries(catalogo).find(([p]) => p.replace(/\\/g, '/').split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, '') === n)?.[1].mostra;
  let voti = []; try { voti = JSON.parse(await chiedi([{ text: `Un montatore severo ha messo queste clip sopra la voce. Per ogni riga di': "giusta" (la clip mostra la cosa concreta nominata nella frase), "legata" (stesso argomento, ma non è la cosa nominata), "riempitivo" (generica o fuori tema). Rispondi SOLO con un array JSON di stringhe, nell'ordine.\n${clip.map((s, n) => `${n + 1}. FRASE: «${pezzi.find((p) => p.frase === s.frase).testo}» — CLIP: ${mostra(s.mostra.nome)}`).join('\n')}` }])); } catch { voti = []; }
  const via = new Set(clip.filter((_, n) => !/^giust/i.test(String(voti?.[n])))); // senza risposta: resta il viso
  return scelte.filter((s) => !via.has(s));
}

/** `chiedi(parts)` → testo. Ridà la regia con le immagini, o la stessa se qualcosa non va */
export async function immaginiDelDiscorso({ regia, pezzi, catalogo = {}, percorsi = [], registro = {}, immagini = [], prove, moduli, schede = true, verticale = true, brief, chiedi, log = () => {} }) {
  if (pezzi.length < 4) return regia;
  const righe = percorsi.map((p) => (catalogo[p]?.mostra ? rigaCatalogo(p, catalogo[p], { usi: registro[p]?.n || 0, verticale }) : null)).filter(Boolean);
  const occupate = (regia.keywords || []).filter((k) => !k.gancio && k.frase).map((k) => k.frase);
  const voci = leggiRisposta(await chiedi([{ text: promptImmagini({ pezzi, libreria: righe, immagini, prove, moduli, occupate, brief }) }]));
  if (!voci) { log('immagini del discorso: nessuna risposta valida, la regia resta com\'era'); return regia; }
  const filtrate = filtraScelte(voci, pezzi, { nomi: new Set(righe.map((r) => /`([^`]+)`/.exec(r)[1])), immagini, prove, moduli, occupate });
  const { scartate } = filtrate, scelte = await soloGiuste(filtrate.scelte, pezzi, catalogo, chiedi);
  if (scelte.length < filtrate.scelte.length) scartate['clip non giusta'] = filtrate.scelte.length - scelte.length;
  const quante = {}; for (const s of scelte) quante[s.mostra.tipo] = (quante[s.mostra.tipo] || 0) + 1;
  const durate = pezzi.map((p) => p.dur).sort((a, b) => a - b);
  log(`immagini del discorso: ${voci.length} proposte su ${pezzi.length} pezzi (mediana ${durate[durate.length >> 1].toFixed(1)} s), ${scelte.length} tenute (${Object.entries(quante).map(([k, n]) => `${k} ${n}`).join(', ') || 'nessuna'}), scartate ${Object.entries(scartate).map(([k, n]) => `${k} ${n}`).join(', ') || 'nessuna'}`);
  return applicaImmagini(regia, scelte, { schede });
}
