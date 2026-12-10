// Client condiviso per NVIDIA NIM (OpenAI-compatible /v1/chat/completions) con:
// - modelli configurabili via env (Vision, Code, Code Fallback);
// - timeout espliciti e parsing JSON resiliente (fenced ```json``` e blocchi <think>);
// - backoff esponenziale su HTTP 429 / 503 (max 3 retry);
// - fallback automatico Code -> Code Fallback -> Gemini API (se NVIDIA_API_KEY manca o NVIDIA fallisce).
// Repo pubblico: mai loggare NVIDIA_API_KEY o GEMINI_API_KEY.

export const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
export const DEFAULT_NVIDIA_MODEL_VISION = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
export const DEFAULT_NVIDIA_MODEL_CODE = 'moonshotai/kimi-k3.1-pro';
export const DEFAULT_NVIDIA_MODEL_CODE_FALLBACK = 'minimaxai/minimax-m3.1-flash';
export const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
export const DEFAULT_GEMINI_FALLBACK_MODEL = 'gemini-flash-latest';
export const DEFAULT_GEMINI_FALLBACK_MODELS = [
  'gemini-flash-latest',
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
];

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function risolviModelliNvidia(env = process.env) {
  return {
    vision: String(env.NVIDIA_MODEL_VISION || DEFAULT_NVIDIA_MODEL_VISION).trim(),
    code: String(env.NVIDIA_MODEL_CODE || DEFAULT_NVIDIA_MODEL_CODE).trim(),
    codeFallback: String(env.NVIDIA_MODEL_CODE_FALLBACK || DEFAULT_NVIDIA_MODEL_CODE_FALLBACK).trim(),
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
  const timer = setTimeout(() => controller.abort(new Error(`Timeout dopo ${timeoutMs}ms`)), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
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
}) {
  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    stream: false,
  };
  if (responseFormatJson) {
    body.response_format = { type: 'json_object' };
  }

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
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
        lastErr = new Error(`NVIDIA NIM HTTP ${res.status} su ${model}`);
        lastErr.status = res.status;
        if (attempt < maxRetries) {
          await sleep(waitMs);
          continue;
        }
        throw lastErr;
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
        throw new Error(`NVIDIA NIM risposta vuota da ${model}`);
      }
      return {
        provider: 'nvidia',
        model,
        text,
        usage: payload.usage || null,
      };
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      const retryableNetwork = !lastErr.status && attempt < maxRetries;
      if (retryableNetwork) {
        await sleep(baseDelayMs * Math.pow(2, attempt));
        continue;
      }
      if (attempt >= maxRetries || (lastErr.status && lastErr.status !== 429 && lastErr.status !== 503)) {
        throw lastErr;
      }
    }
  }
  throw lastErr || new Error(`Chiamata NVIDIA NIM fallita su ${model}`);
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
  let lastErr = null;

  for (const apiKey of keys) {
    for (const model of models) {
      const url = `${apiBase}/models/${model}:generateContent`;
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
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

          if (res.status === 429 || res.status === 503) {
            const raw = await res.text();
            lastErr = new Error(`Gemini fallback ${model} HTTP ${res.status}: ${raw.slice(0, 180)}`);
            lastErr.status = res.status;
            if (attempt < maxRetries) {
              await sleep(baseDelayMs * Math.pow(2, attempt));
              continue;
            }
            break;
          }

          const raw = await res.text();
          if (!res.ok) {
            const err = new Error(`Gemini fallback ${model} HTTP ${res.status}: ${raw.slice(0, 200)}`);
            err.status = res.status;
            lastErr = err;
            // Su 404/400 il modello non è disponibile: passa subito al prossimo modello senza bruciare retry
            if (res.status === 404 || res.status === 400) break;
            throw err;
          }

          const data = JSON.parse(raw);
          const text = (data?.candidates?.[0]?.content?.parts || [])
            .map((p) => p.text || '')
            .join('\n')
            .trim();
          if (!text) {
            lastErr = new Error(`Gemini fallback ${model} risposta vuota`);
            break;
          }

          return {
            provider: 'gemini-fallback',
            model,
            text,
            usage: data.usageMetadata || null,
          };
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          if (attempt < maxRetries && (!lastErr.status || lastErr.status === 429 || lastErr.status === 503)) {
            await sleep(baseDelayMs * Math.pow(2, attempt));
            continue;
          }
          if (lastErr.status === 404 || lastErr.status === 400 || lastErr.status === 429 || lastErr.status === 503) {
            break;
          }
          throw lastErr;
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

  const candidateModels =
    role === 'vision'
      ? [models.vision]
      : [models.code, models.codeFallback].filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

  const errors = [];

  if (apiKey) {
    for (const model of candidateModels) {
      try {
        const res = await callSingleNvidiaModel({
          model,
          messages: openAiMsgs,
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
        });
        return {
          ...res,
          json: parseJson ? estraiJsonDaTesto(res.text) : null,
          fallbackChain: errors,
        };
      } catch (err) {
        errors.push(`${model}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } else {
    errors.push('NVIDIA_API_KEY assente');
  }

  if (allowGeminiFallback) {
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
    });
    return {
      ...gemRes,
      json: parseJson ? estraiJsonDaTesto(gemRes.text) : null,
      fallbackChain: errors,
    };
  }

  throw new Error(`Chiamata NVIDIA NIM fallita (${errors.join(' | ')})`);
}
