// ⏰ I giri di GitHub a orario li avvia il cron di Cloudflare, ogni minuto (29/12). Quello di GitHub partiva 5–10 ore dopo o saltava: il 28/12 la
// riserva dell'Editoriale delle 13:45 è partita a mezzanotte. Ognuno si può avviare due volte senza danni: l'Editoriale si ferma se il
// carosello è già uscito, il riordino ha una coda sola e un giro finito non fa niente.
export type GiroProgrammato = { workflow: string; inputs?: Record<string, string> };

const ROMA = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function giriProgrammati(quando: Date): GiroProgrammato[] {
  const roma = ROMA.format(quando), giri: GiroProgrammato[] = [];
  if (roma === '07:41') giri.push({ workflow: 'guardia.yml' });
  if (roma === '13:45') giri.push({ workflow: 'editoriale-pubblica.yml', inputs: { azione: 'orario' } });
  if (roma === '09:07' && quando.getUTCDay() === 1) giri.push({ workflow: 'risultati.yml', inputs: { modo: 'lunedi' } }); // 🏆 risultati.ts
  if (quando.getUTCMinutes() === 41 && quando.getUTCHours() % 3 === 0) giri.push({ workflow: 'riordino.yml', inputs: { modo: 'continua' } });
  return giri;
}

/** 🌙 Il sorter in background (sorter.ts): ogni ora mentre si prova il campione, ogni 3 ore da acceso, mai da spento. */
export const giroFondo = (quando: Date, fase?: string): GiroProgrammato[] =>
  quando.getUTCMinutes() === 11 && (fase === 'prova' || (fase === 'acceso' && quando.getUTCHours() % 3 === 0)) ? [{ workflow: 'riordino.yml', inputs: { modo: 'fondo' } }] : [];

/** 🎬 Il regista di notte (notte.ts), se è acceso: alle 3:17 parte, alle 8:03 racconta com'è andata. */
export const oraNotte = (quando: Date): 'parti' | 'racconta' | undefined => (({ '03:17': 'parti', '08:03': 'racconta' }) as const)[ROMA.format(quando) as '03:17' | '08:03'];
