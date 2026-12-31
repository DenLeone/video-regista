// 📦 consegna.json (28/12): il foglio di consegna di un video finito, accanto al video in 02 · Fatti/<video>, per il Pubblicatore e AIDEN.
// Dice cosa è uscito e con cosa: durata, stile, formato, costi, asset usati coi secondi in cui si vedono. Sta solo su Drive, MAI nel repo o nei log.
// Percorsi come su Drive, con «/» e senza disco (scripts/percorsi-drive.mjs). Quello che non si sa è null, mai inventato.
import fs from 'node:fs';
import { z } from 'zod';
import { DIR_MUSICA } from './musica.mjs';
import { normalizzaPercorso, postoSuDrive } from './percorsi-drive.mjs';
import { eProduzione, eVideo } from './produzione.mjs';

export const NOME_CONSEGNA = 'consegna.json';
const Secondi = z.number().min(0);
const Esito = z.enum(['PASS', 'WARN', 'FAIL']);
const Usd = z.number().min(0);
const Percorso = z.string().min(1).refine((p) => p === normalizzaPercorso(p) && !/^[a-z]:/i.test(p) && !p.split('/').includes('..'), 'percorso di Drive, con «/»');

export const ConsegnaSchema = z.strictObject({
  schemaVersion: z.literal(2), // 2 (31/12): produzione_id, video_id e visibilita
  // 🧾 gli stessi ID del registro di pubblicazione e di Den: una volta scritti non cambiano
  produzione_id: z.string().refine(eProduzione), video_id: z.string().refine(eVideo),
  qa: z.strictObject({ audio: Esito.nullable(), video: Esito.nullable() }), // null = controllo non fatto, non «va bene». Con FAIL Den non pubblica senza un sì
  visibilita: z.literal('bozza'), // appena montato non l'ha visto nessuno: dove è uscito lo dice registro-pubblicazione.json
  quando: z.iso.datetime(),
  giro: z.string(), // numero del giro di GitHub Actions, '' in locale
  video: z.string().min(1), // la cartella in 02 · Fatti
  finale: z.strictObject({ percorso: Percorso, byte: z.number().int().positive(), fileId: z.string().nullable(), link: z.url().nullable() }),
  durata: Secondi,
  fps: z.number().positive(),
  formato: z.enum(['9:16', '16:9', '4:3']),
  larghezza: z.number().int().positive(),
  altezza: z.number().int().positive(),
  stile: z.string().min(1),
  // dalla telemetria del giro (telemetria-giro.json): stima coi listini. null = non misurato, non «gratis»
  costi: z.strictObject({ totaleUsd: Usd.nullable(), stimato: z.literal(true), perFase: z.record(z.string(), Usd) }),
  asset: z.array(z.strictObject({
    ruolo: z.enum(['girato', 'voce', 'libreria', 'repertorio', 'foto', 'documento', 'logo', 'musica']),
    percorso: Percorso.nullable(), // null = non è un file di Drive (repertorio online, musica generata)
    fileId: z.string().optional(),
    crediti: z.string().optional(),
    momenti: z.array(z.tuple([Secondi, Secondi])).min(1), // [da, a] nel video finito
  })),
  correzioni: z.array(z.strictObject({ tipo: z.string(), at: Secondi, motivo: z.string(), azione: z.string() })), // QA prima del render
});

const giusto = (s) => Math.round(s * 100) / 100;
export const formatoDi = (w, h) => (w <= h ? '9:16' : Math.abs(w / h - 4 / 3) < 0.05 ? '4:3' : '16:9');

/** Tutto quello che si vede o si sente nel video, un file una volta sola. Quello che la QA ha tolto non c'è. */
export function assetUsati({ piano, analisi, correzioni = [], durata, ...dove }) {
  const perId = new Map((analisi.sorgenti || []).map((s) => [s.id, s])), out = new Map();
  const tolto = (tipo, at) => correzioni.some((c) => c.tipo === tipo && /^tolt/.test(c.azione) && Math.abs(c.at - at) < 0.05);
  const metti = (ruolo, voce, da, a, fisso) => {
    const fine = Math.min(a, durata);
    if (!voce || fine <= da) return;
    const percorso = fisso !== undefined ? fisso : postoSuDrive(voce, dove)?.percorso ?? null;
    const chiave = `${ruolo}:${voce.id ?? percorso}`, fileId = voce.driveId;
    if (!out.has(chiave)) out.set(chiave, { ruolo, percorso: percorso && normalizzaPercorso(percorso), ...(fileId ? { fileId } : {}), ...(voce.crediti ? { crediti: voce.crediti } : {}), momenti: [] });
    const m = out.get(chiave).momenti, ultimo = m.at(-1);
    if (ultimo && Math.abs(ultimo[1] - da) < 0.02) ultimo[1] = giusto(fine); else m.push([giusto(da), giusto(fine)]);
  };
  const ruoloDi = (s) => (!s?.stock ? 'girato' : String(s.idStock).startsWith('lib-') ? 'libreria' : 'repertorio');
  const immagine = (file) => (analisi.immagini || []).find((x) => x.file === file);
  let t = 0;
  for (const c of piano.clips) {
    const dur = c.end - c.start, s = perId.get(c.sorgente), ins = c.inserto;
    metti(ruoloDi(s), s, t, t + dur);
    if (c.audio?.file) { const v = perId.get(String(c.audio.file).replace(/\.voce\.wav$/i, '')); if (v && v !== s) metti('voce', v, t, t + dur); }
    if (ins?.tipo === 'video') { const si = perId.get(ins.sorgente); metti(ruoloDi(si), si, t, t + Math.min(dur, (ins.end ?? dur) - (ins.start ?? 0))); }
    else if (ins?.tipo === 'immagine' && !tolto('foto', t)) {
      const lib = (analisi.sorgenti || []).find((x) => x.foto?.file === ins.file);
      metti(lib ? 'libreria' : 'foto', lib || immagine(ins.file), t, t + dur);
    }
    t += dur;
  }
  for (const d of piano.documenti || []) if (!tolto('documento', d.at)) metti('documento', immagine(d.file), d.at, d.at + d.dur);
  for (const i of piano.icone || []) if (!tolto('logo', i.at)) metti('logo', immagine(i.file), i.at, i.at + i.dur);
  if (piano.musica) metti('musica', { id: piano.musica.nome, driveId: piano.musica.driveId }, 0, durata, piano.musica.libreria ? `${DIR_MUSICA}/${piano.musica.nome}` : null);
  return [...out.values()];
}

/** telemetria-giro.json → costi. Il file può mancare o essere di una versione che non si conosce: costi null, la consegna resta valida. */
export function costiDaTelemetria(file) {
  const vuoti = { totaleUsd: null, stimato: true, perFase: {} };
  try {
    const { schemaVersion, costo } = JSON.parse(fs.readFileSync(file, 'utf8')), ok = (n) => Number.isFinite(n) && n >= 0;
    if (schemaVersion !== 1 || !costo) return vuoti;
    return { totaleUsd: ok(costo.totaleUsd) ? costo.totaleUsd : null, stimato: true, perFase: Object.fromEntries(Object.entries(costo.perFase || {}).filter(([, n]) => ok(n))) };
  } catch { return vuoti; }
}

/** Il foglio di consegna, già controllato: se qualcosa non torna lancia (chi chiama lo scrive nel log e il video resta fatto). */
export function consegna({ produzione_id, video_id, qa = { audio: null, video: null }, giro = '', video, cartella, finale, stile, info, telemetria, correzioni = [], piano, analisi, prodotto, archivio, quando = new Date() }) {
  const durata = giusto(info.durata);
  return ConsegnaSchema.parse({
    schemaVersion: 2, produzione_id, video_id, qa, visibilita: 'bozza', quando: quando.toISOString(), giro: String(giro), video,
    finale: { percorso: `${cartella}/${finale.nome}`, byte: finale.byte, fileId: finale.fileId ?? null, link: finale.fileId ? `https://drive.google.com/file/d/${finale.fileId}/view` : null },
    durata, fps: piano.fps || 30, formato: formatoDi(info.w, info.h), larghezza: info.w, altezza: info.h, stile,
    costi: costiDaTelemetria(telemetria),
    asset: assetUsati({ piano, analisi, correzioni, durata, cartella, prodotto, archivio }),
    correzioni: correzioni.map(({ tipo, at, motivo, azione }) => ({ tipo, at, motivo, azione })),
  });
}
