// 🗞️ Prove visive da documentario (3/12, Style Guide 4.2: ritagli/screenshot con l'evidenziatore ambra, grafici animati, mappe).
// La regia le scrive sull'elemento della sequenza:
//   { "frase": "F007", "camera": "C1", "inserto": "<immagine>", "evidenzia": [{ "parole": "costa 40 euro", "box": [y0, x0, y1, x1] }] }
//   { "frase": "F009", "camera": "C1", "mappa": { "luogo": "Kiev" } }  oppure  { "mappa": { "da": "Roma", "a": "Kiev" } }
//   { "frase": "F012", "camera": "C1", "grafico": { "forma": "barre", "titolo": "Prezzo", "unita": "€", "valori": [{ "etichetta": "2020", "valore": 30 }, …] } }
// Qui si passa dalla sequenza ai tempi del montaggio. Una cosa alla volta (Style Guide 1.2 e 4.3): la prova prende il posto della
// scheda delle stesse clip e si fa da parte davanti a un titolo (si accorcia o, se resta troppo corta, esce).
// Le coordinate delle mappe le aggiunge regista.mjs prima del render (scripts/mappe-verticali.mjs): Remotion non va in rete.

export const DUR_MIN_PROVA = 1.2;
const q = (x) => +Number(x).toFixed(3);
const norm = (w) => String(w).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9%€$]+/g, '');

// le parole dette (sulla linea del tempo finale) che corrispondono a `testo`, dentro [da, a]: { at, dur } o null
export function quandoDette(testo, parole, da, a) {
  const cerca = String(testo).split(/\s+/).map(norm).filter(Boolean);
  if (!cerca.length) return null;
  const dentro = (parole || []).filter((w) => w.at >= da - 0.5 && w.at <= a + 0.5);
  for (let i = 0; i + cerca.length <= dentro.length; i++) {
    if (cerca.every((c, k) => norm(dentro[i + k].w) === c)) {
      const ultima = dentro[i + cerca.length - 1];
      return { at: q(dentro[i].at), dur: q(Math.max(0.25, ultima.at + ultima.dur - dentro[i].at)) };
    }
  }
  return null;
}

const box01 = (b) => (Array.isArray(b) && b.length === 4 && b.every((v) => Number.isFinite(Number(v)))
  ? (() => { const [y0, x0, y1, x1] = b.map((v) => Math.max(0, Math.min(1, Number(v) > 1 ? Number(v) / 1000 : Number(v)))); return y1 > y0 && x1 > x0 ? [y0, x0, y1, x1] : null; })()
  : null);

const valoriGrafico = (g) => (Array.isArray(g?.valori) ? g.valori : [])
  .map((v) => ({ etichetta: String(v?.etichetta ?? '').trim().slice(0, 14), valore: Number(String(v?.valore ?? '').replace(',', '.')) }))
  .filter((v) => v.etichetta && Number.isFinite(v.valore)).slice(0, 6);

/**
 * sequenza: la regia; inizi[i] = dove comincia l'elemento i sul montaggio (null se saltato); totale = durata del montaggio;
 * parole: parole del montaggio ({ at, dur, w }); immagini: analisi.immagini; keywords e clips del piano (le clip si modificano:
 * la scheda delle clip coperte da una prova si toglie). Ritorna { documenti, mappe, grafici, avvisi }.
 */
export function proveDaSequenza({ sequenza = [], inizi = [], totale, parole = [], immagini = [], keywords = [], clips = [] }) {
  const avvisi = [];
  const documenti = [], mappe = [], grafici = [];
  const fineDi = (i) => { for (let k = i + 1; k < sequenza.length; k++) if (inizi[k] != null) return inizi[k]; return totale; };
  sequenza.forEach((it, i) => {
    if (inizi[i] == null || !(it?.evidenzia || it?.mappa || it?.grafico)) return;
    const at = q(inizi[i]), dur = q(fineDi(i) - inizi[i]);
    if (it.evidenzia) {
      const nome = String(it.inserto || '');
      const img = immagini.find((x) => !x.icona && (x.id === nome || x.file === nome || String(x.file).replace(/\.[a-z]+$/i, '') === nome));
      if (!img) { avvisi.push(`evidenzia: l'elemento ${i + 1} non ha un'immagine come inserto, tolto`); }
      else {
        const righe = (Array.isArray(it.evidenzia) ? it.evidenzia : [it.evidenzia]).slice(0, 3).map((e) => {
          const testo = String(typeof e === 'string' ? e : e?.parole || '').trim().slice(0, 80);
          if (!testo) return null;
          const t = quandoDette(testo, parole, at, at + dur) || { at: q(at + Math.min(0.4, dur / 4)), dur: q(Math.min(1, dur / 2)) };
          const box = typeof e === 'object' ? box01(e.box) : null;
          return { testo, at: t.at, dur: t.dur, ...(box ? { box } : {}) };
        }).filter(Boolean);
        documenti.push({ at, dur, file: img.file, ...(img.ar ? { ar: img.ar } : {}), evidenzia: righe });
      }
    }
    if (it.mappa) {
      const m = it.mappa;
      const luoghi = [m.da && m.a ? [m.da, m.a] : [m.luogo]].flat().map((x) => String(x || '').trim().slice(0, 60)).filter(Boolean);
      if (!luoghi.length) avvisi.push(`mappa dell'elemento ${i + 1} senza luogo, tolta`);
      else mappe.push({ at, dur, luoghi, rotta: luoghi.length === 2 });
    }
    if (it.grafico) {
      const valori = valoriGrafico(it.grafico);
      if (valori.length < 2) avvisi.push(`grafico dell'elemento ${i + 1}: servono almeno 2 valori, tolto`);
      else grafici.push({ at, dur, forma: it.grafico.forma === 'linea' ? 'linea' : 'barre', valori,
        ...(it.grafico.titolo ? { titolo: String(it.grafico.titolo).trim().slice(0, 40) } : {}),
        ...(it.grafico.unita ? { unita: String(it.grafico.unita).trim().slice(0, 6) } : {}) });
    }
  });

  // una prova per volta e mai insieme a un titolo: si accorcia prima del titolo o comincia dopo, se no esce
  const tutte = [...documenti.map((p) => ['documenti', p]), ...mappe.map((p) => ['mappe', p]), ...grafici.map((p) => ['grafici', p])].sort((a, b) => a[1].at - b[1].at);
  const tenute = { documenti: [], mappe: [], grafici: [] };
  let fineUltima = -1;
  for (const [tipo, p] of tutte) {
    let da = Math.max(p.at, fineUltima), a = p.at + p.dur;
    for (const k of keywords) {
      const ka = k.at - (k.gancio ? 0.7 : 0), kb = k.at + k.dur;
      if (kb <= da || ka >= a) continue;
      if (ka - da >= DUR_MIN_PROVA) a = ka; else da = kb;
    }
    if (a - da < DUR_MIN_PROVA) { avvisi.push(`${tipo.slice(0, -1)} a ${p.at.toFixed(1)} s: si sovrappone a un titolo o a un'altra prova, tolto`); continue; }
    tenute[tipo].push({ ...p, at: q(da), dur: q(a - da) });
    fineUltima = a;
  }
  // la scheda sotto una prova esce (la prova è la scheda di quel momento)
  let t = 0;
  for (const c of clips) {
    const dc = c.end - c.start;
    if (c.inserto && [...tenute.documenti, ...tenute.mappe, ...tenute.grafici].some((p) => t < p.at + p.dur && t + dc > p.at)) delete c.inserto;
    t += dc;
  }
  return { ...tenute, avvisi };
}

// gli stili che le disegnano (src/Cinematico.tsx, src/SuMisura.tsx tranne la reazione): solo lì l'AI le può chiedere
export const stileConProve = (stile, suMisura) => stile === 'Cinematico' || Boolean(suMisura && suMisura.grafica?.cornice !== 'reazione');
export const PROMPT_PROVE = `## PROVE VISIVE (documento, mappa, grafico: Style Guide 4.2)
Quando Denis cita una prova, mostrala sull'elemento della sequenza in cui la dice (stessa \`frase\`), una per volta, mai insieme a un titolo, al massimo 3–4 in un video:
- **Documento evidenziato**: un'immagine della cartella (ritaglio di giornale, screenshot di una pagina, scontrino) come \`inserto\` più \`"evidenzia": [{ "parole": "<parole ESATTE che Denis dice>", "box": [y0, x0, y1, x1] }]\` (1–3 righe; \`box\` = dove stanno quelle parole nell'immagine, da 0 a 1000, guardando il foglio delle immagini; senza \`box\` la riga va al centro). L'evidenziatore ambra passa sulle parole mentre lui le dice.
- **Mappa**: \`"mappa": { "luogo": "<città o paese>" }\`, o \`"mappa": { "da": "<luogo>", "a": "<luogo>" }\` per un viaggio o una spedizione. Solo se Denis nomina il posto e il posto conta per la storia.
- **Grafico**: \`"grafico": { "forma": "barre" | "linea", "titolo": "<2–4 parole sue>", "unita": "€", "valori": [{ "etichetta": "2020", "valore": 30 }, …] }\` con 2–6 valori DETTI da Denis o scritti nel brief (mai inventati); l'ultimo è quello evidenziato.
Esempio: \`{ "frase": "F009", "camera": "C0928", "mappa": { "da": "Shenzhen", "a": "Milano" } }\`.`;
