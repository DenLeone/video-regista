// 🖼 Foto della libreria sopra il parlato, in due stadi (28/12, Passo 5): il codice sceglie 4–6 candidate per frase, l'AI risponde solo «a», «b»… o
// «nessuna». Il catalogo intero non va mai in un prompt: con 2.000 file la richiesta resta sotto BUDGET token.
// CONFINE (Denis): sulle frasi di prodotto vince sempre il materiale della cartella (foto sue o del Fotografo), mai una foto generica.
// Spenta di base: REGISTA_GALLERIA=1 la accende.
import { frasiPiene, tempiPezzi } from './clip-discorso.mjs';
import { normFrase, paroleChiaveNome, votoImmagine } from './regia.mjs';

export const galleriaAccesa = (env = process.env) => env.REGISTA_GALLERIA === '1';
export const REGOLE_FOTO = { gancio: 2.5, pausa: 3, dura: 3.5, voto: 5, candidate: [4, 6], budget: 5000 };
const stimaToken = (t) => Math.ceil(t.length / 3.5); // come stimaToken in regista.mjs

const radici = (t) => new Set((String(t || '').toLowerCase().match(/\p{L}{4,}/gu) || []).map((w) => w.slice(0, 5)));
// «guardate qui», «eccolo», «questo qua»: sta mostrando una cosa in camera, il viso e le mani si devono vedere
const IN_MANO = /\b(guardate|vedete|ecco(l[oaie])?|quest[oaie]\s+(qui|qua))\b/i, PREZZO = /(\d|\b(cento|mille|euro)\b)\s*(€|euro)|€\s*\d|\beuro\b/i;
/** nomi = marca e modello del brief o della cartella; immagini = analisi.immagini (i nomi dicono cosa mostrano) */
export function fraseDiProdotto(testo, { nomi = [], immagini = [] } = {}) {
  if (IN_MANO.test(testo) || PREZZO.test(testo)) return true;
  const parole = new Set(String(testo).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  return nomi.some((n) => (String(n).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).some((w) => w.length >= 3 && parole.has(w)))
    || immagini.some((im) => !im.icona && votoImmagine(paroleChiaveNome(im.id), testo) > 0);
}

/** Un fatto (numeri, o un nome proprio in mezzo alla frase): lì un simbolo può passare per una prova, quindi niente */
export const diFatti = (testo) => /\d/.test(testo) || /[^.!?…\s]\s+\p{Lu}/u.test(testo) || /\b(cento|mille|mila|milion\w*|miliard\w*|per cento|percento)\b/i.test(testo);

/** Il catalogo pronto da cercare: solo foto descritte, nitide, col file in libreria. `percorsi` = quelli usabili in questo formato, relativi a «Sfondi e B-roll». */
export function indiceFoto(catalogo, percorsi) {
  const ci = new Set(percorsi), foto = [], peso = new Map();
  for (const [md5, s] of Object.entries(catalogo?.media || {})) {
    const v = { ...s, ...s.manuale, crop916: { ...s.crop916, ...s.manuale?.crop916 } }, p = s.percorso.replace(/^Sfondi e B-roll\//, '');
    if (s.tipo !== 'immagine' || !v.mostra || !ci.has(p) || (v.voto ?? 0) < REGOLE_FOTO.voto) continue;
    const f = { md5, percorso: p, mostra: v.mostra, oggetti: v.oggetti || [], concetti: v.concetti || [], metafore: v.metafore || [], evita: radici((v.evita || []).join(' ')), voto: v.voto, crop: v.crop916.voto ?? 5, testo: Boolean(v.testo), orientamento: s.orientamento };
    f.radici = { oggetti: f.oggetti.map(radici), concetti: f.concetti.map(radici), metafore: f.metafore.map(radici), mostra: radici(f.mostra) };
    foto.push(f);
    for (const r of new Set([...f.radici.metafore.flatMap((x) => [...x]), ...f.radici.mostra, ...f.radici.oggetti.flatMap((x) => [...x]), ...f.radici.concetti.flatMap((x) => [...x])])) peso.set(r, (peso.get(r) || 0) + 1);
  }
  // una parola che sta in mezzo catalogo («persona», «mano») non dice quasi niente: conta quanto è rara
  const raro = (r) => (foto.length < 20 ? 1 : 1 - Math.log(peso.get(r) || 1) / Math.log(foto.length));
  return { foto, raro };
}

/** Quanto una foto c'entra con una frase; null = non c'entra. `si_vede` = la parola del catalogo che lo dice (regia.mjs la cerca nella frase per far entrare la foto lì). */
export function puntiFoto(f, dette, { raro, usi = {}, riposo = 30, verticale = true, simbolo = false }) {
  const uso = usi[f.md5];
  if ((uso && uso.giorni < riposo) || [...f.evita].some((r) => dette.has(r))) return null;
  const trova = (parole, rad, base) => parole.map((parola, i) => ({ parola, punti: base * Math.max(0, ...[...rad[i]].filter((r) => dette.has(r)).map(raro)) })).filter((x) => x.punti > 0);
  const buone = (simbolo ? trova(f.metafore, f.radici.metafore, 1) : [...trova(f.oggetti, f.radici.oggetti, 3), ...trova(f.concetti, f.radici.concetti, 2)]).sort((a, b) => b.punti - a.punti);
  if (!buone.length) return null;
  const contorno = [...f.radici.mostra].filter((r) => dette.has(r)).reduce((t, r) => t + 0.5 * raro(r), 0);
  const punti = buone.slice(0, 3).reduce((t, x) => t + x.punti, 0) + Math.min(1, contorno) + f.voto / 10 + (verticale ? f.crop / 10 + (f.orientamento === 'verticale' ? 0.3 : 0) : f.orientamento === 'orizzontale' ? 0.3 : 0) - (f.testo ? 0.8 : 0) - 0.4 * (uso?.n || 0);
  return { f, si_vede: buone[0].parola, punti };
}

const riga = (x, i) => `  ${'abcdef'[i]}) ${x.f.mostra.slice(0, 110)}`;
const blocco = (b, n) => `${n + 1}. ${b.simbolo ? 'SIMBOLO ' : ''}PRIMA: «${b.prima.slice(-120)}» FRASE: «${b.testo.slice(0, 260)}»\n${b.candidate.map(riga).join('\n')}`;
const DOMANDA = `Un creator italiano parla in camera. Per ogni frase numerata scegli UNA foto da mostrare al posto della sua faccia, oppure nessuna.
Scegli una lettera solo se la foto fa vedere proprio la cosa di cui parla in quella frase. Rispondi "nessuna" se la parola è un modo di dire o è detta di passaggio, se la foto è solo sullo stesso argomento, se la frase parla di un prodotto o di una persona precisi che la foto non mostra, o se hai un dubbio: la faccia va sempre bene.
Rispondi SOLO con un array JSON di stringhe, una per frase, nell'ordine: la lettera o "nessuna".`;
const SUI_SIMBOLI = '\nDove c\'è scritto SIMBOLO la foto non mostra la cosa detta: può solo rappresentarla. Lì scegli una lettera solo se chiunque capisce il legame al volo e nessuno può prenderla per un fatto vero; se no "nessuna".';
export const promptFoto = (blocchi) => `${DOMANDA}${blocchi.some((b) => b.simbolo) ? SUI_SIMBOLI : ''}\n${blocchi.map(blocco).join('\n')}`;

/** Primo stadio, solo codice: le frasi con le loro candidate. Fuori la prima e l'ultima frase, quelle di prodotto e quelle dove la regia ha già messo qualcosa. */
export function shortlist(pezzi, indice, { piene = [], nomi = [], immagini = [], budget = REGOLE_FOTO.budget, metafore = false, ...opz } = {}) {
  const occupate = new Set(piene.map(normFrase)), [minimo, massimo] = REGOLE_FOTO.candidate;
  const blocchi = pezzi.flatMap((p, i) => {
    if (i === 0 || i === pezzi.length - 1 || occupate.has(p.frase) || fraseDiProdotto(p.testo, { nomi, immagini })) return [];
    const dette = radici(p.testo), cerca = (simbolo) => indice.foto.map((f) => puntiFoto(f, dette, { raro: indice.raro, ...opz, simbolo })).filter(Boolean);
    let tutte = cerca(false); const simbolo = !tutte.length && metafore && !diFatti(p.testo); // un simbolo solo dove niente mostra la cosa vera
    if (simbolo) tutte = cerca(true);
    tutte = tutte.sort((a, b) => b.punti - a.punti || (a.f.md5 < b.f.md5 ? -1 : 1));
    // fino a 6; dopo la quarta solo se è quasi buona come la prima
    const candidate = tutte.slice(0, massimo).filter((x, k) => k < minimo || x.punti >= tutte[0].punti * 0.8);
    return candidate.length ? [{ i, frase: p.frase, testo: p.testo, prima: pezzi[i - 1].testo, candidate, ...(simbolo ? { simbolo } : {}) }] : [];
  });
  // il tetto: prima le frasi con la candidata più forte, poi di nuovo nell'ordine del discorso
  let spesi = stimaToken(DOMANDA + (metafore ? SUI_SIMBOLI : '')); const tenuti = [];
  for (const b of [...blocchi].sort((x, y) => Number(Boolean(x.simbolo)) - Number(Boolean(y.simbolo)) || y.candidate[0].punti - x.candidate[0].punti)) { const costa = stimaToken(blocco(b, 99)) + 1; if (spesi + costa <= budget) { spesi += costa; tenuti.push(b); } }
  return { blocchi: tenuti.sort((a, b) => a.i - b.i), token: spesi, esclusi: blocchi.length - tenuti.length };
}

const nomeFoto = (p) => p.split('/').pop().replace(/\.[a-z0-9]{2,4}$/i, '');
/** Secondo stadio: l'AI sceglie. Una risposta che non torna vale «nessuna» per tutte. */
export async function fotoGiuste(blocchi, chiedi) {
  if (!blocchi.length) return [];
  let v = []; try { v = JSON.parse(await chiedi([{ text: promptFoto(blocchi) }])); } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
  if (!Array.isArray(v) || v.length !== blocchi.length) return [];
  return blocchi.flatMap((b, n) => { const x = b.candidate['abcdef'.indexOf(/^\s*([a-f])\s*\)?\s*$/i.exec(String(v[n]))?.[1]?.toLowerCase() ?? '?')]; return x ? [{ frase: b.frase, nome: nomeFoto(x.f.percorso), md5: x.f.md5, si_vede: x.si_vede, tipo: 'foto', ...(b.simbolo ? { metafora: true } : {}) }] : []; });
}

/** Dopo il gancio, 3 s da ogni altra immagine (comprese quelle già nella regia), ogni foto una volta */
export function mettiFoto(giuste, pezzi, piene = []) {
  const da = tempiPezzi(pezzi), prese = piene.map((f) => da.get(normFrase(f))).filter(Boolean).map(({ t, dur }) => [t, t + Math.min(REGOLE_FOTO.dura, dur)]), usate = new Set(), out = [];
  for (const g of giuste) {
    const { t, dur } = da.get(g.frase), fine = t + Math.min(REGOLE_FOTO.dura, dur);
    if (usate.has(g.md5) || t < REGOLE_FOTO.gancio || prese.some(([a, b]) => t < b + REGOLE_FOTO.pausa && fine > a - REGOLE_FOTO.pausa)) continue;
    usate.add(g.md5); prese.push([t, fine]); out.push(g);
  }
  return out;
}

/** Le foto giudicate giuste, senza decidere ancora dove: il posto lo danno mettiFoto o il mix (scripts/mix-creativo.mjs) */
export async function proponiFoto({ regia, pezzi, indice, chiedi, log = () => {}, ...opz }) {
  const { blocchi, token, esclusi } = shortlist(pezzi, indice, { piene: frasiPiene(regia), ...opz }), giuste = await fotoGiuste(blocchi, chiedi);
  log(`foto nel discorso: ${indice.foto.length} in catalogo, ${blocchi.length} frasi con candidate (~${token} token${esclusi ? `, ${esclusi} fuori dal tetto` : ''}), ${giuste.length} giuste`);
  return giuste;
}
export async function fotoNelDiscorso({ regia, pezzi, log = () => {}, ...opz }) {
  const scelte = mettiFoto(await proponiFoto({ regia, pezzi, log, ...opz }), pezzi, frasiPiene(regia));
  log(`foto nel discorso: ${scelte.length} montate`);
  return scelte;
}
