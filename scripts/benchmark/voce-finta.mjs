// 🧪 Voce finta con verità nota (benchmark del taglio e test): niente persone, niente file veri, niente dipendenze.
// Una parola = vocale con le armoniche di una voce, e volendo una consonante debole (s, f, t: soffio alto e piano) davanti, dietro o tutte
// e due. Il soffio sta appena sotto la soglia del taglio attuale: è il caso in cui una sillaba breve si perde.
// `ronzioDb` = ronzio di rete a 50 Hz: a ogni giunto la fase salta, cioè il clic. Tutto ripetibile: stesso copione, stessi campioni.
import fs from 'node:fs';

export const SR = 48000;
export const FONDO_DB = -62, VOCALE_DB = -20, SOFFIO_DB = -49;
const amp = (db) => 10 ** (db / 20);
export function caso(seme = 1) { let s = seme >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** copione: [{ w, dur, dopo, debole: '' | 'testa' | 'coda' | 'tutte', scarto?: 'esitazione' | 'ripetizione' | 'falsa partenza', frase? }] */
export function sintetizza(copione, { seme = 7, testa = 0.4, coda = 0.6, fondoDb = FONDO_DB, ronzioDb = null, soffio = 0.08 } = {}) {
  const r = caso(seme), parole = [];
  let t = testa;
  for (const x of copione) {
    const da = t, vDa = da + (/testa|tutte/.test(x.debole || '') ? soffio : 0), vA = vDa + (x.dur ?? 0.24), a = vA + (/coda|tutte/.test(x.debole || '') ? soffio : 0);
    parole.push({ w: x.w, s: da, e: a, vocale: [vDa, vA], debole: x.debole || '', ...(x.scarto ? { scarto: x.scarto } : {}), dopo: x.dopo ?? 0.06, enfasi: Boolean(x.enfasi) });
    t = a + (x.dopo ?? 0.06);
  }
  const n = Math.round((t + coda) * SR), pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) pcm[i] = (r() + r() - 1) * amp(fondoDb) * 2.45 + (ronzioDb == null ? 0 : Math.sin(2 * Math.PI * 50 * i / SR) * amp(ronzioDb) * 1.41);
  const rampa = (i, da, a, su, giu) => Math.min(1, (i - da) / (su * SR), (a - i) / (giu * SR));
  parole.forEach((p, k) => {
    const [vd, va] = p.vocale.map((x) => Math.round(x * SR)), f0 = 105 + 25 * r(), apri = 500 + 400 * r();
    for (let i = vd; i < va; i++) {
      const tt = (i - vd) / SR, env = Math.max(0, rampa(i, vd, va, 0.012, 0.035));
      let v = 0;
      for (let h = 1; h <= 14; h++) { const f = f0 * h; v += Math.sin(2 * Math.PI * f * tt * (1 + 0.004 * Math.sin(9 * tt)) + 0.7 * h * h) / (1 + Math.abs(f - apri) / 220); }
      pcm[i] += v * env * amp(VOCALE_DB) * 0.55;
    }
    const soffia = (da, a) => { let prima = 0; for (let i = Math.round(da * SR); i < Math.round(a * SR); i++) { const x = r() + r() - 1; pcm[i] += (x - prima) * amp(SOFFIO_DB) * 1.73 * Math.max(0, rampa(i, da * SR, a * SR, 0.008, 0.008)); prima = x; } };
    if (p.s < p.vocale[0]) soffia(p.s, p.vocale[0]);
    if (p.e > p.vocale[1]) soffia(p.vocale[1], p.e);
  });
  return { pcm, parole, durata: n / SR };
}

/** I tempi come li dà la trascrizione: spostati di pochi centesimi, spesso senza la consonante debole; ogni tanto una parola stirata sulla pausa */
export function comeTrascritte(parole, { seme = 3, sfasa = 0.03 } = {}) {
  const r = caso(seme);
  return parole.map((p, i) => {
    const sfaso = () => (r() - 0.5) * 2 * sfasa;
    let s = (p.s < p.vocale[0] && r() < 0.7 ? p.vocale[0] : p.s) + sfaso(), e = (p.e > p.vocale[1] && r() < 0.7 ? p.vocale[1] : p.e) + sfaso();
    if (p.dopo >= 0.7 && i % 2) e = p.e + p.dopo - 0.05; // la parola stirata fino alla successiva
    return { w: p.w, s: +Math.max(0, s).toFixed(3), e: +Math.max(s + 0.05, e).toFixed(3) };
  });
}

export function scriviWav(file, pcm, { sr = SR, canali = 1 } = {}) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(canali, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * canali * 2, 28); b.writeUInt16LE(canali * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(file, b);
}

const f = (testo, dopo, extra = {}) => { const w = testo.split(' '); return w.map((x, i) => ({ w: x, dur: 0.14 + 0.03 * Math.min(6, x.replace(/\W/g, '').length), debole: '', dopo: i === w.length - 1 ? dopo : 0.055, ...(extra[i] || {}) })); };
const TUTTE = (tipo) => Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, { scarto: tipo }]));
/** Il copione del benchmark: difetti piantati apposta (sillabe brevi, pause di 0,15/0,35/0,80/1,80 s, esitazioni, ripetizioni, false partenze) */
export const COPIONE = [
  ...f('Sotto questa lampada finta si legge benissimo.', 0.8, { 0: { debole: 'testa' }, 6: { debole: 'coda' } }),
  ...f('Costa poco, ma non sembra affatto economica.', 1.8, { 1: { dopo: 0.15 }, 5: { debole: 'testa' } }),
  ...f('La base pesa', 0.35, TUTTE('falsa partenza')),
  ...f('La base pesa due etti e resta ferma sul tavolo.', 0.8, { 4: { dopo: 0.8 } }),
  ...f('Il il braccio si piega in tre punti diversi.', 0.35, { 0: { scarto: 'ripetizione' } }),
  ...f('Poi ehm accendi la luce fredda con un tocco.', 1.8, { 0: { dopo: 0.2 }, 1: { scarto: 'esitazione', dopo: 0.25, dur: 0.38 }, 8: { debole: 'testa' } }),
  ...f('Resta accesa per', 0.15, TUTTE('falsa partenza')),
  ...f('Resta accesa per nove ore senza sfarfallio.', 0.8, { 3: { enfasi: true }, 2: { dopo: 1.8 }, 6: { debole: 'testa' } }),
  ...f('Il filo è corto e questo mi dispiace.', 0.35, { 3: { dopo: 0.35 } }),
  ...f('Per la scrivania piccola io la terrei.', 0.8, { 4: { dopo: 0.8 }, 6: { debole: 'coda' } }),
];
