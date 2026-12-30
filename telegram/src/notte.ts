// 🎬 Regista di notte (30/12): il lavoro lo fanno regista-notte.yml (scripts/regista-notte.mjs) e il PC (pc/storie.mjs). Qui Denis accende e spegne, dà ✅ o ❌ a ogni
// Reel e legge i gusti che ne escono (scripts/notte-regole.mjs). ✅ è un giudizio, non una pubblicazione. Di notte tutto arriva muto; alle 8:03 il riepilogo.
import { MOTIVI, righeGusti, togliRiga } from '../../scripts/notte-regole.mjs';
import { errore, esc, fondo, MENU, tasto, titolo, type Kb, type Schermo } from './ui';

type Voto = { id: string; quando: string; prodotto: string; tipo: string; titolo: string; voto: 'si' | 'no'; motivo?: string };
type Montato = { id: string; prodotto: string; tipo: string; titolo: string; gancio?: string; girato?: string; cartella: string; partito: boolean };
/** Quello che il giro racconta (POST /notte) */
export type Notizia = {
  tipo: 'giro' | 'coda' | 'spento' | 'errore'; testo?: string; montati?: Montato[]; clip?: number; mancano?: number; pronte?: number; ascoltati?: number;
  ultimoPc?: string; secondi?: number; storie?: { titolo: string; prodotto: string; gancio: string }[];
};
type Stato = { acceso: boolean; ultima?: Notizia; partito?: number; arrivato?: number };
export type DepsNotte = {
  leggi<T>(k: string): Promise<T | undefined>;
  scrivi(k: string, v: unknown): Promise<unknown>;
  invia(chat: string, s: Schermo, silenzioso?: boolean): Promise<number | undefined>;
  mostra(chat: string, s: Schermo, msg?: number): Promise<number | undefined>;
  /** avvia regista-notte.yml: '' = partito, se no il motivo */
  lancia(inputs: Record<string, string>): Promise<string>;
  chats: string[];
  adesso(): number;
};
const K = 'notte', K_VOTI = 'notte:voti', K_MONTATI = 'notte:montati', kEsito = (id: string) => `notte:e:${id}`;
const ORE8 = 8 * 3_600_000;
export const oraRoma = (t: number) => new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t));
const giorno = (iso: string) => new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const mese = (iso?: string) => (iso ? new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', month: 'long', year: 'numeric' }).format(new Date(iso)) : '');
const codice = (s: string) => { let h = 5381; for (const c of s) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h.toString(36); }; // un tasto porta al massimo 64 byte
const COMANDO = 'Sul PC, nella cartella del Regista, una volta sola:\n<code>node pc\\sorter-fondo.mjs --avvio</code>';
const pc = (n?: Notizia) => (n?.ultimoPc ? `🖥 Ultima risposta del PC: ${giorno(n.ultimoPc)}` : `🖥 Il PC non ha ancora risposto. ${COMANDO}`);

function schermo(s?: Stato): Schermo {
  const n = s?.ultima, pronte = n?.pronte || 0;
  if (!s?.acceso) {
    return {
      testo: [titolo('🌙', 'Regista di notte', 'Spento.'), '', '1. Il tuo PC ascolta il girato mai montato e cerca storie', '2. Alle 3:17 monto le migliori, al massimo 3', '3. La mattina le trovi qui: premi ✅ o ❌ e imparo', '',
        '<i>Non pubblico niente da solo e non uso chiavi a pagamento. Se non c\'è niente di buono, non monto niente.</i>'].join('\n'),
      tasti: [[tasto('🌙 Accendi', 'nt:si', 'primary')], [tasto('🧠 I miei gusti', 'nt:gusti')], fondo('altro')],
    };
  }
  return {
    testo: [titolo('🌙', 'Regista di notte', 'Acceso: parto ogni notte alle 3:17.'), '', `📖 Storie pronte: <b>${pronte}</b>`,
      ...(n?.mancano !== undefined ? [n.mancano ? `🎧 Girato ancora da ascoltare: ${n.mancano} ${n.mancano === 1 ? 'gruppo' : 'gruppi'} di clip` : '🎧 Ho ascoltato tutto il girato mai montato'] : []),
      ...(n?.secondi && n.mancano ? [`⏱ Circa ${Math.max(1, Math.round(n.secondi / 60))} min di PC a gruppo`] : []), pc(n)].join('\n'),
    tasti: [...(pronte ? [[tasto('🎬 Montane uno adesso', 'nt:ora', 'primary')], [tasto('📖 Storie pronte', 'nt:storie'), tasto('🧠 I miei gusti', 'nt:gusti')]] : [[tasto('🧠 I miei gusti', 'nt:gusti')]]), [tasto('📊 Aggiorna', 'nt:agg'), tasto('⏸ Spegni', 'nt:no')], fondo('altro')],
  };
}
function schermoGusti(voti: Voto[]): Schermo {
  const righe = righeGusti(voti), si = voti.filter((v) => v.voto === 'si').length;
  return {
    testo: [titolo('🧠', 'I miei gusti', `${si} ✅ e ${voti.length - si} ❌ finora.`), '', ...(righe.length ? [...righe.map((r) => esc(r.testo)), '', '<i>Non è vero? Toglila col tasto.</i>'] : ['Ancora niente. Li imparo dai tuoi ✅ e ❌.'])].join('\n'),
    tasti: [...righe.slice(0, 20).map((r) => [tasto(`✖️ ${r.testo.slice(0, 50)}`, `nt:via:${codice(r.id)}`)]), fondo('nt')],
  };
}
const domanda = (m: Montato): Schermo => ({
  testo: [`🌙 <b>${esc(m.titolo)}</b>`, `<i>Dalla cartella ${esc(m.prodotto)}${m.girato ? `, girato di ${mese(m.girato)}` : ''}.</i>`, '', 'Ti piace? <i>Il voto non pubblica niente.</i>'].join('\n'),
  tasti: [[tasto('✅ Sì', `nt:v:${m.id}:si`, 'success'), tasto('❌ No', `nt:v:${m.id}:no`)]],
});
const motivi = (m: Montato): Schermo => {
  const t = Object.entries(MOTIVI as Record<string, string>).map(([k, nome]) => tasto(nome, `nt:m:${m.id}:${k}`)), righe: Kb = [];
  for (let i = 0; i < t.length; i += 2) righe.push(t.slice(i, i + 2));
  return { testo: `❌ <b>${esc(m.titolo)}</b>\nCosa non andava?`, tasti: [...righe, [tasto('Salta', `nt:m:${m.id}:`), tasto('↩️ Anzi, mi piace', `nt:v:${m.id}:si`)]] };
};
const EFFETTO: Record<string, (m: Montato) => string> = {
  storia: () => 'Sarò più severo con questo tipo di storie.', montaggio: () => 'La storia la tengo buona. Il video si sistema con ✏️ Correggi.',
  argomento: (m) => `Non pesco più dalla cartella «${esc(m.prodotto)}».`, pubblicato: (m) => `Non pesco più dalla cartella «${esc(m.prodotto)}».`, vecchio: () => 'Darò più peso al girato dell\'ultimo anno.',
};

async function parti(d: DepsNotte, chat: string, inputs: Record<string, string>, cosa: string, riprova: string, msg?: number) {
  const no = await d.lancia(inputs);
  await d.mostra(chat, no ? { testo: errore('Non è partito', no), tasti: [[tasto('🔁 Riprova', riprova)], [MENU]] } : { testo: titolo('🌙', 'Regista di notte', cosa), tasti: [[MENU]] }, msg);
  return !no;
}
const montati = async (d: DepsNotte) => (await d.leggi<Montato[]>(K_MONTATI)) || [];
export const votiNotte = async (d: DepsNotte) => (await d.leggi<Voto[]>(K_VOTI)) || [];

export async function tastoNotte(d: DepsNotte, chat: string, data: string, msg: number | undefined, avviso: (t?: string) => Promise<unknown>): Promise<unknown> {
  const [, azione, id = '', cosa = ''] = data.split(':'), s = (await d.leggi<Stato>(K)) || { acceso: false };
  if (!azione) { await avviso(); return d.mostra(chat, schermo(s), msg); }
  if (azione === 'si') { await avviso('Accendo'); if (await parti(d, chat, { modo: 'coda' }, 'Acceso. Preparo l\'elenco per il tuo PC: ti scrivo tra un paio di minuti.', data, msg)) await d.scrivi(K, { ...s, acceso: true }); return; }
  if (azione === 'no') { await avviso('Spengo'); await d.scrivi(K, { ...s, acceso: false }); return parti(d, chat, { modo: 'spegni' }, 'Spento. Voti e storie trovate restano.', data, msg); }
  if (azione === 'agg') { await avviso('Controllo'); return parti(d, chat, { modo: 'coda' }, 'Raccolgo le risposte del PC. Ti scrivo tra un paio di minuti.', data, msg); }
  if (azione === 'ora') { await avviso('Parto'); return parti(d, chat, { modo: 'giro', quanti: '1' }, 'Scelgo la storia migliore e la monto. Il video arriva qui.', data, msg); }
  if (azione === 'storie') {
    await avviso();
    const x = s.ultima?.storie || [];
    return d.mostra(chat, { testo: [titolo('📖', 'Storie pronte', x.length ? `Le prime ${x.length}, dalla migliore.` : 'Ancora nessuna.'), '', ...x.map((t) => `<b>${esc(t.titolo)}</b> · ${esc(t.prodotto)}\n<i>«${esc(t.gancio)}»</i>`)].join('\n'), tasti: [fondo('nt')] }, msg);
  }
  const voti = await votiNotte(d);
  if (azione === 'gusti') { await avviso(); return d.mostra(chat, schermoGusti(voti), msg); }
  if (azione === 'via') {
    const r = righeGusti(voti).find((x) => codice(x.id) === id), nuovi = r ? togliRiga(voti, r.id) : voti;
    await avviso(r ? 'Tolta' : 'Non c\'è più'); if (r) await d.scrivi(K_VOTI, nuovi);
    return d.mostra(chat, schermoGusti(nuovi), msg);
  }
  const m = (await montati(d)).find((x) => x.id === id);
  if (!m) return avviso('Non trovo più questo video');
  const segna = (voto: 'si' | 'no', motivo?: string) => d.scrivi(K_VOTI, [...voti.filter((v) => v.id !== id), { id, quando: new Date(d.adesso()).toISOString(), prodotto: m.prodotto, tipo: m.tipo, titolo: m.titolo, voto, ...(motivo ? { motivo } : {}) } satisfies Voto].slice(-300));
  if (azione === 'v' && cosa === 'si') { await segna('si'); await avviso('Segnato ✅'); return d.mostra(chat, { testo: `✅ <b>${esc(m.titolo)}</b>\nNe cerco altre così. Per farlo uscire c'è 📤 Pubblica sotto il video.`, tasti: [[tasto('↩️ Cambio voto', `nt:v:${id}:no`)]] }, msg); }
  if (azione === 'v') { await segna('no'); await avviso('Segnato ❌'); return d.mostra(chat, motivi(m), msg); }
  if (azione === 'm') { const k = Object.hasOwn(EFFETTO, cosa) ? cosa : ''; await segna('no', k); await avviso(); return d.mostra(chat, { testo: `❌ <b>${esc(m.titolo)}</b>\n${k ? EFFETTO[k](m) : 'Segnato.'}`, tasti: [[tasto('🧠 I miei gusti', 'nt:gusti'), tasto('↩️ Cambio voto', `nt:v:${id}:si`)]] }, msg); }
  return avviso();
}

/** Il Reel di una notte riconosciuto dal nome della cartella; `muto` prima delle 8 */
export async function diNotte(d: DepsNotte, nome: string): Promise<{ m?: Montato; muto: boolean }> {
  const m = (await montati(d)).find((x) => x.cartella === nome);
  return { m, muto: Boolean(m) && oraRoma(d.adesso()) < '08:00' };
}
/** L'esito di un montaggio (dai punti in cui il bot riceve video ed errori). Sotto il video si chiede il voto, una volta. */
export async function esitoNotte(d: DepsNotte, nome: string, ok: boolean) {
  const { m, muto } = await diNotte(d, nome);
  if (!m) return;
  const prima = await d.leggi<string>(kEsito(m.id)); // il giro di montaggio può raccontare lo stesso esito due volte
  await d.scrivi(kEsito(m.id), ok ? 'ok' : 'ko');
  if (ok && prima !== 'ok' && !(await votiNotte(d)).some((v) => v.id === m.id)) for (const chat of d.chats) await d.invia(chat, domanda(m), muto);
}

export async function notiziaNotte(d: DepsNotte, n: Notizia): Promise<Response> {
  const s = (await d.leggi<Stato>(K)) || { acceso: false }, notte = oraRoma(d.adesso()) < '08:00' && n.tipo !== 'coda' && Boolean(s.partito && d.adesso() - s.partito < ORE8);
  if (n.montati?.length) await d.scrivi(K_MONTATI, [...(await montati(d)), ...n.montati].slice(-60));
  // un errore non cancella quello che si sapeva; `montati` e `testo` servono al riepilogo di stamattina
  const ultima = n.tipo === 'errore' ? { ...s.ultima, tipo: n.tipo, testo: n.testo, montati: [] } as Notizia : n.tipo === 'spento' ? s.ultima : n;
  await d.scrivi(K, { ...s, ultima, ...(notte ? { arrivato: d.adesso() } : {}) });
  if (notte || n.tipo === 'spento') return new Response('ok');
  const su = n.montati || [];
  for (const chat of d.chats) {
    if (n.tipo === 'errore') await d.invia(chat, { testo: errore('Regista di notte fermo', n.testo || ''), tasti: [[tasto('🌙 Regista di notte', 'nt')], [MENU]] });
    else if (n.tipo === 'giro') await d.invia(chat, { testo: titolo('🌙', 'Regista di notte', su.length ? (su[0].partito ? `Monto «${esc(su[0].titolo)}».` : `«${esc(su[0].titolo)}» non è partito: la cartella «${esc(su[0].cartella)}» è pronta in Da editare.`) : 'Nessuna storia abbastanza buona adesso.'), tasti: [[tasto('🌙 Regista di notte', 'nt')], [MENU]] });
    else await d.invia(chat, schermo({ ...s, ultima }));
  }
  return new Response('ok');
}

/** Dal cron delle 3:17: si segna l'ora, così alle 8 si sa se il giro ha risposto */
export async function partenzaNotte(d: DepsNotte) {
  const s = await d.leggi<Stato>(K);
  if (!s?.acceso) return;
  await d.scrivi(K, { ...s, partito: d.adesso(), arrivato: undefined });
  await d.lancia({ modo: 'giro' });
}
/** Dal cron delle 8:03: un messaggio solo, anche quando non c'è niente */
export async function buongiorno(d: DepsNotte) {
  const s = await d.leggi<Stato>(K);
  if (!s?.acceso || !s.partito || d.adesso() - s.partito > ORE8) return;
  const n = s.ultima, righe: string[] = [];
  let testa = '';
  if (!s.arrivato) testa = 'Stanotte il giro non ha risposto. Riprovo la prossima.';
  else if (n?.tipo === 'errore') { testa = 'Stanotte mi sono fermato.'; righe.push(`<blockquote>${esc((n.testo || '').slice(0, 400))}</blockquote>`); }
  else if (!n?.montati?.length) { testa = n?.ascoltati ? 'Nessuna storia abbastanza buona: non ho montato niente.' : 'Non ho ancora storie: il PC deve prima ascoltare il girato.'; righe.push(pc(n)); }
  else {
    let pronti = 0;
    for (const m of n.montati) {
      const e = await d.leggi<string>(kEsito(m.id)); if (e === 'ok') pronti++;
      righe.push(`${e === 'ok' ? '✅' : e === 'ko' || !m.partito ? '⚠️' : '⏳'} <b>${esc(m.titolo)}</b>${e === 'ok' ? '' : e === 'ko' ? ': montaggio non riuscito' : m.partito ? ': ancora in montaggio' : `: non è partito, la cartella «${esc(m.cartella)}» è pronta in Da editare`}`);
    }
    testa = pronti ? `Buongiorno: ${pronti === 1 ? 'un Reel nuovo' : `${pronti} Reel nuovi`} qui sopra.` : 'Stanotte nessun Reel finito.';
    if (pronti) righe.push('', 'Guardali e premi ✅ o ❌: imparo da lì.');
  }
  for (const chat of d.chats) await d.invia(chat, { testo: [titolo('🌅', 'Regista di notte', testa), '', ...righe].join('\n'), tasti: [[tasto('🌙 Regista di notte', 'nt')], [MENU]] });
}
