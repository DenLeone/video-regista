// Ponte Telegram <-> GitHub Actions per il Clonatore di Stili (Ultron Bot).
// - Download video da Telegram tramite file_id (getFile + download), senza mai loggare il bot token.
// - Invio automatico di sbs_best.jpg + preview MP4 con bottoni inline (Rifinisci / Personalizza / Salva / Scarta).
// - Preparazione salvataggio finale su main (adattaAZoneProduzione se mode === "clone" + validazione Zod).
// Repo pubblico: MAI stampare ULTRON_TELEGRAM_BOT_TOKEN o URL con token nei log o nei messaggi di errore.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adattaAZoneProduzione, StylePackSchema } from '../../stili/schema.ts';
import { ERR_URL_BLOCKED_USE_MP4 } from './scarica.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MAX_TELEGRAM_BYTES = 20 * 1024 * 1024;
export const MSG_URL_BLOCKED_TG =
  'IG/TikTok ha bloccato il link: inviami direttamente la clip tagliata a 15–20s';

function assertBotToken(botToken) {
  const token = String(botToken || '').trim();
  if (!token) {
    throw new Error('Manca ULTRON_TELEGRAM_BOT_TOKEN per comunicare con Telegram');
  }
  return token;
}

export function bottoniBozza(styleId, { mode = 'clone' } = {}) {
  if (mode === 'produzione') {
    return {
      inline_keyboard: [
        [
          { text: '🔁 Rifinisci', callback_data: `cb:rifinisci:${styleId}` },
          { text: '✅ Salva stile', callback_data: `cb:salva:${styleId}` },
        ],
        [{ text: '🗑 Scarta', callback_data: `cb:scarta:${styleId}` }],
      ],
    };
  }
  return {
    inline_keyboard: [
      [
        { text: '🔁 Rifinisci', callback_data: `cb:rifinisci:${styleId}` },
        { text: '🎨 Personalizza', callback_data: `cb:personalizza:${styleId}` },
      ],
      [
        { text: '✅ Salva stile', callback_data: `cb:salva:${styleId}` },
        { text: '🗑 Scarta', callback_data: `cb:scarta:${styleId}` },
      ],
    ],
  };
}

export function formattaDidascaliaRisultato(report, style) {
  const styleId = style?.meta?.id || report?.styleId || 'stile';
  const lines = [];
  if (report?.action === 'personalizza') {
    lines.push(`🎨 Variante produzione "${styleId}" pronta (mode: produzione).`);
    const mods = Array.isArray(report.safeZoneModifiche) ? report.safeZoneModifiche : [];
    if (mods.length > 0) {
      lines.push(`📐 Safe zone (zone.json): ${mods.length} adattamenti applicati.`);
    }
  } else if (report?.action === 'rifinisci') {
    lines.push(`🔁 Clone "${styleId}" rifinito (mode: ${style?.meta?.mode || 'clone'}).`);
  } else {
    const score = report?.bestScore != null ? `${report.bestScore}/10` : 'n/d';
    const iters = Array.isArray(report?.iterations) ? report.iterations.length : 0;
    lines.push(`🎬 Clone "${styleId}" · punteggio ${score} (${iters} iterazioni).`);
  }

  const unsupported = Array.from(
    new Set([
      ...(Array.isArray(report?.unsupportedFeatures) ? report.unsupportedFeatures : []),
      ...(Array.isArray(style?.meta?.unsupportedFeatures) ? style.meta.unsupportedFeatures : []),
    ].filter(Boolean)),
  );
  if (unsupported.length > 0) {
    lines.push(`⚠️ Non replicabili: ${unsupported.slice(0, 4).join('; ')}`);
  }

  return lines.join('\n').slice(0, 1000);
}

export async function scaricaVideoDaTelegram({
  fileId,
  botToken,
  outPath,
  fetchImpl = globalThis.fetch,
}) {
  const token = assertBotToken(botToken);
  const id = String(fileId || '').trim();
  if (!id) throw new Error('Manca telegram_file_id per il download');

  const metaRes = await fetchImpl(`https://api.telegram.org/bot${token}/getFile`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ file_id: id }),
  });
  if (!metaRes.ok) {
    throw new Error(`Telegram getFile HTTP ${metaRes.status}`);
  }
  const metaJson = await metaRes.json();
  if (!metaJson?.ok || !metaJson?.result?.file_path) {
    throw new Error(`Telegram getFile fallito: ${metaJson?.description || 'file_path assente'}`);
  }
  const size = Number(metaJson.result.file_size || 0);
  if (size > MAX_TELEGRAM_BYTES) {
    throw new Error(`Video Telegram oltre il limite di 20 MB (${Math.round(size / (1024 * 1024))} MB)`);
  }

  const fileRes = await fetchImpl(
    `https://api.telegram.org/file/bot${token}/${metaJson.result.file_path}`,
  );
  if (!fileRes.ok) {
    throw new Error(`Download file Telegram HTTP ${fileRes.status}`);
  }
  const buf = Buffer.from(await fileRes.arrayBuffer());
  if (buf.length === 0) {
    throw new Error('File scaricato da Telegram vuoto');
  }
  if (buf.length > MAX_TELEGRAM_BYTES) {
    throw new Error('Video Telegram oltre il limite di 20 MB');
  }

  const resolved = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, buf);
  return { outPath: resolved, bytes: buf.length };
}

export async function inviaMessaggioTelegram({
  botToken,
  chatId,
  text,
  replyMarkup = null,
  fetchImpl = globalThis.fetch,
}) {
  const token = assertBotToken(botToken);
  const payload = {
    chat_id: String(chatId),
    text: String(text || '').slice(0, 4000),
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;

  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Telegram sendMessage HTTP ${res.status}`);
  }
  return res.json();
}

export async function inviaFotoTelegram({
  botToken,
  chatId,
  photoPath,
  caption = '',
  replyMarkup = null,
  fetchImpl = globalThis.fetch,
}) {
  const token = assertBotToken(botToken);
  const bytes = fs.readFileSync(photoPath);
  const form = new FormData();
  form.set('chat_id', String(chatId));
  if (caption) form.set('caption', String(caption).slice(0, 1024));
  if (replyMarkup) form.set('reply_markup', JSON.stringify(replyMarkup));
  form.set('photo', new Blob([bytes], { type: 'image/jpeg' }), path.basename(photoPath));

  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendPhoto`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Telegram sendPhoto HTTP ${res.status}`);
  }
  return res.json();
}

export async function inviaVideoTelegram({
  botToken,
  chatId,
  videoPath,
  caption = '',
  replyMarkup = null,
  fetchImpl = globalThis.fetch,
}) {
  const token = assertBotToken(botToken);
  const bytes = fs.readFileSync(videoPath);
  const form = new FormData();
  form.set('chat_id', String(chatId));
  form.set('supports_streaming', 'true');
  if (caption) form.set('caption', String(caption).slice(0, 1024));
  if (replyMarkup) form.set('reply_markup', JSON.stringify(replyMarkup));
  form.set('video', new Blob([bytes], { type: 'video/mp4' }), path.basename(videoPath));

  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendVideo`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Telegram sendVideo HTTP ${res.status}`);
  }
  return res.json();
}

export async function notificaRisultatiSuTelegram({
  botToken,
  chatId,
  styleId,
  action = 'clona',
  outDir,
  fetchImpl = globalThis.fetch,
}) {
  const resolvedOut = path.resolve(outDir);
  const reportPath = path.join(resolvedOut, 'report.json');
  const stylePath = path.join(resolvedOut, 'style.json');
  const sbsPath = path.join(resolvedOut, 'sbs_best.jpg');
  const videoSbs = path.join(resolvedOut, 'preview_side_by_side.mp4');
  const videoProd = path.join(resolvedOut, 'preview_produzione.mp4');

  const report = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8')) : { action, styleId };
  const style = fs.existsSync(stylePath) ? JSON.parse(fs.readFileSync(stylePath, 'utf8')) : null;
  const caption = formattaDidascaliaRisultato(report, style);
  const mode = action === 'personalizza' || style?.meta?.mode === 'produzione' ? 'produzione' : 'clone';
  const buttons = bottoniBozza(styleId, { mode });

  let sentPhoto = false;
  let sentVideo = false;

  if (fs.existsSync(sbsPath)) {
    await inviaFotoTelegram({
      botToken,
      chatId,
      photoPath: sbsPath,
      caption,
      fetchImpl,
    });
    sentPhoto = true;
  }

  const videoPath = action === 'personalizza'
    ? (fs.existsSync(videoProd) ? videoProd : videoSbs)
    : (fs.existsSync(videoSbs) ? videoSbs : videoProd);

  if (fs.existsSync(videoPath)) {
    await inviaVideoTelegram({
      botToken,
      chatId,
      videoPath,
      caption: sentPhoto
        ? `Anteprima 6s per "${styleId}". Scegli il prossimo passo:`
        : caption,
      replyMarkup: buttons,
      fetchImpl,
    });
    sentVideo = true;
  } else {
    await inviaMessaggioTelegram({
      botToken,
      chatId,
      text: `${caption}\nScegli il prossimo passo:`,
      replyMarkup: buttons,
      fetchImpl,
    });
  }

  return { sentPhoto, sentVideo, mode };
}

export async function notificaErroreSuTelegram({
  botToken,
  chatId,
  styleId,
  code = '',
  message = '',
  fetchImpl = globalThis.fetch,
}) {
  const text =
    code === ERR_URL_BLOCKED_USE_MP4
      ? MSG_URL_BLOCKED_TG
      : `❌ Errore su "${styleId || 'stile'}": ${String(message || 'operazione fallita').slice(0, 300)}`;
  return inviaMessaggioTelegram({ botToken, chatId, text, fetchImpl });
}

export function preparaSalvataggioStile({
  draftStylePath,
  stiliDir = path.join(ROOT, 'stili'),
}) {
  const resolved = path.resolve(draftStylePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Bozza style.json non trovata: ${resolved}`);
  }
  const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  const parsed = StylePackSchema.parse(raw);

  let finalStyle = parsed;
  let modifiche = [];
  if (parsed.meta.mode === 'clone') {
    const adapted = adattaAZoneProduzione(parsed);
    finalStyle = adapted.style;
    modifiche = adapted.modifiche;
  }

  const validated = StylePackSchema.parse(finalStyle);
  const slug = validated.meta.id;
  const targetDir = path.join(path.resolve(stiliDir), slug);
  fs.mkdirSync(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, 'style.json');
  fs.writeFileSync(targetPath, `${JSON.stringify(validated, null, 2)}\n`, 'utf8');

  return { style: validated, modifiche, targetPath };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const eq = a.indexOf('=');
    const k = (eq >= 0 ? a.slice(0, eq) : a).replace(/^--/, '');
    const v = eq >= 0 ? a.slice(eq + 1) : argv[i + 1];
    if (eq < 0) i += 1;
    out[k] = v;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const botToken = process.env.ULTRON_TELEGRAM_BOT_TOKEN || '';

  if (args.cmd === 'download') {
    const res = await scaricaVideoDaTelegram({
      fileId: args['file-id'],
      botToken,
      outPath: args.out,
    });
    console.log(`[telegram-bridge] Video scaricato (${Math.round(res.bytes / 1024)} KB)`);
    return;
  }

  if (args.cmd === 'notify') {
    if (!args['chat-id'] || !botToken) {
      console.log('[telegram-bridge] chat_id o token assenti: notifica Telegram saltata.');
      return;
    }
    const res = await notificaRisultatiSuTelegram({
      botToken,
      chatId: args['chat-id'],
      styleId: args['style-id'],
      action: args.action || 'clona',
      outDir: args['out-dir'],
    });
    console.log(`[telegram-bridge] Risultati inviati (photo=${res.sentPhoto}, video=${res.sentVideo}, mode=${res.mode})`);
    return;
  }

  if (args.cmd === 'notify-error') {
    if (!args['chat-id'] || !botToken) return;
    await notificaErroreSuTelegram({
      botToken,
      chatId: args['chat-id'],
      styleId: args['style-id'],
      code: args.code || '',
      message: args.message || '',
    });
    console.log(`[telegram-bridge] Errore notificato su Telegram (code=${args.code || 'generic'})`);
    return;
  }

  if (args.cmd === 'notify-text') {
    if (!args['chat-id'] || !botToken) return;
    await inviaMessaggioTelegram({
      botToken,
      chatId: args['chat-id'],
      text: args.text || '',
    });
    console.log('[telegram-bridge] Messaggio inviato su Telegram');
    return;
  }

  if (args.cmd === 'prepare-save') {
    const res = preparaSalvataggioStile({
      draftStylePath: args['draft-style'],
      stiliDir: args['out-stili-dir'] || path.join(ROOT, 'stili'),
    });
    if (args['result-json']) {
      fs.writeFileSync(
        path.resolve(args['result-json']),
        JSON.stringify({ styleId: res.style.meta.id, targetPath: res.targetPath, modifiche: res.modifiche }, null, 2),
        'utf8',
      );
    }
    console.log(`[telegram-bridge] Stile "${res.style.meta.id}" validato in mode=produzione (${res.modifiche.length} adattamenti zone.json)`);
    return;
  }

  throw new Error(`Comando sconosciuto: ${args.cmd || '(vuoto)'}`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(ROOT, 'scripts', 'clona-stile', 'telegram-bridge.mjs')
) {
  main().catch((err) => {
    console.error(`[telegram-bridge] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
