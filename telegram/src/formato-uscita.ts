// Formato di uscita dei video orizzontali (11/12): 16:9 oppure 4:3 (girato 16:9 ritagliato e centrato sul viso, 1440×1080).
// Modulo puro, senza dipendenze: il bot gira in una copia pulita del repo senza node_modules (scripts/bot-check.sh), quindi qui
// niente import di stili/formato.ts (che porta con sé zod). Le stesse regole stanno in stili/formato.ts (formatoDalBrief).

/** Scelta salvata nel brief del bot: '9:16' = verticale (nessun parametro, il flusso di sempre). */
export type ScelteFormato = '16:9' | '4:3' | '9:16';
export type FormatoUscita = '16:9' | '4:3';

/** Codici dei tasti (nel callback_data i due punti dividono i campi, quindi 169 e non 16:9). */
export const CODICI_FORMATO: Record<string, ScelteFormato> = { '169': '16:9', '43': '4:3', '916': '9:16' };

// stesso criterio di formatoDalBrief (stili/formato.ts): «Formato: 16:9», «Formato: orizzontale», «Formato: 4:3»
export const formatoNelTesto = (t = ''): ScelteFormato => {
  if (/formato\s*:\s*4\s*[:x/]\s*3/i.test(t)) return '4:3';
  return /formato\s*:\s*(16\s*[:x/]\s*9|orizzontal)/i.test(t) ? '16:9' : '9:16';
};

/**
 * Il flusso è orizzontale quando il bot lo sa davvero: lo stile scelto è orizzontale (Kal Orizzontale), le note dicono
 * «Formato: 16:9/4:3/orizzontale», oppure Denis ha aperto lui il passo Formato dal riepilogo. Per le cartelle di Drive il bot
 * non vede il girato, quindi senza uno di questi segnali non chiede niente.
 */
export const flussoOrizzontale = (d: { stile?: string; note?: string; formato?: ScelteFormato }): boolean =>
  Boolean(d.formato) || /orizzontal/i.test(d.stile || '') || formatoNelTesto(d.note) !== '9:16';

/** Il parametro per il workflow: solo 16:9 o 4:3; il verticale (o nessuna scelta) non manda niente e il dispatch resta identico. */
export const formatoPerWorkflow = (f?: string): FormatoUscita | undefined => (f === '16:9' || f === '4:3' ? f : undefined);

/** Misure dichiarate a Telegram per un video orizzontale (altrimenti lo mostra stirato). */
export const misureTelegram = (info?: { orizzontale?: boolean; quattroTerzi?: boolean }): { width: number; height: number } =>
  info?.quattroTerzi ? { width: 960, height: 720 } : info?.orizzontale ? { width: 1280, height: 720 } : { width: 720, height: 1280 };
