// 🗓 Coda di pubblicazione (30/12): Denis approva più video in una volta, il cron del bot (ogni minuto) li fa uscire nei giorni e negli orari scelti.
// La coda sta qui, non in Buffer: ogni uscita è un giro normale di pubblica.yml, col registro su Drive che evita i doppioni.
// Un video con prodotto: Instagram e YouTube escono da soli, TikTok aspetta il tocco di Denis, che deve collegare subito il prodotto nell'app.
import { FUSO } from './orari';
import { aCoppie, ANNULLA, errore, esc, fondo, MENU, pagina, tasto, titolo, tronca, type Button, type Schermo } from './ui';

export type ModoCoda = 'diretto' | 'prodotto';
/** prova: come esce il Reel, fissato all'approvazione. partito: il giro è stato avviato. aspetta: manca solo TikTok, lo avvia Denis */
export type Voce = { runId: string; nome: string; chat: string; quando: number; modo?: ModoCoda; prova: string; partito?: number; aspetta?: boolean };
export type Orari = { giorni: number[]; ore: string[] }; // giorni: 1 = lunedì … 7 = domenica
export type AttesaCoda = { tipo: 'coda'; runId: string; msg?: number };
type Scelto = { runId: string; modo?: ModoCoda };
type Bozza = { scelti: Scelto[]; piano?: number[]; pagina?: number };
export type Dove = { ig: boolean; yt: boolean; tt: boolean };
export type VideoCoda = { runId: string; nome: string; didascalia: boolean };
export type DepsCoda = {
  leggi<T>(k: string): Promise<T | undefined>;
  scrivi(k: string, v: unknown): Promise<unknown>;
  cancella(k: string): Promise<unknown>;
  /** mette (o sostituisce) e toglie in un colpo solo: la memoria non lascia passare altro in mezzo */
  cambia(metti: Voce[], togli?: string[]): Promise<Voce[]>;
  prendi(): Promise<Presi>;
  invia(chat: string, s: Schermo): Promise<number | undefined>;
  mostra(chat: string, s: Schermo, msg?: number): Promise<number | undefined>;
  /** video finiti, non pubblicati, dal più recente */
  video(): Promise<VideoCoda[]>;
  /** dove uscirebbe adesso; null = non si può più pubblicare (tolto, già uscito) */
  dove(runId: string): Promise<(Dove & { nome: string }) | null>;
  /** TikTok esce davvero (Buffer): si sceglie tra normale e con prodotto */
  ttDiretto(): Promise<boolean>;
  prova(): Promise<string>;
  /** avvia pubblica.yml: '' = partito, se no il motivo. Una caduta di rete lancia un errore */
  pubblica(v: Voce, parte: 'tutto' | 'senza-tiktok' | 'tiktok', msg?: number): Promise<string>;
  /** un giro di cui non si è saputo più niente: il video torna pubblicabile */
  sblocca(runId: string): Promise<unknown>;
  adesso(): number;
};

const MIN = 60_000;
/** TARDI: oltre, un video non esce più da solo a un'ora che Denis non ha scelto. SPARITO: un giro di pubblicazione dura al massimo 45 minuti. */
export const TARDI = 30 * MIN, SPARITO = 90 * MIN;
const ANTICIPO = 10 * MIN, VICINI = 10 * MIN, PER_PAGINA = 8;
export const ORARI_BASE: Orari = { giorni: [1, 2, 3, 4, 5], ore: ['18:30'] }; // 5 Reel a settimana, nella finestra 18:00–19:00
const ORE = ['12:30', '13:00', '17:30', '18:00', '18:30', '19:00', '20:30', '21:00'];
const GIORNI = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
const K_CODA = 'coda', K_ORARI = 'coda:orari', kBozza = (chat: string) => `coda:bozza:${chat}`, kAttesa = (chat: string) => `attesa:${chat}`;

// ---------- memoria: dentro l'oggetto durevole, dove nessun'altra richiesta si infila tra lettura e scrittura ----------
type Archivio = { get(k: string): Promise<unknown>; put(k: string, v: unknown): Promise<unknown> };
export type Presi = { escono: Voce[]; tardi: Voce[]; spariti: Voce[] };
const tutte = async (s: Archivio) => ((await s.get(K_CODA)) as Voce[] | undefined) || [];
export async function cambiaCoda(s: Archivio, metti: Voce[], togli: string[] = []): Promise<Voce[]> {
  const prima = await tutte(s), via = new Set([...togli, ...metti.map((v) => v.runId)]);
  const dopo = [...prima.filter((v) => !via.has(v.runId)), ...metti].sort((a, b) => a.quando - b.quando);
  if (metti.length || dopo.length !== prima.length) await s.put(K_CODA, dopo);
  return dopo;
}
/** Quello che tocca adesso, segnato PRIMA di partire: due giri del cron sovrapposti non lo prendono due volte. */
export async function prendiCoda(s: Archivio, ora: number): Promise<Presi> {
  const coda = await tutte(s), r: Presi = { escono: [], tardi: [], spariti: [] }, resta: Voce[] = [];
  for (const v of coda) {
    if (v.aspetta || (v.partito ? ora - v.partito < SPARITO : v.quando > ora)) resta.push(v);
    else if (v.partito) r.spariti.push(v);
    else if (ora - v.quando > TARDI) r.tardi.push(v);
    else { r.escono.push(v); resta.push({ ...v, partito: ora }); }
  }
  if (r.escono.length || r.tardi.length || r.spariti.length) await s.put(K_CODA, resta);
  return r;
}

// ---------- ore di Roma ----------
const FMT = new Intl.DateTimeFormat('en-GB', { timeZone: FUSO, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
function aRoma(t: number) {
  const p = Object.fromEntries(FMT.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
  return { a: p.year, m: p.month, g: p.day, h: p.hour, min: p.minute };
}
/** L'istante di un giorno e un'ora di Roma (ora legale compresa). Un giorno 32 passa al mese dopo. */
export function daRoma(a: number, m: number, g: number, h: number, min: number): number {
  const voluto = Date.UTC(a, m - 1, g, h, min);
  let t = voluto;
  for (let i = 0; i < 2; i++) { const r = aRoma(t); t += voluto - Date.UTC(r.a, r.m - 1, r.g, r.h, r.min); }
  return t;
}
const spostaGiorni = (t: number, n: number) => { const r = aRoma(t); return daRoma(r.a, r.m, r.g + n, r.h, r.min); };
const giornoSettimana = (t: number) => { const r = aRoma(t); return new Date(Date.UTC(r.a, r.m - 1, r.g)).getUTCDay() || 7; };
export const quandoTesto = (t: number) => new Date(t).toLocaleString('it-IT', { timeZone: FUSO, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(/,? (\d\d:\d\d)$/, ', $1');
const libero = (t: number, occupati: number[]) => occupati.every((o) => Math.abs(o - t) >= VICINI);

/** I prossimi `n` posti liberi negli orari scelti. */
export function postiLiberi(o: Orari, occupati: number[], adesso: number, n: number): number[] {
  const posti: number[] = [], r = aRoma(adesso);
  if (!o.giorni.length || !o.ore.length) return posti;
  for (let g = 0; posti.length < n && g < 400; g++) {
    for (const ora of [...o.ore].sort()) {
      const [h, min] = ora.split(':').map(Number), t = daRoma(r.a, r.m, r.g + g, h, min);
      if (posti.length < n && o.giorni.includes(giornoSettimana(t)) && t > adesso + ANTICIPO && libero(t, occupati)) posti.push(t);
    }
  }
  return posti;
}

const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
/** «venerdì 19:15», «domani alle 13», «2/1 18:30», «3 gennaio», «20:00». null = non capito o già passato. Senza ora vale `oraBase`. */
export function leggiQuando(testo: string, adesso: number, oraBase: string): number | null {
  let t = ` ${testo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')} `;
  const r = aRoma(adesso);
  let a = r.a, m = r.m, g = r.g, giorno = false, anno = false, salto = 0;
  const togli = (re: RegExp) => { const x = re.exec(t); if (x) t = t.replace(x[0], ' '); return x; };
  let x = togli(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  if (x) { g = Number(x[1]); m = Number(x[2]); if (x[3]) { a = Number(x[3]); anno = true; } giorno = true; }
  else if ((x = togli(/\b(\d{1,2}) (gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)[a-z]*(?: (\d{4}))?\b/))) { g = Number(x[1]); m = MESI.indexOf(x[2]) + 1; if (x[3]) { a = Number(x[3]); anno = true; } giorno = true; }
  if (giorno) {
    const vero = new Date(Date.UTC(a, m - 1, g));
    if (vero.getUTCMonth() !== m - 1 || vero.getUTCDate() !== g) return null;
    togli(/\b(lun|mar|mer|gio|ven|sab|dom)[a-z]*\b/); // «ven 2/1»: conta la data
  } else if ((x = togli(/\b(oggi|stasera|dopodomani|domani)\b/))) { g += x[1] === 'domani' ? 1 : x[1] === 'dopodomani' ? 2 : 0; giorno = true; }
  else if ((x = togli(/\b(lun|mar|mer|gio|ven|sab|dom)[a-z]*\b/))) { g += (GIORNI.indexOf(x[1]) + 1 - giornoSettimana(adesso) + 7) % 7; giorno = true; salto = 7; }
  let h: number, min: number;
  if ((x = togli(/\b(\d{1,2})[:.](\d{2})\b/))) { h = Number(x[1]); min = Number(x[2]); }
  else if ((x = togli(/\b(\d{1,2})\b/))) { h = Number(x[1]); min = 0; }
  else if (giorno) [h, min] = oraBase.split(':').map(Number);
  else return null;
  if (h > 23 || min > 59 || /\d/.test(t)) return null;
  let q = daRoma(a, m, g, h, min);
  if (q > adesso) return q;
  if (!giorno) q = daRoma(a, m, g + 1, h, min); // solo l'ora, già passata: domani
  else if (salto) q = daRoma(a, m, g + salto, h, min); // «venerdì» di venerdì sera
  else if (!anno && m < r.m) q = daRoma(a + 1, m, g, h, min); // «2/1» scritto a dicembre
  return q > adesso ? q : null;
}

const staUscendo = (v: Voce, ora: number) => Boolean(v.partito && ora - v.partito < SPARITO);

// ---------- schermate ----------
const orari = async (d: DepsCoda) => (await d.leggi<Orari>(K_ORARI)) || ORARI_BASE;
export const leggiCoda = async (d: Pick<DepsCoda, 'leggi'>) => (await d.leggi<Voce[]>(K_CODA)) || [];
const orariTesto = (o: Orari) => {
  const g = [...o.giorni].sort(), tutti = g.length === 7 ? 'ogni giorno' : g.join() === '1,2,3,4,5' ? 'dal lunedì al venerdì' : g.map((x) => GIORNI[x - 1]).join(', ');
  return g.length && o.ore.length ? `${tutti}, alle ${[...o.ore].sort().join(' e ')}` : 'nessun orario scelto';
};
const icone = (w: Dove | null, modo?: ModoCoda) => (w ? [w.ig && '📸', w.yt && '▶️', w.tt && (modo === 'prodotto' ? '🎵🛍' : '🎵')].filter(Boolean).join(' ') || 'nessuna piattaforma' : 'non più pubblicabile');
/** La riga per il menu; '' se la coda è vuota */
export function rigaCoda(coda: Voce[]): string {
  const prossimo = coda.find((v) => !v.aspetta && !v.partito), aspetta = coda.filter((v) => v.aspetta);
  return [prossimo ? `🗓 In coda: <b>${coda.filter((v) => !v.aspetta).length}</b>, il prossimo ${quandoTesto(prossimo.quando)}` : '',
    aspetta.length ? `🛍 TikTok aspetta te: <b>${esc(tronca(aspetta[0].nome, 40))}</b>${aspetta.length > 1 ? ` e altri ${aspetta.length - 1}` : ''}` : ''].filter(Boolean).join('\n');
}

async function schermoCoda(d: DepsCoda, stato = '', quale = 0): Promise<Schermo> {
  const coda = await leggiCoda(d), o = await orari(d), p = pagina(coda, quale, 'cq:l:', PER_PAGINA);
  const righe = await Promise.all(p.voci.map(async (v) => `${staUscendo(v, d.adesso()) ? '⏳ <b>sta uscendo</b>' : v.aspetta ? '🛍 <b>TikTok aspetta te</b>' : `🗓 <b>${quandoTesto(v.quando)}</b>`} · ${esc(tronca(v.nome, 60))}${v.aspetta || v.partito ? '' : ` ${icone(await d.dove(v.runId), v.modo)}`}`));
  return {
    testo: [titolo('🗓', 'Coda di pubblicazione', stato || (coda.length ? 'Escono da soli. Tocca un video per spostarlo o toglierlo.' : 'Vuota. Scegli i video, li approvi insieme ed escono agli orari scelti.')), '',
      ...righe, ...(righe.length ? [''] : []), `⏰ <b>Orari</b>: ${orariTesto(o)}`].join('\n'),
    tasti: [[tasto('➕ Aggiungi video', 'cq:add', 'primary')], ...p.voci.map((v) => [tasto(`${staUscendo(v, d.adesso()) ? '⏳' : v.aspetta ? '🛍' : '🗓'} ${tronca(v.nome, 40)}`, `cq:v:${v.runId}`)]), p.tasti, [tasto('⏰ Giorni e orari', 'cq:or')], fondo('pv')],
  };
}

async function schermoScelta(d: DepsCoda, b: Bozza): Promise<Schermo> {
  const video = await d.video(), diretto = await d.ttDiretto(), p = pagina(video, b.pagina, 'cq:p:', PER_PAGINA);
  if (!video.length) return { testo: titolo('➕', 'Aggiungi video', 'Nessun video finito da mettere in coda. Per un video di Drive: 📤 Pubblica, scegli il video, poi 🗓 Metti in coda.'), tasti: [[tasto('📤 Scegli da Drive', 'pv')], fondo('cq')] };
  const segno = (v: VideoCoda) => { const i = b.scelti.findIndex((s) => s.runId === v.runId); return i < 0 ? (v.didascalia ? '⬜️' : '✏️') : `${b.scelti[i].modo === 'prodotto' ? '🛍' : '✅'} ${i + 1}.`; };
  return {
    testo: [titolo('➕', 'Quali video?', 'Escono nell\'ordine in cui li tocchi.'), '',
      diretto ? '1 tocco: ✅ video normale\n2 tocchi: 🛍 con prodotto\n3 tocchi: lo tolgo' : 'Un tocco lo sceglie, un altro lo toglie.',
      ...(diretto ? ['', '<i>🛍 Instagram e YouTube escono da soli. TikTok aspetta un tuo tocco, così colleghi subito il prodotto.</i>'] : []),
      ...(p.voci.some((v) => !v.didascalia) ? ['', '✏️ = manca la didascalia: toccalo per scriverla.'] : [])].join('\n'),
    tasti: [...p.voci.map((v) => [tasto(`${segno(v)} ${tronca(v.nome, 40)}`, `cq:t:${v.runId}`)]), p.tasti, ...(b.scelti.length ? [[tasto(`▶️ Avanti con ${b.scelti.length}`, 'cq:av', 'primary')]] : []), fondo('cq')],
  };
}

async function schermoPiano(d: DepsCoda, chat: string, b: Bozza, stato = ''): Promise<Schermo> {
  const o = await orari(d), posti = postiLiberi(o, (await leggiCoda(d)).map((v) => v.quando), d.adesso(), b.scelti.length);
  if (posti.length < b.scelti.length) return { testo: titolo('⏰', 'Scegli prima gli orari', 'Serve almeno un giorno e un orario.'), tasti: [[tasto('⏰ Giorni e orari', 'cq:or', 'primary')], fondo('cq:sc')] };
  await d.scrivi(kBozza(chat), { ...b, piano: posti } satisfies Bozza);
  const righe = await Promise.all(b.scelti.map(async (s, i) => { const w = await d.dove(s.runId); return `🗓 <b>${quandoTesto(posti[i])}</b> · ${esc(tronca(w?.nome || '?', 60))} ${icone(w, s.modo)}`; }));
  return {
    testo: [titolo('🗓', b.scelti.length === 1 ? 'Approvi questo video?' : `Approvi questi ${b.scelti.length} video?`, stato || 'Niente esce finché non premi il tasto verde. Dopo puoi spostarli uno per uno.'), '', ...righe, '', `⏰ ${orariTesto(o)}`,
      ...(b.scelti.some((s) => s.modo === 'prodotto') ? ['<i>🛍 Su TikTok esce solo quando tocchi tu.</i>'] : [])].join('\n'),
    tasti: [[tasto(b.scelti.length === 1 ? '✅ Approva' : `✅ Approva tutti e ${b.scelti.length}`, 'cq:ok', 'success')], [tasto('⏰ Cambia giorni e orari', 'cq:or')], fondo('cq:sc')],
  };
}

async function schermoVoce(d: DepsCoda, v: Voce, stato = ''): Promise<Schermo> {
  const w = v.aspetta ? null : await d.dove(v.runId);
  if (v.aspetta && !staUscendo(v, d.adesso())) return { testo: `${titolo('🛍', esc(v.nome), 'Manca solo TikTok.')}\n\nPremi quando hai due minuti: esce subito, poi colleghi il prodotto nell'app.`, tasti: [[tasto('🎵 Pubblica ora su TikTok', `cq:tt:${v.runId}`, 'success')], [tasto('🗑 Lascia stare TikTok', `cq:x:${v.runId}`, 'danger')], fondo('cq')] };
  if (v.partito) return { testo: titolo('⏳', esc(v.nome), 'Sta uscendo adesso: ti scrivo appena è online.'), tasti: [fondo('cq')] };
  return {
    testo: [titolo('🗓', esc(v.nome), stato || `Esce <b>${quandoTesto(v.quando)}</b>, entro qualche minuto.`), '', `Dove: ${icone(w, v.modo)}`, ...(v.modo === 'prodotto' && w?.tt ? ['<i>🛍 Su TikTok esce quando tocchi tu: a quell\'ora te lo ricordo.</i>'] : [])].join('\n'),
    tasti: [[tasto('◀️ Giorno prima', `cq:g:${v.runId}:-1`), tasto('Giorno dopo ▶️', `cq:g:${v.runId}:1`)], [tasto('✏️ Scrivi giorno e ora', `cq:w:${v.runId}`)],
      ...(w?.tt && (await d.ttDiretto()) ? [[tasto(v.modo === 'prodotto' ? '✅ È un video normale' : '🛍 È con prodotto', `cq:m:${v.runId}`)]] : []),
      [tasto('📤 Testo e piattaforme', `pubr:${v.runId}`)], [tasto('🗑 Togli dalla coda', `cq:x:${v.runId}`, 'danger')], fondo('cq')],
  };
}

async function schermoOrari(d: DepsCoda, chat: string): Promise<Schermo> {
  const o = await orari(d), b = await d.leggi<Bozza>(kBozza(chat)), spunta = (si: boolean, t: string, k: string): Button => tasto(`${si ? '✅' : '⬜️'} ${t}`, k);
  const ore = aCoppie(ORE.map((h) => spunta(o.ore.includes(h), h, `cq:h:${h.replace(':', '')}`)));
  return {
    testo: `${titolo('⏰', 'Giorni e orari', `Adesso: <b>${orariTesto(o)}</b>.`)}\n\nValgono per i video che metti in coda da ora. Quelli già in coda restano dove sono.\n<i>Ora di Roma. Per i Reel la finestra consigliata è 18:00–19:00, 4–5 a settimana.</i>`,
    tasti: aCoppie([1, 2, 3, 4, 5, 6, 7].map((g) => spunta(o.giorni.includes(g), GIORNI[g - 1], `cq:gi:${g}`))).concat(ore, [[tasto('✅ Fatto', b?.scelti.length ? 'cq:av' : 'cq', 'primary')]], [[MENU]]),
  };
}

// ---------- tasti e testo ----------
const nuovaVoce = async (d: DepsCoda, chat: string, s: Scelto, nome: string, quando: number): Promise<Voce> => ({ runId: s.runId, nome, chat, quando, ...(s.modo ? { modo: s.modo } : {}), prova: await d.prova() });

export async function tastoCoda(d: DepsCoda, chat: string, data: string, msg: number | undefined, avviso: (t?: string) => Promise<unknown>): Promise<unknown> {
  const [, azione = '', x = '', y = ''] = data.split(':');
  const mostra = async (s: Schermo) => d.mostra(chat, s, msg);
  const bozza = async (): Promise<Bozza> => (await d.leggi<Bozza>(kBozza(chat))) || { scelti: [] };
  if (!azione || azione === 'l') { await avviso(); await d.cancella(kBozza(chat)); return mostra(await schermoCoda(d, '', Number(x))); }
  if (azione === 'add') { await avviso(); await d.cancella(kBozza(chat)); return mostra(await schermoScelta(d, { scelti: [] })); }
  if (azione === 'sc') { await avviso(); return mostra(await schermoScelta(d, await bozza())); }
  if (azione === 'p') { await avviso(); const b = { ...(await bozza()), pagina: Number(x) || 0 }; await d.scrivi(kBozza(chat), b); return mostra(await schermoScelta(d, b)); }
  if (azione === 't') {
    const b = await bozza(), i = b.scelti.findIndex((s) => s.runId === x), v = (await d.video()).find((k) => k.runId === x), diretto = await d.ttDiretto();
    if (!v && i < 0) { await avviso('Questo video non è più disponibile'); return mostra(await schermoScelta(d, b)); }
    if (i < 0 && !v!.didascalia) { await avviso('Prima scrivi la didascalia'); return d.invia(chat, { testo: titolo('✏️', esc(v!.nome), 'Manca la didascalia.'), tasti: [[tasto('✏️ Scrivila', `pubm:${x}`, 'primary')], fondo('cq:sc')] }); }
    await avviso();
    if (i < 0) b.scelti.push({ runId: x, ...(diretto ? { modo: 'diretto' as const } : {}) });
    else if (b.scelti[i].modo === 'diretto' && (await d.dove(x))?.tt) b.scelti[i].modo = 'prodotto';
    else b.scelti.splice(i, 1);
    await d.scrivi(kBozza(chat), b);
    return mostra(await schermoScelta(d, b));
  }
  if (azione === 'av') { await avviso(); const b = await bozza(); return mostra(b.scelti.length ? await schermoPiano(d, chat, b) : await schermoCoda(d)); }
  if (azione === 'ok') {
    const b = await bozza();
    if (!b.scelti.length || !b.piano) { await avviso('Già fatto'); return mostra(await schermoCoda(d)); }
    const occupati = (await leggiCoda(d)).map((v) => v.quando);
    // schermata rimasta aperta a lungo: un posto è passato o nel frattempo l'ha preso un altro video. Si rifà vedere il piano, non si sposta di nascosto
    if (b.piano.length !== b.scelti.length || b.piano.some((t) => t <= d.adesso() || !libero(t, occupati))) { await avviso('Orari cambiati: ricontrolla'); return mostra(await schermoPiano(d, chat, b, '⚠️ Gli orari di prima non vanno più: ecco quelli nuovi.')); }
    await d.cancella(kBozza(chat)); // prima di mettere: un secondo tocco non trova più niente
    const voci: Voce[] = [];
    for (const [i, s] of b.scelti.entries()) { const w = await d.dove(s.runId); if (w && (w.ig || w.yt || w.tt)) voci.push(await nuovaVoce(d, chat, s, w.nome, b.piano[i])); }
    await d.cambia(voci);
    await avviso('In coda');
    const fuori = b.scelti.length - voci.length;
    return mostra(await schermoCoda(d, `✅ ${voci.length === 1 ? 'Un video approvato' : `${voci.length} video approvati`}.${fuori ? ` ⚠️ ${fuori} no: già usciti o senza piattaforme collegate.` : ''}`));
  }
  if (azione === 'or') { await avviso(); return mostra(await schermoOrari(d, chat)); }
  if (azione === 'gi' || azione === 'h') {
    const o = await orari(d), gira = <T,>(e: T[], k: T) => (e.includes(k) ? e.filter((z) => z !== k) : [...e, k]);
    const ora = `${x.slice(0, 2)}:${x.slice(2)}`;
    if (azione === 'h' ? !ORE.includes(ora) : !GIORNI[Number(x) - 1]) return avviso();
    await avviso();
    await d.scrivi(K_ORARI, azione === 'gi' ? { ...o, giorni: gira(o.giorni, Number(x)) } : { ...o, ore: gira(o.ore, ora) });
    return mostra(await schermoOrari(d, chat));
  }
  // 🗓 Metti in coda, dalla schermata «Pubblica» di un video solo
  if (azione === 'una') {
    const gia = (await leggiCoda(d)).find((v) => v.runId === x), w = await d.dove(x);
    if (gia) { await avviso('È già in coda'); return mostra(await schermoVoce(d, gia)); }
    if (!w) return avviso('Già pubblicato, o non lo trovo più');
    if (!w.ig && !w.yt && !w.tt) return avviso('Scegli almeno una piattaforma');
    await avviso();
    if (w.tt && !y && (await d.ttDiretto())) return mostra({ testo: titolo('🗓', `${esc(w.nome)}: che video è?`, 'Con prodotto, Instagram e YouTube escono da soli e TikTok aspetta un tuo tocco: così colleghi subito il prodotto.'), tasti: [[tasto('✅ Video normale', `cq:una:${x}:n`, 'primary')], [tasto('🛍 Con prodotto', `cq:una:${x}:p`)], fondo(`pubr:${x}`)] });
    const [quando] = postiLiberi(await orari(d), (await leggiCoda(d)).map((v) => v.quando), d.adesso(), 1);
    if (!quando) return mostra({ testo: titolo('⏰', 'Scegli prima gli orari', 'Serve almeno un giorno e un orario.'), tasti: [[tasto('⏰ Giorni e orari', 'cq:or', 'primary')], fondo(`pubr:${x}`)] });
    const v = await nuovaVoce(d, chat, { runId: x, ...(y ? { modo: y === 'p' ? 'prodotto' : 'diretto' } : {}) }, w.nome, quando);
    await d.cambia([v]);
    return mostra(await schermoVoce(d, v, `✅ In coda: esce <b>${quandoTesto(quando)}</b>, entro qualche minuto.`));
  }
  const coda = await leggiCoda(d), v = coda.find((k) => k.runId === x);
  if (!v) { await avviso('Non è più in coda'); return mostra(await schermoCoda(d)); }
  if (azione === 'v') { await avviso(); await d.cancella(kAttesa(chat)); return mostra(await schermoVoce(d, v)); }
  if (azione === 'tt') {
    if (!v.aspetta) return avviso('Non è ancora il momento');
    if (staUscendo(v, d.adesso())) return avviso('Sta già uscendo');
    if (v.partito) await d.sblocca(x); // il tocco di prima non ha mai avuto risposta
    await d.cambia([{ ...v, partito: d.adesso() }]); // prima di partire: un secondo tocco non lo manda due volte
    await avviso('Pubblico su TikTok…');
    const no = await d.pubblica(v, 'tiktok', msg).catch((e) => String((e as Error).message));
    if (no) await d.cambia([{ ...v, partito: undefined }]);
    return no ? mostra({ testo: errore('TikTok non è partito', no), tasti: [[tasto('🔁 Riprova', `cq:tt:${x}`)], fondo('cq')] }) : undefined;
  }
  if (v.partito && !(v.aspetta && !staUscendo(v, d.adesso()))) { await avviso('Sta già uscendo'); return mostra(await schermoVoce(d, v)); }
  if (azione === 'x') { await d.cambia([], [x]); await avviso('Tolto'); return mostra(await schermoCoda(d, `🗑 «${esc(tronca(v.nome, 60))}» tolto dalla coda. Il video resta su Drive.`)); }
  if (v.aspetta) return avviso();
  if (azione === 'g') {
    const passo = y === '-1' ? -1 : 1, altri = coda.filter((k) => k.runId !== x).map((k) => k.quando);
    let t = spostaGiorni(v.quando, passo);
    while (!libero(t, altri)) t = spostaGiorni(t, passo);
    if (t <= d.adesso()) return avviso('Sarebbe già passato');
    await avviso(quandoTesto(t));
    return sposta(d, chat, v, t, msg);
  }
  if (azione === 'm') { await avviso(); const n: Voce = { ...v, modo: v.modo === 'prodotto' ? 'diretto' : 'prodotto' }; await d.cambia([n]); return mostra(await schermoVoce(d, n)); }
  if (azione === 'w') {
    await avviso();
    await d.scrivi(kAttesa(chat), { tipo: 'coda', runId: x, msg } satisfies AttesaCoda);
    return mostra({ testo: titolo('✏️', `Quando esce ${esc(v.nome)}?`, `Adesso: ${quandoTesto(v.quando)}.`) + '\n\nScrivi per esempio <i>venerdì 19:15</i>, <i>domani alle 13</i> o <i>2/1 18:30</i>.', tasti: [[tasto('◀️ Indietro', `cq:v:${x}`), ANNULLA]] });
  }
  return avviso();
}
async function sposta(d: DepsCoda, chat: string, v: Voce, quando: number, msg?: number) {
  const n = { ...v, quando };
  await d.cambia([n]);
  return d.mostra(chat, await schermoVoce(d, n), msg);
}

export async function testoCoda(d: DepsCoda, chat: string, a: AttesaCoda, testo: string): Promise<unknown> {
  const coda = await leggiCoda(d), v = coda.find((k) => k.runId === a.runId);
  if (!v || v.partito || v.aspetta) { await d.cancella(kAttesa(chat)); return d.invia(chat, await schermoCoda(d, 'Questo video non è più in coda.')); }
  const t = leggiQuando(testo, d.adesso(), (await orari(d)).ore[0] || ORARI_BASE.ore[0]);
  const occupa = t ? coda.find((k) => k.runId !== v.runId && !libero(t, [k.quando])) : undefined;
  // la domanda resta aperta: si può riscrivere
  if (!t || occupa) return d.invia(chat, { testo: errore(t ? 'Orario già occupato' : 'Non ho capito, o è già passato', '', t ? `A quell'ora esce «${esc(occupa!.nome)}». Scrivine un altro.` : 'Scrivi per esempio «venerdì 19:15» o «2/1 18:30».'), tasti: [[tasto('◀️ Indietro', `cq:v:${v.runId}`), ANNULLA]] });
  await d.cancella(kAttesa(chat));
  return sposta(d, chat, v, t);
}

/** Il video si sta rifacendo, o ne è arrivata una versione nuova: quella vecchia non deve uscire. */
export async function togliVecchi(d: DepsCoda, nome: string, nuovo?: string) {
  const vecchi = (await leggiCoda(d)).filter((v) => v.nome === nome && v.runId !== nuovo && !v.partito && !v.aspetta);
  if (!vecchi.length) return;
  await d.cambia([], vecchi.map((v) => v.runId));
  await d.invia(vecchi[0].chat, {
    testo: `${titolo('🗓', `${esc(nome)}: tolto dalla coda`)}\n${nuovo ? `È arrivata una versione nuova. Quella vecchia doveva uscire ${quandoTesto(vecchi[0].quando)}.` : 'Lo stai rifacendo: la versione vecchia non esce. Quando arriva la nuova rimettila in coda.'}`,
    tasti: [...(nuovo ? [[tasto('🗓 Metti in coda la nuova', `cq:una:${nuovo}`, 'primary')]] : []), [tasto('🗓 Vedi la coda', 'cq'), MENU]],
  });
}

export const tastoTikTok = (runId: string) => [tasto('🎵 Pubblica ora su TikTok', `cq:tt:${runId}`, 'success')];
export const ASPETTA_TIKTOK = '🛍 <b>TikTok aspetta te</b>: premi quando hai due minuti. Esce subito, poi colleghi il prodotto nell\'app.';

/** Dal cron, ogni minuto. */
export async function controllaCoda(d: DepsCoda) {
  const { escono, tardi, spariti } = await d.prendi();
  const ripara = (runId: string) => [[tasto('🗓 Rimetti in coda', `cq:una:${runId}`, 'primary'), tasto('📤 Pubblica adesso', `pub:${runId}`)], [MENU]];
  for (const v of tardi) await d.invia(v.chat, { testo: errore(`${esc(v.nome)} non è uscito`, '', `Doveva uscire ${quandoTesto(v.quando)}, ma per mezz'ora non sono riuscito a farlo partire. Non lo pubblico a un'ora a caso: decidi tu.`), tasti: ripara(v.runId) });
  for (const v of spariti) {
    await d.sblocca(v.runId);
    await d.invia(v.chat, { testo: errore(`${esc(v.nome)}: non so com'è andata`, '', 'È partito all\'orario giusto ma non ho più avuto risposta. Guarda sui social; se manca, riprova: dove è già uscito non lo ripeto.'), tasti: ripara(v.runId) });
  }
  for (const v of escono) {
    const w = await d.dove(v.runId);
    if (!w) { await d.cambia([], [v.runId]); continue; } // pubblicato a mano, o non c'è più
    if (v.modo === 'prodotto' && w.tt && !w.ig && !w.yt) {
      await d.cambia([{ ...v, aspetta: true }]);
      await d.invia(v.chat, { testo: `${titolo('🗓', `È l'ora di ${esc(v.nome)}`)}\n${ASPETTA_TIKTOK}`, tasti: [tastoTikTok(v.runId), [MENU]] });
      continue;
    }
    let no = '', riprova = false;
    try { no = await d.pubblica(v, v.modo === 'prodotto' && w.tt ? 'senza-tiktok' : 'tutto'); riprova = /^GitHub (403|429|5\d\d)/.test(no); } catch (e) { no = String((e as Error).message); riprova = true; }
    if (!no) continue;
    if (riprova) { await d.cambia([v]); continue; } // v non ha «partito»: ci riprova il prossimo minuto, fino a TARDI
    await d.cambia([], [v.runId]);
    await d.invia(v.chat, { testo: errore(`${esc(v.nome)} non è partito`, no), tasti: ripara(v.runId) });
  }
}
