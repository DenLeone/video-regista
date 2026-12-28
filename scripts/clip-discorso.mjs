// 🎞 B-roll della libreria nei discorsi (prove del 23/12, dal ramo claude/salto-qualita; Passo 4 del catalogo media): il codice CERCA le frasi che
// nominano una cosa che una clip fa vedere (`oggetti` del catalogo), l'AI GIUDICA soltanto, coppia per coppia. Misurato allora su 8 discorsi veri:
// chiesto dentro la regia o a un'AI che rilegge tutto uscivano 1–2 clip giuste (e dei riempitivi), così 3–6 e nessun riempitivo.
// Senza risposta non entra niente: resta il viso (regola d'oro di Denis). Spento di base: REGISTA_CLIP_DISCORSO=1 lo accende.
import { brollPertinente, normFrase } from './regia.mjs';

export const REGOLE = { gancio: 2.5, pausa: 3, scheda: 2.4, voto: 5, perPezzo: 4, coppie: 100 };
export const clipDiscorsoAccese = (env = process.env) => env.REGISTA_CLIP_DISCORSO === '1';
/** «Solo faccia» o «senza B-roll» nel brief */
export const soloFaccia = (brief = '') => /\bsolo\s+(la\s+)?(faccia|volto)\b|\b(senza|niente|no)\s+b[\s_-]?roll\b/i.test(brief);
const nomeClip = (p) => String(p).split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, '');

/** Le schede video del catalogo media → { "<percorso in Sfondi e B-roll>": { mostra, temi, voto } }; le correzioni di Denis (`manuale`) vincono */
export function clipDelCatalogo(catalogo, { verticale = true } = {}) {
  const out = {};
  for (const s of Object.values(catalogo?.media || {})) {
    const v = { ...s, ...s.manuale }, m = /^Sfondi e B-roll\/(.+)$/.exec(s.percorso);
    // nel verticale conta il voto sul ritaglio 9:16; senza voto una clip non si propone
    if (s.tipo === 'video' && m && v.mostra) out[m[1]] = { mostra: v.mostra, temi: v.oggetti || [], voto: (verticale ? v.crop916?.voto : v.voto ?? v.crop916?.voto) ?? 0 };
  }
  return out;
}

/** Le coppie frase-clip da giudicare: mai sul primo né sull'ultimo pezzo; prima le clip meno usate, poi quelle che si vedono meglio */
export function coppieClip(pezzi, catalogo, percorsi, { registro = {} } = {}) {
  const buone = percorsi.filter((c) => catalogo[c]?.voto >= REGOLE.voto);
  const per = pezzi.slice(1, -1).map((p, i) => buone.map((c) => ({ c, tema: catalogo[c].temi.find((t) => brollPertinente(t, p.testo)) })).filter((x) => x.tema)
    .sort((a, b) => (registro[a.c]?.n || 0) - (registro[b.c]?.n || 0) || catalogo[b.c].voto - catalogo[a.c].voto).slice(0, REGOLE.perPezzo)
    .map(({ c, tema }, posto) => ({ posto, frase: p.frase, testo: p.testo, prima: pezzi[i].testo, nome: nomeClip(c), si_vede: tema, mostra: catalogo[c].mostra }))).flat();
  // discorso lungo e libreria grande: prima la clip migliore di ogni frase, poi le seconde… fino al tetto; l'ordine resta quello del discorso
  const tenute = new Set([...per].sort((a, b) => a.posto - b.posto).slice(0, REGOLE.coppie));
  return per.filter((x) => tenute.has(x)).map(({ posto, ...x }) => x);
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

/** Dove comincia e quanto dura ogni frase sui tempi del montaggio: Map frase → { t, dur } */
export function tempiPezzi(pezzi) {
  const da = new Map(); let t = 0;
  for (const p of pezzi) { if (!da.has(p.frase)) da.set(p.frase, { t, dur: p.dur }); t += p.dur; }
  return da;
}

/** Sui tempi del montaggio: dopo il gancio, mai vicino a una scheda della regia, 3 s tra una clip e l'altra, ogni clip una volta */
export function mettiInFila(giuste, pezzi, occupate = []) {
  const da = tempiPezzi(pezzi), schede = occupate.map((f) => da.get(normFrase(f))?.t).filter((x) => x != null), usate = new Set(), out = []; let fine = -Infinity;
  for (const g of giuste) {
    const { t: inizio, dur } = da.get(g.frase), durata = Math.min(3.5, dur);
    if (usate.has(g.nome) || inizio < REGOLE.gancio || inizio < fine + REGOLE.pausa || schede.some((s) => inizio < s + REGOLE.scheda + 0.5 && inizio + durata > s - 0.5)) continue;
    usate.add(g.nome); fine = inizio + durata; out.push(g);
  }
  return out;
}

const piena = (it) => it.inserto || it.grafico || it.mappa || it.stock || it.broll || it.stacco || it.guarda;
/** Le frasi dove la regia ha già messo qualcosa (scheda, modulo, prova, immagine): lì non serve altro */
export const frasiPiene = (regia) => [...(regia.keywords || []).filter((k) => !k.gancio), ...(regia.moduli || []), ...(regia.sequenza || []).filter(piena)].map((k) => k.frase).filter(Boolean);

/** Ridà la regia con `stock` + `stock_perche` sulle frasi scelte (quando entra e quando esce lo decide finestraStock in regia.mjs), o la stessa se non c'è niente */
export function mettiNellaRegia(regia, scelte) {
  if (!scelte.length) return regia;
  const per = new Map(scelte.map((s) => [s.frase, s]));
  return { ...regia, sequenza: (regia.sequenza || []).map((it) => {
    const s = per.get(normFrase(it.frase)); if (!s || piena(it)) return it;
    per.delete(s.frase); // una frase divisa in due pezzi non mostra due volte la stessa cosa
    return { ...it, stock: s.nome, stock_perche: s.si_vede };
  }) };
}

/** Le clip giudicate giuste, senza decidere ancora dove: il posto lo danno mettiInFila o il mix (scripts/mix-creativo.mjs) */
export async function proponiClip({ pezzi, catalogo = {}, percorsi = [], registro = {}, chiedi, log = () => {} }) {
  const coppie = coppieClip(pezzi, catalogo, percorsi, { registro }), giuste = await clipGiuste(coppie, chiedi);
  log(`clip nel discorso: ${coppie.length} coppie, ${giuste.length} giuste`);
  return giuste.map((g) => ({ ...g, tipo: 'clip' }));
}
export async function clipNelDiscorso({ regia, pezzi, log = () => {}, ...opz }) {
  const scelte = mettiInFila(await proponiClip({ pezzi, log, ...opz }), pezzi, frasiPiene(regia));
  log(`clip nel discorso: ${scelte.length} montate`);
  return mettiNellaRegia(regia, scelte);
}
