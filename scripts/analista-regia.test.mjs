import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

// 📊 3/12: le regole dell'Analista (00 · Preparazione/_analista-regista.md) entrano nel prompt di regia di OGNI montaggio
// nuovo (bot Regista, Ultron, Squadra), lette da Drive come il DNA, sotto brief e stile; file assente = niente, senza errori.
// Drive finto: un rclone finto nel PATH che legge «cat gdrive:<percorso>» da una cartella temporanea.
const drive = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-finto-'));
const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'rclone-finto-'));
fs.writeFileSync(path.join(bin, 'rclone'), '#!/bin/sh\n[ "$1" = cat ] || exit 1\nf="$DRIVE_FINTO/${2#*:}"\n[ -f "$f" ] && cat "$f" || { echo "file non trovato" >&2; exit 3; }\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
process.env.DRIVE_FINTO = drive;
const scrivi = (dove, testo) => { fs.mkdirSync(path.dirname(path.join(drive, dove)), { recursive: true }); fs.writeFileSync(path.join(drive, dove), testo); };
let n = 0;
const regista = () => import(`./regista.mjs?giro=${n++}`); // modulo nuovo: le letture da Drive sono in cache per giro

const REGOLE = '- Il gancio nei primi 2 secondi: chi resta oltre i 3 s guarda fino alla fine.\n- Mantieni i video sotto i 40 secondi.\n- Chiudi sul verdetto, senza saluti.';
const materiale = '## Brief\nStile: Kal. Video di opinione, niente schede prodotto.';

test('Analista: con il file su Drive il prompt di regia ha la sezione, dopo stile e DNA, senza durate', async () => {
  scrivi('00 · Preparazione/_analista-regista.md', REGOLE);
  scrivi('12 · Risorse/_dna/dna.md', '- Denis ama i tagli secchi.');
  const { _promptPerTest } = await regista();
  const p = _promptPerTest({ modo: 'gemini', testoMateriale: materiale, regiaPrecedente: null });
  assert.match(p, /## Regole dai numeri dei social \(📊 Analista\)/);
  assert.match(p, /Il gancio nei primi 2 secondi/);
  assert.match(p, /Chiudi sul verdetto/);
  assert.doesNotMatch(p, /sotto i 40 secondi/, 'la durata arriva solo come numero (sceltaDurata)');
  assert.match(p, /Se vanno contro il brief di Denis o lo stile, vincono brief e stile/);
  // dopo lo Style Guide/stile e dopo il DNA: priorità più bassa
  assert.ok(p.indexOf('## Gusto di Denis (DNA)') > 0 && p.indexOf('## Gusto di Denis (DNA)') < p.indexOf('## Regole dai numeri'));
  assert.ok(p.indexOf('## STYLE GUIDE') < p.indexOf('## Regole dai numeri'));
  // il brief di Denis resta intatto e non contiene le regole
  assert.ok(p.includes(materiale));
  assert.equal(p.split('Il gancio nei primi 2 secondi').length, 2, 'una volta sola');
});

test('Analista: senza il file (o Drive non raggiungibile) nessuna sezione e nessun errore', async () => {
  fs.rmSync(path.join(drive, '00 · Preparazione'), { recursive: true, force: true });
  const { _promptPerTest, regoleNumeri } = await regista();
  assert.equal(regoleNumeri(), '');
  const p = _promptPerTest({ modo: 'gemini', testoMateriale: materiale, regiaPrecedente: null });
  assert.doesNotMatch(p, /Regole dai numeri/);
});

test('Analista: non nelle correzioni (la regia c\'è già), come il DNA', async () => {
  scrivi('00 · Preparazione/_analista-regista.md', REGOLE);
  const { _promptPerTest } = await regista();
  const p = _promptPerTest({ modo: 'gemini', testoMateriale: materiale, regiaPrecedente: { sequenza: [] } });
  assert.doesNotMatch(p, /Regole dai numeri/);
});

test('Analista: dal brief della Squadra (che le porta già) all\'AI non arrivano due volte', async () => {
  const { briefPerAI, sezioneAnalista } = await regista();
  const daSquadra = `Stile: Kal\n\nDai numeri dei social di Denis (📊 Analista), tienine conto:\n${REGOLE}`;
  assert.equal(briefPerAI(daSquadra), 'Stile: Kal');
  assert.equal(sezioneAnalista(''), '');
  assert.equal(sezioneAnalista('- Mantieni i video sotto i 40 secondi.'), '', 'solo durate: niente sezione vuota');
});
