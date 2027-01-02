// 🖥 Monta sul PC (25/12): gli ordini per «Ultra montaggio», il programma che monta in DaVinci sul PC di Denis.
// Il PC di solito dorme. L'ordine resta qui finché qualcuno lo prende:
//   il tablet di casa chiede GET /pc/sveglia e, se c'è un ordine, manda al PC il segnale di accensione;
//   il PC, sveglio, prende gli ordini con GET /pc/ordini e racconta come vanno (POST /pc/stato, POST /pc/video);
//   ✅ Approva sotto il video, /sospendi, o il tasto del tablet (POST /pc/sospendi), chiede al PC di sospendersi: lo fa lui e lo dice (POST /pc/sospeso).
//   Se il PC sta lavorando aspetta la fine, e intanto si può ripensarci (☀️ Resta acceso). Se poi risulta acceso lo stesso, la chat lo sa.
//   a ogni video finito, anche se non l'ha ordinato il bot, il PC avvisa (POST /pc/pronto) e l'elenco di 📤 Pubblica si rilegge;
//   /sveglia accende il PC senza montare niente: il PC lo dice (POST /pc/sveglio), resta acceso un po' e controlla che Drive ci sia.
//   La sorveglianza (28/12) gira col cron, ogni minuto: se il tablet tace o il PC non si sveglia lo dice anche quando non chiama più nessuno.
// Le chiavi nascono con un codice usato una volta sola (🔑 Collega il PC): il bot tiene solo la loro impronta.
import { bytesToB64url, sha256Hex, timingSafeEqual } from './b64';

type Tasto = { text: string; callback_data?: string; style?: 'primary' | 'success' | 'danger' };
export type Schermo = { testo: string; tasti?: Tasto[][] };
type Stile = { id: string; nome: string };
/** Quello che il PC racconta di sé quando è acceso: serve a proporre cartelle e stili anche mentre dorme. */
export type InfoPc = { cartelle: string[]; stili: Stile[]; stile: string; durata_s: number };
export type Ordine = {
  id: string; quando: number; tipo: 'nuovo' | 'cambia' | 'riprova';
  testo: string; stile?: string; durata_s?: number; nota?: string;
  di?: string; // cambia e riprova: l'ordine del video di partenza
};
type Stato = 'attesa' | 'cerco' | 'in_coda' | 'in_corso' | 'fatto' | 'errore' | 'annullato';
type Scheda = { chat: string; msg?: number; titolo: string; stato: Stato; quando: number } & Avvisi;
/** La domanda in sospeso nella chat: prima la cartella, poi stile, durata e indicazioni. */
export type AttesaPc = { tipo: 'pc'; elenco: string[]; testo?: string; stile?: string; durata_s?: number; nota?: string; msg?: number;
  cambia?: string; // ✏️ Modifica: l'ordine del video di cui aspetto le modifiche
};
type Esito = 'sospendo' | 'lavora' | 'in_uso' | 'errore' | 'resta';
/** Chiesto al PC di sospendersi: da ✅ Approva o da 😴 (chat e msg, dove rispondere), o dal tablet. «subito» non aspetta gli edit fuori da Ultra, «resta» annulla. */
type Sonno = {
  quando: number; da: 'approva' | 'bot' | 'subito' | 'resta' | 'tablet'; preso?: boolean; esito?: Esito; chat?: string; msg?: number; titolo?: string;
  detto?: number; avvisato?: boolean; // quando il PC ha risposto, e se ho già detto che qualcosa non torna
};
type Avviso = 'muto' | 'riacceso' | 'lungo';
/** Cosa ho già detto di una richiesta: «avvisato» il PC non si sveglia, «muto» il segnale non è partito.
 *  «chiamato»: il tablet taceva ed è tornato dopo la richiesta, quindi chiama il PC da allora. */
type Avvisi = { avvisato?: boolean; muto?: boolean; chiamato?: number };
/** Chiesto di svegliare il PC senza un ordine. Resta da prendere finché il PC non risponde. */
type Sveglia = { quando: number; chat: string; msg?: number; preso?: boolean } & Avvisi;
/** Il tablet tace: a chi l'ho detto, e da quando si fa risentire di continuo. */
type Silenzio = { detto: string[]; torna?: number };
/** Un messaggio della sorveglianza: si segna come detto solo quando Telegram l'ha preso. */
export type Allarme = { cosa: 'muto' | 'tornato' | 'non_partito' | 'non_sveglia'; chat: string; testo: string; chiave?: string; quando?: number };
type NotiziaPc = {
  ordine?: string; stato?: Stato; titolo?: string; messaggio?: string; quota?: number; rimedio?: string;
  senza_video?: string; // il video è pronto ma l'anteprima non si può mandare: ecco cosa dire
};

export type DepsPc = {
  leggi<T>(k: string): Promise<T | undefined>;
  scrivi(k: string, v: unknown): Promise<unknown>;
  cancella(k: string): Promise<unknown>;
  elenco<T>(prefisso: string): Promise<Record<string, T>>;
  controllo(impronta: string): Promise<Controllo | null>;
  guardia(): Promise<Allarme[]>;
  segna(a: Allarme): Promise<unknown>;
  invia(chat: string, s: Schermo, silenzioso?: boolean): Promise<number | undefined>;
  mostra(chat: string, s: Schermo, msg?: number): Promise<number | undefined>;
  togliTasti(chat: string, msg?: number): Promise<unknown> | null;
  video(chat: string, req: Request, tasti: Tasto[][]): Promise<{ ok: boolean; result?: { message_id: number }; description?: string }>;
  videoNuovo(): Promise<unknown>;
  chats: string[];
  menu: Tasto;
  adesso(): number;
};

const K = {
  attesa: 'pc:attesa:', scheda: 'pc:scheda:', ferma: 'pc:ferma:', msg: 'pc:msg:',
  info: 'pc:info', chiavi: 'pc:chiavi', codice: 'pc:codice', visto: 'pc:visto:', sonno: 'pc:sonno', sveglia: 'pc:sveglia', silenzio: 'pc:silenzio',
};
export const kAttesaChat = (chat: string) => `attesa:${chat}`; // la stessa delle altre procedure: una domanda per volta
const DURATE = [30, 45, 60, 90];
/** 0 = libera: il video dura quanto il discorso (Denis 26/12). */
const durata = (s: number) => (s ? `${s} s` : 'Libera');
const APERTI: Stato[] = ['attesa', 'cerco', 'in_coda', 'in_corso'];
const MINUTO = 60_000, GIORNO = 86_400_000;
const PC_ACCESO = 45_000, TABLET_ATTIVO = 2 * MINUTO; // chiedono ogni 10 e 15 secondi
const AVVISO_DOPO = 3 * MINUTO;
const MUTO_DOPO = 5 * MINUTO, TORNATO_DOPO = 5 * MINUTO; // tornato = si fa sentire di continuo da 5 minuti: una rete ballerina non fa raffiche
const GUARDIA_DOPO = 4 * MINUTO; // un minuto dopo AVVISO_DOPO: se il tablet è vivo l'ha già detto GET /pc/sveglia
const SONNO_VALE = MINUTO; // una richiesta vecchia non deve sospendere il PC al risveglio dopo
const SVEGLIA_VALE = 15 * MINUTO; // dopo, il tablet smette di chiamarlo
const RIACCESO = [30_000, 10 * MINUTO], LUNGO = 180 * MINUTO; // acceso subito dopo «sospeso»; ancora al lavoro dopo tre ore

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tasto = (text: string, callback_data: string, style?: Tasto['style']): Tasto => ({ text, callback_data, ...(style ? { style } : {}) });
const righe = (t: Tasto[], n: number): Tasto[][] => Array.from({ length: Math.ceil(t.length / n) }, (_, i) => t.slice(i * n, i * n + n));
const titoloDi = (testo: string) => testo.split(/[,\n;:]/)[0].trim().slice(0, 60) || 'Video';
function fa(ms: number): string {
  if (ms < 2 * MINUTO) return 'adesso';
  if (ms < 60 * MINUTO) return `${Math.round(ms / MINUTO)} min fa`;
  return ms < 2 * GIORNO ? `${Math.round(ms / 3_600_000)} h fa` : `${Math.round(ms / GIORNO)} giorni fa`;
}
const chiaveNuova = () => bytesToB64url(crypto.getRandomValues(new Uint8Array(32)));
const idNuovo = (ora: number) => `${ora.toString(36)}${[...crypto.getRandomValues(new Uint8Array(4))].map((b) => (b % 36).toString(36)).join('')}`;

// ---------- dentro la memoria del bot ----------
type Magazzino = { get(k: string): Promise<unknown>; put(k: string, v: unknown): Promise<void>; delete(k: string): Promise<unknown>; list(o: { prefix: string }): Promise<Map<string, unknown>> };
export type Controllo = { chi: 'pc' | 'tablet'; ordini: Ordine[]; ferma: string[]; sonno?: Sonno; sveglia?: Sveglia; pc: boolean; avviso?: Avviso };
/** Chiesto di sospendersi, ma il PC è rimasto acceso: chi l'ha chiesto dalla chat deve saperlo, una volta. */
function nonTorna(s: Sonno | undefined, chi: 'pc' | 'tablet', ordini: number, ora: number): Avviso | undefined {
  if (!s?.chat || s.avvisato || s.da === 'resta') return undefined;
  if (!s.esito) return ora - s.quando > SONNO_VALE ? 'muto' : undefined;
  if (chi !== 'pc') return undefined;
  if (s.esito === 'lavora') return ora - s.quando > LUNGO ? 'lungo' : undefined;
  const da = ora - (s.detto || 0);
  return s.esito === 'sospendo' && !ordini && da > RIACCESO[0] && da < RIACCESO[1] ? 'riacceso' : undefined;
}
/** Un giro del PC o del tablet, in una chiamata sola: lo fanno migliaia di volte al giorno. null = chiave sbagliata. */
export async function controllo(m: Magazzino, impronta: string, ora: number): Promise<Controllo | null> {
  const chiavi = (await m.get(K.chiavi)) as { pc: string; tablet: string } | undefined;
  const chi = !chiavi ? null : timingSafeEqual(impronta, chiavi.pc) ? 'pc' : timingSafeEqual(impronta, chiavi.tablet) ? 'tablet' : null;
  if (!chi) return null;
  const prima = ((await m.get(`${K.visto}tablet`)) as number | undefined) || 0;
  await m.put(K.visto + chi, ora);
  const ordini = [...(await m.list({ prefix: K.attesa })).values()] as Ordine[];
  const ferma = chi === 'pc' ? [...(await m.list({ prefix: K.ferma })).keys()].map((k) => k.slice(K.ferma.length)) : [];
  // «resta acceso» vale anche in ritardo: non spegne niente
  const sonno = (await m.get(K.sonno)) as Sonno | undefined, fresco = sonno && (sonno.da === 'resta' || ora - sonno.quando < SONNO_VALE) ? sonno : undefined;
  // il tablet torna dopo un silenzio: chiama il PC da adesso, non da quando è stato chiesto. Solo la prima volta: i buchi dopo non azzerano il conto
  if (chi === 'tablet' && ora - prima > TABLET_ATTIVO) {
    for (const { chiave, r } of await aperte(m, ordini, ora)) if (prima <= r.quando) await m.put(chiave, { ...r, chiamato: ora });
  }
  const chiesta = (await m.get(K.sveglia)) as Sveglia | undefined, sveglia = chiesta && !chiesta.preso && ora - chiesta.quando < SVEGLIA_VALE ? chiesta : undefined;
  // riacceso con /sveglia: è quello che voleva
  const voluto = chiesta && chiesta.quando > (sonno?.quando || 0) ? 1 : 0;
  const avviso = nonTorna(sonno, chi, ordini.length + voluto, ora);
  // al PC si dice una volta sola
  const preso = chi === 'pc' && fresco && !fresco.preso;
  if (sonno && (preso || avviso)) await m.put(K.sonno, { ...sonno, ...(preso ? { preso } : {}), ...(avviso ? { avvisato: true } : {}) } satisfies Sonno);
  const visto = ((await m.get(`${K.visto}pc`)) as number | undefined) || 0;
  return { chi, ordini: ordini.sort((a, b) => a.quando - b.quando), ferma, pc: ora - visto < PC_ACCESO, ...(fresco && (chi === 'tablet' || !fresco.preso) ? { sonno: fresco } : {}), ...(sveglia ? { sveglia } : {}), ...(avviso ? { avviso } : {}) };
}

/** Il PC è acceso adesso? (📤 Pubblica: se sì il testo lo scrive Ollama) */
export const pcAcceso = async (leggi: (k: string) => Promise<number | undefined>, ora: number) => ora - ((await leggi(`${K.visto}pc`)) || 0) < PC_ACCESO;
/** Le richieste che aspettano ancora che il PC si accenda. */
async function aperte(m: Magazzino, ordini: Ordine[], ora: number): Promise<{ chiave: string; r: Scheda | Sveglia }[]> {
  const v = (await m.get(K.sveglia)) as Sveglia | undefined;
  const r: { chiave: string; r: Scheda | Sveglia }[] = v && !v.preso && ora - v.quando < SVEGLIA_VALE ? [{ chiave: K.sveglia, r: v }] : [];
  for (const o of ordini) {
    const s = (await m.get(K.scheda + o.id)) as Scheda | undefined;
    if (s?.stato === 'attesa') r.push({ chiave: K.scheda + o.id, r: s });
  }
  return r;
}
const nonSiSveglia = (ms: number) => `Il PC non si sveglia: il tablet lo chiama da ${Math.round(ms / MINUTO)} minuti. Forse è spento, bloccato o fermo al PIN dopo un riavvio.`;

/** Il giro della sorveglianza, ogni minuto: cosa c'è da dire. Un PC a riposo a cui nessuno ha chiesto niente non conta.
 *  Se è tutto a posto legge e basta: scrive solo quando qualcosa cambia. */
export async function guardia(m: Magazzino, chats: string[], ora: number): Promise<Allarme[]> {
  if (!(await m.get(K.chiavi))) return [];
  const visto = (chi: string) => m.get(K.visto + chi) as Promise<number | undefined>;
  const [pc = 0, tablet = 0] = [await visto('pc'), await visto('tablet')];
  const allarmi: Allarme[] = [];
  if (ora - pc >= PC_ACCESO) {
    const ordini = [...(await m.list({ prefix: K.attesa })).values()] as Ordine[];
    for (const { chiave, r } of await aperte(m, ordini, ora)) {
      const da = ora - (r.chiamato || r.quando), partito = tablet > r.quando;
      if (da < GUARDIA_DOPO || r.avvisato || (!partito && r.muto)) continue;
      const testa = 'titolo' in r ? `⚠️ <b>${esc(r.titolo)}</b>\n` : '⚠️ ';
      const resta = 'titolo' in r ? '\nL\'ordine resta qui: parte appena il PC si accende.' : partito ? '' : `\nSe torna entro ${SVEGLIA_VALE / MINUTO} minuti dalla richiesta lo chiama, se no rimanda /sveglia.`;
      const testo = !partito ? `Il segnale per accendere il PC non è partito: il tablet di casa non risponde${tablet ? ` · visto ${fa(ora - tablet)}` : ''}.`
        : ora - tablet < TABLET_ATTIVO ? nonSiSveglia(da) : `Il PC non si sveglia: il tablet l'ha chiamato, poi ha smesso di rispondere · visto ${fa(ora - tablet)}.`;
      allarmi.push({ cosa: partito ? 'non_sveglia' : 'non_partito', chat: r.chat, testo: testa + testo + resta, chiave, quando: r.quando });
    }
  }
  if (!tablet) return allarmi; // mai collegato
  const s = (await m.get(K.silenzio)) as Silenzio | undefined;
  if (ora - tablet < TABLET_ATTIVO) {
    if (s && !s.torna) await m.put(K.silenzio, { ...s, torna: ora } satisfies Silenzio);
    else if (s?.torna && ora - s.torna >= TORNATO_DOPO) allarmi.push(...s.detto.map((chat): Allarme => ({ cosa: 'tornato', chat, testo: '🟢 Il tablet di casa è tornato: /sveglia funziona di nuovo.' })));
    return allarmi;
  }
  if (s?.torna) await m.put(K.silenzio, { detto: s.detto } satisfies Silenzio);
  if (ora - tablet < MUTO_DOPO) return allarmi;
  // chi ha appena saputo che il segnale non è partito sa già che il tablet tace
  const sa = [...(s?.detto || []), ...allarmi.filter((a) => a.cosa === 'non_partito').map((a) => a.chat)];
  allarmi.push(...chats.filter((c) => !sa.includes(c)).map((chat): Allarme => ({ cosa: 'muto', chat, testo: `⚠️ Il tablet di casa non risponde · visto ${fa(ora - tablet)}.\nFinché tace, il PC non si può svegliare da qui. Ti scrivo quando torna.` })));
  return allarmi;
}
/** Il messaggio è arrivato. Rilegge prima di scrivere: intanto il PC può aver risposto, o la richiesta può essere cambiata. */
export async function segna(m: Magazzino, a: Allarme): Promise<void> {
  if (a.chiave) {
    const r = (await m.get(a.chiave)) as Scheda | Sveglia | undefined;
    if (r?.quando === a.quando) await m.put(a.chiave, { ...r, ...(a.cosa === 'non_partito' ? { muto: true } : { avvisato: true }) });
  }
  if (a.cosa === 'non_sveglia') return;
  const s = (await m.get(K.silenzio)) as Silenzio | undefined, altri = (s?.detto || []).filter((c) => c !== a.chat);
  if (a.cosa !== 'tornato') await m.put(K.silenzio, { ...s, detto: [...altri, a.chat] } satisfies Silenzio);
  else if (altri.length) await m.put(K.silenzio, { ...s, detto: altri } satisfies Silenzio);
  else await m.delete(K.silenzio);
}
/** Dal cron. Un messaggio che Telegram non prende non si segna: ci riprova il giro dopo. */
export async function sorveglia(d: DepsPc): Promise<void> {
  for (const a of await d.guardia()) {
    const id = await d.invia(a.chat, { testo: a.testo }).catch((e) => { console.error(e); return undefined; });
    if (id) await d.segna(a);
  }
}

// ---------- schermate ----------
async function presenza(d: DepsPc) {
  const [pc = 0, tablet = 0] = await Promise.all([d.leggi<number>(`${K.visto}pc`), d.leggi<number>(`${K.visto}tablet`)]);
  const ora = d.adesso();
  return {
    pc: ora - pc < PC_ACCESO, tablet: ora - tablet < TABLET_ATTIVO,
    rigaPc: ora - pc < PC_ACCESO ? '🟢 PC acceso' : `🌙 PC a riposo${pc ? ` · visto ${fa(ora - pc)}` : ''}`,
    rigaTablet: ora - tablet < TABLET_ATTIVO ? '🟢 Tablet in ascolto' : `⚠️ Il tablet non risponde${tablet ? ` · visto ${fa(ora - tablet)}` : ''}`,
  };
}

const TASTI_VIDEO = (id: string) => [[tasto('✅ Approva', `pc:ok:${id}`, 'success'), tasto('✏️ Modifica', `pc:m:${id}`)]];
const TASTI_CARD = (id: string) => [[tasto('⛔ Ferma', `pc:x:${id}`, 'danger')]];
const DORMI = tasto('😴 Sospendi il PC', 'pc:dormi'), RESTA = tasto('☀️ Resta acceso', 'pc:resta'), SUBITO = tasto('😴 Sospendi subito', 'pc:subito');
const SVEGLIA = tasto('⏰ Sveglia il PC', 'pc:sveglia');
async function schermoPc(d: DepsPc, info: InfoPc): Promise<Schermo> {
  const p = await presenza(d);
  const aperti = Object.values(await d.elenco<Scheda>(K.scheda)).filter((s) => APERTI.includes(s.stato));
  const aspetta = p.pc && (await d.leggi<Sonno>(K.sonno))?.esito === 'lavora';
  return {
    testo: [
      '🖥 <b>Monta sul PC</b>', p.rigaPc, ...(aspetta ? ['😴 Si sospende appena ha finito'] : []), p.rigaTablet,
      ...(aperti.length ? ['', ...aperti.map((s) => `⚙️ <b>${esc(s.titolo)}</b> · ${s.stato === 'attesa' ? 'aspetta il PC' : 'in lavorazione'}`)] : []),
      '', 'Scegli la cartella di <code>05 · Archivio</code>, o scrivimi il nome: la monto in DaVinci.',
      '<i>Anche tutto insieme: <code>bottiglia, 45 secondi, punta sul prezzo</code></i>',
    ].join('\n'),
    tasti: [...righe(info.cartelle.slice(0, 8).map((c, i) => tasto(`📁 ${c.slice(0, 40)}`, `pc:f:${i}`)), 2), [!p.pc ? SVEGLIA : aspetta ? RESTA : DORMI], [tasto('🔄 Aggiorna', 'pc'), tasto('🔑 Ricollega', 'pc:collega')], [d.menu]],
  };
}

function schermoVia(d: DepsPc, a: AttesaPc, info: InfoPc): Schermo {
  const nome = (id: string) => info.stili.find((s) => s.id === id)?.nome || id;
  const base = (v: string) => `${v} <i>(se non l'hai scritto)</i>`;
  return {
    testo: [
      `🖥 <b>${esc(titoloDi(a.testo || ''))}</b>`, 'Controlla e avvia.', '',
      ...(a.testo !== titoloDi(a.testo || '') ? [`✍️ ${esc(a.testo)}`] : []),
      `🎨 ${a.stile ? esc(nome(a.stile)) : base(esc(nome(info.stile)))}`,
      `⏱ ${a.durata_s === undefined ? base(durata(info.durata_s)) : durata(a.durata_s)}`,
      ...(a.nota ? [`📝 ${esc(a.nota)}`] : []),
      '', '<i>Per aggiungere un\'indicazione, scrivimela.</i>',
    ].join('\n'),
    tasti: [
      [tasto('🚀 Avvia montaggio', 'pc:via', 'primary')],
      ...righe(info.stili.map((s, i) => tasto(`${s.id === a.stile ? '● ' : ''}${s.nome}`, `pc:s:${i}`)), 2),
      [tasto(`${a.durata_s === 0 ? '● ' : ''}Durata libera`, 'pc:d:0')],
      ...righe(DURATE.map((s) => tasto(`${s === a.durata_s ? '● ' : ''}${durata(s)}`, `pc:d:${s}`)), 2),
      [tasto('◀️ Indietro', 'pc'), tasto('✖️ Annulla', 'annulla')],
    ],
  };
}

const NON_COLLEGATO = (d: DepsPc): Schermo => ({
  testo: ['🖥 <b>Monta sul PC</b>', 'Il PC non è ancora collegato.', '', 'Tocca 🔑 e scrivi il codice nel programma <b>Ultra montaggio</b>, in Impostazioni.'].join('\n'),
  tasti: [[tasto('🔑 Collega il PC', 'pc:collega', 'primary')], [d.menu]],
});

async function apri(d: DepsPc, chat: string, msg?: number) {
  const info = await d.leggi<InfoPc>(K.info);
  if (!info) return d.mostra(chat, NON_COLLEGATO(d), msg);
  const id = await d.mostra(chat, await schermoPc(d, info), msg);
  await d.scrivi(kAttesaChat(chat), { tipo: 'pc', elenco: info.cartelle.slice(0, 8), msg: id } satisfies AttesaPc);
}

async function proponi(d: DepsPc, chat: string, a: AttesaPc, msg?: number) {
  const info = await d.leggi<InfoPc>(K.info);
  if (!info) return d.mostra(chat, NON_COLLEGATO(d), msg);
  const id = await d.mostra(chat, schermoVia(d, a, info), msg);
  await d.scrivi(kAttesaChat(chat), { ...a, msg: id } satisfies AttesaPc);
}

// ---------- ordini ----------
async function ordina(d: DepsPc, chat: string, o: Omit<Ordine, 'id' | 'quando'>, titolo: string, msg?: number) {
  const ora = d.adesso(), ordine: Ordine = { ...o, id: idNuovo(ora), quando: ora };
  // le schede e i messaggi vecchi se ne vanno da soli
  for (const prefisso of [K.scheda, K.msg]) {
    for (const [k, v] of Object.entries(await d.elenco<{ quando: number }>(prefisso))) if (ora - v.quando > 30 * GIORNO) await d.cancella(k);
  }
  const p = await presenza(d);
  const come = p.pc ? '🟢 Il PC è acceso: comincio.' : p.tablet ? '⏰ Il tablet sveglia il PC.' : `${p.rigaTablet}\nL'ordine resta qui: parte appena il PC si accende.`;
  const id = await d.mostra(chat, { testo: `🖥 <b>${esc(titolo)}</b>\n${come}`, tasti: TASTI_CARD(ordine.id) }, msg);
  await d.scrivi(K.scheda + ordine.id, { chat, msg: id, titolo, stato: 'attesa', quando: ora } satisfies Scheda);
  if (id) await d.scrivi(`${K.msg}${chat}:${id}`, { id: ordine.id, quando: ora });
  // per ultimo: da qui il tablet e il PC lo vedono, e la scheda deve esserci già
  await d.scrivi(K.attesa + ordine.id, ordine);
}

/** /pc, e /pc bottiglia, 45 secondi */
export async function comandoPc(d: DepsPc, chat: string, testo: string) {
  return testo ? proponi(d, chat, { tipo: 'pc', elenco: [], testo }) : apri(d, chat);
}

/** /sveglia e ⏰: il PC si accende senza montare niente, per entrarci da remoto. */
export async function comandoSveglia(d: DepsPc, chat: string) {
  if (!(await d.leggi(K.info))) return d.invia(chat, NON_COLLEGATO(d));
  // vale l'ultima cosa chiesta: un «sospendi» che il PC non ha ancora letto non conta più
  const sonno = await d.leggi<Sonno>(K.sonno);
  if (sonno && !sonno.preso) await d.cancella(K.sonno);
  const p = await presenza(d);
  const come = p.pc ? '🟢 Il PC è acceso: gli chiedo di restarci…' : p.tablet ? '⏰ Il tablet sveglia il PC…' : `${p.rigaTablet}\nSenza il tablet il PC non si sveglia: lo chiama se torna entro ${SVEGLIA_VALE / MINUTO} minuti.`;
  const id = await d.invia(chat, { testo: come }, true);
  return d.scrivi(K.sveglia, { quando: d.adesso(), chat, msg: id } satisfies Sveglia);
}

/** /sospendi e 😴: il PC si sospende, o lo fa appena ha finito. */
export async function comandoSospendi(d: DepsPc, chat: string) {
  if (!(await d.leggi(K.info))) return d.invia(chat, NON_COLLEGATO(d));
  await d.cancella(K.sveglia);
  const p = await presenza(d);
  if (!p.pc) return d.invia(chat, { testo: `${p.rigaPc}\nNon c'è niente da sospendere.` });
  const prima = await d.leggi<Sonno>(K.sonno);
  if (prima?.chat && prima.esito === 'lavora') await d.togliTasti(prima.chat, prima.msg);
  const id = await d.invia(chat, { testo: '🌙 Chiedo al PC di sospendersi…' }, true);
  return d.scrivi(K.sonno, { quando: d.adesso(), da: 'bot', chat, msg: id } satisfies Sonno);
}

/** Testo scritto mentre è aperta la schermata: la cartella, poi le indicazioni. */
export async function testoPc(d: DepsPc, chat: string, a: AttesaPc, testo: string) {
  if (a.cambia) {
    await d.cancella(kAttesaChat(chat));
    await d.togliTasti(chat, a.msg);
    return cambia(d, chat, a.cambia, testo);
  }
  return proponi(d, chat, a.testo ? { ...a, nota: [a.nota, testo].filter(Boolean).join('. ').slice(0, 600) } : { ...a, testo: testo.slice(0, 300) });
}

/** Risposta al messaggio di un video montato sul PC: è una modifica a quel video. true = era una di queste. */
export async function rispostaPc(d: DepsPc, chat: string, msg: number, testo: string): Promise<boolean> {
  const legato = await d.leggi<{ id: string }>(`${K.msg}${chat}:${msg}`);
  if (!legato) return false;
  await cambia(d, chat, legato.id, testo);
  return true;
}
async function cambia(d: DepsPc, chat: string, id: string, testo: string) {
  const scheda = await d.leggi<Scheda>(K.scheda + id);
  await ordina(d, chat, { tipo: 'cambia', testo: '', nota: testo.slice(0, 600), di: id }, scheda?.titolo || 'Video');
}

export async function tastoPc(d: DepsPc, chat: string, data: string, msg: number | undefined, avviso: (t?: string) => Promise<unknown>) {
  const [, cosa, valore = ''] = data.split(':');
  if (!cosa) { await avviso(); return apri(d, chat, msg); }
  if (cosa === 'collega') {
    await avviso();
    const codice = String(crypto.getRandomValues(new Uint32Array(1))[0] % 100_000_000).padStart(8, '0');
    await d.scrivi(K.codice, { impronta: await sha256Hex(codice), scade: d.adesso() + 10 * MINUTO, sbagliati: 0 });
    return d.mostra(chat, {
      testo: `🔑 <b>Codice per il PC</b>\n\n<code>${codice}</code>\n\nSul PC: Ultra montaggio → Impostazioni → Bot del regista. Vale 10 minuti e una volta sola.\n<i>Un PC già collegato si scollega.</i>`,
      tasti: [[tasto('◀️ Indietro', 'pc'), d.menu]],
    }, msg);
  }
  if (cosa === 'x') {
    const scheda = await d.leggi<Scheda>(K.scheda + valore);
    if (!scheda || !APERTI.includes(scheda.stato)) return avviso('È già finito');
    if (scheda.stato === 'attesa') {
      await d.cancella(K.attesa + valore);
      await d.scrivi(K.scheda + valore, { ...scheda, stato: 'annullato' } satisfies Scheda);
      await avviso('Annullato');
      return d.mostra(chat, { testo: `🖥 <b>${esc(scheda.titolo)}</b>\n✖️ Annullato.` }, msg);
    }
    await d.scrivi(K.ferma + valore, true);
    return avviso('Lo fermo appena finisce questo passaggio');
  }
  if (cosa === 'r') {
    const scheda = await d.leggi<Scheda>(K.scheda + valore);
    if (!scheda) return avviso('Questo video non c\'è più');
    await avviso('Riprovo');
    return ordina(d, chat, { tipo: 'riprova', testo: '', di: valore }, scheda.titolo);
  }
  // ✅ sotto il video: va bene così, il PC può dormire
  if (cosa === 'ok') {
    const titolo = esc((await d.leggi<Scheda>(K.scheda + valore))?.titolo || 'Video');
    await avviso('Approvato');
    await d.togliTasti(chat, msg);
    const acceso = (await presenza(d)).pc;
    const id = await d.invia(chat, { testo: `✅ <b>${titolo}</b> approvato.\n${acceso ? '🌙 Chiedo al PC di sospendersi…' : '🌙 Il PC è già a riposo.'}` }, true);
    if (acceso) await d.scrivi(K.sonno, { quando: d.adesso(), da: 'approva', chat, msg: id, titolo } satisfies Sonno);
    return undefined;
  }
  if (cosa === 'dormi') { await avviso(); return comandoSospendi(d, chat); }
  if (cosa === 'sveglia') { await avviso(); return comandoSveglia(d, chat); }
  // ripensamenti mentre il PC aspetta di aver finito
  if (cosa === 'resta' || cosa === 'subito') {
    const s = await d.leggi<Sonno>(K.sonno);
    if (s?.esito !== 'lavora' || !(await presenza(d)).pc) return avviso('Non sta più aspettando');
    await avviso(cosa === 'resta' ? 'Dico al PC di restare acceso' : 'Lo sospendo adesso');
    if (msg !== s.msg) await d.togliTasti(chat, msg);
    return d.scrivi(K.sonno, { quando: d.adesso(), da: cosa, chat: s.chat || chat, msg: s.msg, titolo: s.titolo } satisfies Sonno);
  }
  if (cosa === 'm') {
    await avviso();
    const titolo = esc((await d.leggi<Scheda>(K.scheda + valore))?.titolo || 'Video');
    const id = await d.invia(chat, { testo: `✏️ <b>${titolo}</b>\nScrivimi cosa cambiare, per esempio: <i>togli il prezzo</i>.`, tasti: [[tasto('✖️ Annulla', 'annulla')]] });
    return d.scrivi(kAttesaChat(chat), { tipo: 'pc', elenco: [], cambia: valore, msg: id } satisfies AttesaPc);
  }
  const a = await d.leggi<AttesaPc>(kAttesaChat(chat));
  if (a?.tipo !== 'pc') { await avviso('Ricominciamo'); return apri(d, chat, msg); }
  if (cosa === 'f') {
    const testo = a.elenco[Number(valore)];
    await avviso(testo ? undefined : 'Cartella non trovata');
    return testo ? proponi(d, chat, { ...a, testo }, msg) : apri(d, chat, msg);
  }
  if (!a.testo) { await avviso(); return apri(d, chat, msg); }
  if (cosa === 's' || cosa === 'd') {
    await avviso();
    const stile = (await d.leggi<InfoPc>(K.info))?.stili[Number(valore)]?.id;
    // lo stesso tasto una seconda volta toglie la scelta
    const scelta = cosa === 's' ? { stile: stile === a.stile ? undefined : stile } : { durata_s: Number(valore) === a.durata_s ? undefined : Number(valore) };
    return proponi(d, chat, { ...a, ...scelta }, msg);
  }
  if (cosa === 'via') {
    await avviso('Via');
    await d.cancella(kAttesaChat(chat));
    return ordina(d, chat, { tipo: 'nuovo', testo: a.testo, stile: a.stile, durata_s: a.durata_s, nota: a.nota }, titoloDi(a.testo), msg);
  }
  return avviso();
}

// ---------- quello che chiedono il PC e il tablet ----------
const no = () => new Response('no', { status: 401 });

async function collega(req: Request, d: DepsPc): Promise<Response> {
  const c = await d.leggi<{ impronta: string; scade: number; sbagliati: number }>(K.codice);
  if (!c || c.scade < d.adesso() || c.sbagliati >= 5) return no();
  const { codice } = (await req.json().catch(() => ({}))) as { codice?: string };
  if (!timingSafeEqual(await sha256Hex(String(codice || '')), c.impronta)) {
    await d.scrivi(K.codice, { ...c, sbagliati: c.sbagliati + 1 });
    return no();
  }
  await d.cancella(K.codice);
  const pc = chiaveNuova(), tablet = chiaveNuova();
  await d.scrivi(K.chiavi, { pc: await sha256Hex(pc), tablet: await sha256Hex(tablet) });
  for (const chat of d.chats) await d.invia(chat, { testo: '🔗 <b>PC collegato</b>\nDa adesso puoi montare da qui, anche mentre dorme.', tasti: [[tasto('🖥 Monta sul PC', 'pc')]] });
  return Response.json({ pc, tablet });
}

function cardDi(n: NotiziaPc, s: Scheda): string {
  const piene = Math.round(Math.min(1, Math.max(0, Number(n.quota) || 0)) * 10);
  const riga = n.stato === 'fatto' ? '✅ Pronto, in <code>29 - Ultra montaggio</code>.'
    : n.stato === 'annullato' ? `✖️ ${esc(n.messaggio || 'Annullato')}`
      : n.stato === 'errore' ? '⚠️ Non ci sono riuscito.'
        : n.stato === 'in_corso' ? `${'▰'.repeat(piene)}${'▱'.repeat(10 - piene)}  ${esc(n.messaggio)}` : `📂 ${esc(n.messaggio)}`;
  return `🖥 <b>${esc(s.titolo)}</b>\n${riga}`;
}

async function notizia(d: DepsPc, n: NotiziaPc): Promise<Response> {
  const id = String(n.ordine || ''), s = await d.leggi<Scheda>(K.scheda + id);
  if (!s || !n.stato || ![...APERTI, 'fatto', 'errore', 'annullato'].includes(n.stato) || n.stato === 'attesa') return new Response('ordine sconosciuto', { status: 404 });
  // annullato qui mentre il PC lo stava prendendo: si ferma anche là
  if (s.stato === 'annullato' && n.stato !== 'annullato') { await d.cancella(K.attesa + id); return Response.json({ ferma: true }); }
  const aperto = APERTI.includes(n.stato);
  const nuova: Scheda = { ...s, stato: n.stato, titolo: String(n.titolo || s.titolo).slice(0, 80) };
  nuova.msg = await d.mostra(s.chat, { testo: cardDi(n, nuova), tasti: aperto ? TASTI_CARD(id) : [] }, s.msg);
  await d.scrivi(K.scheda + id, nuova);
  if (nuova.msg && nuova.msg !== s.msg) await d.scrivi(`${K.msg}${s.chat}:${nuova.msg}`, { id, quando: d.adesso() });
  // finché cerca i file su Drive l'ordine resta da prendere: se il PC si spegne, si ricomincia
  if (n.stato !== 'cerco') await d.cancella(K.attesa + id);
  if (!aperto) await d.cancella(K.ferma + id);
  const parole = n.stato === 'errore' ? { testo: `⚠️ <b>${esc(nuova.titolo)}</b>\n${esc(n.messaggio)}${n.rimedio ? `\n${esc(n.rimedio)}` : ''}`, tasti: [[tasto('🔁 Riprova', `pc:r:${id}`)]] }
    : n.stato === 'fatto' && n.senza_video ? { testo: `✅ <b>${esc(nuova.titolo)}</b>\n${esc(n.senza_video)}`, tasti: TASTI_VIDEO(id) } : null;
  if (parole) {
    const msg = await d.invia(s.chat, parole);
    if (msg) await d.scrivi(`${K.msg}${s.chat}:${msg}`, { id, quando: d.adesso() });
  }
  return Response.json({ ferma: false });
}

const ESITI: Record<Esito, string> = {
  sospendo: '🌙 PC sospeso.', lavora: '⚙️ Il PC ha ancora un video da montare: lo sospendo appena finisce.',
  in_uso: '🖱 Qualcuno sta usando il PC: lo lascio acceso.', errore: '⚠️ Windows non sospende il PC: resta acceso.',
  resta: '☀️ Il PC resta acceso.',
};
const EDIT = '⚙️ Il PC sta lavorando fuori da Ultra, per esempio a un edit in Resolve: lo sospendo quando è fermo da 10 minuti.';
const AVVISI: Record<Avviso, Schermo> = {
  muto: { testo: '⚠️ Il PC non ha risposto: può essere ancora acceso.', tasti: [[tasto('🔁 Riprova', 'pc:dormi')]] },
  riacceso: { testo: '⚠️ Il PC risulta di nuovo acceso.', tasti: [[tasto('😴 Sospendi di nuovo', 'pc:dormi')]] },
  lungo: { testo: '⚠️ Il PC è ancora acceso: lavora da più di tre ore, e lo sospendo quando finisce.', tasti: [[RESTA], [SUBITO]] },
};
/** Il PC dice com'è andata. Dopo «lavora» lo ridice alla fine. */
async function sospeso(d: DepsPc, esito: unknown, perche?: string): Promise<Response> {
  if (typeof esito !== 'string' || !(esito in ESITI)) return new Response('esito sconosciuto', { status: 400 });
  const s = await d.leggi<Sonno>(K.sonno);
  if (!s) return Response.json({ ok: true });
  await d.scrivi(K.sonno, { ...s, preso: true, esito: esito as Esito, detto: d.adesso() } satisfies Sonno);
  // da adesso non è più acceso, senza aspettare che smetta di farsi vivo
  if (esito === 'sospendo') await d.scrivi(`${K.visto}pc`, d.adesso() - PC_ACCESO);
  if (!s.chat) return Response.json({ ok: true });
  const riga = esito === 'lavora' && perche === 'edit' ? EDIT : ESITI[esito as Esito];
  // ha aspettato la fine: la conferma è un messaggio nuovo, che fa suonare il telefono
  if (esito === 'sospendo' && s.esito === 'lavora' && s.da === 'bot') {
    await d.togliTasti(s.chat, s.msg);
    await d.invia(s.chat, { testo: riga });
  } else {
    const tasti = esito !== 'lavora' ? [] : perche === 'edit' ? [[RESTA], [SUBITO]] : [[RESTA]];
    await d.mostra(s.chat, { testo: s.titolo ? `✅ <b>${s.titolo}</b> approvato.\n${riga}` : riga, tasti }, s.msg);
  }
  return Response.json({ ok: true });
}

const DRIVE: Record<string, string> = {
  acceso: '🟢 Google Drive acceso.', avvio: '⏳ Google Drive era spento: lo sto riaccendendo.',
  riacceso: '🟢 Google Drive era spento: l\'ho riacceso.', no: '⚠️ Google Drive è spento e non si riaccende: aprilo da remoto.',
};
/** Il PC è sveglio e lo dice. Se ha dovuto riaccendere Drive, lo ridice alla fine. */
async function sveglio(d: DepsPc, n: { sveglia?: number; minuti?: number; drive?: string }): Promise<Response> {
  const s = await d.leggi<Sveglia>(K.sveglia), drive = DRIVE[String(n.drive)], minuti = Number(n.minuti);
  if (!drive || !(minuti > 0)) return new Response('notizia incompleta', { status: 400 });
  // nel frattempo l'ha chiesto di nuovo, o ha chiesto di sospenderlo
  if (!s || s.quando !== n.sveglia) return Response.json({ ok: true });
  await d.scrivi(K.sveglia, { ...s, preso: true } satisfies Sveglia);
  const testo = `☀️ Il PC è acceso, e per ${minuti} minuti non si riaddormenta.\n${drive}\n\nAltro tempo: /sveglia. Finito: /sospendi.`;
  // la prima risposta fa suonare il telefono: da adesso ci si può entrare
  if (s.preso) await d.mostra(s.chat, { testo }, s.msg);
  else {
    const id = await d.invia(s.chat, { testo });
    await d.scrivi(K.sveglia, { ...s, preso: true, msg: id } satisfies Sveglia);
  }
  return Response.json({ ok: true });
}

/** Le strade /pc/… del Worker. */
export async function gestisciPc(req: Request, d: DepsPc): Promise<Response> {
  const url = new URL(req.url), strada = `${req.method} ${url.pathname}`;
  if (strada === 'POST /pc/collega') return collega(req, d);
  const giro = await d.controllo(await sha256Hex(req.headers.get('x-ultra-chiave') || ''));
  if (!giro) return no();
  if (giro.avviso) {
    const s = await d.leggi<Sonno>(K.sonno);
    if (s?.chat) await d.invia(s.chat, AVVISI[giro.avviso]);
  }
  if (strada === 'GET /pc/sveglia') {
    for (const o of giro.ordini.filter((x) => d.adesso() - x.quando > AVVISO_DOPO)) {
      const s = await d.leggi<Scheda>(K.scheda + o.id);
      const da = d.adesso() - (s?.chiamato || o.quando);
      if (!s || s.stato !== 'attesa' || s.avvisato || da <= AVVISO_DOPO) continue;
      await d.scrivi(K.scheda + o.id, { ...s, avvisato: true } satisfies Scheda);
      await d.invia(s.chat, { testo: `⚠️ <b>${esc(s.titolo)}</b>\n${nonSiSveglia(da)}\nL'ordine resta qui.`, tasti: TASTI_CARD(o.id) });
    }
    const v = giro.sveglia, da = d.adesso() - (v?.chiamato || v?.quando || 0);
    if (v && !v.avvisato && da > AVVISO_DOPO) {
      await d.scrivi(K.sveglia, { ...v, avvisato: true } satisfies Sveglia);
      await d.invia(v.chat, { testo: `⚠️ ${nonSiSveglia(da)}` });
    }
    return Response.json({ sveglia: giro.ordini.length > 0 || !!v, pc: giro.pc, sonno: giro.sonno?.esito ? ESITI[giro.sonno.esito] : null });
  }
  if (strada === 'POST /pc/sospendi') {
    if (giro.pc) await d.scrivi(K.sonno, { quando: d.adesso(), da: 'tablet' } satisfies Sonno);
    return Response.json({ pc: giro.pc });
  }
  // il tablet può solo sapere se svegliare il PC, e chiedergli di sospendersi
  if (giro.chi !== 'pc') return no();
  if (strada === 'GET /pc/ordini') return Response.json({ ordini: giro.ordini, ferma: giro.ferma, sospendi: giro.sonno && giro.sonno.da !== 'resta' ? giro.sonno.da : null, resta: giro.sonno?.da === 'resta', sveglia: giro.sveglia?.quando || null });
  if (strada === 'POST /pc/info') {
    const i = (await req.json().catch(() => ({}))) as Partial<InfoPc>;
    if (!Array.isArray(i.cartelle) || !Array.isArray(i.stili) || !i.stile || !(Number(i.durata_s ?? NaN) >= 0)) return new Response('informazioni incomplete', { status: 400 });
    await d.scrivi(K.info, { cartelle: i.cartelle.map(String).slice(0, 20), stili: i.stili.map((s) => ({ id: String(s.id), nome: String(s.nome) })).slice(0, 8), stile: String(i.stile), durata_s: Number(i.durata_s) } satisfies InfoPc);
    return Response.json({ ok: true });
  }
  if (strada === 'POST /pc/sospeso') {
    const { esito, perche } = (await req.json().catch(() => ({}))) as { esito?: string; perche?: string };
    return sospeso(d, esito, perche);
  }
  if (strada === 'POST /pc/sveglio') return sveglio(d, (await req.json().catch(() => ({}))) as { sveglia?: number; minuti?: number; drive?: string });
  if (strada === 'POST /pc/pronto') { await d.videoNuovo(); return Response.json({ ok: true }); }
  if (strada === 'POST /pc/stato') return notizia(d, (await req.json().catch(() => ({}))) as NotiziaPc);
  if (strada === 'POST /pc/video') {
    const id = url.searchParams.get('ordine') || '', s = await d.leggi<Scheda>(K.scheda + id);
    if (!s) return new Response('ordine sconosciuto', { status: 404 });
    const r = await d.video(s.chat, req, TASTI_VIDEO(id));
    if (!r.ok || !r.result) return new Response(`Telegram: ${r.description || 'non risponde'}`, { status: 502 });
    await d.scrivi(`${K.msg}${s.chat}:${r.result.message_id}`, { id, quando: d.adesso() });
    return Response.json({ ok: true });
  }
  return new Response('non esiste', { status: 404 });
}
