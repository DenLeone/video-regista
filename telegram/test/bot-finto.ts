// Il bot Regista tutto finto: Telegram, GitHub, memoria, orologio e codici a caso. Nomi inventati.
// Lo usano le prove delle schermate; con SCHERMATE_FUORI=<file> le schermate viste si salvano per l'anteprima.
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) {
  if (s === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
  return next(s, c);
}`));

export const ORA = Date.parse('2026-12-28T17:30:00Z');
// l'orologio è fermo: i nomi automatici e le ore nei messaggi non cambiano da un giro all'altro
const Vera = Date;
globalThis.Date = class extends Vera {
  constructor(...a: unknown[]) { super(...((a.length ? a : [ORA]) as [number])); }
  static now() { return ORA; }
} as DateConstructor;
let giro = 0;
crypto.randomUUID = () => `00000000-0000-4000-8000-${String(++giro).padStart(12, '0')}`;
crypto.getRandomValues = (<T extends ArrayBufferView>(a: T) => { new Uint8Array(a.buffer, a.byteOffset, a.byteLength).fill(7); return a; }) as typeof crypto.getRandomValues;
// le attese lunghe del bot (raccolta dei file) qui non aspettano
const attesaVera = globalThis.setTimeout;
globalThis.setTimeout = ((f: () => void, ms?: number, ...x: unknown[]) => attesaVera(f, (ms || 0) >= 1000 ? 0 : ms, ...(x as []))) as typeof setTimeout;

export type Bottone = { text: string; callback_data?: string; url?: string; web_app?: { url: string }; style?: string };
export type Chiamata = { metodo: string; corpo: any };
export const chiamate: Chiamata[] = [];
export const lanciati: { dove: string; inputs: unknown }[] = [];
let esterne = 0;
export const guasti = { github: 204, telegram: '' }; // per provare gli errori

const ieri = (ore: number, min = 0) => new Date(ORA - ore * 3_600_000 - min * 60_000).toISOString();
const GIRI = [
  { id: 901, status: 'in_progress', conclusion: null, created_at: ieri(0, 9), run_started_at: ieri(0, 8), updated_at: ieri(0), html_url: 'https://github.com/x/y/actions/runs/901' },
  { id: 902, status: 'completed', conclusion: 'success', created_at: ieri(3), run_started_at: ieri(3), updated_at: ieri(2, 42), html_url: 'https://github.com/x/y/actions/runs/902' },
  { id: 903, status: 'completed', conclusion: 'failure', created_at: ieri(26), run_started_at: ieri(26), updated_at: ieri(25, 51), html_url: 'https://github.com/x/y/actions/runs/903' },
  { id: 904, status: 'completed', conclusion: 'cancelled', created_at: ieri(30), run_started_at: ieri(30), updated_at: ieri(29, 55), html_url: 'https://github.com/x/y/actions/runs/904' },
];
export const rete = { giri: GIRI as typeof GIRI | [] };
globalThis.fetch = (async (u: string | URL | Request, o?: RequestInit) => {
  const url = String(u);
  esterne++;
  if (url.includes('/dispatches')) {
    lanciati.push({ dove: /workflows\/([^/]+)/.exec(url)![1], inputs: JSON.parse(String(o?.body || '{}')) });
    return guasti.github === 204 ? new Response(null, { status: 204 }) : new Response(`{"message":"guasto <finto>","status":"${guasti.github}"}`, { status: guasti.github });
  }
  if (url.includes('api.telegram.org')) {
    const metodo = new URL(url).pathname.split('/').pop() || '';
    if (metodo === 'setMyCommands') esterne--; // parte una volta sola, quando cambia l'elenco dei comandi
    let corpo: any = {};
    if (o?.body instanceof FormData) (o.body as any).forEach((v: unknown, k: string) => { corpo[k] = typeof v === 'string' ? v : '(file)'; });
    else corpo = JSON.parse(String(o?.body || '{}'));
    if (typeof corpo.reply_markup === 'string') corpo.reply_markup = JSON.parse(corpo.reply_markup);
    chiamate.push({ metodo, corpo });
    if (guasti.telegram && metodo.startsWith('edit')) return Response.json({ ok: false, description: guasti.telegram });
    return Response.json({ ok: true, result: { message_id: metodo.startsWith('edit') ? corpo.message_id : 70, video: { file_id: 'V1' } } });
  }
  if (/actions\/workflows\/regista\.yml\/runs/.test(url)) return Response.json({ workflow_runs: rete.giri });
  return new Response('{}', { status: 404 });
}) as typeof fetch;

const cartelle = ['Lampada Luna', 'Zaino Vento', 'Tastiera Onda', 'Borraccia Nord', 'Cuffie Brina', 'Orologio Sabbia', 'Sedia Quercia', 'Microfono Eco', 'Zerbino Riga', 'Teiera Ambra', 'Ombrello Lampo', 'Penna Grafite'];
const pubblica = { fileId: 'F1', file: 'Lampada Luna - FINALE.mp4', didascalia: 'La lampada che segue il sole. Tu la useresti? #casa #luce #tech #setup #idee', youtube: { titolo: 'Lampada Luna: la prova' } };
const card = { nome: 'Zaino Vento', fasi: { scarico: '14 file, 6 GB', prepara: 'trascrizione e fogli', regia: 'scelgo i momenti' }, corrente: 'regia', minuti: 8, msg: { 1: 5 }, brief: 'Stile: blackden-v1' };
export function memoriaPiena(): Map<string, unknown> {
  return new Map<string, unknown>(Object.entries({
    versione_comandi: 999, tg_file: true, yt_pronto: true, ig_token: { token: 'x', rinnovata: ORA - 86_400_000 },
    tt_token: { access: 'a', scade: ORA + 1e6, refresh: 'r', refreshScade: ORA + 1e9, scope: 'user.info.basic,video.list,video.upload' },
    cartelle: { elenco: cartelle, vai: ['Zaino Vento'], aggiornato: ORA - 120_000 },
    'card:901': card, 'run:901': { nome: 'Zaino Vento', origine: '97' },
    'run:902': { nome: 'Lampada Luna', origine: '97', brief: 'Stile: blackden-v1', stile: 'blackden-v1', pubblica },
    'run:903': { nome: 'Teiera Ambra', origine: '97', brief: 'Stile: blackden-v1' }, 'run:904': 'Penna Grafite',
    'run:905': { nome: 'Cuffie Brina', origine: '97', stile: 'blackden-v1', pubblica, pubblicato: '📸 https://instagram.com/reel/x' },
    video: [
      { runId: '902', nome: 'Lampada Luna', file: 'Lampada Luna - FINALE.mp4', stile: 'blackden-v1', durata: 38, quando: ORA - 9_600_000, video: 'V902', runUrl: 'https://github.com/x/y/actions/runs/902', link: 'https://drive.google.com/file/d/f1', corpo: '✅ <b>Lampada Luna</b> · FINALE' },
      { runId: '905', nome: 'Cuffie Brina', file: 'Cuffie Brina - FINALE.mp4', stile: 'blackden-v1', durata: 41, quando: ORA - 90_000_000, video: 'V905', corpo: '✅ <b>Cuffie Brina</b> · FINALE' },
      { runId: '906', nome: 'Sedia Quercia', stile: 'KalOrizzontale', durata: 10, prova: 10, quando: ORA - 95_000_000, corpo: '🧪 <b>Sedia Quercia</b> · prova: i primi 10 s' },
    ],
    'run:906': { nome: 'Sedia Quercia', stile: 'KalOrizzontale', azione: 'render', secondi: 10 },
    'cm:C1': { id: 'C1', utente: 'prova.uno', testo: 'Quanto costa?', titolo: 'Lampada Luna', quando: ORA, proposta: 'Il prezzo è in bio.' },
    'pc:info': { cartelle: cartelle.slice(0, 6), stili: [{ id: 'nero', nome: 'Nero' }, { id: 'luce', nome: 'Luce' }], stile: 'nero', durata_s: 45 },
    'pc:visto:pc': ORA - 5000, 'pc:visto:tablet': ORA - 5000,
    'pc:scheda:o1': { chat: '1', msg: 5, titolo: 'Borraccia Nord', stato: 'attesa', quando: ORA - 60_000 }, 'pc:attesa:o1': { id: 'o1', quando: ORA - 60_000, tipo: 'nuovo', testo: 'Borraccia Nord' },
    'pc:scheda:o2': { chat: '1', msg: 6, titolo: 'Orologio Sabbia', stato: 'in_corso', quando: ORA - 60_000 }, 'pc:scheda:o3': { chat: '1', msg: 8, titolo: 'Microfono Eco', stato: 'fatto', quando: ORA - 60_000 },
    'raccolta:1': [{ m: 31, n: 'clip_1.mov', size: 420_000_000, tipo: 'video' }, { m: 32, n: 'voce.wav', size: 30_000_000, tipo: 'audio' }], 'raccolta_nome:1': 'Zerbino Riga', 'raccolta_msg:1': 44,
    'vocale:1': { comando: { azione: 'monta', cartella: 'Lampada Luna' }, file: { m: 33, n: 'vocale_33.ogg', size: 90_000, tipo: 'audio' }, testo: 'monta la lampada' },
    'scegli:907': { nome: 'Teiera Ambra', stili: ['blackden-v1', 'KalOrizzontale'] },
    'motion:1': { modello: 'luce', testi: { testo: 'NOME', sotto: '@prova', invito: 'Seguimi' } }, 'motion-ultima:1': { prompt: 'cerchio che si apre', codice: '<p>x</p>', formato: 'verticale' },
    'social:radar': ['esempio.uno'],
  }));
}
export const memoria = memoriaPiena();
export const azzera = () => { memoria.clear(); for (const [k, v] of memoriaPiena()) if (v !== undefined) memoria.set(k, structuredClone(v)); giro = 0; guasti.github = 204; guasti.telegram = ''; rete.giri = GIRI; };

const { default: bot, Memoria } = await import('../src/index');
const storage = {
  get: async (k: string) => structuredClone(memoria.get(k)), put: async (k: string, v: unknown) => { memoria.set(k, structuredClone(v)); },
  delete: async (k: string) => { memoria.delete(k); }, setAlarm: async () => {},
  list: async ({ prefix }: { prefix: string }) => new Map([...memoria].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))),
};
export const env: any = { ALLOWED_CHAT_ID: '1', TELEGRAM_SECRET: 's', TELEGRAM_BOT_TOKEN: 't', NOTIFY_TOKEN: 'n', GITHUB_TOKEN: 'g', GITHUB_REPO: 'x/y', TIKTOK_CLIENT_KEY: 'k', TIKTOK_CLIENT_SECRET: 's' };
const oggetto = new (Memoria as any)({ storage }, env);
env.MEMORIA = { idFromName: () => 'm', get: () => oggetto };

export type Esito = { chiamate: Chiamata[]; esterne: number; lanci: typeof lanciati };
async function fai(req: Request): Promise<Esito> {
  chiamate.length = 0; lanciati.length = 0; esterne = 0;
  const lavori: Promise<unknown>[] = [];
  const r = await bot.fetch(req, env, { waitUntil: (p: Promise<unknown>) => { lavori.push(p); } });
  if (r.status !== 200) throw new Error(`risposta ${r.status}`);
  await Promise.all(lavori);
  return { chiamate: [...chiamate], esterne, lanci: [...lanciati] };
}
const tg = (update: unknown) => fai(new Request('https://bot.test/tg', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 's' }, body: JSON.stringify(update) }));
export const scrivi = (text: string, altro = {}) => tg({ message: { chat: { id: 1 }, message_id: 3, text, ...altro } });
export const premi = (data: string) => tg({ callback_query: { id: 'c', data, message: { chat: { id: 1 }, message_id: 5 } } });
export const notifica = (corpo: unknown) => fai(new Request('https://bot.test/notify', { method: 'POST', headers: { 'x-regista-token': 'n' }, body: JSON.stringify(corpo) }));
export const spedisci = (rotta: string, f: FormData) => fai(new Request(`https://bot.test${rotta}`, { method: 'POST', headers: { 'x-regista-token': 'n' }, body: f }));
export const spedisciVideo = (campi: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(campi)) f.append(k, v); return fai(new Request('https://bot.test/video', { method: 'POST', headers: { 'x-regista-token': 'n' }, body: f })); };

export const messaggi = (e: Esito) => e.chiamate.filter((c) => /^(send|editMessage(Text|Caption))/.test(c.metodo));
export const testoDi = (c: Chiamata) => String(c.corpo.text ?? c.corpo.caption ?? '');
export const righeDi = (c: Chiamata): Bottone[][] => c.corpo.reply_markup?.inline_keyboard || [];
export const bottoni = (c: Chiamata) => righeDi(c).flat();
export const dati = (c: Chiamata) => bottoni(c).map((b) => b.callback_data).filter(Boolean) as string[];
export const avvisi = (e: Esito) => e.chiamate.filter((c) => c.metodo === 'answerCallbackQuery').map((c) => String(c.corpo.text || ''));
