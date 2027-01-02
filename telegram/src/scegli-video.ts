// 📤 Pubblica un video (29/12): si sceglie un video qualsiasi di 02, 03, 05 o 29, il giro prepara-pubblica.yml torna con la copertina 9:16 e un
// blocco unico di testo, poi si passa alla schermata «Pubblica» di sempre. Qui non si pubblica niente.
// I nomi dei video restano nella memoria del bot: a GitHub va solo un codice.
import { ANNULLA, errore, esc, fondo, MENU, pagina, tasto, titolo, tronca, type Kb, type Schermo } from './ui';

export type AttesaScegli = { tipo: 'scegli'; msg?: number };
/** [id di Drive, percorso dentro la cartella, quando in secondi, MB] */
type Video = [string, string, number, number];
type Elenco = { quando: number; video: Video[] };
type Lavoro = { chat: string; msg?: number; id: string; percorso: string; saltati: number[] };
export type Notizia = {
  tipo: 'elenco' | 'pronto' | 'errore'; cartelle?: Record<string, Video[] | null>; modo?: string; codice?: string; testo?: string; nome?: string; file?: string; casa?: string;
  copertinaId?: string; youtube?: string; istante?: number; motore?: string; avvisi?: string[];
};
export type DepsScegli = {
  leggi<T>(k: string): Promise<T | undefined>;
  scrivi(k: string, v: unknown): Promise<unknown>;
  cancella(k: string): Promise<unknown>;
  invia(chat: string, s: Schermo): Promise<number | undefined>;
  mostra(chat: string, s: Schermo, msg?: number): Promise<number | undefined>;
  /** la copertina come foto (col testo sotto) e come file pieno, per TikTok */
  copertina(chat: string, foto: File, s: Schermo, nome: string): Promise<unknown>;
  /** avvia prepara-pubblica.yml: '' = partito, se no il motivo. `dati` non va su GitHub */
  lancia(modo: 'elenco' | 'prepara', codice: string, dati?: Record<string, string>): Promise<string>;
  pcAcceso(): Promise<boolean>;
  codice(): string;
  adesso(): number;
};
// le stesse di CARTELLE in scripts/pubblica-scelta.mjs (un test le confronta)
export const CARTELLE: Record<string, { nome: string; drive: string }> = {
  '02': { nome: '🎬 Montati dal bot', drive: '02 · Fatti' }, 29: { nome: '🖥 Montati dal PC', drive: '29 - Ultra montaggio' },
  '03': { nome: '📦 Da pubblicare', drive: '03 · Da pubblicare' }, '05': { nome: '🎞 Archivio', drive: '05 · Archivio' },
};
const ORDINE = ['02', '29', '03', '05'];
const kElenco = (c: string) => `pv:${c}`, kLavoro = (c: string) => `pv:lavoro:${c}`, K_GIRO = 'pv:giro', K_ASPETTA = 'pv:aspetta', kAttesa = (chat: string) => `attesa:${chat}`;
const FRESCO = 10 * 60_000, GIRO_VIVO = 5 * 60_000; // un elenco più vecchio si rilegge da solo; un giro partito da poco non si raddoppia

const giorno = (s: number) => (s ? new Date(s * 1000).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'short' }) : '');
/** «Prodotto · C0123.MP4»: i file della camera da soli non dicono niente */
const nomeCorto = (p: string) => { const x = p.replace(/\.[^.]+$/, '').split('/'); return x.length > 1 && !x[x.length - 1].startsWith(x[0]) ? `${x[0]} · ${x[x.length - 1]}` : x[x.length - 1]; };
const bottone = (v: Video, icona = '') => [tasto(`${icona}${tronca(nomeCorto(v[1]), 40)} · ${giorno(v[2])}`, `pv:v:${v[0]}`)];
const elenchi = async (d: DepsScegli) => Object.fromEntries(await Promise.all(ORDINE.map(async (c) => [c, await d.leggi<Elenco>(kElenco(c))]))) as Record<string, Elenco | undefined>;

/** Rilegge Drive, se non lo sta già facendo. '' = va bene */
async function aggiorna(d: DepsScegli, chat: string, msg?: number): Promise<string> {
  await d.scrivi(K_ASPETTA, { ...((await d.leggi<Record<string, number>>(K_ASPETTA)) || {}), ...(msg ? { [chat]: msg } : {}) });
  if (d.adesso() - ((await d.leggi<number>(K_GIRO)) || 0) < GIRO_VIVO) return '';
  const no = await d.lancia('elenco', '');
  if (!no) await d.scrivi(K_GIRO, d.adesso());
  return no;
}

// 🖥 Ultra ha finito un video (2/1/2027): l'elenco si rilegge da solo, così il video c'è già quando Denis apre 📤 Pubblica.
// Il PC lo dice appena il file è pronto, ma Drive deve ancora caricarlo: si aspetta, e più video di fila fanno un giro solo.
const K_NUOVO = 'pv:nuovo', CARICA = 3 * 60_000, RINUNCIA = 30 * 60_000;
export const videoNuovo = (d: Pick<DepsScegli, 'scrivi' | 'adesso'>) => d.scrivi(K_NUOVO, d.adesso());
/** Dal cron, ogni minuto. Se il giro non parte ci riprova al minuto dopo, per mezz'ora. */
export async function controllaNuovi(d: DepsScegli): Promise<void> {
  const da = await d.leggi<number>(K_NUOVO);
  if (!da || d.adesso() - da < CARICA) return;
  // un giro già in corso può aver letto Drive prima che il video arrivasse: si aspetta che finisca
  if (d.adesso() - ((await d.leggi<number>(K_GIRO)) || 0) < GIRO_VIVO) return;
  const no = await aggiorna(d, '');
  if (no) console.error('elenco dei video', no);
  if (!no || d.adesso() - da > RINUNCIA) await d.cancella(K_NUOVO);
}

async function schermoInizio(d: DepsScegli, stato = ''): Promise<Schermo> {
  const e = await elenchi(d), ci = ORDINE.filter((c) => e[c]);
  if (!ci.length) return { testo: titolo('📤', 'Pubblica un video', stato || '⏳ Leggo i video su Drive: circa un minuto, poi compaiono qui.'), tasti: [[tasto('📼 Ultimi video', 'video'), tasto('🗓 Coda', 'cq')], [MENU]] };
  const vecchio = Math.max(...ci.map((c) => e[c]!.quando));
  const min = Math.round((d.adesso() - vecchio) / 60_000);
  return {
    testo: [titolo('📤', 'Pubblica un video', stato || 'Scegli un video: preparo copertina 9:16 e testo, poi decidi tu se pubblicare.'), '',
      ...ORDINE.map((c) => `${CARTELLE[c].nome}: <b>${e[c]?.video.length ?? '?'}</b> <i>(${esc(CARTELLE[c].drive)})</i>`), '', `<i>Elenco di ${min < 2 ? 'adesso' : min < 120 ? `${min} min fa` : `${Math.round(min / 60)} ore fa`}.</i>`].join('\n'),
    tasti: [[tasto(CARTELLE['02'].nome, 'pv:c:02:0'), tasto(CARTELLE['29'].nome, 'pv:c:29:0')], [tasto(CARTELLE['03'].nome, 'pv:c:03:0'), tasto(CARTELLE['05'].nome, 'pv:c:05:0')],
      [tasto('🔎 Cerca per nome', 'pv:cerca', 'primary')], [tasto('🗓 Coda di pubblicazione', 'cq')], [tasto('🔄 Rileggi Drive', 'pv:agg'), tasto('📼 Ultimi video', 'video')], [MENU]],
  };
}
async function schermoCartella(d: DepsScegli, c: string, quale: number): Promise<Schermo> {
  const e = await d.leggi<Elenco>(kElenco(c));
  if (!e) return schermoInizio(d);
  const p = pagina(e.video, quale, `pv:c:${c}:`, 8);
  return {
    testo: titolo(CARTELLE[c].nome.split(' ')[0], CARTELLE[c].nome.split(' ').slice(1).join(' '), e.video.length ? `${e.video.length} video, dal più recente${p.dove ? `, ${p.dove}` : ''}.` : 'Nessun video in questa cartella.'),
    tasti: [...p.voci.map((v) => bottone(v)), ...(p.tasti.length ? [p.tasti] : []), [tasto('🔎 Cerca per nome', 'pv:cerca')], fondo('pv')],
  };
}

async function trova(d: DepsScegli, id: string): Promise<{ percorso: string } | undefined> {
  const e = await elenchi(d);
  for (const c of ORDINE) { const v = e[c]?.video.find((x) => x[0] === id); if (v) return { percorso: `${CARTELLE[c].drive}/${v[1]}` }; }
  return undefined;
}
async function parti(d: DepsScegli, chat: string, v: { id: string; percorso: string; saltati: number[] }, msg?: number, nuovo = false): Promise<unknown> {
  const pc = await d.pcAcceso(), codice = d.codice();
  const no = await d.lancia('prepara', codice, { video: JSON.stringify(v), pc: pc ? 'si' : 'no' });
  const s: Schermo = no ? { testo: errore('Non è partito', no), tasti: [[tasto('🔁 Riprova', `pv:v:${v.id}`)], fondo('pv')] }
    : { testo: `${titolo('⏳', `Preparo ${esc(tronca(nomeCorto(v.percorso.split('/').slice(1).join('/')), 60))}`, 'Copertina 9:16 e testo: 3–8 minuti, poi te li mando qui.')}\n\n${pc ? '🖥 Il PC è acceso: scrive Ollama. Se non risponde passo a Gemini.' : '☁️ Il PC è spento: scrive Gemini, con la chiave gratuita.'}`, tasti: [[MENU]] };
  const id = nuovo ? await d.invia(chat, s) : await d.mostra(chat, s, msg);
  if (!no) await d.scrivi(kLavoro(codice), { chat, msg: id ?? msg, ...v } satisfies Lavoro);
  return id;
}

export async function tastoScegli(d: DepsScegli, chat: string, data: string, msg: number | undefined, avviso: (t?: string) => Promise<unknown>): Promise<unknown> {
  const [, azione, x = '', y = ''] = data.split(':');
  if (!azione || azione === 'agg') {
    await avviso(azione ? 'Rileggo Drive…' : undefined);
    await d.cancella(kAttesa(chat));
    const e = await elenchi(d), vecchio = Math.max(0, ...ORDINE.map((c) => e[c]?.quando || 0));
    const serve = azione === 'agg' || d.adesso() - vecchio > FRESCO;
    const id = await d.mostra(chat, await schermoInizio(d), msg);
    const no = serve ? await aggiorna(d, chat, id ?? msg) : '';
    return no ? d.mostra(chat, { testo: errore('Non riesco a leggere Drive', no), tasti: [[tasto('🔁 Riprova', 'pv:agg')], [MENU]] }, id ?? msg) : id;
  }
  if (azione === 'c' && CARTELLE[x]) { await avviso(); return d.mostra(chat, await schermoCartella(d, x, Number(y)), msg); }
  if (azione === 'cerca') {
    await avviso();
    await d.scrivi(kAttesa(chat), { tipo: 'scegli', msg } satisfies AttesaScegli);
    return d.mostra(chat, { testo: titolo('🔎', 'Che video cerchi?', 'Scrivi una parola del nome o della cartella. Cerco in 02, 03, 05 e 29.'), tasti: [[tasto('◀️ Indietro', 'pv'), ANNULLA]] }, msg);
  }
  if (azione === 'v') {
    const v = await trova(d, x);
    if (!v) { await avviso('Questo video non è più nell\'elenco'); return d.mostra(chat, await schermoInizio(d), msg); }
    await avviso('Parto'); await d.cancella(kAttesa(chat));
    return parti(d, chat, { id: x, percorso: v.percorso, saltati: [] }, msg);
  }
  if (azione === 'r') {
    const l = await d.leggi<Lavoro>(kLavoro(x));
    if (!l) { await avviso('Riscegli il video'); return d.invia(chat, await schermoInizio(d)); }
    await avviso('Ne faccio un\'altra');
    return parti(d, chat, { id: l.id, percorso: l.percorso, saltati: l.saltati }, undefined, true); // la copertina di prima resta in chat
  }
  return avviso();
}

const piatto = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export async function testoScegli(d: DepsScegli, chat: string, testo: string): Promise<unknown> {
  const parole = piatto(testo).split(/\s+/).filter(Boolean), e = await elenchi(d);
  const tutti = ORDINE.flatMap((c) => (e[c]?.video || []).filter((v) => parole.every((p) => piatto(v[1]).includes(p))).map((v) => ({ v, icona: `${CARTELLE[c].nome.split(' ')[0]} ` })));
  const tasti: Kb = tutti.slice(0, 10).map((x) => bottone(x.v, x.icona));
  // la domanda resta aperta: si può scrivere un'altra parola
  return d.invia(chat, { testo: titolo('🔎', tutti.length ? `${tutti.length} video trovati` : 'Nessun video trovato', tutti.length > 10 ? 'Ecco i primi 10. Scrivi un\'altra parola per stringere.' : tutti.length ? 'Tocca quello giusto.' : 'Prova con un\'altra parola, o rileggi Drive se è appena arrivato.'), tasti: [...tasti, ...(tutti.length ? [] : [[tasto('🔄 Rileggi Drive', 'pv:agg')]]), [tasto('◀️ Indietro', 'pv'), ANNULLA]] });
}

/** POST /scegli-video: quello che racconta il giro. */
export async function notiziaScegli(d: DepsScegli, form: FormData): Promise<Response> {
  let n: Notizia | null = null;
  try { n = JSON.parse(String(form.get('dati') || '')) as Notizia; } catch { /* resta null */ }
  if (!n?.tipo || (n.codice && !/^[a-z0-9]{16,64}$/.test(n.codice))) return new Response('dati mancanti', { status: 400 });
  if (n.tipo === 'elenco' || (n.tipo === 'errore' && n.modo !== 'prepara')) {
    for (const [c, video] of Object.entries(n.cartelle || {})) if (CARTELLE[c] && Array.isArray(video)) await d.scrivi(kElenco(c), { quando: d.adesso(), video } satisfies Elenco);
    const aspetta = (await d.leggi<Record<string, number>>(K_ASPETTA)) || {};
    await d.cancella(K_ASPETTA); await d.cancella(K_GIRO);
    for (const [chat, msg] of Object.entries(aspetta)) {
      // se intanto sta cercando o è altrove non gli cambio la schermata sotto le dita
      if (n.tipo === 'errore') await d.mostra(chat, { testo: errore('Non riesco a leggere Drive', n.testo || ''), tasti: [[tasto('🔁 Riprova', 'pv:agg')], [MENU]] }, msg);
      else if ((await d.leggi<{ tipo: string }>(kAttesa(chat)))?.tipo !== 'scegli') await d.mostra(chat, await schermoInizio(d, '✅ Elenco aggiornato. Scegli un video.'), msg);
    }
    return new Response('ok');
  }
  const l = await d.leggi<Lavoro>(kLavoro(n.codice || ''));
  if (!l) return new Response('ok'); // richiesta vecchia: niente da dire
  if (n.tipo === 'errore') {
    await d.mostra(l.chat, { testo: errore('Copertina e testo non sono pronti', n.testo || ''), tasti: [[tasto('🔁 Riprova', `pv:v:${l.id}`)], fondo('pv')] }, l.msg);
    return new Response('ok');
  }
  const foto = form.get('foto') as unknown;
  if (!(foto instanceof File) || !n.file || !n.nome) return new Response('dati mancanti', { status: 400 });
  const run = `pv${n.codice!.slice(-12)}`;
  await d.scrivi(`run:${run}`, { nome: n.nome, quando: d.adesso(), pubblica: { fileId: l.id, file: n.file, percorso: l.percorso, casa: n.casa, didascalia: n.testo || '', ...(n.copertinaId ? { copertinaId: n.copertinaId } : {}), youtube: { titolo: n.youtube || n.nome } } });
  await d.scrivi(kLavoro(n.codice!), { ...l, saltati: [...l.saltati, Number(n.istante) || 0] } satisfies Lavoro);
  const avvisi = (n.avvisi || []).slice(0, 5).map((a) => `⚠️ ${esc(tronca(a, 110))}`);
  await d.copertina(l.chat, foto, {
    testo: [n.testo ? `<pre>${esc(tronca(n.testo, 600))}</pre>` : '⚠️ Il testo manca: scrivilo nella schermata dopo, oppure rifai.', ...avvisi].join('\n').trim(),
    tasti: [[tasto('📤 Vai alla pubblicazione', `pub:${run}`, 'success')], [tasto('🔁 Rifai copertina e testo', `pv:r:${n.codice}`)], [tasto('◀️ Altro video', 'pv'), MENU]],
  }, n.nome);
  await d.mostra(l.chat, { testo: titolo('✅', `${esc(n.nome)}: copertina e testo pronti`, `${n.motore ? `Testo scritto da ${esc(n.motore)}. ` : ''}Tocca il testo per copiarlo.`), tasti: [[MENU]] }, l.msg);
  return new Response('ok');
}
