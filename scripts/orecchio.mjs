// 👂 Secondo orecchio (23/12): i sottotitoli sbagliati erano il difetto più trovato dal Revisore (15 video su 35). La prova di lettura legge solo
// il testo, non sente l'audio. Qui la stessa voce la trascrive anche Scribe v2; dove le due versioni non coincidono Gemini ascolta il pezzetto
// alla cieca, due volte con l'ordine scambiato: si corregge solo se tutte e due le volte sente la versione di Scribe. Nel dubbio resta Whisper.
// I tempi delle parole restano quelli di Whisper (e dell'allineatore). Mai un errore: senza chiave o senza risposta tutto resta com'era.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { trascriviElevenLabs } from './sfx-cloud.mjs';

const RIEMPITIVI = /^(e+h+m*|e*h+m+|u+h*m+|m{2,}|m+h+|a+h+|e{2,})$/;
export const norm = (w) => String(w).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
export const riempitivo = (w) => RIEMPITIVI.test(norm(w));

/** Dove le due trascrizioni non coincidono: [{ i, n, w: [parole Whisper], s: [parole Scribe], da, a, prima, dopo }] (i = indice in W) */
export function differenze(W, S) {
  const a = W.map((p, k) => ({ ...p, k })).filter((p) => norm(p.w)), b = S.filter((p) => norm(p.w));
  const x = a.map((p) => norm(p.w)), y = b.map((p) => norm(p.w)), L = y.length + 1;
  const t = new Uint16Array((x.length + 1) * L);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i * L + j] = x[i] === y[j] ? t[(i + 1) * L + j + 1] + 1 : Math.max(t[(i + 1) * L + j], t[i * L + j + 1]);
  const out = [];
  let i = 0, j = 0, cur = null;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) { cur = null; i++; j++; continue; }
    if (!cur) out.push(cur = { w: [], s: [], i, j });
    if (j >= y.length || (i < x.length && t[(i + 1) * L + j] >= t[i * L + j + 1])) cur.w.push(a[i++]); else cur.s.push(b[j++]);
  }
  return out.filter((d) => d.w.map((p) => norm(p.w)).join('') !== d.s.map((p) => norm(p.w)).join('')).map((d) => {
    const tutte = [...d.w, ...d.s];
    return { i: d.w[0]?.k ?? -1, n: d.w.length ? d.w.at(-1).k - d.w[0].k + 1 : 0, da: Math.min(...tutte.map((p) => p.s)), a: Math.max(...tutte.map((p) => p.e)), w: d.w.map((p) => p.w), s: d.s.map((p) => p.w), sOggetti: d.s, wOggetti: d.w,
      prima: a.slice(Math.max(0, d.i - 4), d.i).map((p) => p.w).join(' '), dopo: b.slice(d.j + d.s.length, d.j + d.s.length + 4).map((p) => p.w).join(' ') };
  });
}

/** solo parole capite in modo diverso: niente «ehm», ripetizioni o parole in più (quelle le tagliano altri), niente cifre contro lettere */
export const sospetti = (W, S) => differenze(W, S).filter((d) => d.w.length && d.s.length && d.w.length <= 3 && d.s.length <= 3
  && ![...d.w, ...d.s].some(riempitivo) && !(/\d/.test(d.w.join('')) !== /\d/.test(d.s.join(''))) && d.a - d.da < 4);

/** le parole corrette al loro posto: stessa finestra di tempo, stessa punteggiatura in coda e maiuscola in testa. Una copia, W non si tocca */
export function applicaOrecchio(W, corrette) {
  const out = W.map((p) => ({ ...p }));
  for (const d of [...corrette].sort((x, y) => y.i - x.i)) {
    const vecchie = out.slice(d.i, d.i + d.n), da = vecchie[0].s, a = vecchie.at(-1).e;
    const coda = String(vecchie.at(-1).w).match(/[^\p{L}\p{N}]*$/u)[0], alta = /^\P{L}*\p{Lu}/u.test(vecchie[0].w);
    const testo = d.s.map((w) => String(w).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%€°]+$/gu, ''));
    if (alta) testo[0] = testo[0][0].toUpperCase() + testo[0].slice(1);
    testo[testo.length - 1] += coda;
    const lettere = testo.reduce((n, w) => n + w.length, 0); let t = da;
    const nuove = d.s.length === d.n ? vecchie.map((v, k) => ({ ...v, w: testo[k] })) : testo.map((w) => { const s = t; t += (a - da) * w.length / lettere; return { ...vecchie[0], w, s: +s.toFixed(3), e: +t.toFixed(3) }; });
    out.splice(d.i, d.n, ...nuove);
  }
  return out;
}

const ff = (a) => new Promise((ok, no) => execFile('ffmpeg', ['-y', '-v', 'error', ...a], { timeout: 60_000 }, (e) => (e ? no(e) : ok())));
const PROMPT = `Sei un trascrittore italiano. Ogni clip audio ha due versioni, A e B, delle parole tra [ ] (il resto è contesto). Ascolta e scegli quella che si sente davvero.
"pari" se cambia solo la grafia (maiuscole, unito o staccato); "nessuna" se sono sbagliate tutte e due o non sei sicuro. Rispondi SOLO con un array JSON: [{"n":1,"scelta":"A"|"B"|"pari"|"nessuna"}]`;

/** Gemini ascolta ogni sospetto due volte (A e B scambiate): d.voti = ['scribe'|'whisper'|'pari'|'nessuna', …]. `chiedi(parts)` → testo della risposta */
export async function giudica(voce, lista, { dir, chiedi, gruppo = 12 }) {
  const clip = []; let prossimo = 0;
  const ritaglia = async (d, k) => {
    const f = path.join(dir, `orecchio-${k}.mp3`), da = Math.max(0, d.da - 1.5);
    await ff(['-ss', String(da), '-i', voce, '-t', String(Math.min(8, d.a + 1.2 - da)), '-ac', '1', '-ar', '16000', '-b:a', '48k', f]);
    const b = fs.readFileSync(f).toString('base64'); fs.rmSync(f, { force: true }); clip[k] = b;
  };
  await Promise.all([0, 1, 2, 3].map(async () => { while (prossimo < lista.length) { const k = prossimo++; await ritaglia(lista[k], k); } }));
  const giri = [];
  for (let i = 0; i < lista.length; i += gruppo) for (const scambia of [false, true]) giri.push({ i, scambia });
  await Promise.all(giri.map(async ({ i, scambia }) => {
    const pezzo = lista.slice(i, i + gruppo), scribeA = pezzo.map((_, k) => (k % 2 === 0) !== scambia);
    const riga = (d, v) => `…${d.prima} [${v.join(' ')}] ${d.dopo}…`;
    const parts = [{ text: PROMPT }, ...pezzo.flatMap((d, k) => [{ text: `Clip ${k + 1}\nA: ${riga(d, scribeA[k] ? d.s : d.w)}\nB: ${riga(d, scribeA[k] ? d.w : d.s)}` }, { inline_data: { mime_type: 'audio/mp3', data: clip[i + k] } }])];
    let voti = []; try { voti = JSON.parse(String(await chiedi(parts)).replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { /* nessun voto: resta Whisper */ }
    for (const v of Array.isArray(voti) ? voti : []) {
      const d = pezzo[v?.n - 1]; if (!d) continue;
      (d.voti ||= []).push(v.scelta === 'A' ? (scribeA[v.n - 1] ? 'scribe' : 'whisper') : v.scelta === 'B' ? (scribeA[v.n - 1] ? 'whisper' : 'scribe') : v.scelta);
    }
  }));
  return lista;
}
export const sicura = (d) => d.voti?.length === 2 && d.voti.every((v) => v === 'scribe');

/** { parole, corrette, sospetti } : le parole di Whisper con le correzioni sicure */
export async function secondoOrecchio({ parole, voce, mp3, dir, chiedi, lingua = 'it', trascrivi = trascriviElevenLabs, massimo = 48, log = () => {} }) {
  const comEra = { parole, corrette: [], sospetti: [] };
  try {
    const S = await trascrivi(mp3, { lingua });
    if (!S?.length) return comEra;
    const lista = sospetti(parole, S).slice(0, massimo);
    if (!lista.length) return comEra;
    await giudica(voce, lista, { dir, chiedi });
    const corrette = lista.filter(sicura);
    return { parole: applicaOrecchio(parole, corrette), corrette, sospetti: lista };
  } catch (e) { log(`secondo orecchio saltato (${e.message.split('\n')[0].slice(0, 80)}): restano le parole di Whisper`); return comEra; }
}
