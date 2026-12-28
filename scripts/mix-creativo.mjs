// 🎛 Mix creativo (28/12, Passo 6): chi va a schermo quando clip e foto della libreria si aggiungono a quello che la regia ha già messo.
// Decide solo il codice, sempre allo stesso modo: 1 prova vera o prodotto → 2 logo → 3 clip → 4 foto di galleria → 5 viso.
// I livelli 1 e 2 (materiale di Denis, prove, schede e loghi della regia) non si toccano: qui si decide che cosa della libreria trova posto attorno.
// - una cosa alla volta, 3 s tra una e l'altra, sui tempi veri del montaggio;
// - mai due foto di seguito, salvo un elenco detto a voce;
// - gancio, verdetto e battuta finale: sempre il viso.
// Spento di base finché Denis non lo vede su video veri: REGISTA_MIX=1. I simboli hanno un'altra chiave: METAFORE_ATTIVE=true.
import { normFrase } from './regia.mjs';

export const mixAcceso = (env = process.env) => env.REGISTA_MIX === '1';
/** Foto simboliche: solo col mix acceso, che ne lascia passare al massimo una */
export const metaforeAttive = (env = process.env) => mixAcceso(env) && /^(1|true)$/.test(env.METAFORE_ATTIVE || '');
export const REGOLE_MIX = { distanza: 3, gancio: 2.5, metafore: 1 };
const LIVELLO = { clip: 3, foto: 4 };

const VERDETTO = /\b(secondo me|per me (è|vale|no|sì)|verdetto|in conclusione|alla fine dei conti|(ve )?l[oa] (consiglio|sconsiglio)|consigliat[oa]|sconsigliat[oa]|promoss[oa]|bocciat[oa]|(non )?vale la pena|(non )?(lo|la) (ri)?comprere\w*|(non )?compratel[oa])(?!\p{L})/iu;
/** Le frasi dove si vede sempre il viso: la prima, l'ultima e il verdetto */
export const frasiProtette = (pezzi) => new Set(pezzi.filter((p, i) => i === 0 || i === pezzi.length - 1 || VERDETTO.test(p.testo)).map((p) => p.frase));
/** «il pane, il latte e le uova», «primo… secondo…»: un elenco vuole un'immagine per voce */
export const elencoEsplicito = (t) => /\p{L}+,\s+(\p{L}+['’\s]+){0,3}\p{L}+(,|\s+(e|o|ed)\s)/iu.test(t) || /\bprim[oaie]\b.*\bsecond[oaie]\b/iu.test(t);

/** Quello che la regia ha già a schermo, dal piano: { da, a, foto } */
export function giaASchermo(piano) {
  const v = [...(piano.documenti || []), ...(piano.mappe || []), ...(piano.grafici || []), ...(piano.icone || []), ...(piano.moduli || []), ...(piano.schede || []), ...(piano.schermate || []), ...(piano.keywords || []).filter((k) => !k.gancio)]
    .filter((x) => Number.isFinite(x.at)).map((x) => ({ da: x.at, a: x.at + (x.dur || 2.4), foto: false }));
  let t = 0;
  for (const c of piano.clips) { const a = t + c.end - c.start; if (!c.libreria && (c.broll || c.inserto)) v.push({ da: t, a, foto: c.inserto?.tipo === 'immagine' }); t = a; }
  return v;
}
/** Dove cadono davvero le proposte sul montaggio di prova (regia.mjs segna ogni pezzo con `libreria`: l'id della frase) */
export function tempiVeri(piano) {
  const out = new Map(); let t = 0;
  for (const c of piano.clips) { const a = t + c.end - c.start; if (c.libreria) out.set(c.libreria, { da: t, a }); t = a; }
  return out;
}
/** Una proposta per frase: la clip prima della foto, la foto vera prima del simbolo */
const ordine = (p) => LIVELLO[p.tipo] + (p.metafora ? 0.5 : 0);
export function unaPerFrase(proposte) {
  const per = new Map();
  for (const p of proposte) { const x = per.get(p.frase); if (!x || ordine(p) < ordine(x)) per.set(p.frase, p); }
  return [...per.values()];
}

/** proposte (già giudicate giuste) + piano di prova con tutte dentro → quelle che restano, e perché escono le altre */
export function componi(proposte, { pezzi, piano }) {
  const veri = tempiVeri(piano), protette = frasiProtette(pezzi), posto = new Map(pezzi.map((p, i) => [p.frase, i])), schermo = giaASchermo(piano), scelte = [], fuori = { posto: 0, protette: 0, distanza: 0, doppie: 0, difila: 0, simboli: 0 };
  const totale = piano.clips.reduce((t, c) => t + c.end - c.start, 0), usate = new Set(); let simboli = 0;
  const inElenco = (a, b) => elencoEsplicito(pezzi.slice(Math.min(a, b), Math.max(a, b) + 1).map((p) => p.testo).join(' '));
  for (const p of [...proposte].sort((a, b) => ordine(a) - ordine(b) || posto.get(a.frase) - posto.get(b.frase))) {
    const v = veri.get(p.frase); if (!v) { fuori.posto++; continue; }
    if (protette.has(p.frase) || v.da < REGOLE_MIX.gancio || v.a > totale - 1) { fuori.protette++; continue; }
    if (usate.has(p.nome)) { fuori.doppie++; continue; }
    if (p.metafora && simboli >= REGOLE_MIX.metafore) { fuori.simboli++; continue; }
    if (schermo.some((x) => v.da < x.a + REGOLE_MIX.distanza - 0.01 && v.a > x.da - REGOLE_MIX.distanza + 0.01)) { fuori.distanza++; continue; }
    if (p.tipo === 'foto') {
      const prima = schermo.filter((x) => x.a <= v.da).sort((a, b) => b.a - a.a)[0], dopo = schermo.filter((x) => x.da >= v.a).sort((a, b) => a.da - b.da)[0], qui = posto.get(p.frase);
      // «di seguito» = in mezzo c'è solo il viso; una foto della cartella non ha la frase accanto: lì l'elenco si guarda nella frase stessa
      if ([prima, dopo].some((x) => x?.foto && !inElenco(qui, x.posto ?? qui))) { fuori.difila++; continue; }
    }
    schermo.push({ ...v, foto: p.tipo === 'foto', posto: posto.get(p.frase) }); usate.add(p.nome); if (p.metafora) simboli++; scelte.push(p);
  }
  return { scelte: scelte.sort((a, b) => posto.get(a.frase) - posto.get(b.frase)), fuori };
}

/** Il giro del mix. `prova(proposte)` = il piano con tutte le proposte dentro (i tempi non cambiano: la voce resta ferma). */
export function mixNelVideo({ proposte, pezzi, regia, prova, log = () => {} }) {
  const presenti = new Set((regia.sequenza || []).map((it) => normFrase(it.frase))), una = unaPerFrase(proposte).filter((p) => presenti.has(p.frase));
  if (!una.length) { log('mix: niente da mettere, resta il viso'); return []; }
  const { scelte, fuori } = componi(una, { pezzi, piano: prova(una) }), n = (t) => scelte.filter((p) => p.tipo === t).length;
  log(`mix: ${proposte.length} proposte, montate ${n('clip')} clip e ${n('foto')} foto (${scelte.filter((p) => p.metafora).length} simboli); fuori ${Object.entries(fuori).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  return scelte;
}
