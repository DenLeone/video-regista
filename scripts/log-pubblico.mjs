// Il repo è pubblico: un errore va nel log senza nomi, percorsi di Drive o testi. Il messaggio intero va solo al bot.
export function perLog(e) {
  const t = String(e?.message || e);
  if (/^Command failed/.test(t)) return `comando non riuscito${e?.status ? ` (codice ${e.status})` : ''}`; // rclone: il messaggio contiene il comando, col nome della cartella
  if (e instanceof SyntaxError) return 'JSON non valido'; // il messaggio di Node riporta un pezzo del testo
  return t.split('\n')[0].replace(/«.*?(?:»|$)/g, '«…»').slice(0, 200);
}
