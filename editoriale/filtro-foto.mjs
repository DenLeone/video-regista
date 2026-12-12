// 🖼 Filtro foto dell'Editoriale (12/12, dal caso MCU: un wordmark tagliato «AVEN» e un'intestazione di testata con testo): le foto di un carosello sono
// still, scene o ritratti puliti, mai loghi, wordmark, banner di testata, locandine o immagini con testo predominante. Tre difese:
//   1. metadati (questo file, puro): nome del file, descrizione, indirizzo, licenza «logo», proporzioni da banner
//   2. il modello che sceglie lo sa (PROMPT_FOTO in genera.mjs)
//   3. controllo visivo dell'immagine scelta (genera.mjs, Gemini Vision) prima di metterla in pagina
// Più la normalizzazione dei crediti: il materiale di uno studio non si etichetta «Public domain».

// parole che dicono «questa non è una foto di scena»
const NON_FOTO = /(^|[^\p{L}])(logo|logos|logotype|logotipo|wordmark|marchio|masthead|banner|header|headline|testata|title ?card|titlecard|poster|locandina|wallpaper|icon|icona|favicon|badge|emblem|emblema|sprite|infographic|infografica|flyer|brochure|thumbnail|og[-_ ]?image|social[-_ ]?(card|share)|share[-_ ]?image|screenshot|schermata|copertina|cover ?art|text ?logo|textlogo)(?![\p{L}])/iu;
// indirizzi di intestazioni e card social (le og:image di molte testate sono un titolo scritto su sfondo)
const URL_NON_FOTO = /(^|[\/_.-])(logo|wordmark|masthead|banner|header|headline|sprite|favicon|icon|badge|brand|titlecard|title-card|social-?(card|share)|share-?image|og-?image|ogimage|twitter-?card|meta-?image|og-?default|default-?(share|og|image))([\/_.-]|$)/i;
// licenze che su Commons marcano i loghi
const LICENZA_LOGO = /textlogo|pd-logo|\blogo\b|trademark|non-?free|fair use|pd-simple/i;
export const PROPORZIONE_MAX = 2.4; // più larga di così (o più stretta di 1/2,4) è un banner, non una foto
const STUDIO = /\b(studios?|pictures|entertainment|disney|marvel|warner|universal|paramount|sony pictures|lucasfilm|netflix|hbo|amazon mgm|20th century|dreamworks|pixar|columbia|lionsgate|a24|legendary)\b/i;
const PD = /public domain|^pd\b|pd-/i;

/** Il motivo per cui un candidato non va bene come foto di scena (stringa), o '' se passa i controlli sui metadati. */
export function motivoScarto(c = {}) {
  const testo = `${c.titolo || ''} ${c.descrizione || ''}`;
  const nome = String(c.titolo || '').replace(/\.[a-z0-9]{3,4}$/i, '');
  if (NON_FOTO.test(nome.replace(/[_.-]+/g, ' ')) || NON_FOTO.test(testo.replace(/[_.-]+/g, ' '))) return 'logo, banner o immagine di testata (dal nome o dalla descrizione)';
  if (c.url && URL_NON_FOTO.test(String(c.url).split('?')[0])) return 'indirizzo di logo, header o card social';
  if (LICENZA_LOGO.test(c.licenza || '')) return 'licenza da logo/marchio';
  const w = Number(c.w) || 0, h = Number(c.h) || 0;
  if (w && h && (w / h > PROPORZIONE_MAX || h / w > PROPORZIONE_MAX)) return `proporzioni da banner (${w}×${h})`;
  return '';
}
export const daScartare = (c) => Boolean(motivoScarto(c));

/**
 * Il credito stampato sulla pagina. Il materiale di uno studio (Marvel Studios, Disney, Warner…) non è mai «Public domain»: si scrive la fonte reale
 * (l'autore) senza la licenza inventata. Per gli altri: «autore · licenza».
 */
export function creditoFoto(autore, licenza) {
  const a = String(autore || '').trim() || 'Wikimedia Commons';
  const l = String(licenza || '').trim();
  if (!l) return a;
  if (STUDIO.test(a) && PD.test(l)) return a;
  return `${a} · ${l}`;
}

/** Il prompt del controllo visivo (Gemini Vision): vero = l'immagine non va in pagina. */
export const PROMPT_CONTROLLO_FOTO = `Guarda l'immagine. Serve come foto di scena per un carosello Instagram. Rispondi SOLO con JSON: {"testoDominante":true|false,"logo":true|false,"banner":true|false,"scena":true|false}
- "testoDominante": il testo (titoli, scritte, lettere grandi) occupa gran parte dell'immagine o è l'elemento principale.
- "logo": è un logo, un wordmark (anche tagliato, es. mezza scritta), un marchio o un'icona.
- "banner": è un'intestazione di sito o di testata, una card social con titolo, una locandina con titolo, un'infografica.
- "scena": è una scena, un ritratto, un oggetto o un luogo fotografico pulito, senza scritte dominanti.`;

/** Dalla risposta del controllo visivo: { ok, motivo }. Una risposta illeggibile non scarta (i metadati hanno già filtrato). */
export function esitoControlloFoto(j) {
  if (!j || typeof j !== 'object') return { ok: true, motivo: '' };
  if (j.logo === true) return { ok: false, motivo: 'logo o wordmark' };
  if (j.banner === true) return { ok: false, motivo: 'banner o intestazione di testata' };
  if (j.testoDominante === true) return { ok: false, motivo: 'testo predominante' };
  return { ok: true, motivo: '' };
}
