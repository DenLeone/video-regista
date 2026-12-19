// 🔊 SFX del motore unico (11/12): un suono per evento, dal pacchetto vero di Denis, con il pre-lap.
// I ruoli sono i file di public/sfx/<ruolo>.wav: su GitHub Actions li scrive scripts/suoni-veri.mjs con i suoni comprati da
// Denis (pack e Suoni/Effetti su Drive), sul PC restano i sintetici del repo. Livelli dalla Style Guide 5.5 (gancio −18 dB,
// il resto −22 dB), spostati tutti insieme da `sfxProfile.gainDb` (−18 = come la guida).
// Pre-lap: il suono parte 3 fotogrammi (100 ms a 30 fps) prima dell'impatto visivo, così il picco cade sullo scatto della grafica.
// Modulo puro (niente Remotion): lo provano i test in Node.

export type EventoSfx = 'hook' | 'punch-in' | 'word-pop' | 'callout' | 'card' | 'fullscreen-in' | 'wipe' | 'pan';

export const SFX_EVENTO: Record<EventoSfx, { ruolo: string; db: number }> = {
  hook: { ruolo: 'impatto', db: -18 }, // impatto basso e corto, al fotogramma 0
  'punch-in': { ruolo: 'whoosh', db: -22 }, // un soffio, al massimo ogni 4 s (e solo se lo stile lo accende)
  'word-pop': { ruolo: 'ui_in', db: -22 },
  callout: { ruolo: 'ui_in', db: -22 }, // dato che entra: click secco
  card: { ruolo: 'ui_in', db: -22 },
  'fullscreen-in': { ruolo: 'whoosh', db: -22 },
  // 17/12 (blackden-tahrima-v1): wipe dello split e pan di rivelazione, il soffio a −18 dB (sfxProfile.gainDb −18 = come qui)
  wipe: { ruolo: 'whoosh', db: -18 },
  pan: { ruolo: 'whoosh', db: -18 },
};

export const PRELAP_FRAMES = 3;
export const GAP_SOFFIO_SEC = 4; // Style Guide 5.5: transizioni, al massimo un soffio ogni 4 s
const GAP_POP_SEC = 1.5;
const LIVELLO_GUIDA = -18;

export type ProfiloSfx = {
  popOnHook: boolean;
  whooshOnCard: boolean;
  popOnActiveWord: boolean;
  gainDb: number;
  onPunchIn?: boolean;
  onModulo?: boolean;
  onFullscreen?: boolean;
};

export type ColpoSfx = { evento: EventoSfx; ruolo: string; frame: number; impattoFrame: number; volume: number };

const lineare = (db: number) => Math.max(0, Math.min(1, Math.pow(10, db / 20)));

/** Il frame d'inizio del suono: impatto meno il pre-lap, mai prima di 0. */
export const inizioSuono = (impattoSec: number, fps: number) => Math.max(0, Math.round(impattoSec * fps) - PRELAP_FRAMES);

export function eventiSfx({
  profilo,
  fps,
  hook,
  punchIns = [],
  parolePop = [],
  cards = [],
  moduli = [],
  scala = 1,
  extra = [],
}: {
  profilo: ProfiloSfx;
  fps: number;
  hook?: { startSec: number } | null;
  punchIns?: { startSec: number }[];
  parolePop?: { startSec: number }[];
  cards?: { startSec: number }[];
  moduli?: { startSec: number; tipo: string }[];
  scala?: number;
  /** eventi dati dallo stile (es. wipe e pan di tahrima), sempre sul soffio ogni 4 s al massimo. */
  extra?: { evento: EventoSfx; sec: number }[];
}): ColpoSfx[] {
  const grezzi: { evento: EventoSfx; sec: number }[] = [];
  if (hook && profilo.popOnHook) grezzi.push({ evento: 'hook', sec: hook.startSec });
  if (profilo.onPunchIn) for (const p of punchIns) grezzi.push({ evento: 'punch-in', sec: p.startSec });
  if (profilo.popOnActiveWord) for (const w of parolePop) grezzi.push({ evento: 'word-pop', sec: w.startSec });
  if (profilo.whooshOnCard) for (const c of cards) grezzi.push({ evento: 'card', sec: c.startSec });
  for (const m of moduli) {
    const full = m.tipo === 'capitolo' || m.tipo === 'confronto';
    if (full ? profilo.onFullscreen !== false : profilo.onModulo !== false) grezzi.push({ evento: full ? 'fullscreen-in' : m.tipo === 'callout' ? 'callout' : 'card', sec: m.startSec });
  }
  for (const e of extra) if (SFX_EVENTO[e.evento] && Number.isFinite(e.sec)) grezzi.push({ evento: e.evento, sec: e.sec });
  grezzi.sort((a, b) => a.sec - b.sec);
  const spostamento = profilo.gainDb - LIVELLO_GUIDA;
  const ultimo = new Map<string, number>();
  const out: ColpoSfx[] = [];
  for (const g of grezzi) {
    const { ruolo, db } = SFX_EVENTO[g.evento];
    const gap = ruolo === 'whoosh' ? GAP_SOFFIO_SEC : GAP_POP_SEC;
    if (g.sec - (ultimo.get(ruolo) ?? -Infinity) < gap) continue;
    ultimo.set(ruolo, g.sec);
    out.push({ evento: g.evento, ruolo, frame: inizioSuono(g.sec, fps), impattoFrame: Math.round(g.sec * fps), volume: lineare(db + spostamento) * scala });
  }
  return out;
}
