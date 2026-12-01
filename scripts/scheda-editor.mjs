// Scheda da editor (Denis, 27/11, stile «Elaborato»): per ~2,5 s il video si rimpicciolisce dentro una finestra bianca da programma
// di montaggio (src/schedaEditor.tsx). L'AI dice dove con `scheda_editor` [{frase, dette?}]; qui si calcolano i tempi.
// Al massimo 2, distanti almeno 8 s tra loro, mai nei primi 2 s né negli ultimi 3 s.
// `campi(s)` = campi in più da tenere (i mattoni del 01/12: testo, x, y…), `distanza` = secondi minimi tra due.
export function schedeEditorDa(lista, { inizio, trova = () => null, totale = Infinity, avvisi = [], dur = 2.6, max = 2, nome = 'scheda editor', distanza = 8, campi = () => ({}) }) {
  const out = [];
  for (const s of Array.isArray(lista) ? lista : []) {
    const base = s?.frase ? inizio(s.frase) : null;
    if (base == null) { avvisi.push(`${nome}: frase ${s?.frase || '?'} non usata nel montaggio, tolta`); continue; }
    const detta = s.dette ? trova(String(s.dette), base) : null;
    let at = Math.round(Math.max(0, detta ? detta.at - 0.1 : base) * 100) / 100;
    // detta in fondo al video (commenti su «commentare», AI TOKEN 01/12): si anticipa fino a 6 s invece di sparire
    if (at + dur > totale - 3 && at - (totale - 3 - dur) <= 6) at = Math.round((totale - 3 - dur) * 100) / 100;
    if (at < 2 || at + dur > totale - 3) continue;
    out.push({ at, dur, ...campi(s) });
  }
  out.sort((a, b) => a.at - b.at);
  const buone = [];
  for (const x of out) if (buone.length < max && (!buone.length || x.at - buone[buone.length - 1].at >= distanza)) buone.push(x);
  return buone;
}
