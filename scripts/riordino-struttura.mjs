// 🗂 Sorter del girato (29/12): dove va ogni file. Tutto puro: niente Drive, niente rete, niente AI.
// Struttura approvata da Denis il 29/12, dentro 05 · Archivio:
//   <Marca Modello>/                       il parlato (un livello solo: Regista e Squadra leggono il prodotto lì)
//   <Marca Modello>/B-roll/<sottocartella> il B-roll del prodotto
//   _B-roll generico/<soggetto>/           riprese senza un prodotto («_» = non è un video da montare)
//   _Da controllare/                       i casi incerti, con dentro il nome della cartella da cui vengono
//   i discorsi senza prodotto restano dove sono
import { norm, pulisciNome } from './riordino.mjs';

export const SCENE = { dettaglio: 'Dettagli', uso: 'In uso', unboxing: 'Unboxing', schermata: 'Schermate', altro: 'Altro' };
export const SOGGETTI = { citta: 'Città e viaggi', natura: 'Natura', casa: 'Casa e studio', persone: 'Persone', tecnologia: 'Tecnologia', cibo: 'Cibo', auto: 'Auto e strada', altro: 'Altro' };
export const GENERICO = '_B-roll generico', CONTROLLARE = '_Da controllare';
// voce = parte del tempo in cui qualcuno parla (scripts/voce-clip.py). In mezzo non si decide: se non è inquadrato chi parla, è un caso incerto
export const VOCE = { parlato: 0.35, muta: 0.08 };
export const SICURO = 0.8;      // soggetto generico, o prodotto con marca e modello letti nell'immagine
export const SICURO_NUOVO = 0.9; // prodotto riconosciuto dalla forma, diverso dalla cartella in cui sta
export const SICURO_UGUALE = 0.6; // l'AI dice lo stesso prodotto della cartella: due indizi

const testo = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const quota = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(0, Math.min(1, Number(v))) : 0);
/** Le voci del sorter nella risposta dell'AI → pulite. Una scelta fuori elenco diventa '' (non si indovina). */
export function leggiVerdetto(x = {}) {
  const fra = (v, elenco) => (Object.hasOwn(elenco, String(v)) ? String(v) : '');
  return { marca: pulisciNome(testo(x.marca)), modello: pulisciNome(testo(x.modello)), letto: x.letto === true, sicurezza: quota(x.sicurezza), scena: fra(x.scena, SCENE), soggetto: fra(x.ambiente, SOGGETTI),
    parla: x.persona_parla === true, motivo: testo(x.motivo).slice(0, 160) };
}

export const nomeProdotto = (marca, modello) => pulisciNome(!marca || norm(modello).startsWith(norm(marca)) ? modello : `${marca} ${modello}`);

/** 'parlato' | 'broll' | null (non si capisce). `voce`: 0–1, null = senza audio, altro = non misurata */
export function ruoloDi(tipo, voce, v) {
  if (tipo === 'immagine' || voce === null) return 'broll';
  if (typeof voce !== 'number') return null;
  if (voce >= VOCE.parlato) return v.parla || v.modello ? 'parlato' : null; // voci di sottofondo in una ripresa di città: non è Denis che parla
  if (voce <= VOCE.muta) return 'broll';
  return v.parla ? 'parlato' : null;
}

/**
 * f = { path, radice, dir, nome, tipo, inBroll } · v = leggiVerdetto · voce · cartelle = nomi al primo livello di 05
 * prodotti = Set delle cartelle di 05 già riconosciute come un prodotto (altri file lo confermano)
 * → { esito: 'sposta' | 'resta' | 'incerto', cartella, ruolo, motivo }
 */
export function decidi(f, v, voce, { cartelle = [], prodotti = new Set() } = {}) {
  const dubbio = (motivo) => ({ esito: 'incerto', cartella: `${CONTROLLARE}/${f.dir.replace(/^_+/, '')}`, ruolo: null, motivo });
  const verso = (cartella, ruolo, motivo) => ({ esito: cartella === f.dir ? 'resta' : 'sposta', cartella, ruolo, motivo });
  const perche = v.motivo || 'riconosciuto dalle immagini';
  // già in <Prodotto>/B-roll: il prodotto l'ha deciso Denis, qui si sceglie solo la sottocartella
  if (f.inBroll) {
    return v.scena && v.sicurezza >= SICURO_UGUALE ? verso(`${f.inBroll}/${SCENE[v.scena]}`, 'broll', perche) : { esito: 'resta', cartella: f.dir, ruolo: 'broll', motivo: 'già nel B-roll del prodotto, il tipo di scena non è chiaro' };
  }
  const ruolo = ruoloDi(f.tipo, voce, v), radice = norm(f.radice);
  if (v.modello) {
    const prodotto = nomeProdotto(v.marca, v.modello), k = norm(prodotto), corto = norm(v.modello);
    const uguale = radice.includes(k) || (corto.length >= 4 && radice.includes(corto));
    if (!uguale && !v.marca) return dubbio('si vede un modello, ma non la marca');
    const minimo = uguale ? SICURO_UGUALE : v.letto ? SICURO : SICURO_NUOVO;
    if (v.sicurezza < minimo) return dubbio(uguale ? 'prodotto poco visibile' : `sembra ${prodotto}, ma non è abbastanza sicuro`);
    if (!ruolo) return dubbio('non è chiaro se è parlato o B-roll');
    const casa = uguale ? f.radice : cartelle.find((c) => [k, corto.length >= 4 ? corto : k].includes(norm(c))) || prodotto;
    if (ruolo === 'parlato') return uguale ? { esito: 'resta', cartella: f.dir, ruolo, motivo: perche } : verso(casa, ruolo, perche);
    return verso(`${casa}/B-roll/${SCENE[v.scena || 'altro']}`, ruolo, perche);
  }
  if (v.marca) return dubbio(`si vede la marca (${v.marca}), non il modello`);
  if (!ruolo) return dubbio('non è chiaro se è parlato o B-roll');
  if (ruolo === 'parlato') return { esito: 'resta', cartella: f.dir, ruolo, motivo: 'discorso senza un prodotto: resta dov\'è' };
  // B-roll di un prodotto in cui il prodotto non si vede (mani, tavolo): fa parte di quel video, non è generico
  if (prodotti.has(f.radice)) return verso(`${f.radice}/B-roll/${SCENE[v.scena || 'altro']}`, 'broll', 'è nella cartella del prodotto, che qui non si vede');
  if (!v.soggetto || v.sicurezza < SICURO) return dubbio('soggetto non chiaro');
  return verso(`${GENERICO}/${SOGGETTI[v.soggetto]}`, 'broll', perche);
}

/** Il posto finale: mai rinominare e mai sovrascrivere. Nome già preso da un altro file → sottocartella col nome della cartella d'origine; se è preso anche lì: null. */
export function posto(cartella, f, occupati) {
  for (const dove of [`${cartella}/${f.nome}`, `${cartella}/${f.dir.split('/').pop().replace(/^_+/, '')}/${f.nome}`]) if (!occupati.has(dove.toLowerCase())) return dove;
  return null;
}

/** f → la copia che vale come originale tra i file identici (stesso MD5): quella che ha già un posto, se no la prima per percorso. Si guarda e si sposta solo lei. */
export function originali(tutti) {
  const copie = {};
  for (const f of tutti) if (f.md5) (copie[f.md5] ||= []).push(f);
  const deciso = (f) => Number(['spostato', 'resta', 'incerto'].includes(f.chiuso));
  return (f) => (f.md5 ? copie[f.md5].slice().sort((a, b) => deciso(b) - deciso(a) || (a.path < b.path ? -1 : 1))[0] : f);
}

/**
 * Le righe dell'anteprima. file = i file del lotto, guardati = { id → { v, voce } }, tutti = l'inventario intero di 05 (per doppioni e nomi occupati)
 * `altrove` = { dir → Set di cartelle dove è già andato il parlato di quella cartella } (serve agli audio del registratore)
 */
export function righe(file, guardati, { tutti = file, occupati = new Set(tutti.map((f) => f.path.toLowerCase())), altrove = {} } = {}) {
  const cartelle = [...new Set(tutti.map((f) => f.radice))].filter((x) => !x.startsWith('_'));
  const primo = originali(tutti);
  const prodotti = new Set();
  for (const f of file) { const g = guardati[f.id]; if (g?.v?.modello && decidi(f, g.v, g.voce, { cartelle }).cartella.split('/')[0] === f.radice) prodotti.add(f.radice); }
  const presi = new Set(occupati), nomi = new Map(cartelle.map((c) => [norm(c), c])), out = [];
  const metti = (f, d) => {
    let { esito, cartella } = d, motivo = d.motivo, a = null;
    // due modi di scrivere lo stesso prodotto nello stesso lotto: una cartella sola
    const [testa, ...resto] = cartella.split('/');
    if (!testa.startsWith('_')) { if (!nomi.has(norm(testa))) nomi.set(norm(testa), testa); cartella = [nomi.get(norm(testa)), ...resto].join('/'); }
    if (esito !== 'resta') {
      a = posto(cartella, f, presi);
      if (!a) { a = null; motivo = `${motivo}; lì c'è già un altro file con questo nome: non lo tocco`; esito = 'resta'; } else presi.add(a.toLowerCase());
    }
    out.push({ id: f.id, md5: f.md5, da: f.path, a, esito, ruolo: d.ruolo, tipo: f.tipo, byte: f.byte, motivo, sicurezza: d.sicurezza ?? null });
  };
  for (const f of file.filter((x) => x.tipo !== 'audio')) {
    const p = primo(f), g = guardati[f.id];
    if (p !== f) { out.push({ id: f.id, md5: f.md5, da: f.path, a: null, esito: 'doppione', ruolo: null, tipo: f.tipo, byte: f.byte, motivo: `stesso identico file di ${p.path}`, sicurezza: 1 }); continue; }
    if (!g?.v) { out.push({ id: f.id, md5: f.md5, da: f.path, a: null, esito: 'non_letto', ruolo: null, tipo: f.tipo, byte: f.byte, motivo: g?.perche || 'non sono riuscito a leggerlo', sicurezza: null }); continue; }
    metti(f, { ...decidi(f, g.v, g.voce, { cartelle, prodotti }), sicurezza: g.v.sicurezza });
  }
  // gli audio (registratore esterno) seguono il parlato della loro cartella, solo se va tutto nello stesso posto
  for (const f of file.filter((x) => x.tipo === 'audio')) {
    const vanno = new Set([...(altrove[f.dir] || []), ...out.filter((r) => r.ruolo === 'parlato' && r.da.slice(0, r.da.lastIndexOf('/')) === f.dir).map((r) => (r.a || r.da).split('/').slice(0, -1).join('/'))]);
    const [dove] = vanno;
    metti(f, vanno.size === 1 && dove !== f.dir ? { esito: 'sposta', cartella: dove, ruolo: 'parlato', motivo: 'audio: segue il parlato della sua cartella' }
      : { esito: 'resta', cartella: f.dir, ruolo: 'parlato', motivo: vanno.size > 1 ? 'audio: il parlato di questa cartella va in posti diversi, resta qui' : 'audio: resta con la sua cartella' });
  }
  const ordine = { sposta: 0, incerto: 1, resta: 2, doppione: 3, non_letto: 4 };
  return out.sort((a, b) => ordine[a.esito] - ordine[b.esito] || (a.a || a.da).localeCompare(b.a || b.da)).map((r, i) => ({ n: i + 1, ...r }));
}

/** Il conto del campione: `sbagliati` = i numeri di riga segnati da Denis. Gli incerti non contano né giusti né sbagliati. */
export function misura(elenco, sbagliati = []) {
  const no = new Set(sbagliati), decise = elenco.filter((r) => ['sposta', 'resta'].includes(r.esito));
  const quanti = (e) => elenco.filter((r) => r.esito === e).length, errate = decise.filter((r) => no.has(r.n)).length;
  return { totale: elenco.length, giusti: decise.length - errate, sbagliati: errate, incerti: quanti('incerto'), doppioni: quanti('doppione'), nonLetti: quanti('non_letto'), daSpostare: elenco.filter((r) => r.a).length };
}
