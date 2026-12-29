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
export const LUOGO = /(^|[^\p{L}])(edificio|sede|facciata|negozio|campus|uffici|ufficio|palazzo|vetrina|ingresso|stabilimento|building|headquarters|store|office)(?![\p{L}])/iu;
export const PROPORZIONE_MAX = 2.4; // più larga di così (o più stretta di 1/2,4) è un banner, non una foto
const STUDIO = /\b(studios?|pictures|entertainment|disney|marvel|warner|universal|paramount|sony pictures|lucasfilm|netflix|hbo|amazon mgm|20th century|dreamworks|pixar|columbia|lionsgate|a24|legendary)\b/i;
const PD = /public domain|^pd\b|pd-/i;

/** Il motivo per cui un candidato non va bene come foto di scena (stringa), o '' se passa i controlli sui metadati. */
export function motivoScarto(c = {}) {
  // nella galleria di Denis «google-logo-edificio» è un edificio con l'insegna, non un logo: il posto lo dice il nome, l'ultima parola resta al controllo visivo (28/12)
  const insegna = ['Galleria', 'Foto tua'].includes(c.fonte) && LUOGO.test(String(c.titolo || ''));
  const pulito = (t) => (insegna ? t.replace(/(^|[^\p{L}])logo(?![\p{L}])/giu, '$1') : t);
  const testo = pulito(`${c.titolo || ''} ${c.descrizione || ''}`);
  const nome = pulito(String(c.titolo || '').replace(/\.[a-z0-9]{3,4}$/i, ''));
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
  // Flickr su Commons: «Steve Jurvetson from Los Altos, USA» → «Steve Jurvetson» (mai «Photo from …», lì il nome viene dopo)
  const a = String(autore || '').trim().replace(/^(?!(?:photos?|images?|pictures?|still|courtesy)\s)(\S.*?)\s+from\s+\p{Lu}.*$/iu, '$1') || 'Wikimedia Commons';
  const l = String(licenza || '').trim();
  if (!l) return a;
  if (STUDIO.test(a) && PD.test(l)) return a;
  return `${a} · ${l}`;
}

// Le soglie del controllo visivo (punteggi 0–10 dati dal modello): la copertina deve evocare SUBITO il soggetto del titolo, le pagine interne devono essere
// davvero del tema. Nessuna quota minima di foto: meglio una pagina tipografica che una foto debole.
const INTERNA = { pertinenza: 7, riconoscibile: 5 };
export const SOGLIE_FOTO = {
  copertina: { pertinenza: 7, riconoscibile: 7 },
  interna: INTERNA,
  stock: { pertinenza: 8, riconoscibile: 6 }, // Pexels e Pixabay: più severi, è da lì che arrivano i cliché
  archivio: { pertinenza: 7, riconoscibile: 6 }, // l'ultima strada: la scena quotidiana raccontata dalla pagina (`situazioni` in genera.mjs), al massimo ARCHIVIO_MAX a carosello
};

export const MAX_IMMAGINI_CHIAMATA = 6; // immagini valutate da UNA sola richiesta a Gemini Vision (batch per slide)

/**
 * Il prompt del controllo visivo (Gemini Vision) per un GRUPPO di immagini (fino a 6) nel contesto della slide: tema del carosello e titolo/testo.
 * Per ogni immagine il modello dice se è logo, banner, testo, collage o primo piano isolato e quanto è pertinente e riconoscibile (0–10). In copertina le
 * immagini sono già il ritaglio orizzontale 7:5 (sui volti o sul soggetto) che apparirà davvero in pagina (`ritagliate`): il punteggio riflette ciò che si vede.
 */
const SFONDI = ['dato', 'chiusura']; // qui la foto sta sotto il testo
export const promptControlloFoto = ({ tema = '', slide = {}, copertina = false, n = 1, ritagliate = false, panoramica = false, nomiFile = null, archivio = '' } = {}) => `Guarda ${n > 1 ? `le ${n} immagini (nell'ordine: 1, 2, …, ${n})` : "l'immagine"}. Servono come foto di scena per un carosello Instagram su «${String(tema).slice(0, 160)}».
Slide ${copertina ? '1 (LA COPERTINA)' : `(${slide.layout || 'pagina'})`}: titolo «${String(slide.titolo || '').slice(0, 160)}»${slide.testo ? `, testo «${String(slide.testo).replace(/\*\*/g, '').slice(0, 220)}»` : ''}.
${nomiFile ? `Vengono dalla galleria curata a mano; i nomi dei file dicono che cosa mostrano: ${nomiFile.map((x, i) => `${i + 1}. «${String(x).slice(0, 80)}»`).join(' ')}. Se il nome dice una cosa e la foto ne mostra un'altra, vale la foto. Per queste foto le regole su "generica" scritte sotto cambiano: è true solo se non mostrano la cosa concreta di cui parla la slide (un data center vero in una slide sui data center non è generico). Robot, cervelli e volti digitali, reti luminose e schermate finte restano sempre generici.\n` : ''}${archivio ? `Sono foto d'archivio, cercate con «${String(archivio).slice(0, 80)}»: devono mostrare una situazione concreta di cui parla la pagina o il tema del carosello, non le aziende o i prodotti citati.\n` : ''}${panoramica ? 'La foto andrà in una BANDA PANORAMICA (circa 16:9); un ritratto va in un riquadro più stretto. Che il volto ci stia intero è già verificato: non abbassare i voti per il taglio. Segna "primoPiano" anche per un ritratto a mezzo busto.\n' : ''}${copertina ? `${ritagliate ? 'Le immagini sono GIÀ il ritaglio orizzontale (circa 7:5) che apparirà nella metà alta della copertina: valuta solo ciò che vedi, non ciò che è stato tagliato.' : "In copertina l'immagine verrà tagliata in orizzontale (circa 7:5): valuta solo la fascia centrale."}\n` : ''}Rispondi SOLO con JSON: {"immagini":[{"n":1,"testoDominante":true|false,"logo":true|false,"banner":true|false,"collage":true|false,"primoPiano":true|false,"scena":true|false,"mappaFitta":true|false,"generica":true|false,"soggetto":true|false,"contesto":true|false,"sconosciuti":true|false,${SFONDI.includes(slide.layout) ? '"scritte":true|false,' : ''}"generataAI":true|false,${copertina ? '"nonCitato":true|false,' : ''}"pertinenza":0-10,"riconoscibile":0-10,"motivo":"una frase"}, …]} con UNA voce per immagine, nello stesso ordine.
- "testoDominante": il testo (titoli, scritte, lettere grandi) occupa gran parte dell'immagine o è l'elemento principale.
- "logo": è un logo, un wordmark (anche tagliato, es. mezza scritta), un marchio o un'icona. La foto di un edificio, di un ufficio o di un prodotto veri con l'insegna o il marchio sopra NON è un logo: false.
- "banner": è un'intestazione di sito o di testata, una card social con titolo, una locandina con titolo, un'infografica.
- "collage": è un collage o uno split-screen (più riquadri o più foto affiancate in un'unica immagine).
- "primoPiano": è il primo piano isolato di UNA sola persona (il volto occupa gran parte dell'immagine).
- "scena": è una scena, un gruppo, un ritratto, un oggetto o un luogo fotografico pulito, senza scritte dominanti.
- "mappaFitta": è una mappa, uno schema, un grafico, una tabella, un documento o una schermata con scritte che su un telefono non si leggono.
${archivio ? `- "generica": true SOLO se il soggetto è uno di questi: robot, cervelli e volti digitali, reti luminose, codice, tastiere o portatili senza altro, server, grafici, lampadine, strette di mano, riunioni in ufficio, schermate finte. Altrimenti false: quanto la foto c'entra lo dice "pertinenza".
- "soggetto": true se si vedono davvero l'azione o l'oggetto cercati, anche senza i marchi, le persone e i prodotti citati; false se la foto mostra altro.
` : `- "generica": è una foto da archivio che andrebbe bene per mille articoli (mani su una tastiera, codice su uno schermo, server, strette di mano, grafici, lampadine, persone in ufficio) e non mostra il soggetto preciso della slide.
- Su un tema di tecnologia o AI sono SEMPRE "generica": robot, cervelli e volti digitali, reti luminose, codice qualsiasi, chip senza nome, schermate finte o ricostruite.
- "soggetto": true solo se si vede PROPRIO la cosa, la persona o il luogo di cui parla la slide. Il luogo giusto senza la cosa di cui si parla è false (la piazza senza l'albero, la sede senza il prodotto); una cosa simile ma diversa è false (una struttura di metallo se il testo dice abete, un altro modello, un'altra edizione).${copertina ? '' : ' ECCEZIONE per le pagine interne: se la pagina parla di ciò che ha fatto, detto o misurato un\'azienda o un ente (anche con un dato, un software o un modello AI, che non si fotografano), la sua sede vera o la sua insegna su un edificio è true, con pertinenza 7 o 8, purché si riconosca di chi è. Vale solo per il nome scritto nella pagina o nel tema, mai per un\'altra azienda.'}
`}- "contesto": true solo se stagione, epoca, luogo e occasione sono compatibili col testo. Una piazza d'estate per una notizia di Natale è false. Se la foto non dice niente che lo contraddica è true.
- "sconosciuti": true se titolo o testo nominano una persona e nella foto c'è, IN PRIMO PIANO, il volto di qualcun altro (ospite, intervistatore, collega, un passante vicino all'obiettivo). Se la pagina non nomina nessuno è true quando il soggetto in primo piano è una persona qualunque, col volto ben visibile. Conta un ritratto o un soggetto abbastanza grande e nitido da essere scambiato per la persona citata. Vale anche se la foto mostra un oggetto. Passanti piccoli sullo sfondo, pubblico sfocato e attori della stessa opera non contano: in quel caso false.
- "generataAI": true se è un'immagine generata con l'AI o un rendering spacciato per foto (volti lisci e irreali, mani o scritte sbagliate, luci impossibili). Una foto ritoccata va bene.${SFONDI.includes(slide.layout) ? '\n- "scritte": la foto fa da SFONDO al testo della pagina. true se si leggono scritte grandi: cartelli, insegne, vetrine con sconti, magliette, prezzi. Le scritte minuscole e illeggibili non contano.' : ''}${copertina ? '\n- "nonCitato": true se si riconosce il volto di una persona che il TITOLO qui sopra non nomina per nome. Folla e persone piccole sullo sfondo non contano.' : ''}
- "pertinenza": quanto l'immagine si collega a titolo e tema della slide (10 = mostra proprio il soggetto, 0 = non c'entra).${archivio ? ' Qui conta la situazione: 8 o più se un lettore, vedendola accanto al titolo, capisce perché è lì; 4 o meno se starebbe uguale su un carosello di tutt\'altro argomento.' : ''}
- "riconoscibile": quanto un lettore che scorre capisce SUBITO, guardando solo l'immagine, di che soggetto o tema si parla (10 = inconfondibile; un primo piano generico di una persona senza contesto, un frame ambiguo o scuro = 2 o 3).${copertina ? "\n- È la copertina: deve evocare subito il soggetto del titolo. Preferisci scene corali o iconiche dell'opera (più personaggi, un luogo o un frame d'insieme riconoscibile) al primo piano di un singolo attore; sii severo con frame generici o ambigui." : ''}`;

// Altezza del volto (fronte-mento) in pixel della pagina 1080×1350. Misure del 24/12: i passanti sul fondo di una copertina stavano fra 20 e 52, un uomo
// accanto all'auto a 73, un ritratto sta oltre 200. Sotto PICCOLO nessuno lo scambia per la persona citata; da PROMINENTE in su decide anche il codice.
export const VOLTO = { piccolo: 60, prominente: 90 };
/** Un ritratto di Commons porta il nome di chi si vede: volto in primo piano e nessuno dei nomi citati dalla pagina = è qualcun altro. `volto` = altezza in px.
 * noti = le persone nominate nel resto del carosello o nella fonte: se la pagina non nomina nessuno, un volto in primo piano (Commons o stock) va bene solo se è
 * di una di loro (Denis, 24/12: due sconosciuti sull'ultima pagina). null = cinema e TV, dove il volto è quello del film. */
export function voltoEstraneo(c = {}, volto = 0, nomi = [], noti = null) {
  const commons = ['Commons', undefined, '', 'Galleria', 'Foto tua'].includes(c.fonte); // qui il nome del file dice chi è
  if (volto < VOLTO.prominente || !(commons || ['Pixabay', 'Pexels'].includes(c.fonte))) return '';
  const chi = `${c.titolo || ''} ${c.descrizione || ''}`.toLowerCase();
  if (!nomi.length) return !noti || noti.some((n) => chi.includes(n.split(' ').at(-1).toLowerCase())) ? '' : `volto in primo piano (${Math.round(volto)} px) di uno sconosciuto`;
  if (!commons) return '';
  return nomi.some((n) => chi.includes(n.split(' ').at(-1).toLowerCase())) ? '' : `volto in primo piano (${Math.round(volto)} px) di chi la pagina non nomina: si scambierebbe per ${nomi[0]}`;
}

/**
 * Dalla risposta del controllo visivo per UNA immagine: { ok, motivo, punteggio, intrinseco, primoPiano }.
 * Scarta logo, banner e testo predominante (verdetti `intrinseco`: valgono per l'immagine, non per la slide, quindi si possono memorizzare per indirizzo);
 * in copertina scarta anche collage e split-screen (verrebbero tagliati ai lati); con `soglia` scarta le foto fuori tema o non riconoscibili.
 * `sopra` = la foto finisce prima del testo (fotoSopraTesto): le scritte al suo interno non danno fastidio.
 * Una risposta illeggibile, o senza punteggi, non scarta (i metadati hanno già filtrato).
 */
export function esitoControlloFoto(j, { soglia = null, copertina = false, volto = null, sopra = false } = {}) {
  if (!j || typeof j !== 'object') return { ok: true, motivo: '', punteggio: null, intrinseco: false, primoPiano: false };
  const num = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Math.max(0, Math.min(10, Number(x))));
  const punteggio = { pertinenza: num(j.pertinenza), riconoscibile: num(j.riconoscibile) };
  const p = punteggio.pertinenza === null && punteggio.riconoscibile === null ? null : punteggio;
  const primoPiano = j.primoPiano === true;
  const no = (motivo, intrinseco = false) => ({ ok: false, motivo, punteggio: p, intrinseco, primoPiano });
  if (j.logo === true) return no('logo o wordmark', true);
  if (j.banner === true) return no('banner o intestazione di testata', true);
  if (j.testoDominante === true) return no('testo predominante', true);
  if (j.mappaFitta === true) return no('mappa, schema o documento illeggibile da telefono', true);
  if (j.generataAI === true) return no('immagine generata con l\'AI', true);
  if (j.scritte === true && !sopra) return no('scritte grandi nella foto: finirebbero sotto il testo');
  const lontani = volto > 0 && volto < VOLTO.piccolo; // volti misurati, tutti minuscoli: passanti sullo sfondo
  if (copertina && j.nonCitato === true && !lontani) return no('in copertina il volto di una persona che il titolo non nomina');
  if (j.generica === true) return no('foto generica da archivio: meglio la pagina tipografica');
  if (j.soggetto === false) return no('fuori tema: non mostra il soggetto della slide');
  if (j.contesto === false) return no('fuori contesto: stagione, epoca o luogo non coerenti col testo');
  if (j.sconosciuti === true && !lontani) return no('uno sconosciuto in primo piano');
  if (copertina && j.collage === true) return no('collage o split-screen: in copertina verrebbe tagliato ai lati');
  if (soglia) {
    if (punteggio.pertinenza !== null && punteggio.pertinenza < soglia.pertinenza) return no(`fuori tema (pertinenza ${punteggio.pertinenza}/10, serve almeno ${soglia.pertinenza})`);
    if (punteggio.riconoscibile !== null && punteggio.riconoscibile < soglia.riconoscibile) return no(`non riconoscibile a colpo d'occhio (${punteggio.riconoscibile}/10, serve almeno ${soglia.riconoscibile})`);
  }
  return { ok: true, motivo: String(j.motivo || '').slice(0, 160), punteggio: p, intrinseco: false, primoPiano };
}

/** Il punteggio con cui si sceglie la migliore tra le foto valide: pertinenza + riconoscibile; in copertina il primo piano isolato perde 6 punti (si preferisce una scena d'insieme). */
export const punteggioDiScelta = (esito, { copertina = false, panoramica = false } = {}) => {
  const p = esito?.punteggio;
  const base = (p?.pertinenza ?? 5) + (p?.riconoscibile ?? 5);
  return base - ((copertina || panoramica) && esito?.primoPiano ? 6 : 0);
};

/** Le risposte del batch → un esito per immagine, nell'ordine. Una voce mancante o illeggibile non scarta (`senzaControllo`: non si memorizza nulla). */
export function esitiDaBatch(j, n, opzioni = {}) {
  const voci = Array.isArray(j?.immagini) ? j.immagini : Array.isArray(j) ? j : n === 1 && j && typeof j === 'object' && 'soggetto' in j ? [j] : []; // a volte manca l'involucro
  return Array.from({ length: n }, (_, i) => {
    const v = voci.find((x) => Number(x?.n) === i + 1) ?? (voci.length === n ? voci[i] : null);
    return v && typeof v === 'object' ? esitoControlloFoto(v, { ...opzioni, volto: opzioni.volti?.[i] ?? null, sopra: opzioni.sopra?.[i] === true }) : { ...esitoControlloFoto(null), senzaControllo: true };
  });
}
