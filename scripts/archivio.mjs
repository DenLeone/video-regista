// 05 · Archivio, casa unica del girato (Denis, 23/11). Un file vero (video, foto, audio) sta solo qui:
//   05 · Archivio/<Prodotto>/B-roll              i B-roll, riusati da ogni video nuovo dello stesso prodotto
//   05 · Archivio/<Prodotto>/                    la voce di ogni video, al primo livello (piatto dal 3/12)
//   05 · Archivio/<Prodotto>/_archivio.json      registro: file → video che l'ha montato e ID di Drive
// Fino al 3/12 la voce andava in <Prodotto>/Parlato/<video>: a 3 livelli si perdeva (Stampa, 2/12: il rilancio da 05
// diceva «non c'è girato da montare»). Le vecchie cartelle Parlato/<video> restano dove sono e si leggono ancora.
// In 01 e 02 restano solo collegamenti di Drive (zero spazio; rclone li legge come file veri, quindi
// «Rifai» continua a funzionare). Niente si cancella: i file si spostano e basta.
// Il nome del prodotto è quello della cartella del video (Denis, 23/11).
// Repo pubblico: nei log solo conteggi, mai nomi di file o di prodotti.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DriveIlleggibile, leggiJsonDrive } from './drive-stato.mjs';

export const DIR_ARCHIVIO = process.env.DIR_ARCHIVIO || '05 · Archivio';
export const BROLL = 'B-roll';
export const PARLATO = 'Parlato';
// doppioni (stesso nome e stesso peso di un file già archiviato): messi da parte, non mescolati ai B-roll
export const DOPPIONI = '_doppioni';
// prefisso dei B-roll presi dall'archivio sul runner: id diversi da quelli dei file del video
export const PREFISSO_BROLL = 'BR_';
// registro del prodotto (3/12): { "<file relativo al prodotto>": { video, id } }. Chi lancia da 05 salta il parlato
// degli altri video (13/11: due video dello stesso prodotto mescolati); Ispettore, Riordino ed elenco del bot pure
export const REGISTRO = '_archivio.json';
// ID vero di un file di Drive: rclone scrive i collegamenti come «<ID del file>\t<ID del collegamento>»
export const idVero = (id) => (id ? String(id).split('\t')[0] : null);
// «Stampa 2» (nome libero del rilancio, nomeLibero) è lo stesso video di «Stampa»; «X5 Video 01» e «X5 Video 03» no
const chiaveVideo = (x) => pulisci(x).toLowerCase();
export const stessoVideo = (registrato, nome) => chiaveVideo(registrato) === chiaveVideo(nome) || chiaveVideo(registrato) === chiaveVideo(nome).replace(/\s+[2-9]$/, '');
// 28/12: {} solo se il registro non c'è; Drive fermo o JSON rotto = errore (prima valeva {} e a fine montaggio il registro si riscriveva col
// solo file nuovo: i video già montati tornavano «da montare»). Una prova sola: il rclone del Regista riprova già da sé
export function leggiRegistro(rclone, R, prodotto, opzioni = { prove: 1 }) {
  return leggiJsonDrive(() => rclone('cat', `${R}:${DIR_ARCHIVIO}/${prodotto}/${REGISTRO}`), {}, opzioni) || {};
}
// per chi poi lo riscrive: null = non leggibile, quindi non si tocca
function registroDaAggiornare(rclone, R, prodotto) {
  try { return leggiRegistro(rclone, R, prodotto); } catch (e) { if (e instanceof DriveIlleggibile) return null; throw e; }
}
function scriviRegistro(rclone, R, prodotto, reg) {
  const tmp = path.join(os.tmpdir(), `registro-${process.pid}-${Date.now()}.json`);
  try { fs.writeFileSync(tmp, JSON.stringify(reg, null, 1)); rclone('copyto', tmp, `${R}:${DIR_ARCHIVIO}/${prodotto}/${REGISTRO}`); return true; }
  catch { return false; } finally { fs.rmSync(tmp, { force: true }); }
}
// i percorsi (dentro 05) dei file già montati, dai registri trovati in un elenco lsjson -R di 05: { "<Prodotto>/_archivio.json": {...} }
export function giaMontati(registri) {
  const fuori = new Set();
  for (const [dove, reg] of Object.entries(registri || {})) {
    const base = dove.split('/').slice(0, -1).join('/');
    for (const [k, v] of Object.entries(reg || {})) if (v?.video) fuori.add(base ? `${base}/${k}` : k);
  }
  return fuori;
}

export const pulisci = (s) => String(s).replace(/[\/\\:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();

// «CreateMate · Video 03» → CreateMate; «CreateMate 2» (nome libero della Squadra) → CreateMate, solo se c'è già
export function candidatiProdotto(nome) {
  const n = pulisci(nome);
  const base = n.split(' · ')[0].trim();
  const senzaNumero = base.replace(/\s+\d+$/, '').trim();
  return [...new Set([n, base, senzaNumero].filter(Boolean))];
}

export function prodottoEsistente(rclone, R, nome) {
  let cartelle;
  try { cartelle = new Set(JSON.parse(rclone('lsjson', `${R}:${DIR_ARCHIVIO}`, '--dirs-only')).map((d) => d.Name)); } catch { return null; }
  return candidatiProdotto(nome).find((c) => cartelle.has(c)) || null;
}

// la VECCHIA cartella del parlato di un video (fino al 3/12): si legge ancora per ritrovarlo in «Rifai»
export const cartellaParlato = (prodotto, nome) => `${DIR_ARCHIVIO}/${prodotto}/${PARLATO}/${pulisci(nome)}`;

// B-roll o parlato, dal giudizio del Regista. Nel dubbio parlato: un parlato tra i B-roll finirebbe nei video futuri
export function tipiFile(analisi) {
  const broll = new Set();
  const voce = new Set();
  for (const s of analisi?.sorgenti || []) {
    const n = path.basename(String(s.originale || ''));
    if (s.tipo === 'audio' || s.parlato || s.principale) voce.add(n);
    else if (s.tipo === 'video') broll.add(n);
  }
  for (const i of analisi?.immagini || []) if (!i.libreria) broll.add(path.basename(String(i.originale || '')));
  // null = il Regista non l'ha usato (es. il parlato di un altro video): chi lo chiama decide
  return (nome) => (broll.has(nome) && !voce.has(nome) ? BROLL : voce.has(nome) ? PARLATO : null);
}

const nomi = (rclone, dove) => {
  try { return new Map(JSON.parse(rclone('lsjson', dove, '--files-only')).map((f) => [f.Name, f.Size])); } catch { return new Map(); }
};

// Sposta un file nell'archivio del prodotto (B-roll, o il parlato al primo livello), senza sovrascrivere niente:
// stesso nome e stesso peso = doppione, messo da parte; stesso nome e peso diverso = «2 - nome».
// Il parlato entra nel registro del prodotto col nome del video e l'ID di Drive (fine() lo salva).
function archiviatore({ rclone, R, prodotto, nome, analisi }) {
  const tipo = tipiFile(analisi);
  const cartelle = { [BROLL]: `${DIR_ARCHIVIO}/${prodotto}/${BROLL}`, [PARLATO]: `${DIR_ARCHIVIO}/${prodotto}` };
  const reg = registroDaAggiornare(rclone, R, prodotto);
  let cambiato = false;
  const registra = (dove, id) => {
    const k = dove.slice(cartelle[PARLATO].length + 1);
    if (reg) reg[k] = { video: pulisci(nome), ...(idVero(id) ? { id: idVero(id) } : {}) };
    cambiato = true;
  };
  const gia = { [BROLL]: nomi(rclone, `${R}:${cartelle[BROLL]}`), [PARLATO]: nomi(rclone, `${R}:${cartelle[PARLATO]}`) };
  const esito = { broll: 0, parlato: 0, doppioni: 0, senzaCollegamento: 0, falliti: 0, giaAPosto: 0, lasciati: 0 };
  // da = percorso del file su Drive; chi = nome con cui il Regista l'ha visto; size = peso
  // ignoti = PARLATO (file veri da togliere da 01) oppure null (girato di 05 non usato: resta dov'è)
  // forzato (15/12): il tipo scritto da Den nella mappa (l'Archivista ha sentito parlato vero) vale più del giudizio del Regista
  const sposta = (da, chi, size, ignoti = PARLATO, id = null, forzato = null) => {
    const t = forzato || tipo(chi) || ignoti;
    if (!t) { esito.lasciati++; return null; }
    const nomeFile = da.split('/').pop();
    if (da.split('/').slice(0, -1).join('/') === cartelle[t]) { esito.giaAPosto++; if (t === PARLATO) registra(da, id); return null; }
    let dest = cartelle[t];
    let nuovo = nomeFile;
    const doppio = gia[t].has(nomeFile) && gia[t].get(nomeFile) === size;
    if (doppio) { dest = `${cartelle[t]}/${DOPPIONI}`; nuovo = `${pulisci(nome)} - ${nomeFile}`; }
    else for (let k = 2; gia[t].has(nuovo); k++) nuovo = `${k} - ${nomeFile}`;
    try { rclone('moveto', `${R}:${da}`, `${R}:${dest}/${nuovo}`); } catch { esito.falliti++; return null; }
    if (!doppio) gia[t].set(nuovo, size);
    esito[doppio ? 'doppioni' : t === BROLL ? 'broll' : 'parlato']++;
    if (t === PARLATO && !doppio) registra(`${dest}/${nuovo}`, id);
    return `${dest}/${nuovo}`;
  };
  const fine = () => { if (cambiato && !(reg && scriviRegistro(rclone, R, prodotto, reg))) esito.registroNonSalvato = true; };
  return { sposta, esito, fine };
}
const riassunto = (e) => `archivio: ${e.broll} B-roll e ${e.parlato} parlato in 05${e.giaAPosto ? `, ${e.giaAPosto} già a posto` : ''}${e.lasciati ? `, ${e.lasciati} non usati lasciati dov'erano` : ''}${e.doppioni ? `, ${e.doppioni} doppioni messi da parte` : ''}${e.senzaCollegamento ? `, ${e.senzaCollegamento} senza collegamento` : ''}${e.falliti ? `, ${e.falliti} NON spostati` : ''}${e.registroNonSalvato ? ', registro NON aggiornato' : ''}`;

// Fine montaggio: i file veri di <dir>/<nome> vanno nell'archivio del prodotto, al loro posto un collegamento.
// Se il collegamento non riesce il file è comunque al sicuro in 05.
export function archiviaOriginali({ rclone, R, dir, nome, analisi, isMedia, log = () => {} }) {
  const qui = `${dir}/${nome}`;
  let veri;
  try { veri = JSON.parse(rclone('lsjson', `${R}:${qui}`, '--files-only', '--drive-skip-shortcuts')).filter(isMedia); } catch { veri = []; }
  if (!veri.length) return { broll: 0, parlato: 0, doppioni: 0, senzaCollegamento: 0, falliti: 0, giaAPosto: 0 };
  // prodotto nuovo: il nome senza « · Video 03» (il numero finale resta: «iPhone 17» non è «iPhone»)
  const prodotto = prodottoEsistente(rclone, R, nome) || pulisci(nome).split(' · ')[0].trim();
  const { sposta, esito, fine } = archiviatore({ rclone, R, prodotto, nome, analisi });
  for (const f of veri) {
    const dove = sposta(`${qui}/${f.Name}`, f.Name, f.Size, PARLATO, f.ID);
    if (!dove) continue;
    try { rclone('backend', 'shortcut', `${R}:`, dove, `${qui}/${f.Name}`); } catch { esito.senzaCollegamento++; }
  }
  fine();
  log(riassunto(esito));
  return esito;
}

// 🚀 Lancio da 05 (23/11): in <dir>/<nome> un collegamento per ogni file del girato di 05 · Archivio/<sorgente>.
// Si saltano B-roll/ (arrivano da soli, tutti), le cartelle «_» e il parlato degli ALTRI video (registro, o le vecchie
// Parlato/<video>). Il parlato dello STESSO video entra (rilancio: Stampa, 2/12), anche col nome libero «<video> 2».
// I file nelle sottocartelle prendono davanti il nome della sottocartella (niente nomi uguali).
// La mappa collegamento → file va in <dir>/<nome>/_regista/archivio.json: a fine montaggio serve per ordinarli.
export const MAPPA = '_regista/archivio.json';
// 🔄 da_zero (15/12, Denis: «ogni progetto in 05 sempre rilanciabile da zero»): il registro _archivio.json non conta (anche i file
// già montati da altri video rientrano) e vale uno dei due layout, scelti da cosa c'è dentro la cartella:
//   · video alla radice (+ B-roll/): la radice è il parlato; è il layout di prima e vince se ci sono video alla radice
//   · alla radice niente video ma Parlato/ sì (a mano, 15/12): il parlato sta in Parlato/ (file diretti e Parlato/<progetto>/;
//     se una sottocartella ha il nome di questo video si usa solo lei)
// Le cartelle «_…» e B-roll/ non sono mai parlato. Restituisce { file, layout } (file = voci lsjson di rclone).
export function scegliParlato(tutti, { nome, reg = {}, daZero = false, isMedia = () => true }) {
  const dirsDi = (f) => f.Path.split('/').slice(0, -1);
  const validi = tutti.filter((f) => isMedia(f) && !dirsDi(f).some((x) => x.startsWith('_') || x === BROLL));
  if (!daZero) {
    const file = validi.filter((f) => {
      const dirs = dirsDi(f);
      if (dirs[0] === PARLATO) return Boolean(dirs[1]) && stessoVideo(dirs[1], nome); // vecchio archivio
      if (dirs.includes(PARLATO)) return false;
      return !reg[f.Path]?.video || stessoVideo(reg[f.Path].video, nome);
    });
    return { file, layout: 'radice' };
  }
  const radice = validi.filter((f) => !dirsDi(f).includes(PARLATO) && dirsDi(f).length === 0);
  if (radice.length) return { file: radice, layout: 'radice' };
  const inParlato = validi.filter((f) => dirsDi(f)[0] === PARLATO && dirsDi(f).length <= 2);
  const delVideo = inParlato.filter((f) => dirsDi(f)[1] && stessoVideo(dirsDi(f)[1], nome));
  return { file: delVideo.length ? delVideo : inParlato, layout: 'Parlato' };
}

export function collegaDaArchivio({ rclone, R, sorgente, dir, nome, isMedia, scrivi, daZero = false, log = () => {}, opzRegistro = {} }) {
  const base = `${DIR_ARCHIVIO}/${sorgente}`;
  let tutti;
  try { tutti = JSON.parse(rclone('lsjson', `${R}:${base}`, '-R', '--files-only')); } catch { throw new Error('non riesco a leggere la cartella di 05'); }
  let reg = {};
  if (!daZero) {
    try { reg = leggiRegistro(rclone, R, sorgente, opzRegistro); } catch (e) {
      throw new Error(e?.motivo === 'rotto' ? `non riesco a leggere il registro della cartella di 05 (${REGISTRO} è rovinato): sistemalo, o rilancia da zero`
        : 'non riesco a leggere il registro della cartella di 05 (Drive non risponde): riprova tra qualche minuto');
    }
  }
  const { file, layout } = scegliParlato(tutti, { nome, reg, daZero, isMedia });
  if (!file.length) throw new Error(daZero ? 'nella cartella di 05 non c\'è nessun video da montare, né alla radice né in Parlato/ (i B-roll da soli non bastano)'
    : 'nella cartella di 05 non c\'è girato da montare (fuori da B-roll e dal parlato di altri video)');
  if (daZero) log(`da zero: parlato da ${layout === 'Parlato' ? 'Parlato/' : 'la radice'}, registro ignorato`);
  const mappa = [];
  const usati = new Set();
  // giro interrotto a metà: i collegamenti già fatti non si rifanno (Drive accetta due file con lo stesso nome)
  const fatti = nomi(rclone, `${R}:${dir}/${nome}`);
  for (const f of file) {
    let chi = f.Path.split('/').map(pulisci).join(' - ');
    for (let k = 2; usati.has(chi.toLowerCase()); k++) chi = `${k} - ${f.Name}`;
    usati.add(chi.toLowerCase());
    const id = idVero(f.ID);
    if (fatti.has(chi)) { mappa.push({ chi, file: `${base}/${f.Path}`, size: f.Size, ...(id ? { id } : {}) }); continue; }
    try { rclone('backend', 'shortcut', `${R}:`, `${base}/${f.Path}`, `${dir}/${nome}/${chi}`); }
    catch { throw new Error(`Drive non mi lascia creare i collegamenti in 01 (fatti ${mappa.length} su ${file.length})`); }
    mappa.push({ chi, file: `${base}/${f.Path}`, size: f.Size, ...(id ? { id } : {}) });
  }
  scrivi(`${dir}/${nome}/${MAPPA}`, JSON.stringify({ sorgente, prodotto: sorgente, ...(daZero ? { daZero: true, layout } : {}), file: mappa }, null, 1));
  log(`lancio da 05: ${mappa.length} collegamenti`);
  return mappa.length;
}

// Fine montaggio di un lancio da 05: i file veri (già in 05) si ordinano in B-roll o nel parlato (primo livello) del prodotto.
// I collegamenti seguono il file, non il percorso: continuano a funzionare.
export function ordinaArchivio({ rclone, R, dir, nome, analisi, log = () => {} }) {
  let m;
  try { m = JSON.parse(rclone('cat', `${R}:${dir}/${nome}/${MAPPA}`)); } catch { return null; }
  if (!m?.file?.length || !m.prodotto) return null;
  const { sposta, esito, fine } = archiviatore({ rclone, R, prodotto: m.prodotto, nome, analisi });
  // da_zero con Parlato/ fatto a mano: i file restano dove Denis li ha messi (niente spostamenti né registro)
  for (const f of m.file) { if (m.daZero && m.layout === 'Parlato' && f.file.split('/').includes(PARLATO)) continue; sposta(f.file, f.chi, f.size, null, f.id, f.tipo === 'parlato' ? PARLATO : null); }
  fine();
  log(riassunto(esito));
  return esito;
}

// Legge i registri _archivio.json con un pool a concorrenza limitata (3 prove con attesa crescente se Drive limita le richieste).
// leggi(percorso) → testo, oppure lancia un errore con .stderr/.code. Il risultato ha sempre l'ordine dei percorsi dati (deterministico).
// Un registro che non è JSON valido o non esiste più conta come «illeggibile» (come senza registro); un errore di rete o di quota che
// resta dopo le prove finisce in `errori` e chi chiama deve fermarsi (niente elenco parziale). Solo numeri: niente nomi né messaggi.
export const CONCORRENZA_REGISTRI = 6;
const LIMITE_RICHIESTE = /rate.?limit|\b429\b|quota|too many requests|\b403\b.*(limit|quota)/i;
const MANCANTE = /not found|directory not found|object not found|\b404\b/i;
export async function leggiRegistri(percorsi, leggi, { concorrenza = CONCORRENZA_REGISTRI, prove = 3, attesaMs = 1000, dormi = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const registri = new Array(percorsi.length).fill(null);
  const esito = { illeggibili: 0, errori: 0, riprovati: 0 };
  let prossimo = 0;
  async function uno(i) {
    for (let prova = 1; ; prova++) {
      let testo;
      try { testo = await leggi(percorsi[i]); } catch (e) {
        const msg = `${e?.stderr || ''} ${e?.message || ''}`;
        if (MANCANTE.test(msg) && !LIMITE_RICHIESTE.test(msg)) { esito.illeggibili += 1; return; }
        if (prova < prove) { esito.riprovati += 1; await dormi(attesaMs * 2 ** (prova - 1)); continue; }
        esito.errori += 1; return;
      }
      try { registri[i] = JSON.parse(testo); } catch { esito.illeggibili += 1; }
      return;
    }
  }
  const lavoratore = async () => { while (prossimo < percorsi.length) await uno(prossimo++); };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concorrenza, percorsi.length)) }, lavoratore));
  const out = {};
  percorsi.forEach((p, i) => { if (registri[i] !== null) out[p] = registri[i]; });
  return { registri: out, ...esito };
}

// Cartelle di 05 con girato ancora da montare (file fuori da B-roll/, Parlato/, dalle cartelle «_» e non registrati
// come già montati), dalla più recente: per i tasti del bot, accanto a quelle di 01. elenco = lsjson -R --files-only di 05.
export function daMontare(elenco, isMedia, montati = new Set()) {
  const ultimo = new Map();
  for (const f of elenco) {
    const parti = String(f.Path).split('/');
    if (parti.length < 2 || !isMedia(f) || montati.has(f.Path)) continue;
    if (parti.slice(0, -1).some((x) => x.startsWith('_') || x === BROLL || x === PARLATO)) continue;
    const t = Date.parse(f.ModTime || '') || 0;
    if (!ultimo.has(parti[0]) || ultimo.get(parti[0]) < t) ultimo.set(parti[0], t);
  }
  return [...ultimo].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

// Il nome della cartella di 05 detto a voce o scritto al volo («pgythech createmate 2611»): maiuscole, spazi e
// simboli non contano, e si tollerano 2 lettere sbagliate. Prima il primo livello, poi uno sotto. Solo se è UNA.
const chiave = (x) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, '');
function distanza(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prec = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prec + (a[i - 1] === b[j - 1] ? 0 : 1)); prec = t; }
  }
  return d[b.length];
}
// quanto è lontana la cartella più simile (diagnosi nei log pubblici: solo numeri)
export const piuVicina = (cercata, cartelle) => Math.min(Infinity, ...cartelle.map((c) => Math.min(distanza(chiave(c.split('/').pop()), chiave(cercata)), distanza(chiave(c), chiave(cercata)))));
// Nome libero (25/11, Denis: «non può essere bloccante»): se «nome» c'è già (in 02 o in 01), si aggiunge « 2», « 3»…
// nome del giro quando in 02 c'è già un video con lo stesso nome (10/12, prova Rick): si usa «nome 2».
// Se la cartella è già in 01 col nome vecchio (montaggio rifatto da 01) va rinominata anche lì: prima il
// controllo di 01 cercava «nome 2», non lo trovava e il giro si fermava. «nome 2» già in 01 (Riprova) si riusa.
export function nomeDelGiro({ nome, in01 = [], in02 = [] }) {
  const basso = (x) => x.map((y) => String(y).toLowerCase());
  if (!basso(in02).includes(nome.toLowerCase())) return { nome, rinomina: false };
  const nuovo = nomeLibero(nome, in02);
  const qui = basso(in01);
  return { nome: nuovo, rinomina: qui.includes(nome.toLowerCase()) && !qui.includes(nuovo.toLowerCase()) };
}

// 🔄 da_zero (15/12, «Luna Ultra 2» riusata): una cartella di 01 che c'è già tiene i collegamenti di prima (anche il vecchio C1395 da 3 GB): il
// giro partiva con 2 file e si piantava per 40 minuti nell'aggancio dalle immagini. Da zero vuol dire una cartella NUOVA: il nome libero sia in 01 che in 02.
export function nomeDaZero({ nome, in01 = [], in02 = [] }) {
  const occupati = [...in01, ...in02];
  return occupati.some((x) => String(x).toLowerCase() === nome.toLowerCase()) ? nomeLibero(nome, occupati) : nome;
}

export function nomeLibero(nome, occupati) {
  const presi = new Set(occupati.map((x) => String(x).toLowerCase()));
  if (!presi.has(nome.toLowerCase())) return nome;
  for (let n = 2; ; n++) if (!presi.has(`${nome} ${n}`.toLowerCase())) return `${nome} ${n}`;
}

export function cartelleSimili(cercata, cartelle) {
  const k = chiave(cercata);
  if (!k) return [];
  for (const prova of [(x) => x === k, (x) => distanza(x, k) <= 2]) {
    // «PGYTECH CreateMate 2611» = «PGYTECH/CreateMate 2611»: vale il nome della cartella o il percorso intero
    const ok = cartelle.filter((c) => prova(chiave(c.split('/').pop())) || prova(chiave(c)));
    if (ok.length) return ok;
  }
  return [];
}
export function cartellaSimile(cercata, cartelle) {
  const ok = cartelleSimili(cercata, cartelle);
  return { trovata: ok.length === 1 ? ok[0] : null, quante: ok.length };
}

// il prodotto di 05 · Archivio di un video: scritto nella mappa se è partito da 05, se no dal nome della cartella
export function prodottoDelVideo({ rclone, R, nome, dir }) {
  if (dir) try { const p = JSON.parse(rclone('cat', `${R}:${dir}/${nome}/${MAPPA}`)).prodotto; if (p) return p; } catch { /* non lanciato da 05 */ }
  return prodottoEsistente(rclone, R, nome);
}

// Prima del montaggio: tutti i B-roll del prodotto (anche dei video vecchi) entrano nel materiale; l'AI sceglie.
// Si saltano quelli che ci sono già (stesso nome nella cartella del video).
// prodotto: dalla mappa del lancio da 05 (<dir>/<nome>/_regista/archivio.json), se c'è; se no dal nome del video
// 🎞️ Quanti B-roll del prodotto si portano nel giro (15/12, Luna Ultra: 209 file, decine di GB, scaricati da «monta» e da tutti gli 8 pezzi: il giro restava fermo
// in analisi per più di mezz'ora). I più recenti, al massimo `max` file e `maxByte` byte in tutto (di base 30 file e 4 GB; BROLL_MAX e BROLL_MAX_GB li cambiano).
// Lo stesso ordine su ogni macchina: vedono tutte gli stessi file. Il resto resta in 05 e entra nei giri dopo.
export function limitaBroll(file, { max = Number(process.env.BROLL_MAX) || 30, maxByte = (Number(process.env.BROLL_MAX_GB) || 4) * 1e9 } = {}) {
  const ordinati = [...file].sort((a, b) => String(b.ModTime || '').localeCompare(String(a.ModTime || '')) || String(a.Name).localeCompare(String(b.Name)));
  const tenuti = [];
  let byte = 0;
  for (const f of ordinati) {
    if (tenuti.length >= max || byte + (Number(f.Size) || 0) > maxByte) continue;
    tenuti.push(f); byte += Number(f.Size) || 0;
  }
  return tenuti;
}
export function scaricaBrollProdotto({ rclone, R, nome, dest, isMedia, dir, ids = null, log = () => {} }) {
  const prodotto = prodottoDelVideo({ rclone, R, nome, dir });
  if (!prodotto) return 0;
  const dove = `${R}:${DIR_ARCHIVIO}/${prodotto}/${BROLL}`;
  let file;
  // 29/12: anche le sottocartelle (B-roll/Dettagli, B-roll/In uso…, le fa il sorter); mai quelle «_…» (_doppioni). `nuovo` = nome nella cartella
  // del montaggio, piatta: due file con lo stesso nome in sottocartelle diverse → «2 - nome», in ordine di percorso (uguale su ogni macchina)
  try { file = JSON.parse(rclone('lsjson', dove, '-R', '--files-only')).filter((f) => isMedia(f) && !String(f.Path).split('/').slice(0, -1).some((x) => x.startsWith('_'))); } catch { return 0; }
  const presi = new Set();
  for (const f of file.sort((a, b) => a.Path.split('/').length - b.Path.split('/').length || (a.Path < b.Path ? -1 : 1))) {
    f.nuovo = f.Name;
    for (let k = 2; presi.has(f.nuovo.toLowerCase()); k++) f.nuovo = `${k} - ${f.Name}`;
    presi.add(f.nuovo.toLowerCase());
  }
  const presenti = new Set(fs.readdirSync(dest));
  const tutti = file.filter((f) => !presenti.has(f.Name) && !presenti.has(PREFISSO_BROLL + f.nuovo));
  const da = limitaBroll(tutti);
  if (da.length < tutti.length) log(`B-roll del prodotto: ne porto ${da.length} su ${tutti.length} (i più recenti, tetto ${Math.round(da.reduce((t, f) => t + (Number(f.Size) || 0), 0) / 1e9 * 10) / 10} GB): il resto resta in 05`);
  if (!da.length) return 0;
  const tmp = path.join(dest, '_broll-archivio');
  fs.mkdirSync(tmp, { recursive: true });
  const elenco = path.join(path.dirname(dest), `.broll-${process.pid}.txt`);
  fs.writeFileSync(elenco, da.map((f) => f.Path).join('\n') + '\n');
  try {
    rclone('copy', dove, tmp, '--files-from-raw', elenco, '--transfers', '8', '--multi-thread-streams', '8');
    let n = 0;
    for (const f of da) {
      if (!fs.existsSync(path.join(tmp, f.Path))) continue;
      fs.renameSync(path.join(tmp, f.Path), path.join(dest, PREFISSO_BROLL + f.nuovo)); n++;
    }
    for (const f of da) if (ids && f.ID) ids.set(PREFISSO_BROLL + f.nuovo, idVero(f.ID));
    log(`B-roll dall'archivio del prodotto: ${n}`);
    return n;
  } catch {
    log('B-roll dall\'archivio non scaricati');
    return 0;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(elenco, { force: true });
  }
}

// Riga di comando (regista.yml, elenco del bot): node scripts/archivio.mjs da-montare → una cartella per riga
if (process.argv[2] === 'da-montare' && process.argv[1] && path.resolve(process.argv[1]) === (await import('node:url')).fileURLToPath(import.meta.url)) {
  const { execFile, execFileSync } = await import('node:child_process');
  const { AUDIO_EXT, IMAGE_EXT, VIDEO_EXT } = await import('./sorgenti.mjs');
  const R = process.env.REGISTA_REMOTE || 'gdrive';
  const isMedia = (f) => VIDEO_EXT.concat(IMAGE_EXT, AUDIO_EXT).includes(path.extname(f.Name).toLowerCase());
  try {
    const elenco = JSON.parse(String(execFileSync('rclone', ['lsjson', `${R}:${DIR_ARCHIVIO}`, '-R', '--files-only', '--max-depth', '4'], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 })));
    const execFileAsync = (await import('node:util')).promisify(execFile);
    const percorsi = elenco.filter((x) => x.Name === REGISTRO).map((f) => f.Path);
    const { registri, illeggibili, errori, riprovati } = await leggiRegistri(percorsi, async (p) => (await execFileAsync('rclone', ['cat', `${R}:${DIR_ARCHIVIO}/${p}`], { maxBuffer: 1 << 26 })).stdout);
    // 11/12: niente salti silenziosi; su stderr solo numeri (regista.yml li scrive nel riepilogo dell'elenco)
    if (riprovati) console.error(`registri riprovati: ${riprovati}`);
    if (illeggibili) console.error(`registri illeggibili: ${illeggibili}`);
    // un registro non letto per rete/quota darebbe cartelle già montate come «da montare»: meglio nessun elenco (uscita 1)
    if (errori) throw Object.assign(new Error('registri non letti'), { code: `${errori} registri non letti` });
    for (const n of daMontare(elenco, isMedia, giaMontati(registri))) console.log(n);
  } catch (e) {
    // 05 non letto: il bot mostra solo 01, e chi lancia lo sa dall'uscita 1
    console.error(`05 non letto: ${e.code || e.status || 'errore'}`);
    process.exitCode = 1;
  }
}

// Riga di comando (regista.yml, passo «Dall'archivio»): node scripts/archivio.mjs collega [--auto] <sorgente in 05> <nome in 01>
// --auto: il nome arriva dal bot, dall'app o da Ultron e in 01 non c'è; se non c'è nemmeno in 05 non è un errore qui
// (lo dice il controllo di 01, come sempre)
if (process.argv[2] === 'collega' && process.argv[1] && path.resolve(process.argv[1]) === (await import('node:url')).fileURLToPath(import.meta.url)) {
  const { execFileSync } = await import('node:child_process');
  const os = await import('node:os');
  const { AUDIO_EXT, IMAGE_EXT, VIDEO_EXT } = await import('./sorgenti.mjs');
  const { annota } = await import('./richiesta.mjs'); // 🔒 22/12: nomi e motivi agli step dopo e al bot, mai nel log (pubblico)
  const rclone = (...a) => String(execFileSync('rclone', a, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }));
  const R = process.env.REGISTA_REMOTE || 'gdrive';
  const DIR_EDITARE = process.env.DIR_EDITARE || '01 · Da editare';
  const DIR_FATTI = process.env.DIR_FATTI || '02 · Fatti';
  const auto = process.argv[3] === '--auto';
  const [sorgente, nomeChiesto] = process.argv.slice(auto ? 4 : 3, auto ? 6 : 5).map((x) => String(x || '').trim());
  let nome = nomeChiesto;
  // il motivo va anche al bot (passo «Avvisa il bot se il giro si è fermato prima di montare»)
  const esce = (t) => {
    console.log(`::error::${t.replace(/«[^»]*»/g, '«…»')}`);
    if (process.env.GITHUB_OUTPUT) annota('ERRORE_ARCHIVIO', t.replace(/\n/g, ' '));
    process.exit(1);
  };
  if (!sorgente || !nome) esce('servono la cartella di 05 e il nome del video');
  const cartelle = (d) => { try { return JSON.parse(rclone('lsjson', `${R}:${d}`, '--dirs-only')).map((x) => x.Name.toLowerCase()); } catch { return []; } };
  // in 02 c'è già un video con questo nome: non si ferma, si usa «nome 2». Solo 02 conta: col tasto Riprova «nome 2» è già in 01 e il rilancio la riusa
  const daZero = /^(1|true)$/i.test(process.env.DA_ZERO || '');
  const scelta = daZero ? { nome: nomeDaZero({ nome, in01: cartelle(DIR_EDITARE), in02: cartelle(DIR_FATTI) }), rinomina: false }
    : nomeDelGiro({ nome, in01: auto ? cartelle(DIR_EDITARE) : [], in02: cartelle(DIR_FATTI) });
  if (scelta.nome !== nome) {
    if (scelta.rinomina) {
      try { rclone('moveto', `${R}:${DIR_EDITARE}/${nome}`, `${R}:${DIR_EDITARE}/${scelta.nome}`); }
      catch (e) { esce(`in ${DIR_FATTI} c'è già «${nome}» e non riesco a rinominare la cartella di ${DIR_EDITARE} in «${scelta.nome}»`); }
    }
    nome = scelta.nome;
    console.log(`in ${DIR_FATTI} c'è già un video con questo nome: uso il primo nome libero${scelta.rinomina ? ` (rinominata anche in ${DIR_EDITARE})` : ''}`);
    if (process.env.GITHUB_OUTPUT) annota('CARTELLA', nome);
  }
  // già pronta in 01 (c'è la mappa): rilancio, niente da fare. Senza mappa = giro interrotto, si completa
  const giaPronta = (() => { try { return JSON.parse(rclone('lsjson', `${R}:${DIR_EDITARE}/${nome}/${MAPPA}`)).length > 0; } catch { return false; } })();
  // rilancio: i file arrivati dopo il primo giro (es. il video caricato dopo) si collegano ora; i collegamenti già fatti restano.
  // Se qualcosa non va non si ferma il rilancio: resta quello che c'era.
  if (process.env.SOLO_RILANCIO && !giaPronta) process.exit(0);
  if (giaPronta) console.log('la cartella c\'è già in 01 (rilancio): aggiungo solo i collegamenti mancanti');
  const esceRilancio = (t) => { if (giaPronta && !/^(1|true)$/i.test(process.env.DA_ZERO || '')) { console.log(`rilancio: ${t}; resta com'è`); process.exit(0); } esce(t); };
  // il nome della cartella di 05: simile basta (maiuscole, spazi, 2 lettere sbagliate), primo livello o uno sotto
  let in05 = [];
  try { in05 = JSON.parse(rclone('lsjson', `${R}:${DIR_ARCHIVIO}`, '--dirs-only')).map((x) => x.Name).filter((x) => !x.startsWith('_')); } catch { esceRilancio(`non riesco a leggere ${DIR_ARCHIVIO}`); }
  let sotto = [];
  let { trovata, quante } = cartellaSimile(sorgente, in05);
  if (!trovata && !quante) {
    try { sotto = JSON.parse(rclone('lsjson', `${R}:${DIR_ARCHIVIO}`, '--dirs-only', '-R', '--max-depth', '2')).map((x) => x.Path).filter((x) => x.includes('/') && !x.split('/').some((y) => y.startsWith('_') || y === BROLL || y === PARLATO)); } catch { /* resta il primo livello */ }
    ({ trovata, quante } = cartellaSimile(sorgente, sotto));
  }
  if (!trovata && !quante) console.log(`cartelle guardate: ${in05.length} al primo livello, ${sotto.length} un livello sotto; la più simile ha ${piuVicina(sorgente, [...in05, ...sotto])} lettere diverse`);
  if (!trovata && !quante && auto) { console.log(`non è né in 01 né in ${DIR_ARCHIVIO}: decide il controllo di 01`); process.exit(0); }
  if (!trovata) esceRilancio(quante > 1 ? `in ${DIR_ARCHIVIO} ci sono ${quante} cartelle con un nome simile (${cartelleSimili(sorgente, sotto.length ? sotto : in05).slice(0, 5).map((x) => `«${x}»`).join(', ')}): scrivi il nome preciso` : `non trovo la cartella in ${DIR_ARCHIVIO}, nemmeno con un nome simile`);
  if (chiave(trovata) !== chiave(sorgente)) console.log(`cartella di 05 trovata con un nome simile${trovata.includes('/') ? ', dentro un\'altra cartella' : ''}`);
  const daUsare = trovata;
  const isMedia = (f) => VIDEO_EXT.concat(IMAGE_EXT, AUDIO_EXT).includes(path.extname(f.Name).toLowerCase());
  const scrivi = (dove, testo) => {
    const tmp = path.join(os.tmpdir(), `archivio-${process.pid}.json`);
    fs.writeFileSync(tmp, testo);
    rclone('copyto', tmp, `${R}:${dove}`);
    fs.rmSync(tmp, { force: true });
  };
  try { collegaDaArchivio({ rclone, R, sorgente: daUsare, dir: DIR_EDITARE, nome, isMedia, scrivi, daZero: /^(1|true)$/i.test(process.env.DA_ZERO || ''), log: console.log }); }
  // repo pubblico: i messaggi di rclone contengono nomi di file, qui solo il nostro
  catch (e) { esceRilancio(/^(nella cartella di 05|non riesco|Drive non mi lascia)/.test(e.message) ? e.message : 'dall\'archivio: collegamenti non creati'); }
}

// 🔗 ID di Drive (3/12): nome del file → ID vero (seguendo i collegamenti), dall'elenco lsjson della cartella del video.
// Il Regista lo salva accanto a ogni sorgente (materiale.json), nella regia (fonti) e su ogni clip del piano.
export const idPerNome = (righe) => new Map((righe || []).filter((f) => f?.ID).map((f) => [f.Name, idVero(f.ID)]));

// Rifai, varianti, solo render (origine 98): un file del montaggio di prima che non è arrivato nella cartella si recupera
// 1) per ID di Drive (rclone backend copyid: vale anche se il file è stato spostato o rinominato), 2) cercando nome e peso
// in 05 · Archivio/<Prodotto>, sottocartelle comprese (anche le vecchie Parlato/<video>). Repo pubblico: solo conteggi.
export function recuperaMancanti({ rclone, R, materiale, dest, prodotto, log = () => {} }) {
  const voci = [...(materiale?.sorgenti || []), ...(materiale?.immagini || [])]
    .filter((s) => s?.originale && !s.libreria && !['stock'].includes(s.dispositivo));
  const presenti = new Set(fs.existsSync(dest) ? fs.readdirSync(dest) : []);
  const mancanti = [...new Map(voci.map((s) => [path.basename(String(s.originale)), s])).values()].filter((s) => !presenti.has(path.basename(String(s.originale))));
  if (!mancanti.length) return { mancanti: 0, perId: 0, perNome: 0 };
  let elenco = null;
  const esito = { mancanti: mancanti.length, perId: 0, perNome: 0 };
  for (const s of mancanti) {
    const nomeFile = path.basename(String(s.originale));
    const qui = path.join(dest, nomeFile);
    if (s.driveId) {
      try { rclone('backend', 'copyid', `${R}:`, s.driveId, qui); if (fs.existsSync(qui)) { esito.perId++; continue; } } catch { /* ID non più valido: si cerca per nome */ }
    }
    if (!prodotto) continue;
    if (!elenco) { try { elenco = JSON.parse(rclone('lsjson', `${R}:${DIR_ARCHIVIO}/${prodotto}`, '-R', '--files-only')); } catch { elenco = []; } }
    const nomi = [nomeFile, nomeFile.startsWith(PREFISSO_BROLL) ? nomeFile.slice(PREFISSO_BROLL.length) : null].filter(Boolean);
    const f = elenco.find((x) => nomi.includes(x.Name) && (s.byte == null || x.Size === s.byte)) || elenco.find((x) => nomi.includes(x.Name));
    if (!f) continue;
    try { rclone('copyto', `${R}:${DIR_ARCHIVIO}/${prodotto}/${f.Path}`, qui); if (fs.existsSync(qui)) esito.perNome++; } catch { /* resta mancante */ }
  }
  log(`recupero: ${esito.mancanti} file mancanti, ${esito.perId} ripresi per ID di Drive, ${esito.perNome} ritrovati in 05`);
  return esito;
}

// Il materiale ricorda da dove viene ogni file: driveId su sorgenti e immagini (per nome del file scaricato).
// Un ID già salvato (giro di prima) resta se in questo giro il file non è stato elencato.
export function segnaIdDrive(materiale, ids) {
  for (const s of [...(materiale?.sorgenti || []), ...(materiale?.immagini || [])]) {
    const id = s?.originale && ids?.get(path.basename(String(s.originale)));
    if (id) s.driveId = id;
  }
  return materiale;
}
// Nella regia: id della sorgente → { file, driveId }, così anche chi legge solo regia.json ritrova il girato
export const fontiRegia = (materiale) => Object.fromEntries([...(materiale?.sorgenti || []), ...(materiale?.immagini || [])]
  .filter((s) => s?.id && s.driveId).map((s) => [s.id, { file: path.basename(String(s.originale)), driveId: s.driveId }]));

// «Manda il resto» a video già fatto: i file arrivati dopo vanno nella cartella piatta del prodotto (mai sopra un file con
// lo stesso nome: «nome 2.mp4») e si registrano al video in _archivio.json. Ritorna i nomi usati su Drive.
export function aggiungiAlParlato({ rclone, R, prodotto, video, dir, file }) {
  const base = `${DIR_ARCHIVIO}/${prodotto}`;
  let occupati = [];
  try { occupati = JSON.parse(rclone('lsjson', `${R}:${base}`, '--files-only')).map((f) => f.Name.toLowerCase()); } catch { /* cartella nuova */ }
  const presi = new Set(occupati);
  const usati = [];
  for (const f of file) {
    const { name, ext } = path.parse(f);
    let nuovo = f;
    for (let n = 2; presi.has(nuovo.toLowerCase()); n++) nuovo = `${name} ${n}${ext}`;
    presi.add(nuovo.toLowerCase());
    rclone('copyto', path.join(dir, f), `${R}:${base}/${nuovo}`);
    usati.push(nuovo);
  }
  let ids = new Map();
  try { ids = idPerNome(JSON.parse(rclone('lsjson', `${R}:${base}`, '--files-only'))); } catch { /* ID ritrovati al prossimo giro */ }
  const reg = registroDaAggiornare(rclone, R, prodotto);
  if (!reg) return { usati, registro: false };
  for (const f of usati) reg[f] = { video: pulisci(video), id: ids.get(f) || null };
  return { usati, registro: scriviRegistro(rclone, R, prodotto, reg) };
}
