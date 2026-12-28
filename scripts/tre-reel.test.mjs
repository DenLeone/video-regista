import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { pulisciMomenti } from './tre-reel.mjs';

// 12 frasi da 10 s: [0–9,5] [10–19,5] … [110–119,5]
const FRASI = Array.from({ length: 12 }, (_, i) => ({ a: i * 10, b: i * 10 + 9.5, t: `frase ${i}` }));
const tempi = (lista, quanti = 3, frasi = FRASI) => pulisciMomenti(lista, frasi, 120, quanti).map((m) => [m.da, m.a]);

test('pulisciMomenti: lista assente o vuota, zero frasi = nessun momento', () => {
  for (const l of [undefined, null, []]) assert.deepEqual(tempi(l), []);
  assert.deepEqual(tempi([{ da: 0, a: 30 }], 3, []), []);
});

test('pulisciMomenti: i tempi si agganciano alle frasi vere, col margine, in ordine e mai oltre `quanti`', () => {
  assert.deepEqual(tempi([{ da: 51, a: 78 }, { da: 1.2, a: 28 }]), [[0, 29.9], [49.75, 79.9]]);
  assert.deepEqual(tempi([{ da: 10, a: 39 }, { da: 50, a: 79 }, { da: 90, a: 119 }], 2).length, 2);
  assert.deepEqual(tempi([{ da: 91, a: 400 }]), [[89.75, 119.9]]); // oltre la fine: l'ultima frase
  assert.deepEqual(tempi([{ da: '10', a: '39' }]), [[9.75, 39.9]]); // numeri scritti come testo
});

test('pulisciMomenti: tempi non numerici fuori, gli altri restano', () => {
  const buono = { da: 50, a: 79 };
  for (const m of [{ da: 'inizio', a: 28 }, { da: null, a: 28 }, { da: '', a: 28 }, { a: 28 }, { da: 0, a: 'fine' }, {}, null]) assert.deepEqual(tempi([m, buono]), [[49.75, 79.9]], JSON.stringify(m));
});

test('pulisciMomenti: sovrapposti = vince il primo; durata solo tra 20 e 45 secondi', () => {
  assert.deepEqual(tempi([{ da: 20, a: 49 }, { da: 40, a: 69 }, { da: 70, a: 99 }]), [[19.75, 49.9], [69.75, 99.9]]);
  assert.deepEqual(tempi([{ da: 0, a: 9.5 }]), []); // 9,9 s
  assert.deepEqual(tempi([{ da: 0, a: 19.5 }]), []); // 19,9 s
  assert.deepEqual(tempi([{ da: 10, a: 29.5 }]), [[9.75, 29.9]]); // 20,15 s
  assert.deepEqual(tempi([{ da: 0, a: 49.5 }]), []); // 49,9 s
});

// ---------- lo script intero, con Drive, ffmpeg e rete finti ----------
// una copia di scripts/ in una cartella temporanea: work/ è relativa allo script, così non si tocca quella del repo
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tre-reel-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
fs.mkdirSync(path.join(dir, 'bin'));
fs.cpSync('scripts', path.join(dir, 'scripts'), { recursive: true });
fs.copyFileSync('package.json', path.join(dir, 'package.json'));
const prog = (n, t) => fs.writeFileSync(path.join(dir, 'bin', n), `#!/bin/bash\n${t}`, { mode: 0o755 });
prog('ffprobe', 'echo 120\n');
// ROTTI = numeri dei reel che ffmpeg non taglia; NIENTE_COPIA = numeri che Drive rifiuta
prog('ffmpeg', 'for n in $ROTTI; do [[ "${@: -1}" == *_reel$n.mp4 ]] && { echo "Zaffiro.mp4: Invalid data" >&2; exit 1; }; done; echo x > "${@: -1}"\n');
prog('rclone', `for n in $NIENTE_COPIA; do [[ "$2" == *_reel$n.mp4 ]] && { echo "ERROR : $3" >&2; exit 1; }; done
case "$2" in gdrive:*) echo x > "$3";; */tre-reel.json) cp "$2" "$REGISTRO";; esac\n`);
fs.writeFileSync(path.join(dir, 'rete.mjs'), `globalThis.fetch = async (u) => {
  u = String(u);
  if (u.includes('groq')) return Response.json({ segments: ${JSON.stringify(FRASI)}.map((f) => ({ start: f.a, end: f.b, text: f.t })), words: [] });
  if (u.includes('generativelanguage')) return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ reel: [[0, 29], [40, 69], [80, 109]].map(([da, a], i) => ({ da, a, titolo: 'opale ' + i, gancio: 'g' })) }) }] } }] });
  if (process.env.REGISTA_GIU) return new Response('no', { status: 500 });
  if (u.endsWith('/richiesta')) return Response.json({ inputs: { richiesta: 'a'.repeat(32), coda: 'c0da' } });
  return new Response(null, { status: 204 });
};`);
async function giro(env) {
  const registro = path.join(dir, 'registro.json');
  fs.rmSync(registro, { force: true });
  const r = await new Promise((ok) => execFile('node', ['--import', path.join(dir, 'rete.mjs'), path.join(dir, 'scripts/tre-reel.mjs')], { cwd: dir, timeout: 60_000,
    env: { PATH: `${dir}/bin:${process.env.PATH}`, HOME: dir, REGISTRO: registro, SORGENTE: '05 · Archivio/Zaffiro.mp4', GEMINI_API_KEY: 'x', GROQ_API_KEY: 'x', NOTIFY_URL: 'https://bot.test/notify', NOTIFY_TOKEN: 't', RICHIESTA_ATTESA_MS: '1', GITHUB_REPOSITORY: 'x/y', GITHUB_TOKEN: 'g', ...env } },
  (e, out, err) => ok({ codice: e?.code ?? 0, out, err })));
  return { ...r, partiti: JSON.parse(fs.readFileSync(registro, 'utf8')).momenti.map((m) => m.partito) };
}

test('un reel che non si taglia o non si copia non ferma gli altri, e il registro si salva', async () => {
  const bene = await giro({});
  assert.deepEqual([bene.codice, bene.partiti], [0, [true, true, true]], bene.out + bene.err);
  const r = await giro({ ROTTI: '1', NIENTE_COPIA: '3' });
  assert.deepEqual([r.codice, r.partiti], [0, [false, true, false]], r.out + r.err);
  assert.match(r.out, /reel 1 saltato: comando non riuscito \(codice 1\)/);
});

test('nessun reel partito = giro rosso, nel motivo solo numeri', async () => {
  for (const env of [{ REGISTA_GIU: '1' }, { ROTTI: '1 2 3' }]) {
    const r = await giro(env);
    assert.deepEqual([r.codice, r.partiti], [1, [false, false, false]], r.out + r.err);
    assert.match(r.out, /^::error::\[pubblico\] nessun reel in montaggio su 3$/m);
  }
});
