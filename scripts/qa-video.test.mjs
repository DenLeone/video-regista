// 🎞️ Controllo del video finito, su filmati finti fatti al volo con difetti messi apposta: nero, blocco, lampo, scheda illeggibile, misure sbagliate.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { fermiDichiarati, rapportoVideo, riquadriSchede, telemetriaMontaggio } from './qa-video.mjs';
import { produzioneDelGiro, videoId } from './produzione.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-video-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 6 s a 540×960 (metà misura: più veloce), con qualcosa che si muove sempre
function filmato(nome, filtro = 'null', dur = 6, fps = 30) {
  const f = path.join(tmp, `${nome}.mp4`);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=0x5b6470:s=540x960:r=${fps}:d=${dur}`, '-f', 'lavfi', '-i', `color=0xffaa55:s=80x80:r=${fps}:d=${dur}`, '-filter_complex', `[0][1]overlay=x='mod(t*150,460)':y=600,${filtro}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', f]);
  return f;
}
const atteso = { w: 540, h: 960, fps: 30, durata: 6 }, S = { bitrateMin: 0 };
const guarda = async (f, x = {}) => { const { SOGLIE_VIDEO } = await import('./qa-video.mjs'); return rapportoVideo({ file: f, atteso, ...x }, { ...SOGLIE_VIDEO, ...S }); };
const brutti = (r) => r.controlli.filter((c) => c.esito !== 'PASS').map((c) => c.nome);

test('filmato sano: PASS, e nessun blocco dove si muove solo una cosa piccola', async () => {
  const r = await guarda(filmato('sano'));
  assert.deepEqual([r.esito, brutti(r), r.lampi, r.nero], ['PASS', [], [], []]);
});

test('nero nel mezzo, lampo di 1 fotogramma e pezzo sfuggito di 2: trovati al secondo giusto', async () => {
  const r = await guarda(filmato('nero', "drawbox=t=fill:color=black:enable='between(t,2,2.49)'"));
  assert.deepEqual([r.esito, r.nero], ['FAIL', [[2, 2.5]]]);
  const l = await guarda(filmato('lampo', "drawbox=t=fill:color=white:enable='eq(n,90)',drawbox=t=fill:color=white:enable='between(n,120,121)'"));
  assert.deepEqual(l.lampi, [{ at: 3, fotogrammi: 1, torna: true }, { at: 4, fotogrammi: 2, torna: true }]);
  assert.equal(l.esito, 'FAIL');
  const stacco = await guarda(filmato('stacco', "drawbox=t=fill:color=0xdddddd:enable='between(t,2,3.99)':y=0:h=500"));
  assert.deepEqual([stacco.lampi, stacco.tagli], [[], [2, 4]]);
});

test('blocco non voluto = difetto; lo stesso blocco dichiarato nel piano no', async () => {
  const f = filmato('fermo', "loop=loop=60:size=1:start=60,setpts=N/30/TB,trim=duration=6"), r = await guarda(f);
  assert.equal(r.blocchi.non_voluti.length, 1);
  assert.ok(Math.abs(r.blocchi.non_voluti[0][0] - 2) < 0.1 && brutti(r).includes('blocchi_non_voluti'));
  const d = await guarda(f, { fermi: [[1.9, 4.2]] });
  assert.deepEqual([d.esito, d.blocchi.voluti.length, d.blocchi.non_voluti.length], ['PASS', 1, 0]);
  assert.deepEqual(fermiDichiarati({ inserti: [{ fermo: true, fromSec: 2, durSec: 3 }, { fromSec: 6, durSec: 1 }] }), [[2, 5]]);
});

test('misure: risoluzione, fotogrammi al secondo, durata e fotogrammi irregolari', async () => {
  const f = filmato('25', 'null', 5, 25);
  const r = await guarda(f, { atteso: { w: 1080, h: 1920, fps: 30, durata: 6 } });
  for (const n of ['risoluzione', 'fotogrammi_al_secondo', 'durata_s']) assert.equal(r.controlli.find((c) => c.nome === n).esito, 'FAIL', n);
  const v = path.join(tmp, 'vfr.mp4'); // metà a 30, metà a 15
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', filmato('sano2'), '-vf', "select='lt(t,3)+not(mod(n,2))'", '-fps_mode', 'vfr', '-c:v', 'libx264', '-preset', 'ultrafast', v]);
  assert.ok(brutti(await guarda(v)).includes('fotogrammi_al_secondo'));
});

test('schede: contrasto misurato sui pixel, zone, tempo per leggerle', async () => {
  const box = (fondo, testo) => `drawbox=x=0:y=200:w=540:h=200:t=fill:color=${fondo},drawbox=x=40:y=240:w=300:h=40:t=fill:color=${testo}`;
  const s = (x = {}) => [{ da: 1, a: 5, ruolo: 'prova', x: 60, y: 240, w: 400, h: 160, parole: 8, ...x }], contr = (r) => r.controlli.find((c) => c.nome === 'contrasto_schede');
  const bene = await guarda(filmato('ok', box('0x141416', '0xF4F1EA')), { schede: s() });
  assert.ok(contr(bene).valore > 12 && bene.schede[0].secondi === 4);
  assert.equal(contr(await guarda(filmato('male', box('0x777777', '0x8a8a8a')), { schede: s() })).esito, 'FAIL');
  const f = path.join(tmp, 'ok.mp4');
  assert.deepEqual(brutti(await guarda(f, { schede: s({ x: 20 }) })), ['schede_fuori_zona']);
  assert.deepEqual(brutti(await guarda(f, { schede: s({ parole: 40 }) })), ['schede_troppo_brevi']);
  assert.deepEqual(riquadriSchede({ cards: [{ startSec: 1, endSec: 5, title: 'due parole', scala: 1.5, width: 200, left: 60, top: 300 }] }, 780, (c, w) => w / 2)[0], { da: 1, a: 5, ruolo: null, x: 60, y: 300, w: 300, h: 150, parole: 2 });
});

test('fotogrammi da guardare solo nella cartella data, e il dossier non ha parole né nomi', async () => {
  const dir = path.join(tmp, 'foto'), video_id = await videoId(await produzioneDelGiro({ RICHIESTA_CODICE: 'codice-di-prova-123' }), 'principale');
  const v = await guarda(path.join(tmp, 'lampo.mp4'), { dir, video_id });
  assert.ok(fs.readdirSync(dir).some((x) => /lampo/.test(x)) && fs.readdirSync(dir).some((x) => /inizio/.test(x)));
  const audio = { esito: 'WARN', controlli: [{ nome: 'pausa_massima_s', valore: 0.4, esito: 'WARN' }, { nome: 'lufs', valore: -14, esito: 'PASS' }], tolte: [{ motivo_taglio: 'esitazione', at: 2 }], riparazioni: [] };
  const t = telemetriaMontaggio({ video_id, stile: 'eterno-v1', clips: [{ start: 0, end: 2, audio: {}, file: 'nome-segreto.mp4' }, { start: 0, end: 4, muto: true, inserto: { file: 'altro.mp4' } }], audio, video: v, props: { cards: [{ title: 'testo segreto' }], punchIns: [], words: [] } });
  assert.deepEqual([t.video_id, t.durata, t.qa, t.numeri.tagli, t.numeri.pausa_massima_s, t.numeri.schede], [video_id, 6, { esito: 'FAIL', punti: 67, audio: 'WARN', video: 'FAIL' }, 1, 0.4, 1]);
  assert.deepEqual(t.clips[1], { da: 2, a: 6, tipo: 'inserto', senza_voce: true });
  assert.ok(!/segret/.test(JSON.stringify(t)));
  assert.deepEqual(telemetriaMontaggio({ stile: 'x' }).qa, { esito: null, punti: null, audio: null, video: null }, 'non misurato non è «va bene»');
});

test('niente rete: il modulo non chiama servizi', () => {
  assert.ok(!/fetch\(|https?:/.test(fs.readFileSync(new URL('./qa-video.mjs', import.meta.url), 'utf8')));
});
