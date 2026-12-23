// 🖼️ B-roll della libreria nei discorsi (23/12): il codice CERCA le frasi che nominano una cosa che una clip fa vedere (i `temi` del catalogo),
// l'AI GIUDICA soltanto, coppia per coppia. Misurato su 8 discorsi veri: chiesto dentro la regia o a un'AI che rilegge tutto escono 1–2 clip giuste
// (e dei riempitivi), così 3–6 e nessun riempitivo. Senza risposta non entra niente: resta il viso (regola d'oro di Denis).
import { brollPertinente, normFrase } from './regia.mjs';

export const REGOLE = { gancio: 2.5, pausa: 3, scheda: 2.4, voto: 5, perPezzo: 4 };
const nomeClip = (p) => String(p).replace(/\\/g, '/').split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, '');

/** Le coppie frase-clip da giudicare: mai sul primo né sull'ultimo pezzo; prima le clip meno usate, poi quelle che si vedono meglio */
export function coppieClip(pezzi, catalogo, percorsi, { registro = {} } = {}) {
  const buone = percorsi.filter((c) => catalogo[c]?.mostra && catalogo[c].voto >= REGOLE.voto);
  return pezzi.slice(1, -1).flatMap((p, i) => buone.map((c) => ({ c, tema: (catalogo[c].temi || []).find((t) => brollPertinente(t, p.testo)) })).filter((x) => x.tema)
    .sort((a, b) => (registro[a.c]?.n || 0) - (registro[b.c]?.n || 0) || catalogo[b.c].voto - catalogo[a.c].voto).slice(0, REGOLE.perPezzo)
    .map(({ c, tema }) => ({ frase: p.frase, testo: p.testo, prima: pezzi[i].testo, nome: nomeClip(c), si_vede: tema, mostra: catalogo[c].mostra })));
}

export async function clipGiuste(coppie, chiedi) {
  if (!coppie.length) return [];
  const risposta = await chiedi([{ text: `Un creator italiano parla in camera. Per ogni riga decidi se la CLIP può coprire la sua faccia mentre dice la FRASE.
- "giusta": la frase parla davvero di quella cosa concreta (oggetto, luogo, gesto, schermata) e la clip la fa vedere. Se nomina un prodotto o una marca precisa, la clip deve mostrare quello, o quella cosa in generale se lui parla in generale.
- "no": la parola è usata in senso figurato o di passaggio, la clip mostra un'altra cosa, oppure è solo lo stesso argomento.
Rispondi SOLO con un array JSON di stringhe, una per riga, nell'ordine.
${coppie.map((c, n) => `${n + 1}. PRIMA: «${c.prima}» FRASE: «${c.testo}» CLIP: ${c.mostra}`).join('\n')}` }]);
  let v = []; try { v = JSON.parse(risposta); } catch { /* resta il viso */ }
  return Array.isArray(v) && v.length === coppie.length ? coppie.filter((_, n) => /^giust/i.test(String(v[n]))) : [];
}

/** Sui tempi del montaggio: dopo il gancio, mai vicino a una scheda (keywords della regia), 3 s tra una clip e l'altra, ogni clip una volta */
export function mettiInFila(giuste, pezzi, occupate = []) {
  const da = new Map(); let t = 0; for (const p of pezzi) { if (!da.has(p.frase)) da.set(p.frase, { t, dur: p.dur }); t += p.dur; }
  const schede = occupate.map((f) => da.get(normFrase(f))?.t).filter((x) => x != null), usate = new Set(), out = []; let fine = -Infinity;
  for (const g of giuste) {
    const { t: inizio, dur } = da.get(g.frase), durata = Math.min(3.5, dur);
    if (usate.has(g.nome) || inizio < REGOLE.gancio || inizio < fine + REGOLE.pausa || schede.some((s) => inizio < s + REGOLE.scheda + 0.5 && inizio + durata > s - 0.5)) continue;
    usate.add(g.nome); fine = inizio + durata; out.push(g);
  }
  return out;
}

/** Ridà la regia con `stock` + `stock_perche` sulle frasi scelte (il taglio lo fa finestraStock in regia.mjs), o la stessa se non c'è niente da mettere */
export async function clipNelDiscorso({ regia, pezzi, catalogo = {}, percorsi = [], registro = {}, chiedi, log = () => {} }) {
  const coppie = coppieClip(pezzi, catalogo, percorsi, { registro }), giuste = await clipGiuste(coppie, chiedi);
  // dove la regia ha già messo qualcosa (scheda, modulo, prova, immagine) una clip non serve
  const piene = [...(regia.keywords || []).filter((k) => !k.gancio), ...(regia.moduli || []), ...(regia.sequenza || []).filter((it) => it.inserto || it.grafico || it.mappa)];
  const scelte = mettiInFila(giuste, pezzi, piene.map((k) => k.frase).filter(Boolean));
  log(`clip nel discorso: ${coppie.length} coppie, ${giuste.length} giuste, ${scelte.length} montate`);
  if (!scelte.length) return regia;
  const per = new Map(scelte.map((s) => [s.frase, s]));
  return { ...regia, sequenza: (regia.sequenza || []).map((it) => {
    const s = per.get(normFrase(it.frase)); if (!s || it.stock || it.broll || it.inserto || it.grafico || it.mappa) return it;
    per.delete(s.frase); // una frase divisa in due pezzi non mostra due volte la stessa cosa
    return { ...it, stock: s.nome, stock_perche: s.si_vede };
  }) };
}
