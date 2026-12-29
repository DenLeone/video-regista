// 🗂 Ordina girato (29/12): il tasto del sorter. Il lavoro lo fa riordino.yml (scripts/riordino-lotti.mjs): qui si sceglie la cartella, si guarda
// l'anteprima, si dà l'ok, si segnano gli errori e si annulla. Un file si sposta solo dopo «✅ Sposta» sotto la sua anteprima.
import { ANNULLA, errore, esc, fondo, MENU, tasto, titolo, type Kb, type Schermo } from './ui';

export type AttesaSorter = { tipo: 'sorter'; passo: 'cartella' | 'errori'; lotto?: string; msg?: number };
type Conti = { totale: number; giusti: number; sbagliati: number; incerti: number; doppioni: number; nonLetti: number; daSpostare: number };
/** Quello che il giro racconta (POST /sorter) e che il bot ricorda di ogni lotto. */
type Lotto = Conti & { lotto: string; decise: number[]; numeri: number; restano: number; motore?: string; segnati?: number[]; fase?: 'pronto' | 'spostato' | 'rimesso' | 'saltato' };
export type Notizia = Partial<Lotto> & {
  tipo: 'anteprima' | 'vuoto' | 'pc' | 'pausa' | 'spostato' | 'rimesso' | 'saltato' | 'errore'; giaPronta?: boolean;
  spostati?: number; fermi?: number; persi?: number; catalogo?: number | null; rimessi?: number; mancano?: number; perche?: string; guardati?: number; inUso?: number; recenti?: number; modo?: string; testo?: string;
};
export type DepsSorter = {
  leggi<T>(k: string): Promise<T | undefined>;
  scrivi(k: string, v: unknown): Promise<unknown>;
  cancella(k: string): Promise<unknown>;
  invia(chat: string, s: Schermo): Promise<number | undefined>;
  mostra(chat: string, s: Schermo, msg?: number): Promise<number | undefined>;
  documento(chat: string, file: File): Promise<unknown>;
  /** avvia riordino.yml: '' = partito, se no il motivo. `cartella` non va su GitHub: passa dalla memoria del bot */
  lancia(inputs: Record<string, string>, cartella?: string): Promise<string>;
  chats: string[];
};
const kLotto = (id: string) => `sorter:${id}`, K_ULTIMO = 'sorter:ultimo', kAttesa = (chat: string) => `attesa:${chat}`;
const file = (n: number) => (n === 1 ? '1 file' : `${n} file`);

const conto = (l: Lotto) => {
  const segnati = new Set(l.segnati || []), errati = l.decise.filter((n) => segnati.has(n)).length;
  return { giusti: l.decise.length - errati, sbagliati: errati, incerti: l.incerti };
};
function schermoAnteprima(l: Lotto): Schermo {
  const c = conto(l), segnati = l.segnati?.length || 0;
  const righe = [
    `📦 Da spostare: <b>${l.daSpostare}</b>${l.incerti ? `, di cui ${l.incerti} in «Da controllare»` : ''}`,
    ...(l.doppioni ? [`👯 Doppioni: ${l.doppioni} (li segnalo e basta)`] : []), ...(l.nonLetti ? [`🚫 Non guardati: ${l.nonLetti} (restano dove sono)`] : []),
    ...(l.restano ? [`⏳ Dopo questo lotto ne restano ${l.restano}`] : []),
  ];
  return {
    testo: [titolo('🗂', 'Anteprima del girato', `${file(l.totale)} guardati, niente ancora spostato.`), '', ...righe, '',
      segnati ? `📏 Con le tue correzioni: <b>${c.giusti} giusti, ${c.sbagliati} sbagliati, ${c.incerti} incerti</b>. Quelli segnati non si muovono.` : 'Apri il file qui sopra: per ognuno c\'è la cartella, il motivo e quanto sono sicuro.'].join('\n'),
    tasti: [[tasto(segnati ? '✅ Sposta gli altri' : '✅ Sposta', `so:ok:${l.lotto}`, 'primary')], [tasto('✏️ Ci sono errori', `so:err:${l.lotto}`), tasto('✋ Lascia tutto com\'è', `so:no:${l.lotto}`)], [MENU]],
  };
}
async function schermoInizio(d: DepsSorter): Promise<Schermo> {
  const id = await d.leggi<string>(K_ULTIMO), l = id ? await d.leggi<Lotto>(kLotto(id)) : undefined;
  if (l?.fase === 'pronto') return schermoAnteprima(l);
  const tasti: Kb = [[tasto('📁 Scegli una cartella', 'so:cart', 'primary')], [tasto('▶️ Continua', 'so:via'), ...(l?.fase === 'spostato' ? [tasto('↩️ Rimetti l\'ultimo', `so:ann:${l.lotto}`)] : [])], fondo('altro')];
  return {
    testo: [titolo('🗂', 'Ordina girato', l?.fase === 'spostato' ? 'L\'ultimo lotto è a posto.' : 'Guardo i file di 05 · Archivio e ti propongo dove metterli.'), '',
      '1. Guardo pochi fotogrammi per clip', '2. Ti mando l\'anteprima', '3. Sposto solo se premi ✅', '', '<i>Non cancello e non rinomino niente. Ogni lotto si rimette com\'era con un tasto.</i>'].join('\n'),
    tasti,
  };
}
const attendi = (cosa: string): Schermo => ({ testo: titolo('🗂', 'Ordina girato', cosa), tasti: [[MENU]] });

async function parti(d: DepsSorter, chat: string, inputs: Record<string, string>, cosa: string, riprova: string, msg?: number, cartella?: string) {
  const no = await d.lancia(inputs, cartella);
  return d.mostra(chat, no ? { testo: errore('Non è partito', no), tasti: [[tasto('🔁 Riprova', riprova)], [MENU]] } : attendi(cosa), msg);
}

export async function tastoSorter(d: DepsSorter, chat: string, data: string, msg: number | undefined, avviso: (t?: string) => Promise<unknown>): Promise<unknown> {
  const [, azione, id = ''] = data.split(':');
  if (!azione) { await avviso(); return d.mostra(chat, await schermoInizio(d), msg); }
  if (azione === 'cart') {
    await avviso();
    await d.scrivi(kAttesa(chat), { tipo: 'sorter', passo: 'cartella', msg } satisfies AttesaSorter);
    return d.mostra(chat, { testo: `${titolo('📁', 'Quale cartella?', 'Scrivi il nome di una cartella di 05 · Archivio.')}\n\nVale anche una cartella dentro un'altra: <code>Prodotto/Giorno 1</code>`, tasti: [[tasto('◀️ Indietro', 'so'), ANNULLA]] }, msg);
  }
  if (azione === 'via') { await avviso('Parto'); return parti(d, chat, { modo: 'anteprima' }, 'Preparo l\'anteprima. Te la mando qui quando è pronta, non devi aspettare.', 'so:via', msg); }
  const l = await d.leggi<Lotto>(kLotto(id));
  if (!l) { await avviso('Questo lotto non c\'è più'); return d.mostra(chat, await schermoInizio(d), msg); }
  if (azione === 'err') {
    await avviso();
    await d.scrivi(kAttesa(chat), { tipo: 'sorter', passo: 'errori', lotto: id, msg } satisfies AttesaSorter);
    return d.invia(chat, { testo: `${titolo('✏️', 'Quali sono sbagliati?', 'Scrivi i numeri gialli che vedi nell\'anteprima.')}\n\nEsempio: <code>3, 7, 12</code>\nScrivi <code>0</code> per togliere i segni.`, tasti: [[tasto('◀️ Indietro', 'so'), ANNULLA]] });
  }
  const inputs = { lotto: id, ...(l.segnati?.length ? { sbagliati: l.segnati.join(',') } : {}) };
  if (azione === 'ok') { await avviso('Sposto'); return parti(d, chat, { modo: 'sposta', ...inputs }, `Sposto ${l.segnati?.length ? 'i file giusti' : 'i file'}. Ti scrivo quando ho finito.`, data, msg); }
  if (azione === 'no') { await avviso(); return parti(d, chat, { modo: 'salta', ...inputs }, 'Va bene, chiudo questo lotto senza spostare niente.', data, msg); }
  if (azione === 'ann') { await avviso('Rimetto'); return parti(d, chat, { modo: 'rimetti', lotto: id }, 'Rimetto ogni file dov\'era. Ti scrivo quando ho finito.', data, msg); }
  return avviso();
}

export async function testoSorter(d: DepsSorter, chat: string, a: AttesaSorter, testo: string): Promise<unknown> {
  if (a.passo === 'cartella') {
    await d.cancella(kAttesa(chat));
    return parti(d, chat, { modo: 'anteprima' }, `Guardo «${esc(testo.trim().slice(0, 80))}». Ti mando l'anteprima quando è pronta.`, 'so:cart', undefined, testo.trim().slice(0, 200));
  }
  const l = await d.leggi<Lotto>(kLotto(a.lotto || ''));
  if (!l) { await d.cancella(kAttesa(chat)); return d.invia(chat, await schermoInizio(d)); }
  const scritti = [...new Set((testo.match(/\d+/g) || []).map(Number))], fuori = scritti.filter((n) => n > l.numeri);
  if (!scritti.length || fuori.length) return d.invia(chat, { testo: errore(fuori.length ? `Il numero ${fuori[0]} non c'è` : 'Non ho trovato numeri', '', `Scrivi numeri da 1 a ${l.numeri}, separati da una virgola.`), tasti: [[ANNULLA]] });
  await d.cancella(kAttesa(chat));
  const nuovo = { ...l, segnati: scritti.filter((n) => n > 0) };
  await d.scrivi(kLotto(l.lotto), nuovo);
  return d.invia(chat, schermoAnteprima(nuovo));
}

const PAUSA: Record<string, string> = { limite: 'l\'AI ha finito le richieste di oggi', AI: 'l\'AI non risponde', tempo: 'il tempo di questo giro è finito', spesa: 'ho raggiunto il tetto di spesa' };
function schermoNotizia(n: Notizia, l?: Lotto): Schermo {
  const id = n.lotto || '';
  switch (n.tipo) {
    case 'anteprima': return schermoAnteprima(l as Lotto);
    case 'vuoto': return { testo: titolo('🗂', 'Qui è tutto a posto', ['Non ci sono file nuovi da ordinare.', ...(n.inUso ? [`${file(n.inUso)} in uso in un montaggio: li lascio stare.`] : []), ...(n.recenti ? [`${file(n.recenti)} arrivati da poco: li guardo tra qualche ora.`] : [])].join('\n')), tasti: [[tasto('📁 Un\'altra cartella', 'so:cart')], [MENU]] };
    case 'pc': return { testo: `${titolo('🖥', 'Adesso tocca al PC', `${file(n.mancano || 0)} da guardare con l'AI del tuo PC.`)}\n\nSul PC, nella cartella del Regista:\n<code>node pc\\sorter.mjs</code>\n\nQuando ha finito premi Continua.`, tasti: [[tasto('▶️ Continua', 'so:via', 'primary')], [MENU]] };
    case 'pausa': return { testo: `${titolo('⏸', 'Anteprima in pausa', `Guardati ${n.guardati} di ${n.totale}: ${PAUSA[n.perche || ''] || 'mi sono fermato'}.`)}\n\nContinua riparte da qui, senza riguardare quelli già fatti.`, tasti: [[tasto('▶️ Continua', 'so:via', 'primary')], [MENU]] };
    case 'spostato': return {
      testo: [titolo('✅', 'Girato ordinato', `${file(n.spostati || 0)} spostati, controllati uno per uno.`), '', `📏 ${n.giusti} giusti, ${n.sbagliati} sbagliati, ${n.incerti} incerti`,
        ...(n.fermi ? [`✋ ${file(n.fermi)} non spostati: erano in uso, già mossi, o il posto era occupato.`] : []), ...(n.catalogo ? [`🗂 ${n.catalogo} schede nuove nel Catalogo Media`] : []), ...(n.catalogo === null ? ['⚠️ Il Catalogo Media non si è aggiornato. I file sono a posto.'] : []),
        ...(n.persi ? [`⚠️ <b>${file(n.persi)} non si trovano più in 05</b>: forse li hai spostati tu. Controlla il cestino di Drive.`] : [])].join('\n'),
      tasti: [[tasto('↩️ Rimetti com\'era', `so:ann:${id}`), tasto('▶️ Continua', 'so:via')], [tasto('📁 Un\'altra cartella', 'so:cart')], [MENU]],
    };
    case 'rimesso': return { testo: titolo('↩️', 'Rimesso com\'era', `${file(n.rimessi || 0)} di nuovo al loro posto.${n.fermi ? `\n✋ ${file(n.fermi)} no: sono stati mossi dopo, o il vecchio posto è occupato.` : ''}`), tasti: [...(n.fermi ? [[tasto('🔁 Riprova', `so:ann:${id}`)]] : []), [tasto('🗂 Ordina girato', 'so'), MENU]] };
    case 'saltato': return { testo: titolo('✋', 'Lotto chiuso', 'Non ho spostato niente.'), tasti: [[tasto('🗂 Ordina girato', 'so'), MENU]] };
    default: {
      const ancora = n.modo === 'sposta' ? `so:ok:${id}` : n.modo === 'rimetti' ? `so:ann:${id}` : n.modo === 'salta' ? `so:no:${id}` : 'so';
      return { testo: errore('Mi sono fermato', n.testo || '', 'Nessun file è stato cancellato.'), tasti: [[tasto(ancora === 'so' ? '🗂 Ordina girato' : '🔁 Riprova', ancora)], [MENU]] };
    }
  }
}

export async function notiziaSorter(d: DepsSorter, form: FormData): Promise<Response> {
  let n: Notizia | null = null;
  try { n = JSON.parse(String(form.get('dati') || '')) as Notizia; } catch { /* resta null */ }
  if (!n?.tipo || (n.lotto && !/^[a-z0-9]{4,20}$/.test(n.lotto))) return new Response('dati mancanti', { status: 400 });
  let l = n.lotto ? await d.leggi<Lotto>(kLotto(n.lotto)) : undefined;
  if (n.tipo === 'anteprima') {
    if (!n.lotto || !Array.isArray(n.decise)) return new Response('dati mancanti', { status: 400 });
    const { tipo: _t, giaPronta: _g, ...dati } = n;
    l = { ...(dati as Lotto), fase: 'pronto', ...(l?.segnati ? { segnati: l.segnati } : {}) };
    await d.scrivi(kLotto(n.lotto), l); await d.scrivi(K_ULTIMO, n.lotto);
  } else if (l && (n.tipo === 'spostato' || n.tipo === 'rimesso' || n.tipo === 'saltato')) {
    await d.scrivi(kLotto(l.lotto), { ...l, fase: n.tipo === 'rimesso' && n.fermi ? 'spostato' : n.tipo } satisfies Lotto);
  }
  const pagina = form.get('pagina') as unknown;
  for (const chat of d.chats) {
    if (pagina instanceof File) await d.documento(chat, pagina);
    await d.invia(chat, schermoNotizia(n, l));
  }
  return new Response('ok');
}
