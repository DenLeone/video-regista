// 🥊 Sfida dei ganci (29/12): lo stesso video con 2–3 aperture diverse (scripts/sfida-ganci.mjs) prova su Instagram come reel di prova; dopo 3 giorni
// si guarda quale apertura trattiene di più. Il bot propone, Denis preme: niente esce e niente vince da solo.
import { esc, link, MENU, tasto, titolo, type Button, type Kb, type Schermo } from './ui';

export type Apertura = { lettera: string; tipo?: string; titolo?: string; file: string; fileId: string; durata?: number; copertina?: number };
export type Numeri = { views: number; salto?: number; visioneMedia?: number };
type Versione = Apertura & { inCorso?: number; uscita?: { id?: string; link?: string; quando: number }; errore?: string; numeri?: Numeri };
export type Sfida = { runId: string; nome: string; versioni: Versione[]; letti?: number; scelta?: string };
export type DepsSfida = {
  leggi<T>(k: string): Promise<T | undefined>;
  scrivi(k: string, v: unknown): Promise<unknown>;
  invia(chat: string, s: Schermo): Promise<number | undefined>;
  mostra(chat: string, s: Schermo, msg?: number): Promise<number | undefined>;
  /** avvia pubblica.yml per una sola apertura, su Instagram come reel di prova: '' = partito, se no il motivo */
  pubblica(chat: string, runId: string, v: Apertura): Promise<string>;
  /** didascalia, se il montaggio è già uscito, se Instagram è collegato */
  stato(runId: string): Promise<{ didascalia: string; uscito: boolean; ig: boolean }>;
  /** i numeri di ogni post, nello stesso ordine; undefined = Instagram non li dà */
  numeri(ids: string[]): Promise<(Numeri | undefined)[]>;
  /** mette il video scelto nella schermata 📤 Pubblica, con Instagram spento (lì c'è già) */
  prepara(runId: string, v: Apertura): Promise<Schermo>;
  chats: string[];
  adesso(): number;
};

const ORA = 3_600_000;
/** Regola del vincitore. ATTESA: Meta dà i numeri con un ritardo fino a 48 ore, e nelle prime 72 un reel di prova si muove ancora. */
export const REGOLA = { attesa: 72 * ORA, fine: 7 * 24 * ORA, visualizzazioni: 200, erroriStandard: 2, visione: 1.15 };
const VIVA = 90 * 60_000; // una pubblicazione partita da più tempo senza esito si può riprovare (il registro su Drive evita il doppione)
const kSfida = (runId: string) => `sfida:${runId}`, K_APERTE = 'sfide';
const inVolo = (v: Versione, ora: number) => Boolean(v.inCorso && ora - v.inCorso < VIVA);

export type Verdetto = { che: 'presto' | 'poche' | 'senza' | 'vicini' | 'vince'; lettera?: string; perche?: string; indizio?: boolean };
/**
 * Chi vince: la quota di chi resta dopo 3 secondi (100 − reels_skip_rate). Vince solo se stacca la seconda di oltre 2 errori standard: con 200
 * visualizzazioni a testa servono ~10 punti, con 1.000 ~4. Senza quel dato si guarda la visione media (almeno +15%), che è solo un indizio.
 */
export function verdetto(versioni: Versione[], ora: number): Verdetto {
  const fuori = versioni.filter((v) => v.uscita);
  const eta = ora - Math.max(...fuori.map((v) => v.uscita!.quando));
  if (fuori.length < 2 || eta < REGOLA.attesa) return { che: 'presto' };
  if (fuori.some((v) => !v.numeri)) return { che: 'senza' };
  if (fuori.some((v) => v.numeri!.views < REGOLA.visualizzazioni)) return { che: 'poche' };
  if (fuori.every((v) => v.numeri!.salto !== undefined)) {
    const [a, b] = fuori.map((v) => ({ l: v.lettera, p: 1 - v.numeri!.salto! / 100, n: v.numeri!.views })).sort((x, y) => y.p - x.p);
    const stacco = a.p - b.p, errore = Math.sqrt((a.p * (1 - a.p)) / a.n + (b.p * (1 - b.p)) / b.n);
    const perche = `${Math.round(a.p * 100)}% resta dopo 3 secondi, contro ${Math.round(b.p * 100)}% della ${b.l}`;
    return stacco > REGOLA.erroriStandard * errore ? { che: 'vince', lettera: a.l, perche } : { che: 'vicini' };
  }
  if (fuori.every((v) => v.numeri!.visioneMedia)) {
    const [a, b] = fuori.map((v) => ({ l: v.lettera, s: v.numeri!.visioneMedia! })).sort((x, y) => y.s - x.s);
    return a.s >= b.s * REGOLA.visione ? { che: 'vince', lettera: a.l, indizio: true, perche: `guardata ${a.s} s in media, contro ${b.s} s della ${b.l}` } : { che: 'vicini' };
  }
  return { che: 'senza' };
}

const video = (v: Apertura) => link(`👁 Guarda ${v.lettera}`, `https://drive.google.com/file/d/${v.fileId}/view`);
const COSA: Record<string, string> = { principale: 'il gancio della regia', frase: 'parte da un\'altra frase', immagini: 'altra frase, su immagini veloci' };
const aRighe = (b: Button[]): Kb => Array.from({ length: Math.ceil(b.length / 2) }, (_, i) => b.slice(i * 2, i * 2 + 2));

function rigaVersione(v: Versione, ora: number, scelta?: string): string {
  const n = v.numeri, icona = v.lettera === scelta ? '🏆' : v.uscita ? '✅' : inVolo(v, ora) ? '⏳' : v.errore || v.inCorso ? '❌' : '▫️';
  const sotto = v.uscita ? (n ? `${n.views} visualizzazioni${n.salto !== undefined ? ` · ${Math.round(100 - n.salto)}% resta dopo 3 s` : ''}${n.visioneMedia ? ` · ${n.visioneMedia} s in media` : ''}` : 'online come prova')
    : inVolo(v, ora) ? 'sta uscendo' : v.errore ? esc(v.errore.slice(0, 160)) : v.inCorso ? 'non so com\'è andata' : COSA[v.tipo || ''] || '';
  return `${icona} <b>${v.lettera}</b>${v.titolo ? ` «${esc(v.titolo)}»` : ''}\n<i>${sotto}</i>`;
}
function parole(v: Verdetto, s: Sfida, ora: number): string {
  if (v.che === 'vince') return `🏆 <b>Avanti la ${v.lettera}</b>: ${v.perche}.${v.indizio ? '\n<i>Instagram non dà il dato dei primi 3 secondi: è un indizio, non una prova.</i>' : ''}`;
  if (v.che === 'vicini') return '🤝 <b>Troppo vicine</b>: la differenza può essere un caso. Scegli tu quella che ti piace.';
  if (v.che === 'senza') return '👀 <b>Instagram non mi dà i numeri</b> di queste prove. Guardali nell\'app (Bacheca professionale → Reel di prova) e scegli tu.';
  const da = Math.max(...s.versioni.map((x) => x.uscita?.quando || 0));
  if (v.che === 'poche') return ora - da >= REGOLA.fine ? `🤷 <b>Troppo poche visualizzazioni</b> anche dopo 7 giorni: non si può dire chi vince. Scegli tu.` : `⏳ Servono almeno ${REGOLA.visualizzazioni} visualizzazioni a testa: ricontrollo io.`;
  const quando = new Date(da + REGOLA.attesa).toLocaleString('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', hour: '2-digit', minute: '2-digit' });
  return `⏳ I numeri dicono qualcosa dopo 3 giorni: ti scrivo io da <b>${quando}</b>.`;
}

async function schermo(d: DepsSfida, s: Sfida): Promise<Schermo> {
  const ora = d.adesso(), fuori = s.versioni.filter((v) => v.uscita), volano = s.versioni.some((v) => inVolo(v, ora));
  const righe = s.versioni.map((v) => rigaVersione(v, ora, s.scelta)), testa = (stato: string) => titolo('🥊', `Sfida dei ganci: ${esc(s.nome)}`, stato);
  if (s.scelta) {
    const v = s.versioni.find((x) => x.lettera === s.scelta)!;
    return {
      testo: [testa(`Hai scelto la ${v.lettera}.`), '', ...righe, '', '📸 <b>Instagram</b>: apri la prova e tocca <b>Condividi con tutti</b>. Si può fare solo dall\'app.', '▶️ 🎵 <b>YouTube e TikTok</b>: col tasto verde vai alla schermata di sempre.'].join('\n'),
      tasti: [[tasto('📤 YouTube e TikTok', `sf:pub:${s.runId}`, 'success')], ...(v.uscita?.link ? [[link('📸 Apri la prova', v.uscita.link)]] : []), [tasto('↩️ Cambio scelta', `sf:via:${s.runId}`), MENU]],
    };
  }
  const mancano = s.versioni.filter((v) => !v.uscita && !inVolo(v, ora));
  if (!fuori.length && !volano) {
    const st = await d.stato(s.runId), riprova = s.versioni.some((v) => v.errore || v.inCorso);
    const no = st.uscito ? '⚠️ Questo video è già pubblicato: la sfida si fa prima.' : !st.ig ? '⚠️ Prima collega Instagram.' : '';
    return {
      testo: [testa(no || 'Stesso video, aperture diverse. Niente parte finché non premi il tasto verde.'), '', ...righe, '',
        '📸 Escono su Instagram come <b>reel di prova</b>: li vedono i non follower e non vanno nella griglia.', '<i>Instagram può mostrare meno i video che riconosce come ripetuti.</i>', '',
        st.didascalia ? `<b>Didascalia</b> (uguale per tutte, si cambia da 📤 Pubblica)\n<blockquote expandable>${esc(st.didascalia.slice(0, 2200))}</blockquote>` : '⚠️ <b>Manca la didascalia</b>: scrivila da 📤 Pubblica.'].join('\n'),
      tasti: [...(no ? [] : [[tasto(riprova ? '🔁 Riprova' : `✅ Pubblica le ${s.versioni.length} prove su Instagram`, `sf:ok:${s.runId}`, 'success')]]), ...aRighe(s.versioni.map(video)), [MENU]],
    };
  }
  const v = verdetto(s.versioni, ora);
  return {
    testo: [testa(volano ? 'Le prove stanno uscendo, 2–4 minuti l\'una.' : `${fuori.length} prove online.`), '', ...righe, '', ...(volano ? [] : [fuori.length < 2 ? '⚠️ Con una prova sola non c\'è sfida: riprova le altre.' : parole(v, s, ora)])].join('\n'),
    tasti: [
      ...(v.che === 'vince' ? [[tasto(`🏆 Scelgo la ${v.lettera}`, `sf:win:${s.runId}:${v.lettera}`, 'success')]] : []),
      ...(mancano.length ? [[tasto(`🔁 Riprova ${mancano.map((x) => x.lettera).join(' e ')}`, `sf:ok:${s.runId}`)]] : []),
      ...(fuori.length ? [[tasto('📊 Aggiorna i numeri', `sf:num:${s.runId}`)]] : []),
      ...aRighe(fuori.filter((x) => x.lettera !== v.lettera).map((x) => tasto(`Scelgo la ${x.lettera}`, `sf:win:${s.runId}:${x.lettera}`))),
      ...aRighe(fuori.filter((x) => x.uscita!.link).map((x) => link(`📸 Apri ${x.lettera}`, x.uscita!.link!))), [MENU],
    ],
  };
}

/** Il montaggio è finito con più aperture: si ricordano (l'esito può arrivare due volte: le prove già uscite restano). */
export async function ricordaSfida(d: DepsSfida, runId: string, nome: string, aperture?: Apertura[]) {
  if (!runId || !aperture?.length) return;
  const s = await d.leggi<Sfida>(kSfida(runId));
  if (s?.versioni[0]?.fileId !== aperture[0].fileId) await d.scrivi(kSfida(runId), { runId, nome, versioni: aperture } satisfies Sfida);
}

async function aggiornaNumeri(d: DepsSfida, s: Sfida): Promise<Sfida> {
  const con = s.versioni.filter((v) => v.uscita?.id), letti = con.length ? await d.numeri(con.map((v) => v.uscita!.id!)) : [];
  // si rilegge: mentre Instagram rispondeva può essere arrivato un esito
  const ora = (await d.leggi<Sfida>(kSfida(s.runId))) || s;
  const nuova = { ...ora, letti: d.adesso(), versioni: ora.versioni.map((v) => { const n = letti[con.findIndex((x) => x.lettera === v.lettera)]; return n ? { ...v, numeri: n } : v; }) };
  await d.scrivi(kSfida(s.runId), nuova);
  return nuova;
}

export async function tastoSfida(d: DepsSfida, chat: string, data: string, msg: number | undefined, avviso: (t?: string) => Promise<unknown>) {
  const [, azione, runId, lettera] = data.split(':');
  let s = await d.leggi<Sfida>(kSfida(runId || ''));
  if (!s) return avviso('Non trovo più questa sfida');
  const v = s.versioni.find((x) => x.lettera === lettera);
  if (azione === 'apri') { await avviso(); return d.invia(chat, await schermo(d, s)); }
  if (azione === 'ok') {
    const st = await d.stato(runId), ora = d.adesso();
    const daFare = s.versioni.filter((x) => !x.uscita && !inVolo(x, ora));
    if (st.uscito || !st.ig || s.scelta || !daFare.length) { await avviso(daFare.length ? 'Adesso non si può' : 'Già partite'); return d.mostra(chat, await schermo(d, s), msg); }
    // prima si segnano: un secondo tocco mentre partono non le manda due volte
    s = { ...s, versioni: s.versioni.map((x) => (daFare.includes(x) ? { ...x, inCorso: ora, errore: undefined } : x)) };
    await d.scrivi(kSfida(runId), s);
    await avviso('Avvio le prove…');
    const no: Record<string, string> = {};
    for (const x of daFare) { const e = await d.pubblica(chat, runId, x).catch((k) => String((k as Error).message)); if (e) no[x.lettera] = e; }
    if (Object.keys(no).length) {
      s = (await d.leggi<Sfida>(kSfida(runId))) || s;
      s = { ...s, versioni: s.versioni.map((x) => (no[x.lettera] ? { ...x, inCorso: undefined, errore: no[x.lettera] } : x)) };
      await d.scrivi(kSfida(runId), s);
    }
    return d.mostra(chat, await schermo(d, s), msg);
  }
  if (azione === 'num') { await avviso('Leggo i numeri…'); return d.mostra(chat, await schermo(d, await aggiornaNumeri(d, s)), msg); }
  if (azione === 'win' && v?.uscita) { await avviso(); s = { ...s, scelta: v.lettera }; await d.scrivi(kSfida(runId), s); return d.mostra(chat, await schermo(d, s), msg); }
  if (azione === 'via') { await avviso(); s = { ...s, scelta: undefined }; await d.scrivi(kSfida(runId), s); return d.mostra(chat, await schermo(d, s), msg); }
  if (azione === 'pub' && s.scelta) {
    if ((await d.stato(runId)).uscito) return avviso('Già pubblicato');
    await avviso();
    return d.invia(chat, await d.prepara(runId, s.versioni.find((x) => x.lettera === s!.scelta)!));
  }
  return avviso();
}

/** L'esito di una prova (pubblica.yml). Quando sono tutte arrivate si manda un messaggio solo. */
export async function esitoSfida(d: DepsSfida, chat: string, runId: string, lettera: string, e?: { ok?: boolean; id?: string; link?: string; errore?: string }, perche?: string) {
  let s = await d.leggi<Sfida>(kSfida(runId));
  if (!s) return;
  s = { ...s, versioni: s.versioni.map((v) => (v.lettera !== lettera ? v : { ...v, inCorso: undefined, ...(e?.ok ? { errore: undefined, uscita: v.uscita || { id: e.id, link: e.link, quando: d.adesso() } } : { errore: e?.errore || perche || 'non uscita' }) })) };
  await d.scrivi(kSfida(runId), s);
  if (s.versioni.some((v) => inVolo(v, d.adesso()))) return;
  if (s.versioni.filter((v) => v.uscita).length >= 2) await d.scrivi(K_APERTE, [...new Set([...((await d.leggi<string[]>(K_APERTE)) || []), runId])]);
  await d.invia(chat, await schermo(d, s));
}

/** Dal cron: passati 3 giorni legge i numeri e avvisa UNA volta, quando c'è qualcosa da decidere. */
export async function controllaSfide(d: DepsSfida) {
  const aperte = (await d.leggi<string[]>(K_APERTE)) || [], chiuse: string[] = [];
  for (const runId of aperte) {
    let s = await d.leggi<Sfida>(kSfida(runId));
    if (!s || s.scelta) { chiuse.push(runId); continue; }
    const da = d.adesso() - Math.max(...s.versioni.map((v) => v.uscita?.quando || 0));
    if (da < REGOLA.attesa) continue;
    s = await aggiornaNumeri(d, s).catch(() => s!);
    const v = verdetto(s.versioni, d.adesso());
    // pochi numeri o Instagram muto: si aspetta ancora, al massimo 7 giorni in tutto
    if ((v.che === 'poche' || v.che === 'senza') && da < REGOLA.fine) continue;
    chiuse.push(runId);
    for (const chat of d.chats) await d.invia(chat, await schermo(d, s));
  }
  if (chiuse.length) await d.scrivi(K_APERTE, ((await d.leggi<string[]>(K_APERTE)) || []).filter((x) => !chiuse.includes(x)));
}
