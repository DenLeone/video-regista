// Client condiviso per NVIDIA NIM (OpenAI-compatible /v1/chat/completions) con:
// - modelli configurabili via env (Vision, Code, Code Fallback);
// - timeout espliciti e parsing JSON resiliente (fenced ```json``` e blocchi <think>);
// - backoff esponenziale solo su HTTP 429 / 503; timeout e altri errori: 1 tentativo e subito il modello dopo;
// - Vision -> Vision Fallback -> Gemini; ogni tentativo fallito loggato {model, status, latencyMs, imageKB, reason};
// - fallback automatico Code -> Code Fallback -> Gemini API (se NVIDIA_API_KEY manca o NVIDIA fallisce).
// Repo pubblico: mai loggare NVIDIA_API_KEY o GEMINI_API_KEY.

export const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
export const DEFAULT_NVIDIA_MODEL_VISION = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
export const DEFAULT_NVIDIA_MODEL_VISION_FALLBACK = 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning';
export const DEFAULT_NVIDIA_MODEL_CODE = 'moonshotai/kimi-k3.1-pro';
export const DEFAULT_NVIDIA_MODEL_CODE_FALLBACK = 'minimaxai/minimax-m3.1-flash';
export const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
export const DEFAULT_GEMINI_FALLBACK_MODEL = 'gemini-flash-latest';
// Riserva dopo NVIDIA: flash-latest prima, flash-lite-latest come ultimissima spiaggia.
export const DEFAULT_GEMINI_FALLBACK_MODELS = [
  'gemini-flash-latest',
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
];

// I Nemotron visivi ragionano a lungo: con 4096 token il ragionamento li finiva tutti e la risposta
// tornava vuota (finish=length, prova del 10/12). Tetto al ragionamento + spazio per il JSON: ~35 s invece di timeout.
export const NEMOTRON_REASONING_BUDGET = 2048;
export const NEMOTRON_VISION_MAX_TOKENS = 8192;

export function opzioniVisione(model, maxTokens) {
  if (!/nemotron/i.test(String(model || ''))) return { maxTokens, extraBody: null };
  return {
    maxTokens: Math.max(maxTokens, NEMOTRON_VISION_MAX_TOKENS),
    extraBody: { chat_template_kwargs: { reasoning_budget: NEMOTRON_REASONING_BUDGET } },
  };
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Motivo di un errore pronto per il log pubblico: niente chiavi (nvapi-…, AIza…, Bearer …), una riga, max 160 caratteri.
export function motivoSicuro(err) {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return msg
    .replace(/nvapi-[A-Za-z0-9_-]+/g, 'nvapi-***')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, 'AIza***')
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer ***')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

// Ogni tentativo fallito diventa una voce { model, status, latencyMs, imageKB, reason } (mai la chiave):
// finisce nel log e in report.json, così nessun fallback è silenzioso.
export function registraTentativo(tentativi, { model, err, imageKB = null, ...extra }) {
  const voce = {
    model,
    status: err?.status ?? (err?.timeout ? 'timeout' : 'errore'),
    latencyMs: typeof err?.latencyMs === 'number' ? err.latencyMs : null,
    imageKB,
    reason: motivoSicuro(err),
    ...extra,
  };
  if (Array.isArray(tentativi)) tentativi.push(voce);
  return voce;
}

function kbImmagini(images = []) {
  const byte = images.reduce((sum, url) => {
    const m = /;base64,(.+)$/s.exec(String(url || ''));
    return sum + (m ? Math.floor((m[1].length * 3) / 4) : 0);
  }, 0);
  return Math.round(byte / 1024);
}

export function risolviModelliNvidia(env = process.env) {
  return {
    vision: String(env.NVIDIA_MODEL_VISION || DEFAULT_NVIDIA_MODEL_VISION).trim(),
    code: String(env.NVIDIA_MODEL_CODE || DEFAULT_NVIDIA_MODEL_CODE).trim(),
    codeFallback: String(env.NVIDIA_MODEL_CODE_FALLBACK || DEFAULT_NVIDIA_MODEL_CODE_FALLBACK).trim(),
    visionFallback: String(env.NVIDIA_MODEL_VISION_FALLBACK || DEFAULT_NVIDIA_MODEL_VISION_FALLBACK).trim(),
  };
}

export function estraiJsonDaTesto(rawText) {
  let text = String(rawText ?? '').trim();
  if (!text) {
    throw new Error('Risposta AI vuota: impossibile estrarre JSON');
  }

  // Rimuove eventuali blocchi di ragionamento <think>...</think>
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  // 1. Tentativo diretto
  try {
    return JSON.parse(text);
  } catch {
    // continua con estrazione resiliente
  }

  // 2. Estrazione da blocco markdown ```json ... ``` o ``` ... ```
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // continua con estrazione bilanciata
    }
  }

  // 3. Estrazione bilanciata del primo oggetto/array JSON valido nel testo
  const startObj = text.indexOf('{');
  const startArr = text.indexOf('[');
  const starts = [startObj, startArr].filter((i) => i >= 0).sort((a, b) => a - b);

  for (const start of starts) {
    const openCh = text[start];
    const closeCh = openCh === '{' ? '}' : ']';
    let depth = 0;
    let inStr = false;
    let escape = false;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (inStr) {
        if (escape) escape = false;
        else if (ch === '\\') escape = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
      } else if (ch === openCh) {
        depth += 1;
      } else if (ch === closeCh) {
        depth -= 1;
        if (depth === 0) {
          const candidate = text.slice(start, i + 1);
          try {
            return JSON.parse(candidate);
          } catch {
            break;
          }
        }
      }
    }
  }

  throw new Error(`Risposta AI non contiene JSON valido (inizio: ${text.slice(0, 120)})`);
}

function buildOpenAiMessages({ systemPrompt, userPrompt, images = [], messages = null }) {
  if (Array.isArray(messages) && messages.length > 0) return messages;
  const out = [];
  if (systemPrompt) {
    out.push({ role: 'system', content: systemPrompt });
  }
  if (images.length > 0) {
    const content = [{ type: 'text', text: userPrompt || '' }];
    for (const img of images) {
      const url = typeof img === 'string' ? img : img.dataUrl;
      if (!url) continue;
      content.push({ type: 'image_url', image_url: { url } });
    }
    out.push({ role: 'user', content });
  } else {
    out.push({ role: 'user', content: userPrompt || '' });
  }
  return out;
}

function parseDataUrl(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(String(dataUrl || ''));
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

function extractTextFromOpenAiPayload(payload) {
  const msg = payload?.choices?.[0]?.message;
  if (!msg) return '';
  if (typeof msg.content === 'string') return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('\n');
  }
  return '';
}

async function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    const err = new Error(`Timeout dopo ${timeoutMs}ms`);
    err.timeout = true;
    controller.abort(err);
  }, timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      const e = new Error(`Timeout dopo ${timeoutMs}ms`);
      e.timeout = true;
      throw e;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callSingleNvidiaModel({
  model,
  messages,
  temperature,
  maxTokens,
  responseFormatJson,
  apiKey,
  baseUrl,
  fetchImpl,
  sleep,
  timeoutMs,
  maxRetries,
  baseDelayMs,
  extraBody = null,
}) {
  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    stream: false,
    ...(extraBody || {}),
  };
  if (responseFormatJson) {
    body.response_format = { type: 'json_object' };
  }

  // Solo 429/503 (coda piena) meritano un altro tentativo sullo stesso modello. Timeout, risposta vuota,
  // JSON rotto e altri HTTP passano subito al modello successivo: niente attese da 6 minuti.
  for (let attempt = 0; ; attempt += 1) {
    const t0 = Date.now();
    try {
      const res = await fetchWithTimeout(
        fetchImpl,
        baseUrl,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(body),
        },
        timeoutMs,
      );

      if (res.status === 429 || res.status === 503) {
        const retryAfterSec = Number(res.headers?.get?.('retry-after') || 0);
        const waitMs =
          retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 30_000)
            : baseDelayMs * Math.pow(2, attempt);
        const err = new Error(`NVIDIA NIM HTTP ${res.status} su ${model}`);
        err.status = res.status;
        err.latencyMs = Date.now() - t0;
        if (attempt < maxRetries) {
          await sleep(waitMs);
          continue;
        }
        throw err;
      }

      const rawBody = await res.text();
      if (!res.ok) {
        const err = new Error(`NVIDIA NIM HTTP ${res.status} su ${model}: ${rawBody.slice(0, 200)}`);
        err.status = res.status;
        throw err;
      }

      const payload = JSON.parse(rawBody);
      const text = extractTextFromOpenAiPayload(payload);
      if (!text.trim()) {
        const finish = payload?.choices?.[0]?.finish_reason ?? 'n.d.';
        throw new Error(`NVIDIA NIM risposta vuota da ${model} (finish=${finish})`);
      }
      return {
        provider: 'nvidia',
        model,
        text,
        usage: payload.usage || null,
        latencyMs: Date.now() - t0,
      };
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      if (typeof e.latencyMs !== 'number') e.latencyMs = Date.now() - t0;
      throw e;
    }
  }
}

export async function chiamaGeminiFallback({
  systemPrompt = '',
  userPrompt = '',
  images = [],
  messages = null,
  temperature = 0.2,
  maxTokens = 4096,
  responseFormatJson = true,
  env = process.env,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  timeoutMs = 90_000,
  maxRetries = 2,
  baseDelayMs = 1500,
  tentativi = [],
}) {
  const keys = [env.GEMINI_API_KEY_GRATIS, env.GEMINI_API_KEY]
    .map((k) => String(k || '').trim())
    .filter((k, idx, arr) => Boolean(k) && arr.indexOf(k) === idx);
  if (keys.length === 0) {
    throw new Error('Fallback Gemini non disponibile: manca GEMINI_API_KEY');
  }

  const baseUrl = String(env.GEMINI_URL || DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, '');
  const envModel = String(env.GEMINI_FALLBACK_MODEL || '').trim();
  const models = [envModel, ...DEFAULT_GEMINI_FALLBACK_MODELS].filter(
    (m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx,
  );
  const openAiMsgs = buildOpenAiMessages({ systemPrompt, userPrompt, images, messages });

  const parts = [];
  let sysText = '';
  for (const m of openAiMsgs) {
    if (m.role === 'system') {
      sysText += (sysText ? '\n' : '') + String(m.content || '');
      continue;
    }
    if (typeof m.content === 'string') {
      parts.push({ text: m.content });
    } else if (Array.isArray(m.content)) {
      for (const item of m.content) {
        if (item.type === 'text' && item.text) {
          parts.push({ text: item.text });
        } else if (item.type === 'image_url' && item.image_url?.url) {
          const parsed = parseDataUrl(item.image_url.url);
          if (parsed) {
            parts.push({ inline_data: { mime_type: parsed.mimeType, data: parsed.data } });
          }
        }
      }
    }
  }

  const payload = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
      ...(responseFormatJson ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (sysText.trim()) {
    payload.systemInstruction = { parts: [{ text: sysText.trim() }] };
  }

  const apiBase = baseUrl.includes('/v1beta') ? baseUrl : `${baseUrl}/v1beta`;
  const imageKB = kbImmagini(images);
  let lastErr = null;

  for (const [keyIdx, apiKey] of keys.entries()) {
    for (const model of models) {
      const url = `${apiBase}/models/${model}:generateContent`;
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        const t0 = Date.now();
        try {
          const res = await fetchWithTimeout(
            fetchImpl,
            url,
            {
              method: 'POST',
              headers: {
                'x-goog-api-key': apiKey,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(payload),
            },
            timeoutMs,
          );

          const raw = await res.text();
          if (!res.ok) {
            const err = new Error(`Gemini fallback ${model} HTTP ${res.status}: ${raw.slice(0, 160)}`);
            err.status = res.status;
            throw err;
          }

          const data = JSON.parse(raw);
          const text = (data?.candidates?.[0]?.content?.parts || [])
            .map((p) => p.text || '')
            .join('\n')
            .trim();
          if (!text) {
            throw new Error(`Gemini fallback ${model} risposta vuota (finish=${data?.candidates?.[0]?.finishReason ?? 'n.d.'})`);
          }

          return {
            provider: 'gemini-fallback',
            model,
            text,
            usage: data.usageMetadata || null,
            latencyMs: Date.now() - t0,
          };
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          if (typeof lastErr.latencyMs !== 'number') lastErr.latencyMs = Date.now() - t0;
          const voce = registraTentativo(tentativi, {
            model: `gemini:${model}`,
            err: lastErr,
            imageKB,
            chiave: `${keyIdx + 1}/${keys.length}`,
          });
          console.warn(`[modelli] tentativo fallito: ${JSON.stringify(voce)}`);
          // Solo 429/503 ritentano lo stesso modello; tutto il resto (timeout compreso) passa al prossimo.
          if ((lastErr.status === 429 || lastErr.status === 503) && attempt < maxRetries) {
            await sleep(baseDelayMs * Math.pow(2, attempt));
            continue;
          }
          break;
        }
      }
    }
  }
  throw lastErr || new Error('Gemini fallback fallito');
}

export async function chiamaNvidiaNim({
  role = 'code',
  systemPrompt = '',
  userPrompt = '',
  images = [],
  messages = null,
  temperature = 0.15,
  maxTokens = 4096,
  responseFormatJson = true,
  parseJson = true,
  env = process.env,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  timeoutMs = 90_000,
  maxRetries = 3,
  baseDelayMs = 1500,
  allowGeminiFallback = true,
}) {
  const models = risolviModelliNvidia(env);
  const apiKey = String(env.NVIDIA_API_KEY || '').trim();
  const baseUrl = String(env.NVIDIA_BASE_URL || DEFAULT_NVIDIA_BASE_URL).trim();
  const openAiMsgs = buildOpenAiMessages({ systemPrompt, userPrompt, images, messages });
  const imageKB = kbImmagini(images);

  const candidateModels = (role === 'vision'
    ? [models.vision, models.visionFallback]
    : [models.code, models.codeFallback]
  ).filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

  // Ogni tentativo fallito, in ordine: va nel log (console.warn) e torna al chiamante per report.json.
  const tentativi = [];

  if (apiKey) {
    for (const model of candidateModels) {
      try {
        const opz = role === 'vision' ? opzioniVisione(model, maxTokens) : { maxTokens, extraBody: null };
        const res = await callSingleNvidiaModel({
          model,
          messages: openAiMsgs,
          temperature,
          maxTokens: opz.maxTokens,
          extraBody: opz.extraBody,
          responseFormatJson,
          apiKey,
          baseUrl,
          fetchImpl,
          sleep,
          timeoutMs,
          maxRetries,
          baseDelayMs,
        });
        return {
          ...res,
          imageKB,
          json: parseJson ? estraiJsonDaTesto(res.text) : null,
          tentativi,
          fallbackChain: tentativi.map((t) => `${t.model}: ${t.reason}`),
        };
      } catch (err) {
        const voce = registraTentativo(tentativi, { model, err, imageKB });
        console.warn(`[modelli] tentativo fallito: ${JSON.stringify(voce)}`);
      }
    }
  } else {
    const voce = registraTentativo(tentativi, { model: 'nvidia', err: new Error('NVIDIA_API_KEY assente'), imageKB });
    console.warn(`[modelli] tentativo fallito: ${JSON.stringify(voce)}`);
  }

  if (allowGeminiFallback) {
    try {
      const gemRes = await chiamaGeminiFallback({
        systemPrompt,
        userPrompt,
        images,
        messages: openAiMsgs,
        temperature,
        maxTokens,
        responseFormatJson,
        env,
        fetchImpl,
        sleep,
        timeoutMs,
        maxRetries: Math.min(2, maxRetries),
        baseDelayMs,
        tentativi,
      });
      return {
        ...gemRes,
        imageKB,
        json: parseJson ? estraiJsonDaTesto(gemRes.text) : null,
        tentativi,
        fallbackChain: tentativi.map((t) => `${t.model}: ${t.reason}`),
      };
    } catch (err) {
      if (err instanceof Error) err.tentativi = tentativi;
      throw err;
    }
  }

  const err = new Error(`Chiamata NVIDIA NIM fallita (${tentativi.map((t) => `${t.model}: ${t.reason}`).join(' | ')})`);
  err.tentativi = tentativi;
  throw err;
}
