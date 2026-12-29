// 🗂 Sorter del girato a lotti (29/12): i modi nuovi di riordino.mjs, lanciati dal tasto «🗂 Ordina girato» del bot Regista.
//   anteprima  guarda al massimo MAX_FILE file di 05 (di una cartella, o i prossimi) e manda su Telegram la pagina: file, cartella proposta, motivo, sicurezza
//   sposta     dopo l'ok di Denis: sposta il lotto, senza le righe segnate come sbagliate
//   salta      chiude il lotto senza spostare niente
//   fondo…     il giro in background su tutto l'archivio, che guarda e non sposta (riordino-fondo.mjs)
//   rimetti    riporta ogni file del lotto dov'era (per ID di Drive: vale anche se il giornale si è perso)
// Regole di Denis: mai cancellare, sovrascrivere o rinominare un file, i doppioni solo segnalati, le cartelle vuote restano. Un file già deciso non si riguarda.
// Spostare su Drive tiene lo stesso ID: i collegamenti in 01 e 02 e i montaggi, che cercano per ID, li trovano ancora. Quelli in uso non si toccano.
// Stato in 00 · Preparazione/_riordino/: sorter.json (file già decisi, lotto aperto), sorter-clip.json (cosa ha visto l'AI, per MD5), lotti/<id>.json e .html,
// misura.json (giusti, sbagliati, incerti di ogni lotto). Repo PUBBLICO: nei log solo numeri.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { giaMontati, REGISTRO } from './archivio.mjs';
import { CATALOGO_MEDIA, CatalogoSchema, errori, SCHEMA_VERSION, SchedaSchema } from './catalogo-media.mjs';
import { leggiJsonDrive } from './drive-stato.mjs';
import { apriDrive, componiScheda } from './indicizza-media.mjs';
import { perLog } from './log-pubblico.mjs';
import { ARCHIVIO, ATTESA_CARICAMENTO_MS, esegui, fileInUso, leggiJson, norm, rclone, remoto, scriviJson, STATO_DIR, tipoDi } from './riordino.mjs';
import { costo, guarda, MOTORI, PROMPT_ID, scegliMotore } from './riordino-guarda.mjs';
import { CONTROLLARE, GENERICO, misura, originali, righe } from './riordino-struttura.mjs';

export const TETTO = 200; // MAX_FILE non va oltre
export const SORTER = `${STATO_DIR}/sorter.json`, CLIP = `${STATO_DIR}/sorter-clip.json`;
const MISURA = `${STATO_DIR}/misura.json`, GIORNALE = `${STATO_DIR}/giornale.json`;
export const CODA_PC = `${STATO_DIR}/coda-pc.json`, RISPOSTE_PC = `${STATO_DIR}/risposte-pc.json`;
const fileLotto = (id) => `${STATO_DIR}/lotti/${id}.json`, paginaLotto = (id) => `${STATO_DIR}/lotti/${id}.html`;
export const log = (...a) => console.log('[sorter]', ...a);
const cartellaDi = (p) => p.slice(0, p.lastIndexOf('/'));
export class Spiega extends Error {} // un messaggio per Denis, senza niente di riservato: finisce su Telegram così com'è

// ───────────── inventario e scelta del lotto ─────────────
/** righe di `rclone lsjson -R --hash` → { file: quelli su cui il sorter può lavorare, occupati: ogni nome presente, doppi: stesso nome due volte nella stessa cartella } */
export function inventarioSorter(elenco, { chiusi = {}, montati = new Set(), cartella = '' } = {}) {
  const occupati = new Set(), conta = {}, file = [];
  for (const f of elenco) { const k = f.Path.toLowerCase(); conta[k] = (conta[k] || 0) + 1; occupati.add(k); }
  let doppi = 0;
  for (const f of elenco) {
    const pezzi = f.Path.split('/'), nome = pezzi.at(-1), t = tipoDi(nome), dir = cartellaDi(f.Path), id = String(f.ID || '');
    if (pezzi.length < 2 || !t || !id || id.includes('\t')) continue; // file sciolti, altri formati, collegamenti
    if (conta[f.Path.toLowerCase()] > 1) { doppi++; continue; } // due file con lo stesso nome nello stesso posto: rclone non sa quale prende
    const chiesta = cartella && (dir === cartella || dir.startsWith(`${cartella}/`));
    const servizio = pezzi.slice(0, -1).some((x) => /^[_.]/.test(x)), k = pezzi.indexOf('B-roll');
    const inBroll = k > 0 && k < pezzi.length - 1 ? pezzi.slice(0, k + 1).join('/') : '';
    file.push({ id, md5: f.Hashes?.md5?.toLowerCase() || '', path: f.Path, nome, dir, radice: pezzi[0], byte: Number(f.Size) || 0, mod: String(f.ModTime || ''),
      tipo: t === 'foto' ? 'immagine' : t, inBroll, chiuso: chiusi[id]?.e || '',
      // già a posto: Parlato/, sottocartelle di B-roll, parlato montato. Le cartelle «_…» si guardano solo se Denis ne chiede una (mai quelle che riempie il sorter)
      fermo: pezzi.includes('Parlato') || (inBroll && dir !== inBroll) || montati.has(f.Path) || (servizio && (!chiesta || [GENERICO, CONTROLLARE].includes(pezzi[0]))), chiesta: Boolean(chiesta) });
  }
  return { file, occupati, doppi };
}

/** I file del prossimo lotto, una cartella dopo l'altra. Chi è già deciso non torna; con una cartella chiesta per nome tornano quelli saltati o rimessi a posto. */
export function scegliLotto(file, { massimo, cartella = '', protetti = new Set(), visti = {}, motore = '', ora = Date.now() }) {
  const ultimo = {};
  for (const f of file) if (f.mod > (ultimo[f.dir] || '')) ultimo[f.dir] = f.mod;
  const inUso = (f) => [...protetti].some((x) => f.path === x || f.path.startsWith(`${x.replace(/\/$/, '')}/`));
  const conti = { inUso: 0, recenti: 0 }, liberi = [];
  for (const f of file) {
    if (f.fermo || (cartella && !f.chiesta) || (f.chiuso && !(cartella && ['saltato', 'rimesso'].includes(f.chiuso)))) continue;
    const prima = visti[f.md5];
    if (prima?.perche && prima.motore === motore && (prima.prove || 1) >= 2) continue; // non si legge con questo motore: non blocca gli altri
    if (inUso(f)) { conti.inUso++; continue; }
    if (ora - Date.parse(ultimo[f.dir] || 0) < ATTESA_CARICAMENTO_MS) { conti.recenti++; continue; }
    liberi.push(f);
  }
  liberi.sort((a, b) => (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : Number(a.tipo === 'audio') - Number(b.tipo === 'audio') || (a.nome < b.nome ? -1 : 1)));
  return { lotto: liberi.slice(0, massimo), restano: Math.max(0, liberi.length - massimo), conti };
}

/** Il nome scritto da Denis → la cartella vera di 05 (maiuscole, accenti e spazi non contano; vale anche «Prodotto/Sotto»). null = nessuna, o più d'una. */
export function trovaCartella(chiesta, elenco) {
  const dirs = new Set();
  for (const f of elenco) { const p = f.Path.split('/').slice(0, -1); for (let i = 1; i <= p.length; i++) dirs.add(p.slice(0, i).join('/')); }
  const pulita = chiesta.trim().replace(/^\/+|\/+$/g, '');
  if (dirs.has(pulita)) return pulita;
  const k = (d) => d.split('/').map(norm).join('/'), uguali = [...dirs].filter((d) => k(d) === k(pulita));
  return uguali.length === 1 ? uguali[0] : null;
}

// ───────────── la pagina ─────────────
const html = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const NOMI = { sposta: 'Da spostare', incerto: 'Incerti: vanno in «Da controllare»', resta: 'Già al loro posto', doppione: 'Doppioni: solo segnalati', non_letto: 'Non guardati: restano dove sono' };
export function pagina(lotto, mini = {}, { nomi = NOMI, titolo = `Anteprima: ${lotto.righe.length} file`, testo = 'Non ho spostato niente. Se una cartella è sbagliata, segna il numero giallo e scrivilo al bot con «✏️ Ci sono errori».' } = {}) {
  const riga = (r) => `<article class="${r.esito}"><b class="n">${r.n}</b>${mini[r.id] ? `<img alt="" src="data:image/jpeg;base64,${mini[r.id]}">` : '<div class="v">niente immagine</div>'}<div class="t"><h3>${html(r.da.split('/').pop())}</h3>
<p>Ora: ${html(cartellaDi(r.da))}</p>${r.a ? `<p class="a">Va in: <b>${html(cartellaDi(r.a))}</b></p>` : ''}<p>${html(r.motivo)}</p><p class="s">${r.ruolo === 'parlato' ? 'Parlato' : r.ruolo === 'broll' ? 'B-roll' : ''}${r.sicurezza != null && r.esito !== 'doppione' ? `${r.ruolo ? ' · ' : ''}sicurezza ${Math.round(r.sicurezza * 100)}%` : ''}</p></div></article>`;
  return `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Anteprima del girato</title>
<style>body{font:16px/1.45 system-ui,sans-serif;background:#141416;color:#f4f1ea;margin:0;padding:16px}main{max-width:1200px;margin:auto}h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:28px 0 12px}p{margin:0 0 6px;color:#c9c5bb}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}article{position:relative;background:#1f1f22;border-radius:12px;overflow:hidden}img,.v{display:block;width:100%;height:190px;object-fit:contain;background:#0b0b0c}.v{display:grid;place-items:center;color:#8d897f}
.n{position:absolute;top:8px;left:8px;background:#f5b041;color:#141416;border-radius:8px;padding:2px 10px;font-size:18px}.t{padding:12px 14px}h3{font-size:15px;margin:0 0 6px;overflow-wrap:anywhere}.a b{color:#f4f1ea}.s{font-size:14px;margin:0}</style>
<main><h1>${titolo}</h1><p>${testo}</p>
${Object.keys(nomi).map((e) => { const x = lotto.righe.filter((r) => r.esito === e); return x.length ? `<h2>${nomi[e]} (${x.length})</h2><div class="g">${x.map(riga).join('\n')}</div>` : ''; }).join('\n')}</main></html>\n`;
}

// ───────────── bot ─────────────
const NOTIFY = () => process.env.NOTIFY_URL || '';
export async function manda(dati, foglio) {
  if (!NOTIFY()) return;
  const corpo = new FormData(); corpo.append('dati', JSON.stringify(dati));
  if (foglio) corpo.append('pagina', new Blob([foglio], { type: 'text/html' }), 'anteprima.html');
  const r = await fetch(NOTIFY().replace(/\/notify$/, '/sorter'), { method: 'POST', headers: { 'x-regista-token': process.env.NOTIFY_TOKEN || '' }, body: corpo, signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`il bot non ha preso il messaggio (HTTP ${r.status})`);
}
const datiAnteprima = (l) => ({ tipo: 'anteprima', lotto: l.id, ...misura(l.righe), restano: l.restano || 0, decise: l.righe.filter((r) => ['sposta', 'resta'].includes(r.esito)).map((r) => r.n), numeri: l.righe.length, motore: l.motore });

const evento = () => { try { return JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).inputs || {}; } catch { return {}; } };
async function richiesta(ing) {
  let cartella = String(process.env.CARTELLA || '');
  if (ing.richiesta) { const { alBot } = await import('./richiesta.mjs'); cartella = (await alBot({}, `?id=${ing.richiesta}`))[ing.richiesta]?.cartella || ''; if (!cartella) throw new Spiega('la richiesta è scaduta: ripeti dal bot'); }
  const lotto = String(ing.lotto || process.env.LOTTO || ''); if (lotto && !/^[a-z0-9]{4,20}$/.test(lotto)) throw new Spiega('numero del lotto non valido');
  return { cartella, lotto, fuori: ing.fuori === 'si', rispondi: ing.rispondi === 'si', sbagliati: [...new Set(String(ing.sbagliati || process.env.SBAGLIATI || '').split(/\D+/).filter(Boolean).map(Number))], massimo: Math.min(TETTO, Math.max(1, Math.trunc(Number(ing.max_file || process.env.MAX_FILE)) || 30)) };
}
export const elenca = () => leggiJsonDrive(() => rclone('lsjson', '-R', '--files-only', '--hash', '--fast-list', remoto(ARCHIVIO)), []);

// ───────────── anteprima ─────────────
async function anteprima({ cartella, massimo, fuori }) {
  // fuori posto (giro in background): li ha già guardati il PC, qui non serve nessuna AI
  const stato = leggiJson(SORTER, { chiusi: {} }), motore = fuori ? { ...MOTORI.ollama, nome: 'ollama' } : scegliMotore(), entro = Date.now() + (Number(process.env.BUDGET_MINUTI) || 300) * 60_000;
  let lotto = stato.lotto ? leggiJson(fileLotto(stato.lotto), null) : null;
  if (lotto && ['spostando', 'rimettendo'].includes(lotto.fase)) throw new Spiega('c\'è un lotto a metà: premi di nuovo il suo tasto e lo finisco');
  if (lotto?.fase === 'pronto') { // una per volta: quella già pronta si rimanda uguale
    await manda({ ...datiAnteprima(lotto), giaPronta: true }, leggiPagina(lotto.id)); log('c\'è già un\'anteprima da decidere: rimandata'); return;
  }
  if (fuori && lotto) throw new Spiega('c\'è un\'altra anteprima a metà: finiscila con «▶️ Continua», poi torna qui');
  const elenco = elenca(), clip = leggiJson(CLIP, {});
  if (!lotto) {
    if (motore.soloCartella && !cartella) throw new Spiega('la chiave di prova si usa solo su un campione: scegli una cartella');
    const vera = cartella ? trovaCartella(cartella, elenco) : '';
    if (cartella && !vera) throw new Spiega('non trovo questa cartella in 05 · Archivio, o ce n\'è più d\'una con quel nome: scrivila come su Drive');
    const registri = {}; for (const r of elenco.filter((x) => x.Path.endsWith(`/${REGISTRO}`))) registri[r.Path] = leggiJson(`${ARCHIVIO}/${r.Path}`, {}, 'un registro di 05');
    const { file, doppi } = inventarioSorter(elenco, { chiusi: stato.chiusi, montati: giaMontati(registri), cartella: vera }), segnati = fuori ? leggiJson(`${STATO_DIR}/fondo.json`, {}).fuori || {} : null;
    const scelta = scegliLotto(segnati ? file.filter((f) => segnati[f.id] === f.path && clip[f.md5]?.v) : file, { massimo: Math.min(massimo, motore.massimo || TETTO), cartella: vera, protetti: fileInUso(), visti: clip, motore: motore.nome });
    log(`${file.length} file in 05, ${scelta.lotto.length} in questo lotto, ${scelta.restano} dopo; in uso ${scelta.conti.inUso}, arrivati da poco ${scelta.conti.recenti}, stesso nome due volte ${doppi}`);
    if (!scelta.lotto.length) { await manda({ tipo: 'vuoto', ...scelta.conti }); return; }
    lotto = { id: Date.now().toString(36), fase: 'analisi', creato: new Date().toISOString(), motore: motore.nome, cartella: vera, restano: scelta.restano, file: scelta.lotto.map((f) => f.id) };
    scriviJson(fileLotto(lotto.id), lotto); scriviJson(SORTER, { ...stato, lotto: lotto.id });
  }
  if (lotto.file.length > (motore.massimo || TETTO) || (motore.soloCartella && !lotto.cartella)) throw new Spiega('c\'è un\'anteprima a metà troppo grande per la chiave di prova: chiudila con «Lascia tutto com\'è»');
  const { file, occupati } = inventarioSorter(elenco, { chiusi: stato.chiusi, cartella: lotto.cartella }), dentro = new Set(lotto.file);
  const primo = originali(file), mie = file.filter((f) => dentro.has(f.id));
  // di un doppione si guarda solo l'originale: il nome che aiuta l'AI deve essere il suo
  const daGuardare = mie.filter((f) => f.tipo !== 'audio' && f.md5 && primo(f) === f && !(clip[f.md5]?.v || (clip[f.md5]?.perche && clip[f.md5].lotto === lotto.id)));
  const spesa = { input: lotto.input || 0, output: lotto.output || 0 };
  const salva = () => { scriviJson(CLIP, clip); scriviJson(fileLotto(lotto.id), { ...lotto, ...spesa }); };
  if (motore.suPc) {
    // il PC guarda i file da sé (pc/sorter.mjs) e lascia qui le risposte; il cloud decide e sposta
    const r = leggiJson(RISPOSTE_PC, {});
    for (const [md5, g] of Object.entries(r.clip || {})) if (!clip[md5]?.v && (g.v || r.lotto === lotto.id)) clip[md5] = { ...g, lotto: lotto.id };
    const mancano = daGuardare.filter((f) => !clip[f.md5]?.v && clip[f.md5]?.lotto !== lotto.id);
    if (mancano.length) {
      salva(); scriviJson(CODA_PC, { lotto: lotto.id, file: mancano.map(({ id, md5, path: p, tipo }) => ({ id, md5, path: p, tipo })) });
      await manda({ tipo: 'pc', lotto: lotto.id, mancano: mancano.length }); log(`coda per il PC: ${mancano.length} file`); return;
    }
  } else if (daGuardare.length) {
    const drive = await apriDrive(remoto(ARCHIVIO)); if (!drive) throw new Error('Drive non si apre in lettura');
    const dir = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'sorter-')); let fermato = '', difila = 0, fatti = 0;
    try {
      for (const f of daGuardare) {
        if (Date.now() > entro) { fermato = 'tempo'; break; }
        if (costo(spesa) >= motore.spesa) { fermato = 'spesa'; break; }
        const prove = (clip[f.md5]?.motore === motore.nome ? clip[f.md5].prove || 1 : 0) + 1;
        try {
          const g = await guarda({ ...f, fonte: drive.url(f.path) }, { motore, dir });
          spesa.input += g.input || 0; spesa.output += g.output || 0; difila = 0;
          clip[f.md5] = g.v ? g : { perche: g.perche, mini: g.mini, motore: motore.nome, prove: g.persona ? 2 : prove, lotto: lotto.id };
        } catch (e) {
          if (e.fermo) { fermato = 'limite'; break; }
          log(`un file non guardato: ${perLog(e)}`);
          if (++difila >= 3) { fermato = 'AI'; break; }
          clip[f.md5] = { perche: 'non sono riuscito a leggerlo', motore: motore.nome, prove, lotto: lotto.id };
        }
        if (++fatti % 5 === 0) salva();
      }
    } finally { drive.chiudi(); fs.rmSync(dir, { recursive: true, force: true }); salva(); }
    log(`guardati ${fatti} file${motore.aPagamento ? `, circa ${costo(spesa).toFixed(3)} $` : ''}${fermato ? `; fermato: ${fermato}` : ''}`);
    if (fermato) { await manda({ tipo: 'pausa', lotto: lotto.id, perche: fermato, guardati: mie.filter((f) => clip[f.md5]).length, totale: mie.length }); return; }
  }
  const altrove = {};
  for (const c of Object.values(stato.chiusi)) if (c.r === 'parlato' && c.da) (altrove[cartellaDi(c.da)] ||= new Set()).add(cartellaDi(c.p));
  const guardati = Object.fromEntries(mie.map((f) => [f.id, clip[f.md5]]));
  lotto = { ...lotto, ...spesa, motore: motore.nome, fase: 'pronto', righe: righe(mie, guardati, { tutti: file, occupati, altrove }) };
  const foglio = pagina(lotto, Object.fromEntries(mie.map((f) => [f.id, clip[f.md5]?.mini])));
  scriviJson(fileLotto(lotto.id), lotto); scriviTesto(paginaLotto(lotto.id), foglio);
  await manda(datiAnteprima(lotto), foglio);
  const c = misura(lotto.righe); log(`anteprima pronta: ${c.totale} file, ${c.daSpostare} da spostare, ${c.incerti} incerti, ${c.doppioni} doppioni, ${c.nonLetti} non guardati`);
}
const leggiPagina = (id) => { try { return rclone('cat', remoto(paginaLotto(id))); } catch { return null; } };
const scriviTesto = (dove, t) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sorter-')), 'p'); fs.writeFileSync(f, t); rclone('copyto', f, remoto(dove)); fs.rmSync(path.dirname(f), { recursive: true }); };

// ───────────── spostare e rimettere ─────────────
const deps = (occupati, qui) => ({
  adesso: () => Date.now(), log,
  esiste: (p) => leggiJsonDrive(() => rclone('lsjson', remoto(`${ARCHIVIO}/${p}`), '--files-only'), []).length > 0,
  sposta: (da, a) => { rclone('moveto', remoto(`${ARCHIVIO}/${da}`), remoto(`${ARCHIVIO}/${a}`)); }, salvaGiornale: (g) => scriviJson(GIORNALE, g), occupati, qui,
});
const perId = (elenco) => { const m = new Map(); for (const f of elenco) { const id = String(f.ID || ''); if (id && !id.includes('\t')) m.set(id, f.Path); } return m; };
/** Le mosse ancora possibili: il file è lo stesso (ID) ed è dove deve essere, il posto d'arrivo è libero, nessun montaggio lo usa. */
export function possibili(mosse, elenco, protetti = new Set()) {
  const dove = perId(elenco), conta = {}; for (const f of elenco) { const k = f.Path.toLowerCase(); conta[k] = (conta[k] || 0) + 1; }
  const inUso = (p) => [...protetti].some((x) => p === x || p.startsWith(`${x.replace(/\/$/, '')}/`)), si = [], no = [];
  for (const m of mosse) {
    const ora = dove.get(m.id);
    if (ora === m.a) continue; // già fatta in un giro interrotto
    if (ora !== m.da || conta[m.da.toLowerCase()] > 1 || conta[m.a.toLowerCase()] || inUso(m.da)) no.push(m); else si.push(m);
  }
  return { si, no };
}
function controlla(mosse, prima) {
  const dopo = elenca(), dove = perId(dopo), persi = [...perId(prima).keys()].filter((id) => !dove.has(id)).length;
  return { dove, persi, arrivate: mosse.filter((m) => dove.get(m.id) === m.a) };
}

/** Le schede del B-roll del lotto entrano nel catalogo media (uno solo, lo stesso dei montaggi). Una scheda che c'è già resta com'è: cambia solo il percorso. */
export function aggiornaCatalogo(catalogo, voci, adesso) {
  const media = structuredClone(catalogo?.media || {}); let nuove = 0, scartate = 0;
  const percorsi = new Map(Object.entries(media).map(([k, s]) => [s.fileId, k]));
  for (const { md5, id, path: p, tipo, byte, g, girato, manuale } of voci) {
    const percorso = `${ARCHIVIO}/${p}`, c = percorsi.get(id);
    if (c) { if (media[c].base === 'drive') media[c].percorso = percorso; continue; }
    if (!md5 || media[md5] || !g?.scheda) continue; // stesso file già in libreria, o mai descritto
    const s = { ...componiScheda({ fileId: id, percorso, byte, tipo, misure: g.misure }, g.scheda, { motore: g.motore, modello: g.modello, adesso, manuale }), base: 'drive', ...(girato && Object.keys(girato).length ? { girato } : {}) };
    s.analisi.prompt = g.prompt || PROMPT_ID;
    if (errori(SchedaSchema, s).length) { scartate++; continue; }
    media[md5] = s; nuove++;
  }
  return { catalogo: { schemaVersion: SCHEMA_VERSION, aggiornato: adesso, media }, nuove, scartate };
}
function salvaCatalogo(voci) {
  try {
    const ora = leggiJson(CATALOGO_MEDIA, null), r = aggiornaCatalogo(ora, voci, new Date().toISOString());
    if ((ora && errori(CatalogoSchema, ora).length) || errori(CatalogoSchema, r.catalogo).length) throw new Error('il catalogo non è valido');
    if (JSON.stringify(r.catalogo.media) !== JSON.stringify(ora?.media || {})) scriviJson(CATALOGO_MEDIA, r.catalogo);
    return r.nuove;
  } catch (e) { log(`catalogo non aggiornato: ${perLog(e)}`); return null; } // i file sono già a posto: il catalogo si può rifare
}

async function apri(id, fasi) {
  const stato = leggiJson(SORTER, { chiusi: {} }), lotto = id ? leggiJson(fileLotto(id), null) : null;
  if (!lotto) throw new Spiega('non trovo più questo lotto');
  if (!fasi.includes(lotto.fase)) throw new Spiega({ spostato: 'questo lotto è già stato spostato', rimesso: 'questo lotto è già stato rimesso com\'era', saltato: 'questo lotto è già chiuso', analisi: 'l\'anteprima di questo lotto non è finita' }[lotto.fase] || 'questo lotto è a metà: premi di nuovo il tasto di prima');
  return { stato, lotto };
}

async function sposta({ lotto: id, sbagliati }) {
  const { stato, lotto } = await apri(id, ['pronto', 'spostando']);
  if (lotto.fase === 'pronto') { lotto.sbagliati = sbagliati.filter((n) => lotto.righe.some((r) => r.n === n)); lotto.fase = 'spostando'; }
  const giornale = leggiJson(GIORNALE, []), prima = elenca(), protetti = fileInUso(), no = new Set(lotto.sbagliati);
  const mosse = lotto.righe.filter((r) => r.a && !no.has(r.n)).map((r) => ({ id: r.id, da: r.da, a: r.a, lotto: id }));
  scriviJson(fileLotto(id), lotto); // il piano resta su Drive prima di toccare un file: «rimetti» parte da qui
  const { si } = possibili(mosse, prima, protetti);
  await esegui(si, giornale, deps());
  const { dove, persi, arrivate } = controlla(mosse, prima), clip = leggiJson(CLIP, {}), arrivati = new Set(arrivate.map((m) => m.id));
  for (const r of lotto.righe) {
    if (r.esito === 'non_letto') continue; // con un altro motore, o un'altra volta
    const e = no.has(r.n) ? 'sbagliato' : r.a ? (arrivati.has(r.id) ? (r.esito === 'incerto' ? 'incerto' : 'spostato') : '') : r.esito;
    if (e) stato.chiusi[r.id] = { e, p: dove.get(r.id) || r.da, da: r.da, l: id, ...(r.ruolo ? { r: r.ruolo } : {}) };
  }
  const nuove = salvaCatalogo(lotto.righe.filter((r) => r.ruolo === 'broll' && !no.has(r.n) && dove.has(r.id) && ['sposta', 'resta'].includes(r.esito)).map((r) => ({ md5: r.md5, id: r.id, path: dove.get(r.id), tipo: r.tipo, byte: r.byte, g: clip[r.md5] })));
  for (const r of lotto.righe) if (clip[r.md5]) delete clip[r.md5].mini;
  const conto = misura(lotto.righe, lotto.sbagliati), misure = leggiJson(MISURA, []).filter((m) => m.lotto !== id);
  scriviJson(CLIP, clip); scriviJson(MISURA, [...misure, { lotto: id, data: new Date().toISOString(), motore: lotto.motore, ...conto }]);
  scriviJson(fileLotto(id), { ...lotto, fase: 'spostato' }); scriviJson(SORTER, { ...stato, lotto: null });
  log(`spostati ${arrivate.length} di ${mosse.length}; spariti ${persi}; schede nuove nel catalogo ${nuove ?? 'non salvate'}`);
  await manda({ tipo: 'spostato', lotto: id, spostati: arrivate.length, fermi: mosse.length - arrivate.length, persi, catalogo: nuove, ...conto });
}

async function rimetti({ lotto: id }) {
  const { stato, lotto } = await apri(id, ['spostato', 'spostando', 'rimettendo']), prima = elenca(), giornale = leggiJson(GIORNALE, []);
  scriviJson(fileLotto(id), { ...lotto, fase: 'rimettendo' });
  const indietro = lotto.righe.filter((r) => r.a).map((r) => ({ id: r.id, da: r.a, a: r.da })).reverse(), dove = perId(prima);
  const { si, no } = possibili(indietro.filter((m) => dove.get(m.id) !== m.a), prima, fileInUso());
  await esegui(si, [], { ...deps(), salvaGiornale: () => {} });
  const r = controlla(si, prima), fermi = no.length + si.length - r.arrivate.length;
  const tornati = new Set(indietro.filter((m) => r.dove.get(m.id) === m.a).map((m) => m.id));
  for (const x of lotto.righe) if (stato.chiusi[x.id]?.l === id && (!x.a || tornati.has(x.id))) stato.chiusi[x.id] = { e: 'rimesso', p: x.da, da: x.da, l: id };
  const nuovo = giornale.filter((g) => !(g.lotto === id && lotto.righe.some((x) => tornati.has(x.id) && x.a === g.a)));
  if (nuovo.length !== giornale.length) scriviJson(GIORNALE, nuovo);
  salvaCatalogo(lotto.righe.filter((x) => tornati.has(x.id)).map((x) => ({ id: x.id, path: x.da })));
  scriviJson(fileLotto(id), { ...lotto, fase: fermi ? 'spostato' : 'rimesso' }); scriviJson(SORTER, { ...stato, ...(stato.lotto === id ? { lotto: null } : {}) });
  log(`rimessi ${r.arrivate.length}, non rimessi ${fermi}, spariti ${r.persi}`);
  await manda({ tipo: 'rimesso', lotto: id, rimessi: r.arrivate.length, fermi, persi: r.persi });
}

async function salta({ lotto: id, sbagliati }) {
  const { stato, lotto } = await apri(id, ['pronto', 'analisi']);
  for (const r of lotto.righe || []) if (r.esito !== 'non_letto') stato.chiusi[r.id] = { e: 'saltato', p: r.da, l: id };
  if (lotto.righe) scriviJson(MISURA, [...leggiJson(MISURA, []).filter((m) => m.lotto !== id), { lotto: id, data: new Date().toISOString(), motore: lotto.motore, ...misura(lotto.righe, sbagliati), saltato: true }]);
  scriviJson(fileLotto(id), { ...lotto, fase: 'saltato', ...(sbagliati.length ? { sbagliati } : {}) }); scriviJson(SORTER, { ...stato, lotto: null });
  log('lotto chiuso senza spostare'); await manda({ tipo: 'saltato', lotto: id });
}

export async function giro(modo) {
  const ing = evento();
  try {
    if (modo.startsWith('fondo')) await (await import('./riordino-fondo.mjs')).fondo(modo, await richiesta(ing)); else await { anteprima, sposta, salta, rimetti }[modo](await richiesta(ing));
  } catch (e) {
    log(`errore: ${perLog(e)}`); // il messaggio intero va solo a Denis
    // un passaggio automatico che cade riparte da solo tre ore dopo: a Denis si scrive solo se l'ha chiesto lui
    if (modo !== 'fondo' || ing.rispondi === 'si') await manda({ tipo: 'errore', modo, ...(/^[a-z0-9]{4,20}$/.test(ing.lotto || '') ? { lotto: ing.lotto } : {}), testo: e instanceof Spiega ? e.message : perLog(e) }).catch(() => {});
    process.exitCode = 1;
  }
}
