// 🛑 Critico del gancio (3/12, «scroll-stopper»): prima del render controlla i primi secondi del piano, come chi scorre il feed.
// 1. qualcosa da leggere a 0 s (gancio a schermo entro 0,1 s);
// 2. almeno 2 cambi visivi nei primi 2,5 s (taglio, salto di zoom, una grafica che entra);
// 3. nell'apertura nessun tratto di sola faccia ferma più lungo di 2,2 s;
// 4. la prima frase detta al massimo di 14 parole.
// Dove può corregge da solo, sul piano PRIMA dei tagli (tempi delle clip = sorgente): micro-salto di zoom (Style Guide 2.6,
// 100 ↔ 108%) a metà dei tratti fermi e prima grafica anticipata; la frase lunga e il gancio mancante restano avvisi per Denis.
// Mai con la camera fissa (Kal, «camera fissa»): lì solo avvisi.
// Le stesse regole di den/scripts/controlli-video.mjs (quello guarda il video finito), qui sul piano: repo pubblico, log con soli numeri.

export const APERTURA = 3.0;
export const CAMBI = { entro: 2.5, minimo: 2 };
export const FERMO_MAX = 2.2;
export const PAROLE_MAX = 14;
export const MICRO_PUNCH = 1.08;
const q = (x) => +Number(x).toFixed(3);
const durata = (c) => c.end - c.start;

// le grafiche che entrano (al loro `at`): scritte, schermate, schede delle clip, prove, icone, titolo prodotto
function entrate(piano) {
  const t = [];
  for (const k of piano.keywords || []) t.push({ at: k.gancio ? 0 : k.at, tipo: 'scritta', gancio: Boolean(k.gancio), ref: k });
  for (const s of piano.schermate || []) t.push({ at: s.at, tipo: 'schermata', gancio: Boolean(s.gancio), ref: s });
  for (const campo of ['documenti', 'mappe', 'grafici', 'icone', 'iconeConcetto', 'etichette']) for (const x of piano[campo] || []) t.push({ at: x.at, tipo: campo, ref: x });
  if (piano.titoloProdotto) t.push({ at: piano.titoloProdotto.at, tipo: 'titoloProdotto', ref: piano.titoloProdotto });
  let c0 = 0;
  for (const c of piano.clips || []) { if (c.inserto) t.push({ at: c0, tipo: 'scheda', ref: c }); c0 += durata(c); }
  return t.sort((a, b) => a.at - b.at);
}

// i cambi visivi (secondi) dentro (0, fino]: tagli tra clip, grafiche che entrano
function cambi(piano, fino) {
  const out = [];
  let t = 0;
  for (const c of piano.clips || []) { if (t > 0.05 && t <= fino) out.push(t); t += durata(c); }
  for (const e of entrate(piano)) if (e.at > 0.05 && e.at <= fino) out.push(e.at);
  return [...new Set(out.map(q))].sort((a, b) => a - b);
}

// la prima frase detta: le parole fino al primo punto o alla prima pausa di 0,35 s
export function primaFrase(parole = []) {
  const out = [];
  for (let i = 0; i < parole.length; i++) {
    out.push(parole[i].w);
    if (/[.!?]$/.test(parole[i].w) || (parole[i + 1] && parole[i + 1].at - (parole[i].at + parole[i].dur) >= 0.35)) break;
  }
  return out;
}

/** Il giudizio, senza toccare niente: { ok, problemi: [codici], numeri } */
export function criticaGancio(piano) {
  const e = entrate(piano);
  const gancio = e.some((x) => x.at <= 0.1 && (x.gancio || x.tipo !== 'scritta'));
  const c = cambi(piano, CAMBI.entro);
  // tratti fermi nell'apertura: tra due cambi (o inizio/fine apertura) con la stessa clip parlata
  const punti = [0, ...cambi(piano, APERTURA), APERTURA];
  const fermo = Math.max(...punti.slice(1).map((p, i) => p - punti[i]));
  const parole = primaFrase(piano.parole).length;
  const problemi = [
    ...(gancio ? [] : ['gancio']),
    ...(c.length >= CAMBI.minimo ? [] : ['cambi']),
    ...(fermo > FERMO_MAX + 1e-6 ? ['fermo'] : []),
    ...(parole > PAROLE_MAX ? ['frase'] : []),
  ];
  return { ok: !problemi.length, problemi, numeri: { cambi: c.length, fermo: q(fermo), parole } };
}

/**
 * Corregge il piano sul posto (prima di tagliaSegmenti): micro-salto di zoom nei tratti fermi delle clip parlate e prima grafica
 * anticipata. Ritorna { prima, dopo, salti, anticipata } (prima/dopo = criticaGancio).
 */
export function correggiGancio(piano, { cameraFissa = false } = {}) {
  const prima = criticaGancio(piano);
  let salti = 0, anticipata = false;
  if (!cameraFissa && prima.problemi.some((p) => p === 'cambi' || p === 'fermo')) {
    // 1) prima grafica anticipata: una grafica (non il gancio) che entra poco dopo i 2,5 s viene a 2,3 s
    const g = entrate(piano).find((x) => !x.gancio && x.at > CAMBI.entro && x.at <= CAMBI.entro + 1.5 && 'at' in x.ref && x.tipo !== 'scheda');
    if (g && cambi(piano, CAMBI.entro).length < CAMBI.minimo) {
      const fine = g.ref.at + (g.ref.dur ?? 0);
      g.ref.at = q(CAMBI.entro - 0.2);
      if (g.ref.dur != null) g.ref.dur = q(fine - g.ref.at);
      anticipata = true;
    }
    // 2) micro-salto: le clip parlate dell'apertura si dividono nei tratti fermi (la seconda metà a 108%); voce e tempi uguali
    for (let giro = 0; giro < 4; giro++) {
      const dopo = criticaGancio(piano);
      if (!dopo.problemi.some((p) => p === 'cambi' || p === 'fermo')) break;
      const punti = [0, ...cambi(piano, APERTURA), APERTURA];
      let k = 0;
      for (let i = 1; i < punti.length; i++) if (punti[i] - punti[i - 1] > punti[k + 1] - punti[k]) k = i - 1;
      const meta = (punti[k] + punti[k + 1]) / 2;
      // la clip sotto il punto a metà del tratto più lungo
      let t = 0, idx = -1;
      for (let i = 0; i < piano.clips.length; i++) { if (meta > t + 0.4 && meta < t + durata(piano.clips[i]) - 0.4) { idx = i; break; } t += durata(piano.clips[i]); }
      const c = piano.clips[idx];
      if (!c || c.broll || c.lento || c.rampa || c.inserto) break; // con la scheda sopra la faccia non è ferma
      const d = q(meta - t);
      const a = { ...c, end: q(c.start + d) };
      const b = { ...c, start: q(c.start + d), punch: c.punch ? false : MICRO_PUNCH };
      if (c.audio) b.audio = { ...c.audio, start: q(c.audio.start + d) };
      piano.clips.splice(idx, 1, a, b);
      salti++;
    }
  }
  return { prima, dopo: criticaGancio(piano), salti, anticipata };
}

// ✂️ Bordi del parlato (Denis 4/12: «qua[no]», l'ultima sillaba mozzata alla fine dell'ultima parola di Whisper). Ogni pezzo
// di voce tiene almeno TESTA_PAROLA s prima della prima parola (TESTA_APERTURA sulla prima clip del video, Style Guide 2.2:
// la voce parte entro 0,1 s) e CODA_PAROLA dopo l'ultima (CODA_CHIUSURA sull'ultima clip del video). Solo allargando, mai
// oltre metà della pausa verso la parola prima/dopo nel file (niente parole altrui, niente audio ripetuto tra due pezzi
// attaccati), mai fuori dal file [0, durata]. prima/ultima = {s, e} della prima e ultima parola tenute; dPrima = fine della
// parola prima nel file, dDopo = inizio di quella dopo (null se non ci sono).
export const TESTA_PAROLA = 0.15, TESTA_APERTURA = 0.1, CODA_PAROLA = 0.15, CODA_CHIUSURA = 0.45;
export function margini({ inizio, fine, prima, ultima, dPrima = null, dDopo = null, durata = Infinity, testa = TESTA_PAROLA, coda = CODA_PAROLA }) {
  const giu = dPrima != null ? (dPrima + prima.s) / 2 : 0;
  const su = Math.min(durata, dDopo != null ? (ultima.e + dDopo) / 2 : Infinity);
  return { inizio: q(Math.max(0, Math.min(inizio, Math.max(giu, prima.s - testa)))), fine: q(Math.min(Math.max(fine, Math.min(su, ultima.e + coda)), durata)) };
}

// 🔁 False partenze (Denis 4/12: «il parallelo con l'ultima, il parallelo con l'ultima cena ci sta» rimasto nel video).
// `tokens` = parole normalizzate (minuscole, senza punteggiatura). Dentro un pezzo: 2–5 parole ridette subito uguali →
// { da, n }, le parole da togliere sono da … da+n-1 (la prima volta); null se non ce ne sono. Una parola sola ripetuta
// («no no», «molto molto») resta: spesso è voluta.
export function falsaPartenza(tokens, { min = 2, max = 5 } = {}) {
  for (let i = 0; i < tokens.length; i++) {
    for (let n = max; n >= min; n--) {
      if (i + 2 * n > tokens.length) continue;
      if (tokens.slice(i, i + n).every((t, k) => t && t === tokens[i + n + k])) return { da: i, n };
    }
  }
  return null;
}
// 🔁 Ripresa dentro la stessa frase (15/12, «l'ho portata più di una volta su questo mio canale se l'ho portata più di una volta perché…»):
// una sequenza di 3–6 parole uguali (o quasi: una sola diversa da 5 parole in su) che ricompare entro `secondi` secondi → il primo tentativo
// esce, parole comprese tra le due volte, e resta la ripresa. { da, n }: da togliere le parole da … da+n-1. `tempi` = [{ s }] delle parole
// (per il limite di secondi); senza, conta solo la distanza in parole (al massimo 30). Più lunga vince, a parità la prima.
export function ripresaInterna(tokens, { min = 3, max = 6, tempi = null, secondi = 8 } = {}) {
  const uguali = (a, b, n) => { let d = 0; for (let k = 0; k < n; k++) if (!a[k] || a[k] !== b[k]) d++; return d <= (n >= 5 ? 1 : 0); };
  // prima le ripetizioni esatte (non si toglie una parola in più), poi quelle con una parola diversa
  for (const tolleranza of [0, 1]) {
    for (let n = max; n >= min; n--) {
      for (let i = 0; i + 2 * n <= tokens.length; i++) {
        for (let j = i + n; j + n <= tokens.length; j++) {
          if (tempi ? (tempi[j]?.s ?? 0) - (tempi[i]?.s ?? 0) > secondi : j - i > 30) break;
          if (new Set(tokens.slice(i, i + n)).size < 2) continue; // niente «sì sì sì»
          if (uguali(tokens.slice(i, i + n), tokens.slice(j, j + n), n) && (tolleranza > 0 || tokens.slice(i, i + n).every((t, k) => t === tokens[j + k]))) return { da: i, n: j - i };
        }
      }
    }
  }
  // 🔁 Ripresa ravvicinata (< 5 s) con l'ultima parola del primo tentativo cambiata o troncata (Luna Ultra 15/12):
  // «fare color col- | fare color correction», «e non dovendo | e non volendo». Si tiene il secondo tentativo.
  for (let n = max; n >= 2; n--) {
    for (let i = 0; i + 2 * n <= tokens.length; i++) {
      const j = i + n;
      if (tempi && (tempi[j]?.s ?? 0) - (tempi[i]?.s ?? 0) > 5) continue;
      const a = tokens.slice(i, i + n), b = tokens.slice(j, j + n);
      if (n >= 3 ? !a.slice(0, -1).every((t, k) => t && t === b[k]) : !(a[0] && a[0] === b[0])) continue;
      if (new Set(a).size < 2 || a.at(-1) === b.at(-1) || !paroleSimili(a.at(-1), b.at(-1))) continue;
      return { da: i, n };
    }
  }
  return null;
}
// Una parola troncata o riscritta: stesse prime due lettere (la troncata è corta) oppure al massimo 2 lettere diverse su parole lunghe
export function paroleSimili(a, b) {
  a = String(a || ''); b = String(b || '');
  if (a.length < 2 || b.length < 2 || /\d/.test(a + b)) return false;
  const [c, l] = a.length <= b.length ? [a, b] : [b, a];
  if (l.startsWith(c) || (c.length <= 4 && l.slice(0, 2) === c.slice(0, 2))) return true;
  if (Math.abs(a.length - b.length) > 2 || l.length < 5) return false;
  let d = 0; const m = Math.min(a.length, b.length);
  for (let k = 0; k < m; k++) if (a[k] !== b[k]) d++;
  return d + Math.abs(a.length - b.length) <= 2;
}
// Tra due pezzi vicini: il primo è solo l'inizio (2–5 parole) del secondo, che poi continua → il primo esce
export function prefissoTroncato(a, b, { min = 2, max = 5 } = {}) {
  return a.length >= min && a.length <= max && b.length > a.length && a.every((t, k) => t && t === b[k]);
}

// 🕳️ ripetizione nascosta da Whisper (Gita, 4/12): «E [il parallelo con l'ultima,] il parallelo…» trascritto come una «E» lunga 1,5 s.
// Si guarda solo la durata della singola parola (fine − inizio), mai il silenzio tra due parole: pause volute e respiri restano.
// Parola corta = al massimo 3 lettere. Indice della prima parola così, o -1. Parole allineate: conta il tratto di Groq (audio.mjs conVoceNascosta).
export const BUCO_PAROLA = 0.8;
export function parolaBuco(parole, { max = BUCO_PAROLA, lettere = 3 } = {}) {
  // numeri e sigle («5.7k», «x5», «360») si dicono piano e sono lunghi: non nascondono parlato (Insta360 X5 3: «5.7k» tolta per sbaglio)
  return parole.findIndex((w) => { const n = (String(w.w).match(/\p{L}/gu) || []).length; return n > 0 && n <= lettere && !/\d/.test(String(w.w)) && (w.groq ? w.groq[1] - w.groq[0] : w.e - w.s) > max; });
}

// ⏱️ Pausa più lunga tra due parole consecutive del piano finito (15/12, «pause di pensiero»): conta il vuoto tra una parola e la
// successiva sulla timeline, tagli compresi. piano.parole = [{ at, dur, w }]. Serve a vedere se le soglie del taglio (taglio.mjs)
// arrivano davvero fino al video, anche dopo J/L-cut, musica e stacchi sulla battuta.
export function pausaMassimaTraParole(piano, { oltre = 0.4 } = {}) {
  const w = (piano?.parole || []).filter((x) => Number.isFinite(x.at) && Number.isFinite(x.dur)).sort((a, b) => a.at - b.at);
  let max = 0, dove = null, n = 0;
  for (let i = 1; i < w.length; i++) {
    const vuoto = w[i].at - (w[i - 1].at + w[i - 1].dur);
    if (vuoto > oltre) n++;
    if (vuoto > max) { max = vuoto; dove = { at: +(w[i - 1].at + w[i - 1].dur).toFixed(2), da: w[i - 1].w, a: w[i].w }; }
  }
  return { max: +max.toFixed(3), dove, n };
}

// 🔇 Il silenzio più lungo DENTRO i pezzi del piano, misurato sulla traccia (15/12: la pausa tra i tempi di Whisper diceva 0,70 s mentre nel video
// c'erano buchi di 2,5 s dentro parole che Groq aveva allungato). Per ogni pezzo con la voce, l'intervallo [audio.start, audio.start + durata]
// si interseca con i silenzi veri della sorgente (`silenzi` di materiale.json). Dà { max, dove: { at, file }, n } con n = pezzi con un silenzio > oltre.
// Prima dei tagli (clip.audio.start in secondi della sorgente). Senza silenzi misurati → null.
export function silenzioPiuLungoNeiPezzi(piano, silenziPerVoce, { oltre = 0.4 } = {}) {
  let max = 0, dove = null, n = 0, t = 0, misurati = 0;
  for (const c of piano?.clips || []) {
    const dur = c.end - c.start;
    const sil = c.audio?.file ? silenziPerVoce?.[c.audio.file] : null;
    if (sil?.length) {
      misurati++;
      const a0 = c.audio.start, a1 = a0 + dur;
      let lungo = 0, doveC = 0;
      for (const [x, y] of sil) { const lo = Math.max(x, a0), hi = Math.min(y, a1); if (hi - lo > lungo) { lungo = hi - lo; doveC = lo; } }
      if (lungo > oltre) n++;
      if (lungo > max) { max = lungo; dove = { at: +(t + doveC - a0).toFixed(2), file: c.audio.file }; }
    }
    t += dur;
  }
  return misurati ? { max: +max.toFixed(3), dove, n } : null;
}
