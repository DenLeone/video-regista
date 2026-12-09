// 🛍 Smistatore dello Shop (9/12): Denis carica dall'iPhone gli screenshot sfusi in 12 · Risorse/Shop da fare/
// (circa 3 per prodotto, uno dopo l'altro). Gemini li guarda in ordine di nome (IMG_0543, IMG_0544…), li raggruppa
// per prodotto e lo smistatore li sposta in Shop da fare/<Prodotto>/ (cartella nuova, mai sovrascrivere).
// Parte prima di ogni giro della Fabbrica (sfusi caricati da meno di 30 minuti: si aspetta) e da solo con auto
// «ordina», lanciato a mano quando Denis ha finito di caricare: lì smista subito.
// Se Gemini sbaglia (una schermata in due gruppi o dimenticata) quel blocco resta com'è. Nei log solo conteggi.

export const BLOCCO = 24;
const IMMAGINE = /\.(jpe?g|png|webp)$/i;

// schermate sfuse da smistare (pura): immagini al primo livello, ferme da almeno 30 minuti, in ordine di nome naturale
export function sfusi(voci, adesso = Date.now()) {
  return voci
    .filter((v) => !v.IsDir && IMMAGINE.test(v.Name) && adesso - Date.parse(v.ModTime) >= 30 * 60e3)
    .sort((a, b) => a.Name.localeCompare(b.Name, undefined, { numeric: true }));
}

export const PROMPT_GRUPPI = (n, errori = []) => `Queste ${n} immagini (numerate da 1 a ${n}, nell'ordine in cui sono state scattate) sono screenshot di schede prodotto di TikTok Shop, di solito 2-4 per prodotto, una dopo l'altra.
Raggruppale per prodotto: nello stesso gruppo solo schermate dello STESSO prodotto. Ogni numero in un solo gruppo, nessuno dimenticato.
"nome": marca e modello come si leggono sulla scheda, 2-5 parole (es. "Anker Laptop Power Bank"), mai il titolo SEO del negozio (niente UFFICIALE, NUOVO, elenchi di usi, virgole, parentesi).
Se non si capisce il prodotto, "nome": "Da controllare".
Rispondi SOLO con JSON: {"gruppi":[{"nome":"...","schermate":[1,2,3]}]}${errori.length ? `\nCorreggi questi errori della risposta di prima: ${errori.join('; ')}` : ''}`;

// nome di cartella pulito (pura): niente caratteri vietati su Drive/rclone, max 60
export function nomeCartella(nome) {
  const s = String(nome || '').replace(/[\\/:*?"<>|#%]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  return s || 'Da controllare';
}

// risposta di Gemini → gruppi di indici 0-based (pura); errori se un numero manca, è doppio o fuori
export function validaGruppi(j, n) {
  const gruppi = Array.isArray(j?.gruppi) ? j.gruppi : null;
  if (!gruppi) return { errori: ['manca "gruppi"'] };
  const visti = new Map();
  const errori = [];
  const out = [];
  for (const g of gruppi) {
    const idx = (Array.isArray(g?.schermate) ? g.schermate : []).map(Number);
    if (!idx.length) continue;
    for (const i of idx) {
      if (!Number.isInteger(i) || i < 1 || i > n) errori.push(`numero ${i} fuori da 1-${n}`);
      else if (visti.has(i)) errori.push(`schermata ${i} in due gruppi`);
      else visti.set(i, true);
    }
    out.push({ nome: nomeCartella(g.nome), schermate: idx.filter((i) => Number.isInteger(i)).map((i) => i - 1) });
  }
  for (let i = 1; i <= n; i++) if (!visti.has(i)) errori.push(`schermata ${i} dimenticata`);
  return errori.length ? { errori } : { gruppi: out.map((g) => ({ ...g, schermate: g.schermate.sort((a, b) => a - b) })) };
}

// a blocchi di BLOCCO: l'ultimo gruppo di un blocco (non finale) può continuare nel blocco dopo, quindi si rimette in testa.
// file: [{Name, ...}], guarda(sottoinsieme) → gruppi validi o null. Ritorna [{nome, file:[...]}].
export async function raggruppa(file, guarda, blocco = BLOCCO) {
  const finali = [];
  let resto = [];
  let i = 0;
  while (i < file.length || resto.length) {
    const nuovi = file.slice(i, i + Math.max(1, blocco - resto.length));
    i += nuovi.length;
    const qui = [...resto, ...nuovi];
    resto = [];
    if (!qui.length) break;
    const gruppi = await guarda(qui);
    if (!gruppi) continue; // blocco non capito: resta sfuso
    const ultimo = i < file.length ? gruppi.at(-1) : null;
    for (const g of gruppi) {
      if (g === ultimo && gruppi.length > 1) resto = g.schermate.map((k) => qui[k]);
      else finali.push({ nome: g.nome, file: g.schermate.map((k) => qui[k]) });
    }
  }
  return finali;
}

// Gemini con fino a 3 tentativi; le immagini rimpicciolite le prepara chi chiama (miniatura(file) → {mime, dati})
export async function guardaConGemini(qui, { gemini, miniatura, log = () => {} }) {
  const immagini = qui.map(miniatura);
  let errori = [];
  for (let t = 1; t <= 3; t++) {
    let r;
    try { r = validaGruppi(await gemini(PROMPT_GRUPPI(qui.length, errori), { immagini }), qui.length); } catch { errori = ['risposta non valida']; continue; }
    if (r.gruppi) return r.gruppi;
    errori = r.errori.slice(0, 8);
    log(`gruppi: tentativo ${t}, errori ${r.errori.length}`);
  }
  return null;
}

// smista: elenca, raggruppa, sposta. rclone(...args) e remote(...parti) come in shop.mjs.
export async function smista({ dir, rclone, remote, gemini, miniatura, log = () => {}, adesso = Date.now(), subito = false }) {
  let voci = [];
  try { voci = JSON.parse(rclone('lsjson', remote(dir))); } catch { log('cartella non letta: niente da smistare'); return 0; }
  const daFare = sfusi(voci, subito ? Infinity : adesso);
  const recenti = sfusi(voci, Infinity).length - daFare.length;
  if (recenti) log(`sfusi caricati da meno di 30 minuti: ${recenti} (aspettano il prossimo giro)`);
  if (!daFare.length) return 0;
  log(`sfusi: ${daFare.length}`);
  const gruppi = await raggruppa(daFare, (qui) => guardaConGemini(qui, { gemini, miniatura, log }));
  const nomi = new Set(voci.filter((v) => v.IsDir).map((v) => v.Name));
  let spostati = 0;
  for (const g of gruppi) {
    let nome = g.nome;
    for (let k = 2; nomi.has(nome); k++) nome = `${g.nome} (${k})`;
    nomi.add(nome);
    for (const f of g.file) {
      try { rclone('moveto', remote(dir, f.Name), remote(dir, nome, f.Name)); spostati++; } catch { log('uno spostamento non riuscito'); }
    }
  }
  log(`smistati: ${spostati} in ${gruppi.length} prodotti`);
  return gruppi.length;
}
