// 📰 Editoriale (7/12): un link a un articolo mandato al bot diventa un carosello. Qui le parti pure (testabili):
// riconoscere il link e la nota, e trovare il titolo della pagina da mostrare a Denis.

// link che non sono articoli: Drive, Telegram, i social (i video si mandano come file, non come link)
const NON_ARTICOLI = /(^|\.)(google\.com|t\.me|telegram\.me|instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com)$/i;

export type LinkEditoriale = { url: string; nota: string };

// il primo https:// del messaggio; il resto del testo (prima e dopo) è la nota per il carosello
export function linkDalMessaggio(testo: string): LinkEditoriale | null {
  const s = String(testo || '');
  const m = s.match(/https:\/\/[^\s<>"]+/i);
  if (!m || m.index === undefined) return null;
  const url = m[0].replace(/[.,;:!?)\]»"'”’]+$/, '');
  let host = '';
  try { host = new URL(url).hostname; } catch { return null; }
  if (!host.includes('.') || NON_ARTICOLI.test(host)) return null;
  const dopo = s.slice(m.index + m[0].length).replace(/^[.,;:!?)\]»"'”’]+/, '');
  const nota = `${s.slice(0, m.index)} ${dopo}`.replace(/\s+/g, ' ').trim().slice(0, 500);
  return { url, nota };
}

export const dominio = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

const entita = (s: string) => s.replace(/&(#x?[0-9a-f]+|amp|quot|apos|lt|gt|nbsp);/gi, (e, c: string) => {
  const k = c.toLowerCase();
  if (k[0] === '#') { const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1)); return Number.isFinite(n) ? String.fromCodePoint(n) : e; }
  return ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' } as Record<string, string>)[k] ?? e;
});

// og:title o <title>, al massimo 3 secondi; se la pagina non risponde basta il dominio
export async function titoloPagina(url: string, fetchFn: typeof fetch = fetch, ms = 3000): Promise<string> {
  try {
    const r = await fetchFn(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; itsblackden-bot)' }, signal: AbortSignal.timeout(ms) });
    if (!r.ok) return dominio(url);
    const html = (await r.text()).slice(0, 200_000);
    const og = html.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*property=["']og:title["']/i);
    const t = og?.[1] || html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
    const pulito = t ? entita(t).replace(/\s+/g, ' ').trim() : '';
    return pulito ? pulito.slice(0, 140) : dominio(url);
  } catch { return dominio(url); }
}

// il tema per editoriale-genera: link intero + nota (il link non si taglia mai)
export const temaDaLink = (l: LinkEditoriale) => `${l.url}${l.nota ? ` ${l.nota.slice(0, 300)}` : ''}`;
