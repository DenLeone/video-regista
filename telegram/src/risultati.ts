// 🏆 Risultati della settimana (30/12): il lunedì alle 9:07 di Roma il giro risultati.yml (scripts/risultati.mjs) legge Instagram, TikTok e YouTube,
// confronta ganci, durate, argomenti e copertine e manda qui il riassunto. Il bot lo mostra e lo ricorda: il tasto apre subito l'ultimo.
import { dettagli, errore, esc, fondo, tasto, titolo, tronca, type Schermo } from './ui';

type Dove = 'ig' | 'tt' | 'yt';
type Confronto = { id: string; misura: 'voto' | 'resta'; stato: 'vince' | 'pari' | 'pochi'; vince?: { nome: string; quanti: number; batte: number; solido: boolean }; tipi: { nome: string; quanti: number; volte?: number; resta?: number }[] };
export type Risultati = {
  quando: number; piattaforme: Partial<Record<Dove, number>>; totale?: number; prima?: number; usciti: number; maturi: number;
  migliori: { titolo: string; link?: string; preso: number; dove: { p: Dove; preso: number }[]; resta?: number; visione?: number; durata?: number; salvati?: number; condivisioni?: number }[];
  confronti: Confronto[]; errori: string[];
};
export type NotiziaRisultati = { tipo: 'pronto' | 'errore'; modo?: string; risultati?: Risultati; testo?: string };
export type DepsRisultati = {
  leggi<T>(k: string): Promise<T | undefined>;
  scrivi(k: string, v: unknown): Promise<unknown>;
  cancella(k: string): Promise<unknown>;
  invia(chat: string, s: Schermo): Promise<number | undefined>;
  mostra(chat: string, s: Schermo, msg?: number): Promise<number | undefined>;
  /** avvia risultati.yml: '' = partito, se no il motivo */
  lancia(): Promise<string>;
  chats: string[];
  adesso(): number;
};
const K = 'risultati', K_GIRO = 'risultati:giro', K_ASPETTA = 'risultati:aspetta', GIRO_VIVO = 20 * 60_000;

const n = (x: number) => Math.round(x).toLocaleString('it-IT'), virgola = (x: number) => String(x).replace('.', ',');
const giorno = (t: number) => new Date(t).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'short' });
const ICONA: Record<Dove, string> = { ig: '📸', tt: '🎵', yt: '▶️' }, NOME: Record<Dove, string> = { ig: 'Instagram', tt: 'TikTok', yt: 'YouTube' };
const VOCI: Record<string, string> = { gancio: '🪝 Gancio', durata: '⏱ Durata', argomento: '🗂 Argomento', copertina: '🖼 Copertina', scritta: '🔤 Scritta in copertina' };
const MINIMO = 4; // come REGOLE.minimo in scripts/risultati-conti.mjs (un test li confronta)

function rigaConfronto(c: Confronto): string {
  if (!c.vince) return '';
  const v = c.vince;
  return `${VOCI[c.id]}: <b>${esc(v.nome)}</b>\n<i>${c.misura === 'resta' ? 'Trattiene più degli altri' : 'Va meglio degli altri'} ${v.batte} volte su 10 (${v.quanti} video)${v.solido ? '' : '. È un indizio, non una prova'}.</i>`;
}
const rigaTipi = (c: Confronto) => `<b>${VOCI[c.id]}</b>\n${c.tipi.length ? c.tipi.map((t) => `${esc(t.nome)}: ${t.quanti} video, ${c.misura === 'resta' ? `${t.resta}% resta dopo 3 s` : `${virgola(t.volte ?? 0)}× il tuo solito`}`).join('\n') : 'ancora nessun dato'}`;

export function schermoRisultati(r: Risultati): Schermo {
  const piu = r.totale !== undefined && r.prima ? Math.round((r.totale / r.prima - 1) * 100) : undefined, vince = r.confronti.map(rigaConfronto).filter(Boolean);
  const pari = r.confronti.filter((c) => c.stato === 'pari'), pochi = r.confronti.filter((c) => c.stato === 'pochi'), elenco = (a: Confronto[]) => a.map((c) => VOCI[c.id].split(' ').slice(1).join(' ').toLowerCase()).join(', ');
  const yt = r.errori.find((e) => /^YouTube/.test(e)), altri = r.errori.filter((e) => e !== yt);
  return {
    testo: [
      titolo('🏆', 'I tuoi risultati', `7 giorni fino al ${giorno(r.quando)} · ${r.usciti === 1 ? '1 video uscito' : `${r.usciti} video usciti`}`), '',
      r.totale === undefined ? '👁 Le visualizzazioni della settimana arrivano dal prossimo lunedì.' : `👁 <b>${n(r.totale)}</b> visualizzazioni nuove${piu === undefined ? '' : ` (${piu >= 0 ? '+' : '−'}${Math.abs(piu)}% sulla settimana prima)`}`,
      (Object.keys(r.piattaforme) as Dove[]).map((p) => `${ICONA[p]} ${NOME[p]} ${n(r.piattaforme[p]!)}`).join(' · '),
      ...(r.migliori.length ? ['', '🔥 <b>I migliori</b>', ...r.migliori.map((m, i) => {
        const t = esc(tronca(m.titolo.replace(/\s*#\S+/g, '').trim() || 'video', 48));
        const sotto = [m.resta !== undefined ? `${m.resta}% resta dopo 3 s` : '', m.visione ? `visto ${m.visione} s${m.durata ? ` su ${m.durata}` : ''}` : '', m.salvati ? `🔖 ${n(m.salvati)}` : '', m.condivisioni ? `↗️ ${n(m.condivisioni)}` : ''].filter(Boolean).join(' · ');
        return `${i + 1}. ${m.link ? `<a href="${esc(m.link).replace(/"/g, '&quot;')}">${t}</a>` : t} <b>+${n(m.preso)}</b>${m.dove.length > 1 ? ` (${m.dove.map((d) => `${ICONA[d.p]} ${n(d.preso)}`).join(' ')})` : ''}${sotto ? `\n<i>${sotto}</i>` : ''}`;
      })] : []),
      '', '💡 <b>Cosa funziona</b>',
      ...(vince.length ? vince : ['Per ora nessuna differenza abbastanza netta.']),
      ...(pari.length ? [`<i>Nessuna differenza chiara: ${elenco(pari)}.</i>`] : []),
      ...(pochi.length ? [`<i>Troppo pochi video per dirlo: ${elenco(pochi)}. Ne servono almeno ${MINIMO} per tipo.</i>`] : []),
      '', dettagli([`${r.maturi} video nel confronto, coi numeri a 7 giorni dall'uscita. «1,4× il tuo solito» = 40% di visualizzazioni in più del tuo video tipico.`, '', ...r.confronti.flatMap((c) => [rigaTipi(c), ''])].slice(0, -1)),
      ...(yt ? ['', `▶️ <b>YouTube manca</b>\n<i>${esc(tronca(yt.replace(/^YouTube:\s*/, ''), 260))}</i>`] : []), ...altri.map((e) => `⚠️ ${esc(tronca(e, 200))}`),
    ].filter((x, i, a) => x || a[i - 1]).join('\n'),
    tasti: [[tasto('🔄 Aggiorna', 'ri:ora'), tasto('📈 Report', 'report')], ...(yt ? [[tasto('🔗 Ricollega YouTube', 'col')]] : []), fondo('soc')],
  };
}

export async function tastoRisultati(d: DepsRisultati, chat: string, data: string, msg: number | undefined, avviso: (t?: string) => Promise<unknown>): Promise<unknown> {
  const ultimo = await d.leggi<Risultati>(K);
  if (data === 'ri:giu') msg = undefined; // da un messaggio che deve restare (il piano del giorno)
  if (data !== 'ri:ora' && ultimo) { await avviso(); return d.mostra(chat, schermoRisultati(ultimo), msg); }
  await avviso('Leggo i numeri…');
  const gira = d.adesso() - ((await d.leggi<number>(K_GIRO)) || 0) < GIRO_VIVO, no = gira ? '' : await d.lancia();
  const id = (await d.mostra(chat, no ? { testo: errore('Non è partito', no), tasti: [[tasto('🔁 Riprova', 'ri:ora')], fondo('soc')] }
    : { testo: titolo('🏆', 'I tuoi risultati', '⏳ Leggo Instagram, TikTok e YouTube: 2–4 minuti, poi compaiono qui.'), tasti: [fondo('soc')] }, msg)) ?? msg;
  if (no) return id;
  if (!gira) await d.scrivi(K_GIRO, d.adesso());
  await d.scrivi(K_ASPETTA, { ...((await d.leggi<Record<string, number | null>>(K_ASPETTA)) || {}), [chat]: id ?? null });
  return id;
}

/** POST /risultati: il riassunto pronto, o perché non c'è. Dal tasto si aggiorna la schermata di chi aspetta, il lunedì va a tutte le chat. */
export async function notiziaRisultati(d: DepsRisultati, x: NotiziaRisultati | null): Promise<Response> {
  if (!x || (x.tipo !== 'errore' && !(x.tipo === 'pronto' && x.risultati?.confronti && x.risultati.migliori))) return new Response('dati mancanti', { status: 400 });
  const s: Schermo = x.tipo === 'errore' ? { testo: errore('I risultati della settimana non sono pronti', x.testo || ''), tasti: [[tasto('🔁 Riprova', 'ri:ora'), tasto('📈 Report', 'report')], fondo('soc')] } : schermoRisultati(x.risultati!);
  if (x.risultati && x.tipo === 'pronto') await d.scrivi(K, x.risultati);
  const aspetta = (await d.leggi<Record<string, number | null>>(K_ASPETTA)) || {};
  await d.cancella(K_ASPETTA); await d.cancella(K_GIRO);
  if (x.modo === 'lunedi') for (const chat of d.chats) await d.invia(chat, s);
  else for (const [chat, msg] of Object.entries(aspetta)) await d.mostra(chat, s, msg ?? undefined);
  return new Response('ok');
}
