// 🏆 Risultati della settimana: la schermata, il tasto e l'arrivo del riassunto. Numeri e titoli inventati.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { notiziaRisultati, schermoRisultati, tastoRisultati, type DepsRisultati, type Risultati } from '../src/risultati';
import { storiaSettimana, type DepsSocial } from '../src/social';
import { REGOLE } from '../../scripts/risultati-conti.mjs';

const ORA = Date.parse('2026-12-28T08:10:00Z');
const R: Risultati = {
  quando: ORA, piattaforme: { ig: 8200, tt: 4100 }, totale: 12300, prima: 10000, usciti: 4, maturi: 18,
  migliori: [{ titolo: 'La lampada <furba> #tech', link: 'https://ig.test/1', preso: 5000, dove: [{ p: 'ig', preso: 4000 }, { p: 'tt', preso: 1000 }], resta: 62, visione: 14, durata: 41, salvati: 120, condivisioni: 30 }],
  confronti: [
    { id: 'gancio', misura: 'resta', stato: 'vince', vince: { nome: 'una domanda', quanti: 5, batte: 8, solido: false }, tipi: [{ nome: 'una domanda', quanti: 5, resta: 64 }, { nome: 'una notizia', quanti: 6, resta: 51 }] },
    { id: 'durata', misura: 'voto', stato: 'vince', vince: { nome: 'sotto i 30 secondi', quanti: 8, batte: 9, solido: true }, tipi: [{ nome: 'sotto i 30 secondi', quanti: 8, volte: 1.4 }] },
    { id: 'argomento', misura: 'voto', stato: 'pochi', tipi: [] }, { id: 'copertina', misura: 'voto', stato: 'pari', tipi: [] }, { id: 'scritta', misura: 'voto', stato: 'pari', tipi: [] },
  ],
  errori: ['YouTube: la chiave carica i video ma non legge le statistiche'],
};

function finto(no = '') {
  const db = new Map<string, unknown>(), uscite: { chat: string; msg?: number; testo: string; nuovo: boolean }[] = [];
  let lanci = 0;
  const d: DepsRisultati = {
    leggi: async <T>(k: string) => db.get(k) as T | undefined, scrivi: async (k, v) => { db.set(k, structuredClone(v)); }, cancella: async (k) => { db.delete(k); },
    invia: async (chat, s) => { uscite.push({ chat, testo: s.testo, nuovo: true }); return 90; }, mostra: async (chat, s, msg) => { uscite.push({ chat, msg, testo: s.testo, nuovo: false }); return msg ?? 91; },
    lancia: async () => { lanci++; return no; }, chats: ['1', '2'], adesso: () => ORA,
  };
  return { d, db, uscite, lanci: () => lanci };
}

test('schermata: numeri, cosa funziona, indizio distinto da prova, YouTube da ricollegare; sta in un messaggio di Telegram', () => {
  const s = schermoRisultati(R);
  assert.match(s.testo, /12\.300<\/b> visualizzazioni nuove \(\+23% sulla settimana prima\)/);
  assert.match(s.testo, /La lampada &lt;furba&gt;<\/a> <b>\+5000<\/b> \(📸 4000 🎵 1000\)/);
  assert.match(s.testo, /Gancio: <b>una domanda<\/b>\n<i>Trattiene più degli altri 8 volte su 10 \(5 video\)\. È un indizio, non una prova\.<\/i>/);
  assert.match(s.testo, /9 volte su 10 \(8 video\)\.<\/i>/);
  assert.match(s.testo, /1,4× il tuo solito/);
  assert.ok(s.tasti!.flat().some((t) => t.callback_data === 'col'));
  assert.ok(s.testo.length < 4096);
  for (const t of ['b', 'i', 'a', 'blockquote']) assert.equal((s.testo.match(new RegExp(`<${t}[ >]`, 'g')) || []).length, (s.testo.match(new RegExp(`</${t}>`, 'g')) || []).length, t);
  assert.match(schermoRisultati({ ...R, totale: undefined, prima: undefined, piattaforme: {}, migliori: [], confronti: [], errori: [] }).testo, /dal prossimo lunedì[\s\S]*nessuna differenza/);
  assert.equal(REGOLE.minimo, 4, 'lo stesso minimo scritto nella schermata');
});

test('tasto: la prima volta parte un giro solo, poi apre subito l\'ultimo; il risultato torna sulla schermata di chi aspetta', async () => {
  const f = finto(), zitto = async () => undefined;
  await tastoRisultati(f.d, '1', 'ri', 50, zitto);
  await tastoRisultati(f.d, '1', 'ri:ora', 50, zitto);
  assert.equal(f.lanci(), 1);
  await notiziaRisultati(f.d, { tipo: 'pronto', modo: 'tasto', risultati: R });
  assert.deepEqual([f.uscite.at(-1)!.chat, f.uscite.at(-1)!.msg, f.uscite.at(-1)!.nuovo], ['1', 50, false]);
  await tastoRisultati(f.d, '2', 'ri:giu', 60, zitto);
  assert.deepEqual([f.lanci(), f.uscite.at(-1)!.msg], [1, undefined]);
  const g = finto('GitHub 403: no');
  await tastoRisultati(g.d, '1', 'ri', 50, zitto);
  assert.match(g.uscite[0].testo, /Non è partito/);
  assert.equal(g.db.has('risultati:giro'), false);
});

test('lunedì: un messaggio nuovo a ogni chat; un errore si dice e non cancella l\'ultimo riassunto; dati a metà rifiutati', async () => {
  const f = finto();
  await notiziaRisultati(f.d, { tipo: 'pronto', modo: 'lunedi', risultati: R });
  assert.deepEqual(f.uscite.map((u) => [u.chat, u.nuovo]), [['1', true], ['2', true]]);
  await notiziaRisultati(f.d, { tipo: 'errore', modo: 'lunedi', testo: 'Drive non risponde' });
  assert.match(f.uscite.at(-1)!.testo, /non sono pronti[\s\S]*Drive non risponde/);
  assert.ok(f.db.get('risultati'));
  assert.equal((await notiziaRisultati(f.d, null)).status, 400);
  assert.equal((await notiziaRisultati(f.d, { tipo: 'pronto' })).status, 400);
});

test('storia per i risultati: la fotografia di 7 giorni fa e ogni video ai suoi 7 giorni', async () => {
  const G = 86_400_000, db = new Map<string, unknown>(), uscita = new Date(ORA - 12 * G).toISOString();
  const giorni = Array.from({ length: 10 }, (_, i) => `g${i}`); // g0 = 9 giorni fa … g9 = oggi
  db.set('social:giorni', giorni);
  giorni.forEach((g, i) => db.set(`social:g:${g}`, { giorno: g, quando: ORA - (9 - i) * G, video: [{ p: 'ig', id: 'a', data: uscita, views: 100 + i }], errori: [], tiktok: false }));
  const s = await storiaSettimana({ leggi: async <T>(k: string) => db.get(k) as T } as DepsSocial, ORA);
  assert.deepEqual([s.prima!.giorno, s.sette['ig:a'].views], ['g2', 104]);
  assert.deepEqual(Object.entries(s.tappe['ig:a']).map(([t, v]) => [t, v.views]), [['3', 100], ['7', 104]], 'la prima fotografia è di 3 giorni: per il primo non si inventa');
});
