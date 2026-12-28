// Pezzi comuni delle schermate del bot (28/12). Ogni schermata: titolo con una emoji, stato in una riga, poche righe, un'azione
// principale in cima, al massimo due tasti per riga, in fondo «Indietro» e «Menu». Le stesse regole valgono nel bot Squadra (den, bot/src/ui.js).
export type Colore = 'primary' | 'success' | 'danger'; // azione principale · conferma · ferma, scarta, elimina
export type Button = { text: string; callback_data?: string; url?: string; web_app?: { url: string }; style?: Colore };
export type Kb = Button[][];
// anteprima: URL di un'immagine mostrata grande sopra il testo (anteprima del link)
export type Schermo = { testo: string; tasti?: Kb; anteprima?: string };

export const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const tronca = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// callback_data: al massimo 64 byte (non caratteri), altrimenti Telegram rifiuta tutto il messaggio
const byte = (s: string) => new TextEncoder().encode(s).length;
export function corto(s: string, n = 64) {
  let t = s;
  while (byte(t) > n) t = t.slice(0, -1);
  return t;
}
export const tasto = (text: string, callback_data: string, style?: Colore): Button => ({ text, callback_data: corto(callback_data), ...(style ? { style } : {}) });
export const link = (text: string, url: string): Button => ({ text, url });
export const aCoppie = (b: Button[]): Kb => Array.from({ length: Math.ceil(b.length / 2) }, (_, i) => b.slice(i * 2, i * 2 + 2));

// ultima riga, sempre uguale
export const MENU = tasto('🏠 Menu', 'menu');
export const fondo = (indietro?: string): Button[] => [...(indietro ? [tasto('◀️ Indietro', indietro)] : []), MENU];
export const ANNULLA = tasto('✖️ Annulla', 'annulla');

// titolo (già protetto con esc) e, sotto, lo stato in una riga
export const titolo = (emoji: string, nome: string, stato = '') => `${emoji} <b>${nome}</b>${stato ? `\n${stato}` : ''}`;
// dettagli lunghi: chiusi, si aprono con un tocco
export const dettagli = (righe: string[]) => `<blockquote expandable>${righe.join('\n')}</blockquote>`;

// elenchi lunghi: una pagina per volta. `tasti` sono Avanti e Indietro dell'elenco (`<prefisso><pagina>`)
export function pagina<T>(elenco: T[], quale: number | undefined, prefisso: string, per = 8) {
  const tot = Math.max(1, Math.ceil(elenco.length / per)), n = Math.min(Math.max(0, Math.trunc(Number(quale) || 0)), tot - 1);
  return {
    voci: elenco.slice(n * per, n * per + per), inizio: n * per,
    dove: tot > 1 ? `pagina ${n + 1} di ${tot}` : '',
    tasti: [...(n > 0 ? [tasto('⬅️ Precedenti', `${prefisso}${n - 1}`)] : []), ...(n < tot - 1 ? [tasto('Altri ➡️', `${prefisso}${n + 1}`)] : [])],
  };
}

// cosa fare quando un servizio risponde male, con parole normali
function rimedio(tecnico: string): string {
  const stato = Number(/\bGitHub (\d{3})\b/.exec(tecnico)?.[1]);
  if (!stato) return '';
  if (stato === 401 || stato === 403) return 'La chiave che fa partire i lavori è scaduta o non basta più: va rinnovata.';
  if (stato === 404) return 'Non trovo più il lavoro da far partire.';
  if (stato === 422) return 'La richiesta è stata rifiutata: di solito il bot e il montaggio non sono alla stessa versione.';
  if (stato === 429) return 'Troppe richieste in poco tempo: riprova tra qualche minuto.';
  return stato >= 500 ? 'GitHub ha un problema in questo momento: riprova tra qualche minuto.' : '';
}
// errore leggibile: cosa non è riuscito, cosa fare, e in fondo il dettaglio tecnico corto
export function errore(cosa: string, tecnico = '', fare = ''): string {
  const t = tecnico.replace(/\s+/g, ' ').trim();
  const aiuto = fare || rimedio(t);
  if (!t) return `⚠️ <b>${cosa}</b>${aiuto ? `\n${aiuto}` : ''}`;
  // una frase scritta dal bot è già la spiegazione; il gergo va in fondo
  if (!/\bGitHub \d{3}\b|[{}]|HTTP \d/.test(t)) return `⚠️ <b>${cosa}</b>\n${esc(tronca(t, 400))}${fare ? `\n${fare}` : ''}`;
  return `⚠️ <b>${cosa}</b>${aiuto ? `\n${aiuto}` : ''}\n${dettagli([`Dettaglio tecnico: <code>${esc(tronca(t, 300))}</code>`])}`;
}
// elenco vuoto: come si riempie
export const vuoto = (emoji: string, nome: string, come: string) => `${titolo(emoji, nome, 'Ancora niente qui.')}\n\n${come}`;
