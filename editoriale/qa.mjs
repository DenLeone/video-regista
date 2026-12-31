// ✅ Editoriale: il controllo prima dell'export (News e Shop). Un errore bloccante = nessuna pagina scritta da lì in poi e giro fermo.
// Il rapporto completo va in qa.json accanto alle pagine; negli errori (che finiscono nel log pubblico) mai i testi, solo dove e che cosa.
import fs from 'node:fs';
import path from 'node:path';
import { COLORI, FONT } from './design.ts';
import { frasiFatte, inglese, tempiCheScadono } from './scrittura.mjs';

export const CONTROLLI = {
  opencv: 'OpenCV disponibile',
  lingua: 'inglese non tradotto, date che scadono, frasi fatte',
  impaginazione: 'testo che esce, parole spezzate, badge e numeri su una riga',
  volti: 'volti e prodotto interi e liberi dal testo',
  foto: 'foto bocciate (piccole, schermate, mappe, piene di scritte)',
  doppioni: 'stessa foto due volte',
  contrasto: 'testi leggibili sopra logo e linee (almeno 7, scritte piccole 4,5)',
  video: 'MP4 completi, nessun fotogramma nero o sfarfallio, Tiffany al fotogramma 0, movimento vero fra inizio, metà e fine',
  fatti: 'Shop: testi non smentiti dalle foto e dalla scheda. News: frasi, numeri, nomi e fonti citate con un riscontro nell\'articolo letto (dettagli in «verifica»)',
  interfaccia: 'commissioni ed elementi dell\'app',
};

/** Con che font esce il logo: se manca quello del marchio la pagina ripiega su Inter, e deve vedersi in qa.json. */
export const fontLogo = (dir = process.env.EDITORIALE_FONT_DIR || '') => (dir && FONT.drive.every((f) => fs.existsSync(path.join(dir, f.file))) ? FONT.drive[0].famiglia : 'Inter: manca il font del marchio');

export const campiNews = (s, i) => [['kicker', s.kicker], ['titolo', s.titolo], ['testo', s.testo], ['etichetta', s.etichetta], ['disegno', s.disegno?.frase], ['domanda', s.domanda], ...(s.elenco || []).map((v, n) => [`voce ${n + 1}`, v])]
  .filter(([, t]) => t).map(([campo, testo]) => ({ dove: `pagina ${i + 1}, ${campo}`, testo }));
export const campiShop = (s) => [['gancio', s.gancio], ['descrizione', s.descrizione], ['per chi', s.perChi], ['verdetto', s.verdetto], ...(s.pro || []).map((v, i) => [`pro ${i + 1}`, v]), ...(s.contro || []).map((v, i) => [`contro ${i + 1}`, v]),
  ...(s.dati || []).map((d, i) => [`dato ${i + 1}`, `${d.etichetta}: ${d.valore}`]), ...Object.entries(s.titoli || {}).map(([k, v]) => [`titolo ${k}`, v])]
  .filter(([, t]) => t).map(([dove, testo]) => ({ dove, testo }));

/** I testi come usciranno in pagina, anche dopo che sono stati accorciati. `ammessi` = tema o nome del prodotto. */
export const qaTesti = (campi, ammessi = '') => campi.flatMap(({ dove, testo }) => [
  ...inglese(testo, ammessi).map((frase) => ({ controllo: 'lingua', dove, errore: 'inglese non tradotto', frase })),
  ...tempiCheScadono(testo, ammessi).map((frase) => ({ controllo: 'lingua', dove, errore: 'data che scade', frase })),
  ...frasiFatte(testo).map(({ tipo, frase }) => ({ controllo: 'lingua', dove, errore: `frase ${tipo}`, frase })),
]);
export const qaPagina = (problemi, pagina) => problemi.map((errore) => ({ controllo: /volto|prodotto/.test(errore) ? 'volti' : 'impaginazione', dove: `pagina ${pagina}`, errore }));
/** Il controllo a cui appartiene il motivo di una foto scartata. */
export const controlloFoto = (motivo) => (/uguale|confronto/.test(motivo) ? 'doppioni' : /volt|taglio/.test(motivo) ? 'volti' : /commission|dell'app|interfaccia|filtro/.test(motivo) ? 'interfaccia' : 'foto');

/** I video nascono dopo le pagine: il loro esito si aggiunge al qa.json già scritto. */
export function segnaVideo(dir, esiti) {
  const file = path.join(dir, 'qa.json');
  if (!esiti.length || !fs.existsSync(file)) return;
  const qa = JSON.parse(fs.readFileSync(file, 'utf8')), v = qa.controlli?.find((c) => c.controllo === 'video');
  if (!v) return;
  Object.assign(v, { esito: esiti.some((e) => e.esito === 'degradato') ? 'degradato' : esiti.some((e) => e.errore) ? 'corretto' : 'ok', dettagli: esiti });
  fs.writeFileSync(file, JSON.stringify(qa, null, 2));
}

/** Anche la verifica dei fatti arriva dopo le pagine: guarda i testi definitivi. È ciò che pubblica-ig.mjs legge prima di pubblicare. */
export function segnaVerifica(dir, verifica) {
  const file = path.join(dir, 'qa.json'), qa = JSON.parse(fs.readFileSync(file, 'utf8')), si = verifica.esito === 'verificato', f = qa.controlli?.find((c) => c.controllo === 'fatti');
  if (f) Object.assign(f, { esito: si ? 'ok' : verifica.esito, dettagli: si ? verifica.imprecisioni || [] : verifica.motivi });
  if (!si) Object.assign(qa, { esito: verifica.esito, da_guardare: [...(qa.da_guardare || []), ...verifica.motivi.map((m) => `${m.dove}: ${m.testo ? `«${m.testo}»: ` : ''}${m.perche}`)] });
  qa.verifica = verifica;
  fs.writeFileSync(file, JSON.stringify(qa, null, 2));
}

/** Raccoglie gli esiti di un giro. `corretto` = problema già risolto da solo (foto tolta, pagina tipografica); `aperto` = resta in pagina, non blocca ma l'esito non è un «ok» pieno; `blocca` = scrive qa.json e lancia. */
export function nuovoQa(tipo, dir) {
  const voci = [];
  const scrivi = (finale) => {
    const aperte = voci.filter((v) => v.livello === 'aperto'), esito = finale === 'ok' && aperte.length ? 'ok con riserva' : finale;
    fs.mkdirSync(dir, { recursive: true });
    const controlli = Object.entries(CONTROLLI).map(([k, cosa]) => {
      const sue = voci.filter((v) => v.controllo === k);
      return { controllo: k, cosa, esito: k === 'interfaccia' && tipo === 'news' ? 'solo Shop' : ['contrasto', 'video'].includes(k) && tipo === 'shop' ? 'solo News' : (k === 'video' || (k === 'fatti' && tipo === 'news')) && finale === 'ok' ? 'non eseguito' : sue.some((v) => v.livello === 'blocca') ? 'bloccato' : esito === 'bloccato' ? 'interrotto' : sue.some((v) => v.livello === 'aperto') ? 'da guardare' : sue.length ? 'corretto' : 'ok', dettagli: sue.map(({ controllo, livello, ...r }) => r) };
    });
    fs.writeFileSync(path.join(dir, 'qa.json'), JSON.stringify({ tipo, esito, ...(aperte.length ? { da_guardare: aperte.map((v) => `${v.dove}: ${v.errore}`) } : {}), logo: fontLogo(), accento: COLORI.accento, controlli }, null, 2));
    return controlli;
  };
  return {
    corretto: (lista) => voci.push(...lista.map((v) => ({ ...v, livello: 'corretto' }))),
    aperto: (lista) => voci.push(...lista.map((v) => ({ ...v, livello: 'aperto' }))),
    blocca(lista) {
      if (!lista.length) return;
      voci.push(...lista.map((v) => ({ ...v, livello: 'blocca' })));
      scrivi('bloccato');
      const per = Object.groupBy(lista, (v) => v.dove);
      throw new Error(Object.entries(per).map(([dove, l]) => `${dove} da non esportare: ${[...new Set(l.map((v) => v.errore))].join('; ')}`).join(' | '));
    },
    fine: () => scrivi('ok'),
  };
}
