// Di che tipo sono gli errori «testo» trovati dal Revisore (23/12)? Il secondo orecchio ne prende pochi: qui si dividono per causa.
// { "testi": { "da": "<cartella Drive con orecchio.json>" } }. Repo PUBBLICO: nel log solo conteggi per categoria fissa.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chiediVeloce } from './catalogo-broll.mjs';

const REMOTE = process.env.REGISTA_REMOTE || 'gdrive', num = (...a) => console.log('[prova] fatto', ...a);
export const CAUSE = {
  parola: 'sottotitolo con una parola comune diversa da quella detta',
  nome: 'nome proprio, marca, modello o parola straniera scritti male nel sottotitolo',
  numero: 'cifra, prezzo o unità sbagliati nel sottotitolo',
  grammatica: 'refuso, accento, punteggiatura o maiuscola nel sottotitolo',
  mancante: 'sottotitolo che manca, è tagliato o incompleto',
  tempo: 'sottotitolo fuori sincrono, troppo veloce o che resta troppo',
  posizione: 'scritta coperta, sopra la faccia, fuori zona o poco leggibile',
  titolo: 'titolo, gancio, scheda o grafica (non il sottotitolo) con testo sbagliato, vago o ripetuto',
  discorso: 'problema di quello che si dice: frase ripetuta, tagliata o senza senso',
  altro: 'altro',
};
export default async function provaTesti({ da }, { OUT }) {
  const d = JSON.parse(await new Promise((ok, no) => execFile('rclone', ['cat', `${REMOTE}:${da}/orecchio.json`], { maxBuffer: 1 << 26 }, (e, o) => (e ? no(e) : ok(o)))));
  const voci = d.flatMap((v) => v.revisione.map((t) => ({ v: v.i, t })));
  const r = JSON.parse(await chiediVeloce([{ text: `Classifica ogni problema trovato in un video da un revisore. Categorie:\n${Object.entries(CAUSE).map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n\nProblemi:\n${voci.map((x, i) => `${i + 1}. ${x.t}`).join('\n')}\n\nRispondi SOLO con un array JSON: [{"n":1,"causa":"<categoria>"}]` }], { primaIlModello: true, timeoutMs: 60_000 }));
  const conti = {}, video = {};
  voci.forEach((x, i) => { const c = r.find((y) => Number(y.n) === i + 1)?.causa, k = c in CAUSE ? c : 'altro'; x.causa = k; conti[k] = (conti[k] || 0) + 1; (video[k] ||= new Set()).add(x.v); });
  fs.writeFileSync(path.join(OUT, 'testi.json'), JSON.stringify(voci, null, 1));
  num(`problemi di testo ${voci.length} in ${d.length} video: ${Object.entries(conti).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n} (${video[k].size})`).join(', ')}`);
}
