// 🌙 Sorter in background (Denis 29/12): i prodotti sono già divisi in cartelle, quindi qui si GUARDA soltanto. Ogni clip di 05 · Archivio riceve una scheda nel
// catalogo media: cosa si vede, parlato o B-roll, tipo di ripresa, qualità. Non sposta niente: i file che sembrano di un'altra cartella si propongono, e
// l'anteprima e l'ok restano quelli di «Ordina girato» (riordino-lotti.mjs, input «fuori»).
//   fondo-prova  sceglie un campione di file da tutte le cartelle: le risposte vanno in una pagina da controllare, il catalogo non si tocca
//   fondo-si     accende il giro su tutto l'archivio · fondo-no lo spegne · fondo un passaggio: raccoglie le risposte del PC e rifà la coda
// Il cloud ha l'elenco di Drive (ID e MD5) e scrive coda e catalogo; il PC (pc/sorter-fondo.mjs, Ollama) guarda i file e lascia una risposta per file. Ognuno
// scrive solo i suoi file, quindi non si pestano. Costo AI: zero. Stato in 00 · Preparazione/_riordino/fondo.json. Repo PUBBLICO: nei log solo numeri.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { giaMontati, REGISTRO } from './archivio.mjs';
import { CATALOGO_MEDIA, CatalogoSchema, errori } from './catalogo-media.mjs';
import { leggiJsonDrive } from './drive-stato.mjs';
import { aggiornaCatalogo, CLIP, elenca, inventarioSorter, log, manda, pagina, SORTER, Spiega } from './riordino-lotti.mjs';
import { ARCHIVIO, leggiJson, rclone, remoto, scriviJson, STATO_DIR } from './riordino.mjs';
import { PROMPT_ID } from './riordino-guarda.mjs';
import { decidi, GENERICO, originali, ruoloDi, SCENE } from './riordino-struttura.mjs';

export const FONDO = `${STATO_DIR}/fondo.json`, CODA_FONDO = `${STATO_DIR}/coda-fondo.json`;
export const RISPOSTE_FONDO = `${STATO_DIR}/fondo/${PROMPT_ID}`; // un file per clip, <md5>.json: se cambia il prompt si ricomincia in un'altra cartella
export const CAMPIONE = 40, A_GIRO = 2000; // risposte raccolte al massimo in un passaggio
const GIORNO = 86_400_000;

/** I file da guardare: foto e video di ogni cartella di prodotto (e il B-roll generico), una copia sola per contenuto. Le altre cartelle «_…» sono di servizio. */
export function daGuardare(file) {
  const primo = originali(file);
  return file.filter((f) => f.tipo !== 'audio' && f.md5 && !f.dir.split('/').some((x) => /^[_.]/.test(x) && x !== GENERICO) && primo(f) === f);
}

/** Un file per cartella a turno: ogni prodotto ha presto qualche scheda, e il campione viene da tutto l'archivio. Dentro la cartella l'ordine è quello dell'MD5, cioè a caso. */
export function aTurno(file) {
  const per = new Map();
  for (const f of [...file].sort((a, b) => (a.md5 < b.md5 ? -1 : 1))) per.set(f.radice, [...(per.get(f.radice) || []), f]);
  const gruppi = [...per.values()], out = [];
  for (let i = 0; out.length < file.length; i++) for (const g of gruppi) if (g[i]) out.push(g[i]);
  return out;
}

/** La cartella giusta, se il file sembra di un ALTRO prodotto che ha già la sua cartella; se no null. Il B-roll/ e il parlato già montato restano dove sono. */
export function fuoriPosto(f, g, cartelle) {
  if (!g.v || f.inBroll || f.fermo) return null;
  const d = decidi(f, g.v, g.voce, { cartelle, prodotti: new Set(cartelle) }), testa = d.cartella.split('/')[0];
  return d.esito === 'sposta' && testa !== f.radice && cartelle.includes(testa) ? d.cartella : null;
}

const girato = (f, g) => { const ruolo = ruoloDi(f.tipo, g.voce, g.v); return { ...(ruolo ? { ruolo } : {}), ...(g.v.scena ? { scena: g.v.scena } : {}) }; };

/** Le risposte nel catalogo, coi percorsi di oggi. Una scheda di un file sparito lascia il posto a quello nuovo con lo stesso nome, e gli passa le correzioni di Denis. */
export function unisci(catalogo, file, risposte, adesso) {
  const media = structuredClone(catalogo?.media || {}), ids = new Set(file.map((f) => f.id)), schedati = new Set(Object.values(media).map((s) => s.fileId));
  const primo = originali(file), voci = file.map((f) => { const g = primo(f) === f ? risposte.get(f.md5) : null; return { md5: f.md5, id: f.id, path: f.path, tipo: f.tipo, byte: f.byte, ...(g?.v ? { g, girato: girato(f, g) } : {}) }; });
  const perPosto = new Map(voci.map((v) => [`${ARCHIVIO}/${v.path}`, v]));
  for (const [md5, s] of Object.entries(media)) {
    const v = s.base === 'drive' && !ids.has(s.fileId) ? perPosto.get(s.percorso) : null;
    if (v && (v.g || schedati.has(v.id))) { delete media[md5]; if (s.manuale) v.manuale = s.manuale; }
  }
  return aggiornaCatalogo({ media }, voci, adesso);
}

/** Le risposte del PC non ancora raccolte → Map md5 → risposta. Una scritta a metà (Drive la sta caricando) si prende la volta dopo. */
function raccogli(serve) {
  const nomi = leggiJsonDrive(() => rclone('lsjson', remoto(RISPOSTE_FONDO), '--files-only'), []).map((f) => f.Name).filter((n) => /^[0-9a-f]{32}\.json$/.test(n) && serve(n.slice(0, 32))).slice(0, A_GIRO);
  const out = new Map(); if (!nomi.length) return out;
  const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'fondo-')), lista = path.join(dir, 'lista.txt'), qui = path.join(dir, 'r');
  try {
    fs.writeFileSync(lista, `${nomi.join('\n')}\n`); fs.mkdirSync(qui);
    rclone('copy', remoto(RISPOSTE_FONDO), qui, '--files-from-raw', lista, '--transfers', '16');
    for (const n of nomi) try { const g = JSON.parse(fs.readFileSync(path.join(qui, n), 'utf8')); if (g.v || g.perche) out.set(n.slice(0, 32), g); } catch { /* la volta dopo */ }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return out;
}

const mediaSecondi = (risposte) => { const t = risposte.map((g) => g.sec).filter((x) => x > 0); return { n: t.length, tot: t.reduce((a, b) => a + b, 0) }; };
const NOMI_PROVA = { sposta: 'Forse nella cartella sbagliata', resta: 'Cosa ho visto', non_letto: 'Non sono riuscito a guardarli' };
/** La pagina del campione: un numero per file, da segnare se la descrizione è sbagliata */
export function paginaProva(file, risposte, cartelle) {
  const righe = file.map((f) => {
    const g = risposte.get(f.md5), a = g?.v ? fuoriPosto(f, g, cartelle) : null, x = { id: f.id, md5: f.md5, da: f.path, a: a && `${a}/${f.nome}`, tipo: f.tipo, sicurezza: g?.v?.sicurezza ?? null };
    if (!g?.v) return { ...x, esito: 'non_letto', ruolo: null, motivo: g?.perche || 'manca la risposta' };
    return { ...x, esito: a ? 'sposta' : 'resta', ruolo: ruoloDi(f.tipo, g.voce, g.v) || '', motivo: `${g.scheda.mostra}. Ripresa: ${SCENE[g.v.scena] || 'non chiara'}. Qualità ${g.scheda.voto ?? '—'} su 10.` };
  }).sort((a, b) => Object.keys(NOMI_PROVA).indexOf(a.esito) - Object.keys(NOMI_PROVA).indexOf(b.esito)).map((r, i) => ({ n: i + 1, ...r }));
  const foglio = pagina({ righe }, Object.fromEntries(file.map((f) => [f.id, risposte.get(f.md5)?.mini])), { nomi: NOMI_PROVA, titolo: `Prova: ${righe.length} file`,
    testo: 'Non ho spostato niente. Se una descrizione è sbagliata, segna il numero giallo e scrivilo al bot con «✏️ Segna gli errori».' });
  return { foglio, md5: righe.map((r) => r.md5), letti: righe.filter((r) => r.esito !== 'non_letto').length, fuori: righe.filter((r) => r.a).length };
}

export async function fondo(modo, { rispondi, sbagliati = [] }) {
  const stato = { fase: 'spento', letti: {}, fuori: {}, tempi: { n: 0, tot: 0 }, ...leggiJson(FONDO, {}) }, adesso = new Date().toISOString();
  if (modo === 'fondo-si') { stato.fase = 'acceso'; for (const n of sbagliati) if (stato.righe?.[n - 1]) stato.letti[stato.righe[n - 1]] = 'no'; } // le descrizioni bocciate non entrano nel catalogo
  if (modo === 'fondo-no') stato.fase = 'spento';
  if (modo === 'fondo-prova' && stato.fase !== 'acceso') { stato.fase = 'prova'; stato.prova = null; }
  const conRisposta = rispondi || modo !== 'fondo';
  if (stato.fase === 'spento') {
    // la coda vuota ferma il PC; quello che è già stato guardato resta
    scriviJson(FONDO, stato); scriviJson(CODA_FONDO, { file: [] });
    await manda({ tipo: 'fondo', fase: 'spento', ...stato.conti, muto: !conRisposta }); log('sorter in background spento'); return;
  }
  const elenco = elenca(), chiusi = leggiJson(SORTER, {}).chiusi || {}, { file } = inventarioSorter(elenco, { chiusi });
  const cartelle = [...new Set(file.map((f) => f.radice))].filter((x) => !/^[_.]/.test(x)), guardabili = daGuardare(file), perMd5 = new Map(guardabili.map((f) => [f.md5, f]));
  // il parlato già montato non si propone mai fuori posto: lo dicono i registri dei prodotti
  const segnaFermi = () => { const registri = {}; for (const r of elenco.filter((x) => x.Path.endsWith(`/${REGISTRO}`))) registri[r.Path] = leggiJson(`${ARCHIVIO}/${r.Path}`, {}, 'un registro di 05'); const m = giaMontati(registri); for (const f of file) if (m.has(f.path)) f.fermo = true; };
  const catalogo = leggiJson(CATALOGO_MEDIA, null);
  if (catalogo && errori(CatalogoSchema, catalogo).length) throw new Spiega('il catalogo media su Drive non è valido: non lo tocco');
  const mancano = () => aTurno(guardabili.filter((f) => !stato.letti[f.md5] && !catalogo?.media[f.md5]?.mostra));
  const scriviCoda = (lista, prova) => scriviJson(CODA_FONDO, { quando: adesso, ...(prova ? { prova: true } : {}), file: lista.map(({ md5, path: p, tipo }) => ({ md5, path: p, tipo })) });

  if (stato.fase === 'prova' || stato.fase === 'provato') {
    if (!stato.prova) {
      const gia = new Set(leggiJsonDrive(() => rclone('lsjson', remoto(RISPOSTE_FONDO), '--files-only'), []).map((f) => f.Name.slice(0, 32)));
      const scelti = mancano().filter((f) => !gia.has(f.md5)).slice(0, CAMPIONE);
      if (!scelti.length) throw new Spiega('non ci sono altri file da provare');
      stato.prova = scelti.map((f) => f.md5);
    }
    const mio = stato.prova.map((m) => perMd5.get(m)).filter(Boolean), risposte = raccogli((m) => stato.prova.includes(m)), pronti = mio.filter((f) => risposte.has(f.md5)).length;
    const restano = mancano(), t = mediaSecondi([...risposte.values()]);
    const dati = { tipo: 'fondo', totale: mio.length, fatti: pronti, archivio: restano.length, gb: Math.round(restano.reduce((s, f) => s + f.byte, 0) / 1e9), secondi: t.n ? t.tot / t.n : 0 };
    log(`prova: ${pronti} guardati su ${mio.length}; in tutto l'archivio ${restano.length} file`);
    if (pronti < mio.length) { scriviCoda(mio, true); scriviJson(FONDO, stato); await manda({ ...dati, fase: 'prova', muto: !conRisposta }); return; }
    if (stato.fase === 'provato' && !conRisposta) return;
    segnaFermi(); stato.fase = 'provato';
    const { foglio, md5, letti, fuori } = paginaProva(mio, risposte, cartelle); stato.righe = md5;
    scriviCoda([], true); scriviJson(FONDO, stato);
    await manda({ ...dati, fase: 'provato', letti, fuori }, foglio); return;
  }

  const nuove = raccogli((m) => perMd5.has(m) && !stato.letti[m]), lette = [...nuove].filter(([, g]) => g.v);
  const r = unisci(catalogo, file, nuove, adesso);
  if (errori(CatalogoSchema, r.catalogo).length) throw new Spiega('il catalogo nuovo non è valido: non salvo niente');
  if (JSON.stringify(r.catalogo.media) !== JSON.stringify(catalogo?.media || {})) scriviJson(CATALOGO_MEDIA, r.catalogo);
  // fuori posto: restano solo quelli ancora lì e non ancora decisi da Denis; la loro risposta serve all'anteprima, che così non richiama l'AI
  const candidati = lette.map(([m, g]) => [perMd5.get(m), g]).filter(([f, g]) => !f.chiuso && fuoriPosto(f, g, cartelle));
  const ora = new Map(file.map((f) => [f.id, f])); stato.fuori = Object.fromEntries(Object.entries(stato.fuori).filter(([id, p]) => ora.get(id)?.path === p && !chiusi[id]));
  if (candidati.length) {
    segnaFermi(); const clip = leggiJson(CLIP, {}); let n = 0;
    for (const [f, g] of candidati) if (!f.fermo) { clip[f.md5] = g; stato.fuori[f.id] = f.path; n++; }
    if (n) scriviJson(CLIP, clip);
  }
  for (const [m, g] of nuove) stato.letti[m] = g.v ? 'ok' : 'no'; // per ultimo: se il giro cade prima, la volta dopo si rifà uguale
  const t = mediaSecondi(lette.map(([, g]) => g)); stato.tempi = { n: stato.tempi.n + t.n, tot: Math.round(stato.tempi.tot + t.tot) };
  const coda = mancano(), nonLetti = guardabili.filter((f) => stato.letti[f.md5] === 'no').length;
  if (nuove.size) { stato.ultimo = adesso; stato.daDire = true; }
  stato.conti = { totale: guardabili.length, fatti: guardabili.length - coda.length, nonLetti, fuori: Object.keys(stato.fuori).length, secondi: stato.tempi.n ? stato.tempi.tot / stato.tempi.n : 0, ...(stato.ultimo ? { ultimo: stato.ultimo } : {}) };
  // un riepilogo al giorno, solo se è successo qualcosa; a lavoro finito subito
  const finito = !coda.length && !stato.finito, dillo = conRisposta || (stato.daDire && (finito || Date.now() - Date.parse(stato.detto || 0) >= GIORNO));
  stato.finito = !coda.length; if (dillo) { stato.detto = adesso; stato.daDire = false; }
  scriviCoda(coda); scriviJson(FONDO, stato);
  log(`archivio ${guardabili.length} file, guardati ${stato.conti.fatti}, nuovi ${nuove.size} (non letti ${nuove.size - lette.length}), schede nuove ${r.nuove}, scartate ${r.scartate}, fuori posto ${stato.conti.fuori}, in coda ${coda.length}`);
  await manda({ tipo: 'fondo', fase: 'acceso', ...stato.conti, muto: !dillo });
}
