// Testo «crisp» di Kal Orizzontale (Denis, 8/12, dall'esempio in 12): parole bianche piene, lettere strette, solo le
// parole chiave. Tre posti: davanti (1–2 parole sul petto), dietro (frase grande su 2 righe dietro la testa, con la
// persona ritagliata) e di lato (piccola, lontana dal viso). Qui solo i conti, senza React: si provano coi test.
// come norm di testo.ts (qui senza import: si prova coi test di node)
const norm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');

export type Posto = 'davanti' | 'dietro' | 'lato';

// dietro senza ritaglio della persona coprirebbe la faccia: va davanti
export const postoCrisp = (posto: string | undefined, conRitaglio: boolean): Posto =>
  posto === 'lato' ? 'lato' : posto === 'dietro' && conRitaglio ? 'dietro' : 'davanti';

// quando entra ogni parola, in secondi dall'inizio della scritta: sull'accento di Denis se la trova nel parlato,
// se no una ogni 0,18 s. Le parole si costruiscono una alla volta («ARE» → «ARE 10»), mai dopo metà scritta.
export function tempiParole(word: string, at: number, dur: number, parole: { at: number; w: string }[] = []): number[] {
  const pezzi = word.split(/\s+/).filter(Boolean);
  const vicine = parole.filter((p) => p.at >= at - 0.4 && p.at <= at + dur);
  let da = 0;
  return pezzi.map((w, i) => {
    const j = vicine.findIndex((p, k) => k >= da && norm(p.w) === norm(w));
    const t = j >= 0 ? vicine[j].at - at : i * 0.18;
    if (j >= 0) da = j + 1;
    return Math.max(0, Math.min(dur / 2, i === 0 ? 0 : t));
  }).map((t, i, a) => (i > 0 ? Math.max(t, a[i - 1]) : t));
}

// frase dietro la testa: due righe con lo stesso numero di lettere circa («AND THE / LAST TWO»)
export function dueRighe(word: string): string[] {
  const pezzi = word.split(/\s+/).filter(Boolean);
  if (pezzi.length < 2) return [word];
  let meglio = 1, scarto = Infinity;
  for (let i = 1; i < pezzi.length; i++) {
    const d = Math.abs(pezzi.slice(0, i).join(' ').length - pezzi.slice(i).join(' ').length);
    if (d < scarto) { scarto = d; meglio = i; }
  }
  return [pezzi.slice(0, meglio).join(' '), pezzi.slice(meglio).join(' ')];
}

// Sottotitoli «a blocchi» (Denis, 9/12, dall'esempio di TikTok in 12): ogni parola detta entra quando la dice e si impila
// in un blocco di 1–4 righe a lato della testa (1–2 parole per riga), poi il blocco si svuota e ne parte uno nuovo.
// Muti mentre c'è una parola grande: il blocco riparte appena lei esce.
export type ParolaBlocco = { w: string; at: number };
export type Blocco = { at: number; fine: number; righe: ParolaBlocco[][] };
const RIGA_LETTERE = 12;
// virgole e punti via; restano apostrofi, ! e ?
const pulisciBlocco = (w: string) => w.replace(/^[«"“(]+/, '').replace(/[»"”),.;:…]+$/, '');

export function blocchiLato(parole: { at: number; dur?: number; w: string }[] = [], titoli: { at: number; dur: number }[] = []): Blocco[] {
  type B = Blocco & { ultima: number };
  const out: B[] = [];
  let cur: B | null = null;
  const sotto = (t: number) => titoli.some((k) => t >= k.at - 0.05 && t < k.at + k.dur);
  const metti = (b: B, w: string, at: number) => {
    const riga = b.righe[b.righe.length - 1];
    if (riga.length && rigaPiena(riga, w)) b.righe.push([{ w, at }]); else riga.push({ w, at });
  };
  for (const p of parole) {
    const w = pulisciBlocco(String(p.w).trim());
    if (!w) continue;
    // detta sotto una parola grande: la si legge lì, il blocco si chiude e riparte dopo
    if (sotto(p.at)) { if (cur) out.push(cur); cur = null; continue; }
    const fine = p.at + (p.dur ?? 0.2);
    let resto: ParolaBlocco[] = [];
    if (cur && p.at - cur.ultima > 0.45) { out.push(cur); cur = null; }
    if (cur && cur.righe.length >= 4 && rigaPiena(cur.righe[3], w)) {
      // blocco pieno: una parola debole in fondo passa al blocco dopo («Stark a» → «a disposizione»)
      const ultima = cur.righe[3];
      if (ultima.length > 1 && DEBOLI_BLOCCO.has(norm(ultima[ultima.length - 1].w))) resto = [ultima.pop() as ParolaBlocco];
      out.push(cur); cur = null;
    }
    if (!cur) { cur = { at: resto[0]?.at ?? p.at, fine, ultima: fine, righe: [[]] }; for (const r of resto) metti(cur, r.w, r.at); }
    metti(cur, w, p.at);
    cur.fine = cur.ultima = fine;
    // fine frase: il blocco si chiude; virgola con un blocco già alto: anche
    const grezza = String(p.w).trim();
    if (/[.!?]$/.test(grezza) || (/[,;:]$/.test(grezza) && cur.righe.length >= 3)) { out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  out.forEach((b, i) => { const dopo = out[i + 1]; b.fine = dopo && dopo.at - b.fine < 0.6 ? dopo.at : b.fine + 0.3; });
  // mai sopra l'inizio di una parola grande
  return out
    .map((b) => { const k = titoli.find((x) => x.at > b.at && x.at < b.fine); return k ? { ...b, fine: k.at } : b; })
    .filter((b) => b.fine - b.at >= 0.4)
    .map(({ at, fine, righe }) => ({ at, fine, righe }));
}

const DEBOLI_BLOCCO = new Set(['a', 'e', 'i', 'o', 'il', 'lo', 'la', 'le', 'gli', 'un', 'una', 'di', 'da', 'in', 'su', 'per', 'con', 'che', 'ma',
  'the', 'and', 'of', 'to', 'an']);
const rigaPiena = (riga: ParolaBlocco[], w: string) =>
  riga.length >= 2 || riga.map((x) => x.w).join(' ').length + 1 + w.length > RIGA_LETTERE;

// Lato di ogni blocco (Denis, 9/12: «alternando randomicamente destra e sinistra, soprattutto in base a dove sono io»).
// viso = piano.viso [t, x, y, s] (x centro del viso, s altezza del viso, in frazioni del fotogramma 1920×1080).
// Se da un lato della testa il blocco non ci sta, va dall'altro; se ci sta da tutte e due le parti decide un caso fisso
// (stesso piano, stessi lati), mai tre blocchi di fila dalla stessa parte. Senza viso misurato: testa al centro.
export type Lato = 'destra' | 'sinistra';
const L_O = 1920, H_O = 1080, BORDO = 96, ARIA = 40;
const caso = (i: number) => ((Math.imul(i + 1, 2654435761) >>> 0) % 1000) / 1000;
export function latiBlocchi(blocchi: { at: number; fine: number }[], viso: [number, number, number, number][] = [], largo = 540) {
  const out: { lato: Lato; largo: number }[] = [];
  blocchi.forEach((b, i) => {
    const v = viso.filter(([t]) => t >= b.at - 0.3 && t <= b.fine + 0.3);
    const sx = v.length ? Math.min(...v.map(([, x, , s]) => x * L_O - 0.5 * s * H_O)) : 820;
    const dx = v.length ? Math.max(...v.map(([, x, , s]) => x * L_O + 0.5 * s * H_O)) : 1100;
    const spazio = { sinistra: sx - ARIA - BORDO, destra: L_O - BORDO - dx - ARIA };
    const ciStaS = spazio.sinistra >= largo, ciStaD = spazio.destra >= largo;
    let lato: Lato;
    if (ciStaS !== ciStaD) lato = ciStaD ? 'destra' : 'sinistra';
    else if (!ciStaS) lato = spazio.destra >= spazio.sinistra ? 'destra' : 'sinistra';
    else {
      const [a, z] = [out[i - 1]?.lato, out[i - 2]?.lato];
      lato = a && a === z ? (a === 'destra' ? 'sinistra' : 'destra') : caso(i) < 0.5 ? 'destra' : 'sinistra';
    }
    out.push({ lato, largo: Math.round(Math.max(380, Math.min(largo, spazio[lato]))) });
  });
  return out;
}
