// Runner strutturato per `.github/workflows/clona-stile.yml` (zero `node -e` inline).
// Verificato automaticamente da `node --check` in `npm run controlli`.
// Modalità:
//   --mode=meta            classifica azione (heavy vs leggera) e scrive GITHUB_OUTPUT
//   --mode=run             esegue clona | rifinisci | personalizza | salva | scarta | elimina
//   --mode=notify-failure  step if: failure() — invia link diretto alla run fallita se non già notificato
// Repo pubblico: mai stampare token, cookie, URL o istruzioni nei log.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BRIDGE = path.join(ROOT, 'scripts', 'clona-stile', 'telegram-bridge.mjs');
export const ERR_MISSING_ULTRON_TOKEN = 'ERR_MISSING_ULTRON_TOKEN';
export const NOTIFIED_SENTINEL = '/tmp/clona-stile-notified';

export function normalizzaInputWorkflow(rawInputs = {}) {
  const action = String(rawInputs.action || 'clona').trim().toLowerCase();
  const styleId =
    String(rawInputs.style_id || 'test-clone')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'test-clone';

  return {
    action,
    styleId,
    useFixture: String(rawInputs.usa_fixture_test || 'false').toLowerCase() === 'true',
    videoUrl: String(rawInputs.video_url || '').trim(),
    telegramFileId: String(rawInputs.telegram_file_id || '').trim(),
    chatId: String(rawInputs.chat_id || '').trim(),
    istruzione: String(rawInputs.istruzione || '').trim(),
    heavy: ['clona', 'rifinisci', 'personalizza'].includes(action),
  };
}

export function validaConfigWorkflow(inputs, env = process.env) {
  const token = String(env.ULTRON_TELEGRAM_BOT_TOKEN || '').trim();
  if ((inputs.telegramFileId || inputs.chatId) && !token) {
    const err = new Error(
      `${ERR_MISSING_ULTRON_TOKEN}: manca il GitHub Secret ULTRON_TELEGRAM_BOT_TOKEN su DenLeone/video-regista (necessario per scaricare il video e rispondere su Telegram).`,
    );
    err.code = ERR_MISSING_ULTRON_TOKEN;
    throw err;
  }
  return true;
}

export function estraiMotivoErrore(stderr = '', stdout = '') {
  const clean = (raw) =>
    String(raw || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^(\{|\}|\]|\[|"status":|"code":|"error":|at\s+)/.test(l) || /^\[[a-z]/i.test(l));

  const lines = [...clean(stderr), ...clean(stdout)];
  const tagged = lines.find((l) => /\[stili:(?:clona|autopsia)|\[telegram-bridge\]|Errore:|Error:/i.test(l));
  const msgLine = lines.find((l) => /^"message":/i.test(l));
  const picked = tagged && msgLine ? `${tagged.replace(/\{\s*$/, '').trim()} (${msgLine.replace(/^"message"\s*:\s*"?|"?\s*,?$/gi, '')})` : tagged || lines[lines.length - 1] || '';
  return picked
    .replace(/bot[0-9]+:[A-Za-z0-9_-]+/g, 'bot***')
    .slice(0, 220);
}

function leggiInputDaEvento(env = process.env) {
  const evPath = env.GITHUB_EVENT_PATH;
  if (!evPath || !fs.existsSync(evPath)) {
    throw new Error('GITHUB_EVENT_PATH assente o illeggibile');
  }
  const ev = JSON.parse(fs.readFileSync(evPath, 'utf8'));
  return normalizzaInputWorkflow(ev.inputs || {});
}

export function costruisciArgomentiGitAuth(args, env = process.env) {
  const token = String(env.GITHUB_TOKEN || '').trim();
  const subcmd = String(args[0] || '').toLowerCase();
  const needsAuth = ['fetch', 'push', 'pull', 'ls-remote', 'clone'].includes(subcmd);
  if (!token || !needsAuth) return [...args];
  const basic = Buffer.from(`x-access-token:${token}`, 'utf8').toString('base64');
  return [
    '-c',
    'http.https://github.com/.extraheader=',
    '-c',
    `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}`,
    ...args,
  ];
}

export function sanitizzaErroreGit(rawMessage, env = process.env) {
  let msg = String(rawMessage || '');
  msg = msg.replace(/http\.https:\/\/github\.com\/\.extraheader=AUTHORIZATION:\s*basic\s+[A-Za-z0-9+/=]+/gi, 'http.https://github.com/.extraheader=***');
  msg = msg.replace(/AUTHORIZATION:\s*basic\s+[A-Za-z0-9+/=]+/gi, 'AUTHORIZATION: ***');
  const ghTok = String(env.GITHUB_TOKEN || '').trim();
  if (ghTok) msg = msg.split(ghTok).join('***');
  const tgTok = String(env.ULTRON_TELEGRAM_BOT_TOKEN || '').trim();
  if (tgTok) msg = msg.split(tgTok).join('***');
  return msg.replace(/bot[0-9]+:[A-Za-z0-9_-]+/g, 'bot***');
}

function runGit(args, opts = {}) {
  const authArgs = costruisciArgomentiGitAuth(args, process.env);
  try {
    return execFileSync('git', authArgs, {
      cwd: ROOT,
      stdio: 'pipe',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      ...opts,
    })
      .toString('utf8')
      .trim();
  } catch (err) {
    const stderr = err?.stderr ? String(err.stderr).trim() : '';
    const clean = sanitizzaErroreGit(stderr || (err instanceof Error ? err.message : String(err)), process.env);
    throw new Error(`git ${args[0] || ''} fallito: ${clean.slice(0, 260)}`);
  }
}

function callBridge(args) {
  execFileSync(process.execPath, ['--experimental-strip-types', BRIDGE, ...args], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

function markNotified() {
  try {
    fs.writeFileSync(NOTIFIED_SENTINEL, '1', 'utf8');
  } catch {
    // best-effort
  }
}

function notifyText(chatId, text) {
  if (!chatId || !process.env.ULTRON_TELEGRAM_BOT_TOKEN) return;
  callBridge(['--cmd=notify-text', `--chat-id=${chatId}`, `--text=${text}`]);
}

function notifyError(chatId, styleId, code, message) {
  if (!chatId || !process.env.ULTRON_TELEGRAM_BOT_TOKEN) return;
  callBridge([
    '--cmd=notify-error',
    `--chat-id=${chatId}`,
    `--style-id=${styleId}`,
    `--code=${code}`,
    `--message=${message}`,
  ]);
  markNotified();
}

function runMetaMode() {
  const inputs = leggiInputDaEvento();
  const outPath = process.env.GITHUB_OUTPUT;
  const lines = [
    `action=${inputs.action}`,
    `style_id=${inputs.styleId}`,
    `heavy=${inputs.heavy}`,
    `artifact_name=clona-stile-${inputs.action}-${inputs.styleId}`,
  ].join('\n');
  if (outPath) {
    fs.appendFileSync(outPath, `${lines}\n`, 'utf8');
  } else {
    console.log(lines);
  }
}

function runNotifyFailureMode() {
  const inputs = leggiInputDaEvento();
  if (!inputs.chatId || !process.env.ULTRON_TELEGRAM_BOT_TOKEN) {
    console.log('[workflow-runner] chat_id o ULTRON_TELEGRAM_BOT_TOKEN assenti: avviso failure saltato.');
    return;
  }
  if (fs.existsSync(NOTIFIED_SENTINEL)) {
    console.log('[workflow-runner] Errore già notificato su Telegram dallo step principale.');
    return;
  }
  const runUrl = String(process.env.GITHUB_RUN_URL || '').trim();
  const msg = [
    `❌ Errore durante "${inputs.action}" per "${inputs.styleId}".`,
    ...(runUrl ? [`Dettagli log: ${runUrl}`] : []),
  ].join('\n');
  notifyText(inputs.chatId, msg);
  markNotified();
}

async function runMainAction() {
  fs.rmSync(NOTIFIED_SENTINEL, { force: true });
  const inputs = leggiInputDaEvento();
  validaConfigWorkflow(inputs, process.env);

  const { action, styleId, useFixture, videoUrl, telegramFileId, chatId, istruzione } = inputs;
  const draftBranch = `stile-draft/${styleId}`;
  const outDir = '/tmp/clona-stile-out';
  const artifactDir = '/tmp/clona-stile-artifact';
  const draftInDir = '/tmp/clona-draft-in';
  const runUrl = String(process.env.GITHUB_RUN_URL || '').trim();

  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(artifactDir, { recursive: true });

  const loadDraftFromBranch = () => {
    fs.rmSync(draftInDir, { recursive: true, force: true });
    fs.mkdirSync(draftInDir, { recursive: true });
    try {
      runGit(['fetch', 'origin', `${draftBranch}:refs/remotes/origin/${draftBranch}`]);
    } catch {
      throw new Error(`Bozza "${draftBranch}" non trovata su GitHub.`);
    }
    for (const fname of ['style.json', 'override.json', 'report.json', 'backdrop.png', 'meta.json']) {
      const res = spawnSync('git', ['show', `origin/${draftBranch}:draft/${fname}`], {
        cwd: ROOT,
        maxBuffer: 25 * 1024 * 1024,
      });
      if (res.status === 0 && res.stdout?.length) {
        fs.writeFileSync(path.join(draftInDir, fname), res.stdout);
      }
    }
    return draftInDir;
  };

  const saveDraftToBranch = (sourceMeta) => {
    const tmpRepo = '/tmp/clona-draft-repo';
    fs.rmSync(tmpRepo, { recursive: true, force: true });
    fs.mkdirSync(path.join(tmpRepo, 'draft'), { recursive: true });

    const filesToCopy = [
      [path.join(outDir, 'style.json'), 'style.json'],
      [path.join(outDir, 'override.json'), 'override.json'],
      [path.join(outDir, 'report.json'), 'report.json'],
      [path.join(outDir, 'backdrop.png'), 'backdrop.png'],
    ];
    for (const [src, destName] of filesToCopy) {
      const fallback = path.join(draftInDir, destName);
      const chosen = fs.existsSync(src) ? src : fs.existsSync(fallback) ? fallback : null;
      if (chosen) fs.copyFileSync(chosen, path.join(tmpRepo, 'draft', destName));
    }
    fs.writeFileSync(
      path.join(tmpRepo, 'draft', 'meta.json'),
      `${JSON.stringify({ ...sourceMeta, styleId, updatedAt: new Date().toISOString() }, null, 2)}\n`,
      'utf8',
    );

    const remoteUrl = runGit(['remote', 'get-url', 'origin']);
    runGit(['init', '-b', draftBranch], { cwd: tmpRepo });
    runGit(['config', 'user.name', 'ultron-bot'], { cwd: tmpRepo });
    runGit(['config', 'user.email', 'ultron-bot@users.noreply.github.com'], { cwd: tmpRepo });
    runGit(['add', 'draft'], { cwd: tmpRepo });
    runGit(['commit', '-m', `chore(stili): bozza ${styleId} (${action})`], { cwd: tmpRepo });
    runGit(['remote', 'add', 'origin', remoteUrl], { cwd: tmpRepo });
    runGit(['push', '--force', 'origin', `HEAD:refs/heads/${draftBranch}`], { cwd: tmpRepo });
    console.log(`[clona-stile] Bozza leggera salvata su branch ${draftBranch} (senza file MP4).`);
  };

  const deleteDraftBranch = () => {
    try {
      runGit(['push', 'origin', '--delete', draftBranch]);
    } catch {
      // branch già eliminato o assente
    }
  };

  const downloadTgVideo = (fileId, destMp4) => {
    callBridge(['--cmd=download', `--file-id=${fileId}`, `--out=${destMp4}`]);
    return destMp4;
  };

  try {
    // ── Azioni rapide su Git (salva / scarta / elimina) ──
    if (action === 'scarta') {
      deleteDraftBranch();
      notifyText(chatId, `🗑 Bozza "${styleId}" scartata.`);
      fs.writeFileSync(path.join(artifactDir, 'esito.json'), JSON.stringify({ action, styleId, ok: true }));
      return;
    }

    if (action === 'elimina') {
      if (styleId === 'blackden-v1' || styleId === 'test-alt') {
        notifyText(chatId, `⛔ Lo stile "${styleId}" è protetto e non può essere eliminato.`);
        return;
      }
      const targetDir = path.join(ROOT, 'stili', styleId);
      if (!fs.existsSync(targetDir)) {
        notifyText(chatId, `⚠️ Stile "${styleId}" non trovato in libreria.`);
        return;
      }
      runGit(['config', 'user.name', 'ultron-bot']);
      runGit(['config', 'user.email', 'ultron-bot@users.noreply.github.com']);
      fs.rmSync(targetDir, { recursive: true, force: true });
      runGit(['add', 'stili']);
      runGit(['commit', '-m', `chore(stili): elimina stile ${styleId}`]);
      runGit(['push', 'origin', 'HEAD:main']);
      notifyText(chatId, `🗑 Stile "${styleId}" eliminato dalla libreria.`);
      fs.writeFileSync(path.join(artifactDir, 'esito.json'), JSON.stringify({ action, styleId, ok: true }));
      return;
    }

    if (action === 'salva') {
      loadDraftFromBranch();
      const draftStyle = path.join(draftInDir, 'style.json');
      const saveResPath = path.join(outDir, 'save_result.json');
      callBridge([
        '--cmd=prepare-save',
        `--draft-style=${draftStyle}`,
        '--out-stili-dir=stili',
        `--result-json=${saveResPath}`,
      ]);
      const saveRes = JSON.parse(fs.readFileSync(saveResPath, 'utf8'));
      runGit(['config', 'user.name', 'ultron-bot']);
      runGit(['config', 'user.email', 'ultron-bot@users.noreply.github.com']);
      runGit(['add', path.join('stili', styleId, 'style.json')]);
      const status = runGit(['status', '--porcelain']);
      if (status) {
        runGit(['commit', '-m', `feat(stili): salva stile ${styleId} in libreria`]);
        runGit(['push', 'origin', 'HEAD:main']);
      }
      deleteDraftBranch();

      const modLines =
        Array.isArray(saveRes.modifiche) && saveRes.modifiche.length > 0
          ? `\n📐 Adattamenti zone.json:\n- ${saveRes.modifiche.join('\n- ')}`
          : '';
      notifyText(chatId, `✅ Stile "${styleId}" salvato in libreria e pronto per i Reel${modLines}`);
      fs.copyFileSync(path.join(ROOT, 'stili', styleId, 'style.json'), path.join(artifactDir, 'style.json'));
      fs.copyFileSync(saveResPath, path.join(artifactDir, 'save_result.json'));
      return;
    }

    // ── Azioni AI / Render (clona / rifinisci / personalizza) ──
    const runNpmCaptured = (args, label) =>
      new Promise((resolve, reject) => {
        const child = spawn('npm', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
        let outBuf = '';
        let errBuf = '';
        const appendTail = (cur, chunk) => {
          const next = cur + chunk;
          return next.length > 32_768 ? next.slice(-32_768) : next;
        };
        child.stdout.on('data', (chunk) => {
          const s = chunk.toString('utf8');
          process.stdout.write(s);
          outBuf = appendTail(outBuf, s);
        });
        child.stderr.on('data', (chunk) => {
          const s = chunk.toString('utf8');
          process.stderr.write(s);
          errBuf = appendTail(errBuf, s);
        });
        child.on('error', (err) => reject(err));
        child.on('close', (code) => {
          if (code === 2) {
            notifyError(chatId, styleId, 'ERR_URL_BLOCKED_USE_MP4', 'Download URL bloccato dalla piattaforma');
            process.exit(2);
          }
          if (code !== 0) {
            const detail = estraiMotivoErrore(errBuf, outBuf);
            reject(new Error(detail ? `${label}: ${detail}` : `${label} (exit ${code})`));
            return;
          }
          resolve();
        });
      });

    let sourceMeta = { sourceType: 'url', telegramFileId: '', videoUrl: '' };

    if (action === 'clona') {
      let targetInput = videoUrl;
      if (telegramFileId) {
        targetInput = downloadTgVideo(telegramFileId, '/tmp/tg-input.mp4');
        sourceMeta = { sourceType: 'telegram', telegramFileId, videoUrl: '' };
      } else if (useFixture) {
        console.log('[clona-stile] Generazione clip fixture test-alt via stili:preview...');
        await runNpmCaptured(
          ['--silent', 'run', 'stili:preview', '--', '--style=test-alt', '--mode=video', '--out=/tmp/fixture-vid'],
          'Generazione fixture fallita',
        );
        targetInput = '/tmp/fixture-vid/test-alt-preview.mp4';
        sourceMeta = { sourceType: 'fixture', telegramFileId: '', videoUrl: '' };
      } else if (!targetInput) {
        throw new Error('Per action=clona serve telegram_file_id, video_url oppure usa_fixture_test=true');
      } else {
        sourceMeta = { sourceType: 'url', telegramFileId: '', videoUrl };
      }

      await runNpmCaptured(
        ['--silent', 'run', 'stili:clona', '--', '--action=clona', `--input=${targetInput}`, `--id=${styleId}`, `--out=${outDir}`],
        'Clonazione fallita',
      );
    } else if (action === 'rifinisci') {
      loadDraftFromBranch();
      const draftStyle = path.join(draftInDir, 'style.json');
      const draftOverride = path.join(draftInDir, 'override.json');
      const metaFile = path.join(draftInDir, 'meta.json');
      if (fs.existsSync(metaFile)) sourceMeta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));

      let origVideo = '';
      if (sourceMeta.telegramFileId && process.env.ULTRON_TELEGRAM_BOT_TOKEN) {
        origVideo = downloadTgVideo(sourceMeta.telegramFileId, '/tmp/tg-orig.mp4');
      }

      const cliArgs = [
        '--silent',
        'run',
        'stili:clona',
        '--',
        '--action=rifinisci',
        `--style=${draftStyle}`,
        `--feedback=${istruzione}`,
        ...(fs.existsSync(draftOverride) ? [`--override=${draftOverride}`] : []),
        ...(origVideo ? [`--orig-video=${origVideo}`] : []),
        `--out=${outDir}`,
      ];
      await runNpmCaptured(cliArgs, 'Rifinitura fallita');
    } else if (action === 'personalizza') {
      loadDraftFromBranch();
      const draftStyle = path.join(draftInDir, 'style.json');
      const metaFile = path.join(draftInDir, 'meta.json');
      if (fs.existsSync(metaFile)) sourceMeta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));

      await runNpmCaptured(
        ['--silent', 'run', 'stili:clona', '--', '--action=personalizza', `--style=${draftStyle}`, `--istruzione=${istruzione}`, `--out=${outDir}`],
        'Personalizzazione fallita',
      );
    } else {
      throw new Error(`Azione non valida: ${action}`);
    }

    // 1. Salva bozza stateless su stile-draft/<style_id> (senza MP4)
    saveDraftToBranch(sourceMeta);

    // 2. Invia risultati + bottoni inline su Telegram (se chat_id presente)
    if (chatId && process.env.ULTRON_TELEGRAM_BOT_TOKEN) {
      callBridge([
        '--cmd=notify',
        `--action=${action}`,
        `--style-id=${styleId}`,
        `--chat-id=${chatId}`,
        `--out-dir=${outDir}`,
      ]);
    }

    // 3. Raccoglie i file finali per GitHub Actions Artifact
    for (const fname of ['style.json', 'report.json', 'sbs_best.jpg', 'preview_side_by_side.mp4', 'preview_produzione.mp4']) {
      const src = path.join(outDir, fname);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(artifactDir, fname));
    }
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    const withLink = runUrl ? `${baseMsg}\nLog: ${runUrl}` : baseMsg;
    notifyError(chatId, styleId, err?.code || 'ERR_WORKFLOW', withLink);
    console.error(`[clona-stile] Errore: ${baseMsg}`);
    process.exit(1);
  }
}

async function main() {
  const modeArg = process.argv.slice(2).find((a) => a.startsWith('--mode='));
  const mode = modeArg ? modeArg.slice('--mode='.length).trim() : 'run';

  if (mode === 'meta') {
    runMetaMode();
  } else if (mode === 'notify-failure') {
    runNotifyFailureMode();
  } else if (mode === 'run') {
    await runMainAction();
  } else {
    throw new Error(`Modalità sconosciuta: ${mode}`);
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(ROOT, 'scripts', 'clona-stile', 'workflow-runner.mjs')
) {
  main().catch((err) => {
    console.error(`[workflow-runner] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
