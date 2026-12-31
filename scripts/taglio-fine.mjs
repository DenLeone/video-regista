// ✂️ Taglio fine del parlato (31/12, stile eterno-v1): lavora sul piano già fatto, prima della pulizia della voce e del render. Solo codice, niente AI,
// stesso risultato su ogni macchina dello stesso giro.
//   1. bordi: ogni tratto detto comincia e finisce dove il suono comincia e finisce davvero (energia piena + banda alta: s, f, t, k sono deboli),
//      cercando fino a 150 ms oltre il taglio; prima della voce resta meno aria che dopo;
//   2. pause: dentro una frase corte, dopo un punto più lunghe, mai oltre `pausaMax`;
//   3. esitazioni e ripetizioni: escono solo sopra una soglia di fiducia. Nel dubbio la parola resta.
// Tutti i tagli cadono su un fotogramma intero: audio e immagine non si spostano fra loro. Nel registro solo motivi e tempi, mai le parole.
import { execFileSync } from 'node:child_process';

export const PROFILO_FINE = { cerca: 0.15, prima: 0.05, dopo: 0.08, primaPunto: 0.09, dopoPunto: 0.17, pausaMax: 0.36, fiducia: 0.8, clipMin: 0.3 };
const SR = 16000, HOP = 0.005, PASSO = SR * HOP, FIN = SR * 0.02;

export function leggiVoce(file) {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~1)));
}
/** Quanto si sente, ogni 5 ms, in due bande: tutta (sopra 90 Hz, senza ronzio) e alta (sopra 2,5 kHz). dB sopra il fondo del posto */
export function ascolta(pcm, da, a) {
  const i0 = Math.max(0, Math.floor(da / HOP)), i1 = Math.min(Math.floor((pcm.length - FIN) / PASSO), Math.ceil(a / HOP)), n = Math.max(0, i1 - i0);
  const banda = (hz) => { // passa-alto del secondo ordine, poi RMS su 20 ms centrati
    const k = Math.tan(Math.PI * hz / SR), q = Math.SQRT1_2, nn = 1 / (1 + k / q + k * k), b0 = nn, a1 = 2 * (k * k - 1) * nn, a2 = (1 - k / q + k * k) * nn;
    const s0 = Math.max(0, i0 * PASSO - FIN), s1 = Math.min(pcm.length, i1 * PASSO + FIN), somma = new Float64Array(s1 - s0 + 1);
    let x1 = pcm[s0] || 0, x2 = x1, y1 = 0, y2 = 0;
    for (let i = s0; i < s1; i++) { const x = pcm[i], y = b0 * (x - 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; somma[i - s0 + 1] = somma[i - s0] + (y / 32768) ** 2; }
    const db = new Float32Array(n);
    for (let j = 0; j < n; j++) { const c = (i0 + j) * PASSO - s0, x = Math.max(0, c - FIN / 2), y = Math.min(s1 - s0, c + FIN / 2); db[j] = 10 * Math.log10((somma[y] - somma[x]) / Math.max(1, y - x) + 1e-10); }
    const ord = Float32Array.from(db).sort(), fondo = Math.max(-78, ord[Math.floor(n * 0.08)] ?? -78);
    return { db, fondo };
  };
  const piena = banda(90), alta = banda(2500);
  const i = (t) => Math.max(0, Math.min(n - 1, Math.round(t / HOP) - i0));
  const sopra = (j) => Math.max(piena.db[j] - piena.fondo, alta.db[j] - alta.fondo);
  return { i, t: (j) => (j + i0) * HOP, n, sopra, piena: (j) => piena.db[j] - piena.fondo };
}
const SENTE = 7, BUCO = 0.045; // dB sopra il fondo per dire «qui c'è suono»; una p, t, k è un attimo di silenzio dentro la parola
/** Inizio e fine veri di una parola: dal suo punto più forte si va indietro e avanti finché si sente qualcosa. `sx`/`dx` = oltre non si va */
export function suonoDi(orecchio, w, { cerca, sx = -Infinity, dx = Infinity }) {
  const da = Math.max(w.s, sx), a = Math.min(w.e, dx);
  if (a <= da) return { s: da, e: Math.max(da, a) };
  let c = orecchio.i(da); for (let j = c; j <= orecchio.i(a); j++) if (orecchio.piena(j) > orecchio.piena(c)) c = j;
  if (orecchio.sopra(c) < SENTE + 3) return { s: w.s, e: w.e, muta: true }; // non si sente: valgono i tempi della trascrizione
  const cammina = (verso, limite) => {
    let ultimo = c, vuoto = 0;
    for (let j = c + verso; j >= 0 && j < orecchio.n && (orecchio.t(j) - limite) * verso <= 0; j += verso) {
      if (orecchio.sopra(j) >= SENTE) { ultimo = j; vuoto = 0; } else if ((vuoto += HOP) > BUCO) break;
    }
    return orecchio.t(ultimo);
  };
  return { s: Math.max(sx, cammina(-1, Math.max(sx, w.s - cerca))), e: Math.min(dx, cammina(1, Math.min(dx, w.e + cerca))) };
}
/** Il punto più silenzioso tra due parole attaccate: il confine tra una che resta e una che esce */
function valle(orecchio, a, b) {
  const m = (w) => (w.s + w.e) / 2;
  let j0 = orecchio.i(Math.max(m(a), a.e - 0.12)), j1 = orecchio.i(Math.min(m(b), b.s + 0.12));
  if (j1 <= j0) return (a.e + b.s) / 2;
  let c = j0; for (let j = j0; j <= j1; j++) if (orecchio.piena(j) < orecchio.piena(c) - 0.01) c = j;
  // un silenzio lungo ha tanti minimi: si prende il mezzo del vuoto
  let x = c, y = c; while (x > j0 && orecchio.sopra(x - 1) < SENTE) x--; while (y < j1 && orecchio.sopra(y + 1) < SENTE) y++;
  return orecchio.t(Math.round((x + y) / 2));
}

const pulita = (w) => String(w).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9'-]/g, '');
const ESITA = /^(e+h*m+|u+h*m+|a+h*m+|m{2,}|h+m+|eeh+|uuh+)$/;
const VOLUTE = /^(si|no|ciao|molto|tanto|piano|via|vai|ma|bene|quasi|subito|proprio|sempre|mai|cosi|pero|dai|basta|forte|bello|bella)$/; // ripetute apposta
const PICCOLE = /^(il|lo|la|i|gli|le|un|uno|una|di|a|da|in|con|su|per|tra|fra|e|o|che|del|dello|della|dei|al|allo|alla|ai|nel|nella|sul|sulla|io|mi|ti|si|ci|vi|ne|se|non|questo|questa|quello|quella|l')$/;
const punto = (w) => /[.?!…]["»”)]?$/.test(w);
/**
 * Parole da togliere, con la fiducia: [{ da, a, motivo, fiducia }] (indici compresi). Chi chiama tiene solo quelle sopra la soglia.
 * esitazione: «ehm», «uhm»; ripetizione: la prima di due parole piccole uguali o di due gruppi di 2–4 parole uguali; troncata: «acc- accendi»
 */
export function dubbi(parole) {
  const p = parole.map((x) => pulita(x.w)), out = [];
  const vicine = (i, j) => parole[j].s - parole[i].e < 1.2;
  for (let i = 0; i < p.length; i++) {
    if (ESITA.test(p[i])) { out.push({ da: i, a: i, motivo: 'esitazione', fiducia: 0.95 }); continue; }
    if (/[a-z]-$/.test(p[i]) && p[i + 1] && p[i + 1].startsWith(p[i].slice(0, -1))) { out.push({ da: i, a: i, motivo: 'troncata', fiducia: 0.9 }); continue; }
    for (let k = 4; k >= 1; k--) {
      if (i + 2 * k > p.length || !p.slice(i, i + k).every((x, j) => x && x === p[i + k + j]) || !vicine(i + k - 1, i + k)) continue;
      if (parole.slice(i, i + k).some((x) => punto(x.w))) break; // «Funziona. Funziona.» è detto apposta
      const numeri = p.slice(i, i + k).some((x) => /\d/.test(x));
      const f = k > 1 ? (numeri ? 0.6 : 0.88) : VOLUTE.test(p[i]) ? 0.3 : PICCOLE.test(p[i]) ? 0.9 : 0.55;
      out.push({ da: i, a: i + k - 1, motivo: 'ripetizione', fiducia: f });
      if (f >= 0.8) i += k - 1;
      break;
    }
  }
  return out;
}

const tondo = (x) => Math.round(x * 1e4) / 1e4;
/** le clip di fila che nella voce sono un tratto solo: i loro giunti non si sentono e non si toccano */
function corse(clips, fps) {
  const out = [];
  let t = 0;
  clips.forEach((c, i) => {
    const d = c.end - c.start, u = out.at(-1);
    const parla = c.audio && !c.muto && !c.lento && !c.rampa && !c.jl && !(c.inserto?.audio || c.inserto?.pieno);
    if (!parla) out.push({ ferma: true, t, clip: [i] });
    else if (u && !u.ferma && u.file === c.audio.file && Math.abs(u.b - c.audio.start) < 0.6 / fps) { u.b = c.audio.start + d; u.clip.push(i); }
    else out.push({ t, clip: [i], file: c.audio.file, a: c.audio.start, b: c.audio.start + d });
    t += d;
  });
  return out;
}

/**
 * @param piano  il piano finito (non si tocca: si ridà una copia)
 * @param voci   { "<file voce>": { pcm: Int16Array a 16 kHz, parole: [{w, s, e}] } }. Una voce che manca: le sue clip restano com'erano
 * @param opz   soglie di PROFILO_FINE; `allarga` = { "<chiave del bordo>": fotogrammi in più }, lo riempie il controllo (scripts/qa-audio.mjs)
 * @returns { piano, registro: { versione, tolte, lasciate, pause }, bordi } bordi: i punti dove la voce si taglia davvero, per il controllo
 */
export function taglioFine(piano, voci, opz = {}) {
  const P = { ...PROFILO_FINE, ...opz }, fps = piano.fps || 30, F = 1 / fps;
  const registro = { versione: 1, tolte: [], lasciate: 0, pause: 0 }, bordi = [], clips = [], mappa = []; // mappa: [T0, T1, nuovo] tratti della linea vecchia tenuti
  const fuori = []; // [T0, T1] della linea vecchia usciti: le loro parole spariscono dai sottotitoli
  let nuovo = 0;
  const metti = (c, T0) => { const d = Math.round((c.end - c.start) * fps) / fps; clips.push({ ...c, start: tondo(c.start), end: tondo(c.start + d) }); mappa.push([T0, T0 + d, nuovo]); nuovo += d; };
  for (const [n, r] of corse(piano.clips, fps).entries()) {
    const voce = r.ferma ? null : voci[r.file];
    const mie = voce ? voce.parole.map((w, k) => ({ ...w, k })).filter((w) => Math.min(w.e, r.b) - Math.max(w.s, r.a) > 0.5 * Math.max(0.02, w.e - w.s)) : [];
    if (!mie.length) { let t = r.t; for (const i of r.clip) { const c = piano.clips[i]; clips.push(c); mappa.push([t, t + c.end - c.start, nuovo]); t += c.end - c.start; nuovo += c.end - c.start; } continue; }
    const orecchio = ascolta(voce.pcm, r.a - 2.5, r.b + 2.5), T = (s) => r.t + s - r.a; // sorgente → linea vecchia
    // cosa esce
    const via = new Set();
    for (const d of dubbi(mie)) {
      if (d.fiducia < P.fiducia || d.a - d.da + 1 >= mie.length) { registro.lasciate++; continue; }
      for (let k = d.da; k <= d.a; k++) via.add(k);
      registro.tolte.push({ motivo_taglio: d.motivo, at: tondo(T(mie[d.da].s)), da: tondo(mie[d.da].s), a: tondo(mie[d.a].e), fiducia: d.fiducia });
    }
    if (via.size === mie.length) via.clear();
    // i muri: la parola accanto che non deve entrare (fuori dalla corsa, o tolta)
    const accanto = (k, v) => { const j = mie[k].k + v, x = voce.parole[j]; if (!x) return null; const dentro = mie[k + v]; return dentro && !via.has(k + v) ? null : x; };
    const suoni = mie.map((w, k) => {
      if (via.has(k)) return null;
      const p = accanto(k, -1), d = accanto(k, 1), sx = p ? (p.e + 0.6 < w.s ? p.e + 0.2 : valle(orecchio, p, w)) : -Infinity, dx = d ? (d.s - 0.6 > w.e ? d.s - 0.2 : valle(orecchio, w, d)) : Infinity;
      const vicinaP = mie[k - 1] && !p ? (mie[k - 1].s + mie[k - 1].e) / 2 : sx, vicinaD = mie[k + 1] && !d ? (mie[k + 1].s + mie[k + 1].e) / 2 : dx;
      return { ...suonoDi(orecchio, w, { cerca: P.cerca, sx: Math.max(sx, vicinaP), dx: Math.min(dx, vicinaD) }), sx, dx, w: w.w };
    });
    // gruppi di parole da tenere di fila; fra due gruppi si taglia
    const gruppi = [];
    suoni.forEach((s, k) => {
      if (!s) return;
      const u = gruppi.at(-1), prima = k && suoni[k - 1];
      if (u && prima) {
        const vuoto = s.s - prima.e, fine = punto(prima.w), regge = fine ? P.pausaMax - 2 * F : P.dopo + P.prima + 2.5 * F;
        // nel vuoto si sente qualcosa di forte: può essere una parola non trascritta, non si taglia alla cieca
        let forte = 0; for (let j = orecchio.i(prima.e + 0.03); j < orecchio.i(s.s - 0.03); j++) if (orecchio.piena(j) > 18) forte += HOP;
        if (vuoto <= regge || forte > 0.12) { u.e = s; u.k1 = k; return; }
        registro.pause++;
      }
      gruppi.push({ s, e: s, k0: k, k1: k });
    });
    // da secondi a fotogrammi interi: l'aria si allarga verso il silenzio, mai dentro la parola accanto
    const tratti = gruppi.map((g, q) => {
      const dopoPunto = q === gruppi.length - 1 || punto(g.e.w), primaPunto = q === 0 || punto(gruppi[q - 1].e.w);
      let a = Math.max(g.s.s - (primaPunto ? P.primaPunto : P.prima), g.s.sx), b = Math.min(g.e.e + (dopoPunto ? P.dopoPunto : P.dopo), g.e.dx);
      if (q === gruppi.length - 1) b = Math.min(b, Math.max(r.b, g.e.e + (punto(g.e.w) ? 0.14 : P.dopo))); // in fondo non si aggiunge aria che la regia non voleva
      if (q === 0) a = Math.max(a, Math.min(r.a, g.s.s - P.prima));
      let i = Math.floor(a * fps + 1e-6), j = Math.ceil(b * fps - 1e-6);
      if (i / fps < g.s.sx && (i + 1) / fps <= g.s.s) i++;
      if (j / fps > g.e.dx && (j - 1) / fps >= g.e.e) j--;
      i -= P.allarga?.[`${n}:${g.k0}:a`] || 0; j += P.allarga?.[`${n}:${g.k1}:b`] || 0;
      return [Math.max(0, i) / fps, j / fps];
    });
    for (let q = 1; q < tratti.length; q++) if (tratti[q][0] < tratti[q - 1][1]) tratti[q][0] = tratti[q - 1][1];
    tratti.forEach(([a, b], q) => { if (b <= a) return;
      const attaccato = (x, y) => Math.abs(x - y) < F / 2; // muro: la parola accanto comincia subito, non si può allargare
      if (!q || tratti[q - 1][1] < a) bordi.push({ chiave: `${n}:${gruppi[q].k0}:a`, lato: 'a', file: r.file, s: a, muro: a - F < gruppi[q].s.sx - F / 2 || attaccato(a, gruppi[q].s.sx) });
      if (q === tratti.length - 1 || tratti[q + 1][0] > b) bordi.push({ chiave: `${n}:${gruppi[q].k1}:b`, lato: 'b', file: r.file, s: b, muro: b + F > gruppi[q].e.dx + F / 2 || attaccato(b, gruppi[q].e.dx) }); });
    // le immagini della corsa sotto i tratti nuovi: ogni clip tiene il suo scarto fra voce e immagine; un B-roll o una foto continuano senza saltare
    const mieClip = r.clip.map((i) => piano.clips[i]);
    let prec = r.a;
    const salto = new Map();
    for (const [a, b] of tratti) {
      if (b <= a) continue;
      if (a > prec + 1e-3) fuori.push([T(prec), T(a)]);
      let s = a;
      while (s < b - 1e-6) {
        let q = mieClip.findIndex((c) => s < c.audio.start + (c.end - c.start) - F / 2); if (q < 0) q = mieClip.length - 1;
        const c = mieClip[q], ultimo = q === mieClip.length - 1;
        let e = ultimo ? b : Math.min(b, Math.round((c.audio.start + c.end - c.start) * fps) / fps);
        if (e <= s) e = Math.min(b, s + F);
        if (b - e < P.clipMin && e < b && !ultimo && b - e < 3 * F) e = b; // niente briciole di clip al bordo
        const scena = c.broll || c.stock || c.inserto, scarto = s - c.audio.start - (scena ? (salto.get(q) || 0) : 0);
        const start = Math.max(0, c.start + scarto), n = { ...c, start, end: start + (e - s), audio: { ...c.audio, start: tondo(s) } };
        if (c.inserto?.tipo === 'video' && c.inserto.start != null) n.inserto = { ...c.inserto, start: tondo(Math.max(0, c.inserto.start + scarto)) };
        if (c.ritaglio) n.ritaglio = { ...c.ritaglio, da: tondo(c.ritaglio.da - scarto) };
        metti(n, T(s));
        s = e;
      }
      const dopo = tratti[tratti.findIndex((x) => x[0] === a) + 1];
      if (dopo) for (const [q, c] of mieClip.entries()) if (b >= c.audio.start && dopo[0] < c.audio.start + (c.end - c.start)) salto.set(q, (salto.get(q) || 0) + dopo[0] - b);
      prec = b;
    }
    if (prec < r.b - 1e-3) fuori.push([T(prec), T(r.b)]);
  }
  return { piano: spostaPiano({ ...piano, clips }, mappa, fuori), registro, bordi };
}

/** Porta ogni tempo del piano dalla linea vecchia alla nuova. Un punto finito in un pezzo tolto va all'inizio del pezzo dopo */
function spostaPiano(piano, mappa, fuori) {
  const tot = piano.clips.reduce((t, c) => t + c.end - c.start, 0);
  const a = (t) => { for (const [x, y, n] of mappa) { if (t < x) return n; if (t < y) return n + t - x; } return tot + Math.max(0, t - (mappa.at(-1)?.[1] ?? 0)); };
  const giu = (x) => Math.round(x * 1e4) / 1e4;
  const uno = (o) => {
    if (o?.at == null) return o;
    const at = Math.min(a(o.at), tot), dur = o.dur == null ? undefined : giu(Math.min(tot - at, o.dur, Math.max(0.8 * o.dur, a(o.at + o.dur) - at)));
    return { ...o, at: giu(at), ...(dur == null ? {} : { dur }) };
  };
  const uscita = (t) => fuori.some(([x, y]) => t > x && t < y);
  const p = { ...piano };
  p.parole = (piano.parole || []).filter((w) => !uscita(w.at + w.dur / 2)).map((w) => { const at = a(w.at), fine = a(w.at + w.dur); return { ...w, at: giu(at), dur: giu(Math.max(0.04, Math.min(w.dur, fine - at))) }; }).filter((w) => w.at < tot);
  for (const k of ['keywords', 'flickers', 'icone', 'iconeConcetto', 'schedeEditor', 'paginaProfilo', 'schede', 'schermate', 'etichette', 'mappe', 'grafici', 'moduli']) if (Array.isArray(piano[k])) p[k] = piano[k].map(uno).filter((x) => x.at == null || x.at < tot - 0.1);
  if (piano.documenti) p.documenti = piano.documenti.map((d) => ({ ...uno(d), evidenzia: (d.evidenzia || []).map(uno) })).filter((d) => d.at < tot - 0.1);
  for (const k of ['vuoto', 'titoloProdotto']) if (piano[k]) p[k] = uno(piano[k]);
  if (piano.atti) p.atti = piano.atti.map((t) => giu(a(t)));
  if (piano.sponsorAt) p.sponsorAt = giu(a(piano.sponsorAt));
  for (const k of ['viso', 'mento']) if (Array.isArray(piano[k])) p[k] = piano[k].filter(([t]) => !uscita(t)).map(([t, ...x]) => [giu(a(t)), ...x]);
  if (piano.musica?.parlato) p.musica = { ...piano.musica, parlato: piano.musica.parlato.map(([x, y]) => [giu(a(x)), giu(a(y))]) };
  return p;
}
