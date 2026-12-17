// ⏱️ Tempi dentro «scarico» e «prepara» (17/12): sul girato da 3–7 GB la fase prepara durava 9–11 minuti ed era un blocco
// unico nel log. Ogni sotto-fase (scarico, ffprobe, voce, livelli, trascrizione, fogli, hero frame, cache…) somma qui i suoi
// secondi e quante volte è girata; in fondo una riga sola nel log e il dettaglio in _regista/tempi.json.
// Solo nomi di fase, secondi e numeri: mai nomi di file, testi o chiavi (il log è pubblico).

const durata = (ms) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function cronometro(ora = () => Date.now()) {
  const voci = new Map(); // nome → { ms, n, nota }
  const voce = (nome) => {
    if (!voci.has(nome)) voci.set(nome, { ms: 0, n: 0, nota: '' });
    return voci.get(nome);
  };
  const somma = (nome, t) => { const v = voce(nome); v.ms += ora() - t; v.n++; };
  // misura una funzione, sincrona o async: il risultato (o l'errore) passa com'è
  function misura(nome, fn) {
    const t = ora();
    let r;
    try { r = fn(); } catch (e) { somma(nome, t); throw e; }
    if (r && typeof r.then === 'function') return r.finally(() => somma(nome, t));
    somma(nome, t);
    return r;
  }
  // una nota breve accanto alla fase (es. «4.2 GB, 61 MB/s», «2 hit, 1 miss»)
  const nota = (nome, testo) => { voce(nome).nota = String(testo || ''); };
  // una voce con la sola nota (es. «cache-analisi: miss») non ha secondi
  const riga = () => [...voci].map(([nome, v]) => (v.n ? `${nome} ${durata(v.ms)}${v.n > 1 ? ` ×${v.n}` : ''}${v.nota ? ` (${v.nota})` : ''}` : `${nome}: ${v.nota}`)).join(' · ');
  const dati = () => Object.fromEntries([...voci].map(([nome, v]) => [nome, { s: Math.round(v.ms / 100) / 10, n: v.n, ...(v.nota ? { nota: v.nota } : {}) }]));
  return { misura, nota, riga, dati, vuoto: () => voci.size === 0 };
}

// velocità di uno scarico: «4.2 GB, 61 MB/s» (niente velocità sotto il secondo o senza byte)
export function notaScarico(byte, ms) {
  const peso = byte >= 1e9 ? `${(byte / 1e9).toFixed(1)} GB` : `${Math.round(byte / 1e6)} MB`;
  return ms >= 1000 && byte > 0 ? `${peso}, ${Math.round(byte / 1e6 / (ms / 1000))} MB/s` : peso;
}
