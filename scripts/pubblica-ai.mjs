// 🧠 Pubblicatore, chi risponde (29/12). Un motore nuovo = una voce in MOTORI: `chiedi(prompt, jpeg, opzioni)` → testo, oppure null se non può rispondere adesso.
//   ollama   gemma4 sul PC di Denis. Il cloud lascia la domanda su Drive e pc/pubblicatore.mjs, sul PC, scrive la risposta accanto: niente porte
//            aperte e niente chiavi nuove. Se in 75 s nessuno la prende (PC spento, Ollama chiuso, Drive fermo) si passa al motore dopo.
//   gemini   SOLO la chiave gratuita (GEMINI_API_KEY_GRATIS). Quella a pagamento non arriva nemmeno al giro.
import { FORMATO, SERVIZIO } from './pubblica-scelta.mjs';

export const POSTA = `${SERVIZIO}/pc`; // <codice>.json la domanda, <codice>.presa «ci penso io», <codice>.risposta.json
export const PRESA_ENTRO = Number(process.env.PC_PRESA_MS || 75_000), RISPOSTA_ENTRO = Number(process.env.PC_RISPOSTA_MS || 6 * 60_000), OGNI = Number(process.env.PC_OGNI_MS || 4000);
export const MODELLI = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];
const attendi = (ms) => new Promise((ok) => setTimeout(ok, ms));

export const MOTORI = {
  ollama: {
    nome: 'Ollama sul PC',
    /** drive = { scrivi(percorso, testo), leggi(percorso) → testo | null, togli(percorso) } */
    async chiedi(prompt, jpeg, { drive, codice, log }) {
      const base = `${POSTA}/${codice}`, inizio = Date.now();
      await drive.scrivi(`${base}.json`, JSON.stringify({ quando: inizio, prompt, formato: FORMATO, immagine: jpeg.toString('base64') }));
      try {
        let presa = false;
        while (Date.now() - inizio < (presa ? RISPOSTA_ENTRO : PRESA_ENTRO)) {
          await attendi(OGNI);
          const r = await drive.leggi(`${base}.risposta.json`);
          if (r) { const j = JSON.parse(r); if (j.testo) return j.testo; log('Ollama ha dato errore'); return null; }
          if (!presa && await drive.leggi(`${base}.presa`)) { presa = true; log('il PC ha preso la domanda'); }
        }
        log(presa ? 'il PC non ha finito in tempo' : 'il PC non risponde');
        return null;
      } finally { for (const x of ['.json', '.presa', '.risposta.json']) await drive.togli(base + x); }
    },
  },
  gemini: {
    nome: 'Gemini, chiave gratuita',
    async chiedi(prompt, jpeg, { log, env = process.env }) {
      const chiave = env.GEMINI_API_KEY_GRATIS;
      if (!chiave) { log('manca GEMINI_API_KEY_GRATIS'); return null; }
      for (const modello of MODELLI) {
        try {
          const r = await fetch(`${env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta'}/models/${modello}:generateContent`, {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chiave }, signal: AbortSignal.timeout(75_000),
            body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.7 } }),
          });
          if (!r.ok) { log(`${modello}: HTTP ${r.status}`); continue; }
          const testo = ((await r.json()).candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
          if (testo) return testo;
          log(`${modello}: risposta vuota`);
        } catch (e) { log(`${modello}: ${e.name}`); }
      }
      return null;
    },
  },
};
