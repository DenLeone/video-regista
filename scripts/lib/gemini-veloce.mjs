// Una domanda corta a Gemini (scegliere, giudicare): Flash prima del Lite, di solito con la chiave gratuita. '' = nessuno ha risposto in tempo.
export async function chiediVeloce(parts, { scadenza = 0, timeoutMs } = {}) {
  const { chiamaGemini } = await import('../regista.mjs');
  const chiavi = [process.env.GEMINI_API_KEY_GRATIS, process.env.GEMINI_API_KEY].filter(Boolean), body = JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } });
  for (const modello of ['gemini-flash-latest', 'gemini-flash-lite-latest']) for (const chiave of chiavi) {
    const r = await chiamaGemini(modello, body, { 'content-type': 'application/json', 'x-goog-api-key': chiave }, { scadenza, timeoutMs });
    const t = r.risposta ? ((await r.risposta.json()).candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('') : '';
    if (t) return t;
  }
  return '';
}
