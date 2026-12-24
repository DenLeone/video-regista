// 🏷 I loghi in filigrana delle pagine News senza foto: elenco chiuso, un solo tracciato a tinta unita per marchio (loghi.json, riquadro 24×24).
// Fonti: simple-icons 16.41.0 (CC0; openai, adobe, amazon e nintendo dalla 13.21.0) e @lobehub/icons-static-svg 1.107.0 (MIT) per microsoft, xai e mistral.
// Marchi dei rispettivi proprietari: solo per dire di chi parla la pagina, mai nello Shop. Chi non è in elenco resta senza logo.
import fs from 'node:fs';

const TRACCIATI = JSON.parse(fs.readFileSync(new URL('./loghi.json', import.meta.url), 'utf8'));
const parola = (p) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${p})(?![\\p{L}\\p{N}])`, 'u'); // maiuscole vere: «meta» e «x» non sono marchi

// nomi: bastano da soli. `con`: nome ambiguo, vale solo se nel carosello c'è anche una di queste parole
const MARCHI = {
  anthropic: { nomi: 'Anthropic|Claude(?: Opus| Sonnet| Haiku| Code)?(?: \\d[\\d.]*)?(?! \\p{Lu})', con: 'Anthropic|Opus|Sonnet|Haiku|Claude Code' },
  openai: { nomi: 'OpenAI|ChatGPT|GPT-\\p{L}*\\d*[\\d.]*' },
  google: { nomi: 'Google|DeepMind' }, microsoft: { nomi: 'Microsoft|Copilot' }, nvidia: { nomi: 'Nvidia|NVIDIA' }, amazon: { nomi: 'Amazon' },
  apple: { nomi: 'Apple', con: 'iPhone|iPad|Mac|MacBook|iOS|Cupertino|Tim Cook|App Store|Apple (?:Watch|TV|Music|Intelligence)|Siri|AirPods' },
  meta: { nomi: 'Meta', con: 'Facebook|Instagram|WhatsApp|Zuckerberg|Llama|Threads|Quest' },
  x: { nomi: 'X', con: 'Twitter|Musk|social' },
  xai: { nomi: 'xAI|Grok' }, spacex: { nomi: 'SpaceX|Starship|Starlink' }, tesla: { nomi: 'Tesla|Cybercab|Cybertruck', con: 'Musk|auto|Model [3SXY]|Cybercab|Cybertruck|[Rr]obotaxi' },
  huggingface: { nomi: 'Hugging Face' }, mistral: { nomi: 'Mistral AI|Mistral', con: 'AI|modello|modelli' }, deepseek: { nomi: 'DeepSeek' }, perplexity: { nomi: 'Perplexity' },
  samsung: { nomi: 'Samsung' }, sony: { nomi: 'Sony' }, playstation: { nomi: 'PlayStation(?: \\d)?|PS5' }, nintendo: { nomi: 'Nintendo' },
  netflix: { nomi: 'Netflix' }, spotify: { nomi: 'Spotify' }, youtube: { nomi: 'YouTube' }, tiktok: { nomi: 'TikTok' }, instagram: { nomi: 'Instagram' }, facebook: { nomi: 'Facebook' }, whatsapp: { nomi: 'WhatsApp' }, telegram: { nomi: 'Telegram' },
  adobe: { nomi: 'Adobe|Photoshop' }, intel: { nomi: 'Intel' }, amd: { nomi: 'AMD' }, github: { nomi: 'GitHub' }, uber: { nomi: 'Uber' }, airbnb: { nomi: 'Airbnb' }, nasa: { nomi: 'NASA' },
};
for (const m of Object.values(MARCHI)) { m.re = parola(m.nomi); if (m.con) m.ctx = parola(m.con); }
export const ELENCO_MARCHI = Object.keys(MARCHI);
export const tracciato = (id) => TRACCIATI[id] || null;

// per le ricerche il marchio vale scritto comunque e senza contesto: meglio una ricerca in meno che una foto d'archivio al posto di un marchio
const IN_QUERY = Object.entries(MARCHI).map(([id, m]) => [id, new RegExp(`(?<![\\p{L}\\p{N}])(?:${m.nomi.replaceAll('(?! \\p{Lu})', '')})(?![\\p{L}\\p{N}])`, 'iu')]);
/** Il primo marchio dell'elenco chiuso nominato in una query, in qualunque punto, o ''. */
export const marchioInQuery = (q) => IN_QUERY.find(([, re]) => re.test(String(q || '')))?.[0] || '';

const testoDi = (s) => [s?.kicker, s?.titolo, s?.testo, ...(s?.elenco || [])].filter(Boolean).join(' . ').replace(/\*+/g, '');
/** I marchi in elenco nominati in un testo; quelli ambigui solo se `contesto` li chiarisce. */
export const marchiIn = (testo, contesto = testo) => ELENCO_MARCHI.filter((id) => MARCHI[id].re.test(String(testo || '')) && (!MARCHI[id].ctx || MARCHI[id].ctx.test(String(contesto || ''))));

/**
 * Il marchio di cui parla la pagina, uno solo o null: quello del titolo, poi quello indicato da chi scrive (`marchio`, se il carosello lo nomina
 * davvero e la pagina non parla di altri), poi l'unico nel testo. Due marchi alla pari = nessun logo.
 */
export function marchioDi(slide, slides = [slide]) {
  const tutto = slides.map(testoDi).join(' . '), detto = String(slide?.marchio || '').toLowerCase().replace(/[^a-z]/g, '');
  const titolo = marchiIn(String(slide?.titolo || '').replace(/\*+/g, ''), tutto), pagina = marchiIn(testoDi(slide), tutto);
  if (titolo.length) return titolo.length === 1 ? titolo[0] : titolo.includes(detto) ? detto : null;
  if (pagina.length > 1) return null; // ne nomina due: nel dubbio nessuno (24/12: SpaceX dietro a una pagina su Musk contro Anthropic)
  if (ELENCO_MARCHI.includes(detto) && (pagina.includes(detto) || (!pagina.length && marchiIn(tutto).includes(detto)))) return detto;
  return pagina[0] || null;
}
