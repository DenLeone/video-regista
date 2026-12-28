// ⏱️ Ultron mentre si aspettano i pezzi (22/12, tempi veri di regista.yml: «unisci» stava fermo 2–5 minuti ad aspettare le altre
// macchine e solo dopo faceva 3–7 minuti di motion graphic). La parte che non ha bisogno del video montato (momenti e scene 3D,
// `preparaUltron`) parte qui, in un processo a parte: chi scrive le scene blocca il programma anche per minuti e l'attesa dei pezzi
// non deve accorgersene. Posto lontano dal viso, suoni e sovrapposizione restano dopo, sul video vero.
// Se il processo cade o nel frattempo il piano è cambiato, `prendi` ridà null e Ultron fa tutto come prima.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { raccogli } from './telemetria.mjs';

const ULTRON = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ultron.mjs');

// le frasi dette, dalle parole del piano (tempi del video finito): si chiudono al punto, a una pausa oltre 0,7 s o dopo 8 s
export function frasiDaParole(parole) {
  const frasi = [];
  let f = null;
  for (const p of parole || []) {
    const b = p.at + p.dur;
    if (f && (/[.!?…]$/.test(f.t) || p.at - f.b > 0.7 || b - f.a > 8)) f = null;
    if (!f) frasi.push(f = { a: p.at, b, t: String(p.w).trim() });
    else { f.b = b; f.t += ` ${String(p.w).trim()}`; }
  }
  return frasi.map((x) => ({ a: +x.a.toFixed(2), b: +x.b.toFixed(2), t: x.t }));
}

// le clip del piano PRIMA dei tagli (file e tempi della sorgente), sulla linea del tempo finale: lo sfondo su cui si giudicano le scene
export function clipSullaLinea(clips, sorgenti, colore) {
  const perFile = new Map((sorgenti || []).map((s) => [s.file, s]));
  let t = 0;
  return clips.map((c) => {
    const s = perFile.get(c.file), da = t;
    t += c.end - c.start;
    return { da, a: t, file: s?.originale || '', start: c.start, lento: c.lento > 1 ? c.lento : 1, colore: s ? colore(s.colore) : '' };
  });
}

// richiesta: { brief, spazi, libero, quandoServe, occupati } (regista.mjs, richiestaUltron); base: { clips, frasi, durata, fps, w, h }
export function avviaUltronPrima({ richiesta, base, log = console.log, comando = [process.execPath, ULTRON] }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ultron-prima-'));
  const domanda = path.join(dir, 'richiesta.json'), risposta = path.join(dir, 'risposta.json'), conti = path.join(dir, 'telemetria.jsonl');
  fs.writeFileSync(domanda, JSON.stringify({ ...richiesta, ...base }));
  const t0 = Date.now();
  const figlio = spawn(comando[0], [...comando.slice(1), '--prepara', domanda, risposta], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, REGISTA_TELEMETRIA_FILE: conti } });
  // se il Regista si ferma, non deve restare ad aspettare il processo (unref) né lasciarlo in vita (terrebbe aperto il registro di muto.sh)
  figlio.unref();
  const ferma = () => figlio.kill();
  process.once('exit', ferma);
  const finito = new Promise((ok) => {
    figlio.once('error', () => ok(null));
    figlio.once('close', (codice) => {
      try { ok(codice === 0 ? { ...JSON.parse(fs.readFileSync(risposta, 'utf8')), secondi: Math.round((Date.now() - t0) / 1000) } : null); } catch { ok(null); }
    });
  }).finally(() => process.off('exit', ferma));
  return {
    // `adesso` = la richiesta rifatta sul piano finale: le scene valgono solo se è la stessa
    async prendi(adesso) {
      if (JSON.stringify(adesso) !== JSON.stringify(richiesta)) { ferma(); log('Ultron in anticipo: il piano è cambiato, rifaccio da capo'); return null; }
      figlio.ref();
      const t = Date.now(), r = await finito;
      log(r ? `Ultron in anticipo: ${r.fatti.length} animazioni in ${r.secondi} s, qui aspettate ${Math.round((Date.now() - t) / 1000)} s` : 'Ultron in anticipo non riuscito: rifaccio da capo');
      return r;
    },
    // i token spesi contano anche se le scene non servono più
    pulisci: () => { ferma(); raccogli(conti); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}
