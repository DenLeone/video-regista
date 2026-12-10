// Test unitari 100% offline per scripts/clona-stile/telegram-bridge.mjs:
// - download da Telegram tramite file_id (senza esporre token negli errori, rifiuto > 20 MB);
// - invio sbs_best.jpg + preview MP4 con 4 bottoni inline (clone) o 3 bottoni (produzione);
// - errore ERR_URL_BLOCKED_USE_MP4 con messaggio dedicato per IG/TikTok;
// - preparaSalvataggioStile: adattaAZoneProduzione() automatico + validazione StylePackSchema.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { StylePackSchema } from '../../stili/schema.ts';
import { sanitizzaStylePack } from './clona.mjs';
import { ERR_URL_BLOCKED_USE_MP4 } from './scarica.mjs';
import {
  bottoniBozza,
  MSG_URL_BLOCKED_TG,
  notificaErroreSuTelegram,
  notificaRisultatiSuTelegram,
  preparaSalvataggioStile,
  scaricaVideoDaTelegram,
} from './telegram-bridge.mjs';
import {
  costruisciArgomentiGitAuth,
  ERR_MISSING_ULTRON_TOKEN,
  estraiMotivoErrore,
  normalizzaInputWorkflow,
  sanitizzaErroreGit,
  validaConfigWorkflow,
} from './workflow-runner.mjs';

test('scaricaVideoDaTelegram scarica via getFile, blocca >20MB e non espone mai il token negli errori', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-bridge-dl-'));
  try {
    const outMp4 = path.join(tmpDir, 'input.mp4');
    const mockFetch = async (url) => {
      if (String(url).endsWith('/getFile')) {
        return new Response(JSON.stringify({ ok: true, result: { file_path: 'videos/clip.mp4', file_size: 12 } }), {
          status: 200,
        });
      }
      if (String(url).includes('/file/bot')) {
        return new Response(Buffer.from('fake-mp4-data'), { status: 200 });
      }
      return new Response('', { status: 404 });
    };

    const res = await scaricaVideoDaTelegram({
      fileId: 'FILE_123',
      botToken: 'SECRET_BOT_TOKEN_999',
      outPath: outMp4,
      fetchImpl: mockFetch,
    });
    assert.equal(res.bytes, 13);
    assert.ok(fs.existsSync(outMp4));

    // File oltre 20 MB rifiutato prima del download
    await assert.rejects(
      () =>
        scaricaVideoDaTelegram({
          fileId: 'BIG_FILE',
          botToken: 'SECRET_BOT_TOKEN_999',
          outPath: outMp4,
          fetchImpl: async () =>
            new Response(
              JSON.stringify({ ok: true, result: { file_path: 'v.mp4', file_size: 25 * 1024 * 1024 } }),
              { status: 200 },
            ),
        }),
      /20 MB/,
    );

    // Errore HTTP non contiene il bot token
    await assert.rejects(
      () =>
        scaricaVideoDaTelegram({
          fileId: 'ERR_FILE',
          botToken: 'SECRET_BOT_TOKEN_999',
          outPath: outMp4,
          fetchImpl: async () => new Response('unauthorized', { status: 401 }),
        }),
      (err) => !String(err.message).includes('SECRET_BOT_TOKEN_999'),
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('notificaRisultatiSuTelegram invia sbs_best.jpg + preview MP4 con i 4 bottoni (clone) e 3 bottoni (produzione)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-bridge-notify-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'sbs_best.jpg'), Buffer.from('jpeg-bytes'));
    fs.writeFileSync(path.join(tmpDir, 'preview_side_by_side.mp4'), Buffer.from('mp4-sbs-bytes'));
    fs.writeFileSync(path.join(tmpDir, 'preview_produzione.mp4'), Buffer.from('mp4-prod-bytes'));
    fs.writeFileSync(
      path.join(tmpDir, 'style.json'),
      JSON.stringify(sanitizzaStylePack({}, { styleId: 'hormozi-clean', mode: 'clone' })),
    );
    fs.writeFileSync(
      path.join(tmpDir, 'report.json'),
      JSON.stringify({
        action: 'clona',
        styleId: 'hormozi-clean',
        bestScore: 8.7,
        iterations: [{ iter: 1 }, { iter: 2 }],
        unsupportedFeatures: ['rotoscoping testo dietro testa'],
      }),
    );

    const calls = [];
    const mockFetch = async (url, opts) => {
      calls.push({ url: String(url), body: opts.body });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const resClone = await notificaRisultatiSuTelegram({
      botToken: 'TOK',
      chatId: '12345',
      styleId: 'hormozi-clean',
      action: 'clona',
      outDir: tmpDir,
      fetchImpl: mockFetch,
    });

    assert.equal(resClone.sentPhoto, true);
    assert.equal(resClone.sentVideo, true);
    assert.equal(resClone.mode, 'clone');
    assert.equal(calls.length, 2);
    assert.ok(calls[0].url.endsWith('/sendPhoto'));
    assert.match(String(calls[0].body.get('caption')), /8\.7\/10/);
    assert.match(String(calls[0].body.get('caption')), /rotoscoping testo dietro testa/);

    assert.ok(calls[1].url.endsWith('/sendVideo'));
    const kbClone = JSON.parse(String(calls[1].body.get('reply_markup')));
    assert.deepEqual(kbClone, bottoniBozza('hormozi-clean', { mode: 'clone' }));
    const flatCallbacks = kbClone.inline_keyboard.flat().map((b) => b.callback_data);
    assert.deepEqual(flatCallbacks, [
      'cb:rifinisci:hormozi-clean',
      'cb:personalizza:hormozi-clean',
      'cb:salva:hormozi-clean',
      'cb:scarta:hormozi-clean',
    ]);

    // Variante produzione (action=personalizza) -> 3 bottoni (senza Personalizza)
    calls.length = 0;
    fs.writeFileSync(
      path.join(tmpDir, 'report.json'),
      JSON.stringify({ action: 'personalizza', styleId: 'hormozi-clean', safeZoneModifiche: ['subtitles.y 1680->1530'] }),
    );
    const resProd = await notificaRisultatiSuTelegram({
      botToken: 'TOK',
      chatId: '12345',
      styleId: 'hormozi-clean',
      action: 'personalizza',
      outDir: tmpDir,
      fetchImpl: mockFetch,
    });
    assert.equal(resProd.mode, 'produzione');
    const videoCall = calls.find((c) => c.url.endsWith('/sendVideo'));
    const kbProd = JSON.parse(String(videoCall.body.get('reply_markup')));
    assert.deepEqual(
      kbProd.inline_keyboard.flat().map((b) => b.callback_data),
      ['cb:rifinisci:hormozi-clean', 'cb:salva:hormozi-clean', 'cb:scarta:hormozi-clean'],
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('notificaErroreSuTelegram manda il messaggio esatto su ERR_URL_BLOCKED_USE_MP4', async () => {
  let sentBody = null;
  await notificaErroreSuTelegram({
    botToken: 'TOK',
    chatId: '12345',
    styleId: 'reel-x',
    code: ERR_URL_BLOCKED_USE_MP4,
    fetchImpl: async (_url, opts) => {
      sentBody = JSON.parse(opts.body);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });
  assert.equal(sentBody.chat_id, '12345');
  assert.equal(sentBody.text, MSG_URL_BLOCKED_TG);
});

test('preparaSalvataggioStile adatta automaticamente da mode: clone a mode: produzione dentro zone.json', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-bridge-save-'));
  try {
    const draftPath = path.join(tmpDir, 'draft_style.json');
    const stiliDir = path.join(tmpDir, 'stili');
    const cloneStyle = StylePackSchema.parse(
      sanitizzaStylePack(
        {
          hookTitle: { enabled: true, y: 150, x: 540, maxWidth: 960, align: 'center' },
          subtitles: { y: 1690, maxWidth: 1000 },
        },
        { styleId: 'hormozi-clean', mode: 'clone' },
      ),
    );
    fs.writeFileSync(draftPath, JSON.stringify(cloneStyle, null, 2), 'utf8');

    const res = preparaSalvataggioStile({ draftStylePath: draftPath, stiliDir });
    assert.equal(res.style.meta.mode, 'produzione');
    assert.ok(res.style.hookTitle.y >= 240);
    assert.ok(res.style.subtitles.y <= 1530);
    assert.ok(res.modifiche.length >= 2);
    assert.equal(res.targetPath, path.join(stiliDir, 'hormozi-clean', 'style.json'));
    assert.ok(fs.existsSync(res.targetPath));
    // Ri-validazione stretta
    StylePackSchema.parse(JSON.parse(fs.readFileSync(res.targetPath, 'utf8')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('workflow-runner: esce con ERR_MISSING_ULTRON_TOKEN se mancano token con chat_id o telegram_file_id', () => {
  const inpTg = normalizzaInputWorkflow({
    action: 'clona',
    style_id: 'Hormozi Clean!',
    telegram_file_id: 'FILE_123',
    chat_id: '111',
  });
  assert.equal(inpTg.styleId, 'hormozi-clean');
  assert.equal(inpTg.heavy, true);

  assert.throws(
    () => validaConfigWorkflow(inpTg, { ULTRON_TELEGRAM_BOT_TOKEN: '' }),
    (err) => err?.code === ERR_MISSING_ULTRON_TOKEN,
  );
  assert.throws(
    () => validaConfigWorkflow(normalizzaInputWorkflow({ action: 'salva', style_id: 'x', chat_id: '111' }), {}),
    (err) => err?.code === ERR_MISSING_ULTRON_TOKEN,
  );

  // Con token presente passa; con fixture manuale senza chat_id/file_id passa anche senza token
  assert.equal(validaConfigWorkflow(inpTg, { ULTRON_TELEGRAM_BOT_TOKEN: 'tok' }), true);
  const inpManual = normalizzaInputWorkflow({ action: 'clona', style_id: 'test-1', usa_fixture_test: 'true' });
  assert.equal(validaConfigWorkflow(inpManual, {}), true);
  assert.equal(normalizzaInputWorkflow({ action: 'salva', style_id: 'x' }).heavy, false);

  const sampleStderr = [
    '[stili:clona] Errore: Gemini gemini-flash-latest HTTP 503: {',
    '  "error": {',
    '    "code": 503,',
    '    "message": "This model is currently experiencing high demand.",',
    '    "status": "UNAVAILABLE"',
  ].join('\n');
  const motivo = estraiMotivoErrore(sampleStderr);
  assert.match(motivo, /Gemini gemini-flash-latest HTTP 503/);
  assert.match(motivo, /high demand/);
  assert.equal(estraiMotivoErrore('Errore su https://api.telegram.org/bot12345:SECRET_TOKEN/getFile').includes('SECRET_TOKEN'), false);
});

test('workflow-runner: costruisciArgomentiGitAuth usa extraheader basic e sanitizzaErroreGit non espone token', () => {
  const fakeEnv = { GITHUB_TOKEN: 'ghs_SUPER_SECRET_TOKEN_123', ULTRON_TELEGRAM_BOT_TOKEN: '999:TG_SECRET' };
  const pushArgs = costruisciArgomentiGitAuth(['push', '--force', 'origin', 'HEAD:refs/heads/stile-draft/test'], fakeEnv);
  const expectedB64 = Buffer.from('x-access-token:ghs_SUPER_SECRET_TOKEN_123', 'utf8').toString('base64');
  assert.deepEqual(pushArgs.slice(0, 4), [
    '-c',
    'http.https://github.com/.extraheader=',
    '-c',
    `http.https://github.com/.extraheader=AUTHORIZATION: basic ${expectedB64}`,
  ]);
  assert.equal(pushArgs.some((a) => a.includes('https://x-access-token')), false, 'il token non va mai nell URL');

  // Comandi locali (commit/add/status) non ricevono header di auth
  const commitArgs = costruisciArgomentiGitAuth(['commit', '-m', 'test'], fakeEnv);
  assert.deepEqual(commitArgs, ['commit', '-m', 'test']);

  // Sanitizzazione errori: mai esporre né raw token né base64 extraheader né bot token
  const rawErr = `Command failed: git -c http.https://github.com/.extraheader=AUTHORIZATION: basic ${expectedB64} push (tok=ghs_SUPER_SECRET_TOKEN_123, tg=999:TG_SECRET)`;
  const cleanErr = sanitizzaErroreGit(rawErr, fakeEnv);
  assert.equal(cleanErr.includes(expectedB64), false);
  assert.equal(cleanErr.includes('ghs_SUPER_SECRET_TOKEN_123'), false);
  assert.equal(cleanErr.includes('TG_SECRET'), false);
  assert.match(cleanErr, /\*\*\*/);
});
