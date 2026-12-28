// Il "piano di montaggio" che Claude scrive e Remotion esegue.
// Tutti i tempi sono in secondi.

export type Clip = {
  file: string;   // nome del proxy in public/media
  start: number;  // in-point nella clip sorgente
  end: number;    // out-point nella clip sorgente
  punch?: boolean; // punch-in ~1,18x sul jump cut
  orient?: 'v' | 'h'; // verticale (riempie) o orizzontale (contenuta su fondo sfocato)
  // voce da un'altra sorgente (iPhone, Insta360, mic esterno): l'immagine resta muta
  audio?: { file: string; start: number };
  muto?: boolean;   // nessun audio
  broll?: boolean;  // B-roll (non la persona che parla): lo stile Focus ci mette il telefono
  luce?: boolean;   // transizione di luce calda (light leak) sul taglio prima di questa clip (2/12)
  anticipo?: number; // s di B-roll in più davanti al pezzo: si vede sopra la fine della clip prima (stacco che anticipa, 1/12)
  // J/L-cut (7/12, scripts/jl-cut.mjs): l'audio parte prima (inizio < 0, J) o dopo (> 0, L) dell'immagine, e finisce prima o dopo (fine)
  jl?: { inizio: number; fine: number };
  volume?: number;  // volume dell'audio della clip stessa (default 1)
  bn?: boolean;     // in bianco e nero (stili su misura con "Bianco e nero: momenti")
  // scheda arrotondata sopra l'inquadratura (registrazione dello schermo, screenshot, foto, B-roll
  // del prodotto) mentre Denis ne parla; video: start/end nella sorgente
  // audio: si sente la voce della clip (più bassa di Denis); zoom: ingrandita sulla faccia; telefono:
  // dentro un telefono; copertina: la copertina del post a cui si risponde (stile reazione, Blackden)
  // ar = larghezza / altezza dell'immagine: la scheda prende la sua forma (senza, 9:16 o 16:9 da orient)
  inserto?: { file: string; tipo: 'video' | 'immagine'; orient?: 'v' | 'h'; ar?: number; scena3d?: string; start?: number; end?: number; continua?: boolean;
    audio?: boolean; zoom?: boolean; telefono?: boolean; copertina?: boolean;
    // clip "guarda …": Denis tace e la guarda, si sente a volume pieno e la scheda è più grande
    pieno?: boolean };
  // la persona ritagliata (video con trasparenza) per far passare le scritte grandi dietro di lei;
  // da = secondi dall'inizio della clip
  ritaglio?: { file: string; da: number; dur: number };
  // rallentatore (B-roll a 50/60 fps): prima del taglio start = inizio nella sorgente e end - start =
  // durata sul video; la sorgente usata è (end - start) / lento secondi. Dopo il taglio il pezzo è già lento
  lento?: number;
  fumo?: boolean;   // transizione a nuvola di fumo all'inizio di questa clip (stile Motion)
  stock?: string;   // B-roll di repertorio (Pixabay/Pexels): la ricerca che l'ha trovato, per NOTE.txt
  // stile Beat (scripts/beat.mjs): come entra sul colpo e la rampa di velocità (già fatta al taglio)
  transizione?: 'nessuna' | 'frustata' | 'zoom' | 'griglia' | 'carta';
  rampa?: { bordo: number; veloce: number; lento: number; fonte: number };
};

export type Keyword = {
  at: number;      // inizio sulla timeline finale
  dur: number;
  word: string;
  note?: string;   // "// nota ironica"
  tag?: string;    // A-01, N°1, MAT., ESITO
  filled?: boolean; // box pieno verde (sponsor, verdetto)
  top?: number;    // y del box, default 1330
  altoMax?: number; // Kal (15/12): altezza massima del titolo (px) quando sopra la testa c'è poco spazio: una riga sola, più piccola
  topViso?: number; // Kal (15/12): y del titolo spostata fuori dal viso (scripts/guardia-zone.mjs topVisoKal); senza, 250
  gancio?: boolean; // la prima scritta, a schermo dal fotogramma 0 (scripts/regia.mjs, gancioAlZero)
  oro?: string;     // blackden-v1: la sola parola del titolo in oro #F5B041 (mai due)
  posto?: 'davanti' | 'dietro' | 'lato'; // Kal Orizzontale (8/12): dove sta la scritta crisp (src/crisp.ts)
  sfoca?: boolean; // Kal Orizzontale: esce sfocandosi (solo il testo)
};

export type Flicker = {
  at: number;      // inizio sulla timeline (~0,12 s prima del taglio)
  seed: number;
  tear?: boolean;  // variante carta millimetrata strappata
};

export type Piano = {
  titolo: string;
  tavola: string;           // "TAV. 05" oppure "TAV. TEST"
  soggetto: string;         // label dell'intro: "TAV. 05 — SOGGETTO"
  clips: Clip[];
  keywords: Keyword[];
  flickers: Flicker[];
  // loghi di app e marche (PNG trasparenti in public/media) che entrano con bagliore quando Denis li nomina
  // `posto`: già scelto dalla QA prima del render (scripts/stili/qa-correzioni.mjs), col viso ingrandito dallo zoom
  icone?: { file: string; at: number; dur: number; posto?: { cx: number; cy: number; lato: number } }[];
  // icone di concetto (stile «Elaborato»): quadratino bianco con icona Tabler che entra a «pop» vicino alle mani (src/iconeConcetto.tsx)
  iconeConcetto?: { nome: string; at: number; dur: number; lato: 'sinistra' | 'destra' }[];
  // scheda da editor (stile «Elaborato»): il video si rimpicciolisce in una finestra bianca da programma di montaggio (src/schedaEditor.tsx)
  schedeEditor?: { at: number; dur: number }[];
  // pagina profilo social finta (stile «Elaborato»): il video diventa la miniatura della griglia e poi torna a tutto schermo
  paginaProfilo?: { at: number; dur: number }[];
  // parole medie in grassetto (Ultra/Elaborato): un po' più grosse delle piccole, non giganti
  enfasiMedia?: string[];
  // punta della testa e mento sulla timeline finale [t, cima, mento] in px (fotogramma 1080×1920), misurati sul ritaglio della persona
  mento?: [number, number, number][];
  // il viso sotto le schede [t, x, y, s] (frazioni del fotogramma, s = altezza del viso): src/viso.ts, scripts/regista.mjs misuraViso
  viso?: [number, number, number, number][];
  ambiente?: { file: string }; // fondo della stanza dai silenzi veri della voce (scripts/regista.mjs preparaAmbiente)
  lampo?: boolean; // false = niente lampo bianco all'apertura di Kal Orizzontale (brief «già montato da me»)
  microPush?: boolean; // false = niente avanzamento lento sulle clip parlate (src/camera.ts): Kal, brief «camera fissa»
  zoomConcetti?: boolean | 'pochi' | 'normali' | 'tanti'; // false = niente zoom sui concetti (Kal); pochi = 1 ogni 5 s, normali 3 s, tanti 2 s
  soloSottotitoli?: boolean; // true = video e audio intatti al 100% (nessun taglio, B-roll, zoom/crop/pan), solo sottotitoli dello stile
  // immagini della cartella (nomi in public/media) usate come anteprime dei post nella pagina profilo
  miniatureProfilo?: string[];
  // musica sotto la voce, solo se Denis la chiede (scripts/musica.mjs): da = secondo del brano da cui
  // partire, volume = nelle pause; mentre parla (parlato, sulla timeline) scende
  musica?: { file: string; nome?: string; da: number; volume: number; parlato: [number, number][]; sidechain?: boolean }; // sidechain: mixata dopo il render (scripts/mix-finale.mjs)
  // stile Beat: montaggio a tempo di musica (src/Beat.tsx); scintille = secondo del colpo forte
  beat?: { battuta: number; bpm: number; scintille: number | null };
  // schede informative di vetro (stile reazione): scritte dall'AI su quello che Denis spiega
  schede?: { at: number; dur: number; titolo: string; colore: string; sezioni: { titolo: string; testo: string }[]; sintesi?: string }[];
  // schermate animate dello stile ListaUI (vedi scripts/stili/ListaUI.md); media = file in public/media
  // + quelle del documentario verticale (src/SchermateSopra.tsx): chat con `risposta`, terminale, numeri, titolo, repo, immagine
  schermate?: { at: number; dur: number; tipo: 'capitolo' | 'chat' | 'finestra' | 'griglia' | 'app' | 'pillola' | 'terminale' | 'numeri' | 'titolo' | 'repo' | 'immagine'
      | 'lista' | 'primadopo' | 'logo' | 'parola' | 'animazione' | 'chatlunga' | 'documento' | 'lineatempo' | 'versus';
    titolo?: string; testo?: string; risposta?: string; numero?: number; voci?: string[]; media?: string[]; prompt?: string; gancio?: boolean }[];
  sponsor?: { material: string; test: string } | null;
  sponsorAt?: number;       // da quando mostrare il cartiglio
  note?: string;            // dubbi/scelte di Claude, finiscono in NOTE.txt
  testo?: string;           // il parlato del montaggio, di fila (per NOTE.txt)
  // effetti sonori (public/sfx): volume in base al livello della voce; false = nessuno
  sfx?: { volume: number } | false;
  // ogni parola detta, sulla timeline finale (sottotitoli parola per parola degli stili che li usano)
  parole?: { at: number; dur: number; w: string }[];
  // stile su misura: la grafica letta da Drive (Stili/<nome>/stile.txt, vedi scripts/stile-su-misura.mjs)
  grafica?: GraficaStile;
  enfasi?: string[];        // parole dell'apertura da fare enormi (scelte dall'AI negli stili su misura)
  // mattoni del 13/11 (stile Tech Macro, src/Mattoni.tsx): titolo marca/modello a due livelli, etichette
  // tecniche con puntatore sul dettaglio (x, y = punto nel video verticale, 0–1), invito a commentare finale
  titoloProdotto?: { at: number; dur: number; marca: string; modello: string };
  etichette?: { at: number; dur: number; testo: string; sotto?: string; x: number; y: number }[];
  commenta?: { parola: string; riga: string; dur: number };
  // fotogrammi al secondo del video: quelli della camera principale (24 con la Sony a 23,98, 30
  // con l'iPhone). Senza, 30. A 30 fps il girato a 24p ripeteva un fotogramma ogni quattro (scatti)
  fps?: number;
  // 🗞️ prove visive (3/12, scripts/prove-visive.mjs): documento con l'evidenziatore ambra, mappa e grafico (src/ProveVisive.tsx)
  // `schermo`: a tutto schermo anche se accanto al viso ci starebbe (scripts/stili/qa-correzioni.mjs)
  documenti?: { at: number; dur: number; schermo?: boolean; file: string; ar?: number; evidenzia: { testo: string; at: number; dur: number; box?: [number, number, number, number] }[] }[];
  // forme e viste in unità di Mercatore (S = 100000 il mondo intero), già pronte: scripts/mappe-verticali.mjs
  mappe?: { at: number; dur: number; schermo?: boolean; rotta: boolean; forme: { d: string; casa?: boolean }[]; punti: { nome: string; x: number; y: number }[];
    da: { cx: number; cy: number; w: number }; a: { cx: number; cy: number; w: number } }[];
  // 🕳️ vuoto prima della frase finale (3/12, scripts/hollywood.mjs): musica e fondo a zero 0,40 s prima di `at`, push-in 1,04 sul viso
  vuoto?: { at: number; dur: number };
  // 🎬 cambi d'atto (Cold Open → Escalation → Verdetto, secondi) e «Hollywood: sì» (brief o stile): src/Hollywood.tsx
  atti?: number[];
  hollywood?: boolean;
  grafici?: { at: number; dur: number; schermo?: boolean; forma: 'barre' | 'linea'; valori: { etichetta: string; valore: number }[]; titolo?: string; unita?: string }[];
};

// font di uno stile su misura: file in public/stili/<stile>/ oppure Google Fonts per nome
export type FontStile = { famiglia: string; peso: number; corsivo?: boolean; file?: string };
export type Posizione = 'alto' | 'centro' | 'basso';
export type GraficaStile = {
  gancioSinistra?: boolean; // «Titolo apertura: alto a sinistra» (10/12): gancio MAIUSCOLO in alto a sinistra, una parola nel colore d'accento
  paginaProfilo?: boolean; // «Pagina profilo: sì»
  nomeProfilo?: string;    // «Nome profilo: @nome»
  fotoProfilo?: string;    // la foto profilo di Denis: propic.jpg nella cartella dello stile su Drive (mai nel repo), copiata in stili/corrente
  nomeVisibile?: string;   // «Nome visibile: Black Den» (sotto la @, vicino ai numeri)
  numeriProfilo?: [string, string, string]; // «Numeri profilo: 420 post, 11 mila follower, 346 seguiti»
  paroleMedie?: boolean;   // «Parole medie: sì»
  schedaEditor?: boolean; // «Scheda editor: sì»: l'AI può chiedere la scheda da editor (scheda_editor nella regia)
  iconeConcetto?: boolean; // «Icone concetto: sì»: l'AI può chiedere icone di concetto (icone_concetto nella regia)
  nome: string;
  apertura: 'normale' | 'grande';           // grande = prima frase a lettere enormi, parola per parola
  fontApertura: FontStile; coloreApertura: string;
  // blocchi = tutto il parlato a blocchi: righe piccole in corsivo parola per parola e le parole
  // chiave enormi davanti al petto (stile Motion)
  // strati = come i blocchi ma parole sottili e grandi grassissime in minuscolo, a strati e colori a giro (Ultra)
  sottotitoli: 'parola' | 'frase' | 'blocchi' | 'strati' | 'nessuno';
  // minuscolo: tutto in minuscolo, punteggiatura compresa (reel tech americani, stile Esplicativo)
  fontSottotitoli: FontStile; coloreSottotitoli: string; maiuscolo: boolean; minuscolo?: boolean; posizione: Posizione; dimensione: number;
  titoli: boolean; fontTitoli: FontStile; coloreTitoli: string; accento: string; posTitoli: Posizione;
  // titoli = nome prodotto e dati (come il Cinematico); frasi = scritte forti a due livelli,
  // frase piccola in corsivo + parole chiave enormi (come l'apertura); parole = le frasi forti
  // dette, una parola alla volta enormi al centro, mentre il resto va piccolo in basso (Esplicativo)
  // cartelli = 1–3 scritte a tutto schermo su fondo scurito, lettere battute a macchina (Motion)
  tipoTitoli: 'titoli' | 'frasi' | 'parole' | 'cartelli';
  sulPetto?: boolean;                        // strati con «Scritte dietro di me»: le parole piccole stanno sotto il mento, all'altezza del petto (non alle spalle, che nel mezzo busto è la faccia)
  entrataPiccole?: 'dolce';                  // le parole piccole entrano con dissolvenza, sfocatura e una piccola salita (come nel riferimento)
  tessere?: boolean;                         // apertura a tessere di vetro (src/tessere.tsx)
  entrata?: 'sfocata' | 'scramble' | 'pop';   // come entrano le parole grandi; pop = comparsa sul posto, senza scivolata
  righe?: number;                            // strati: quante righe restano insieme prima di chiudere il blocco (1–4)
  maiuscoloGrandi?: boolean;                 // solo le parole grosse in maiuscolo, il resto come è detto
  fumo?: boolean;                            // transizioni a nuvola di fumo sui cambi di scena scelti dall'AI
  transizione?: 'fumo' | 'sfocata' | 'pellicola'; // sfocata = scia veloce (Ultra); pellicola = bruciatura di pellicola (asset di Denis); senza, fumo
  pellicola?: { file: string; durata: number };  // 🛠️ bruciatura di pellicola sui tagli (video su fondo nero, fusione «scolora»)
  cornicePellicola?: { file: string; durata: number }; // 🛠️ cornice Super 8 sopra tutto il video (video su fondo bianco, fusione «moltiplica»)
  palette?: string[];                        // colori a giro delle parole grandi (sottotitoli a strati)
  firma?: string;                            // logo Instagram e nome (es. @itsblackden) fissi in basso a sinistra
  cornice?: 'scheda' | 'tv' | 'reazione' | 'laterale'; // inserti: scheda arrotondata, televisore anni '70, scheda in prospettiva dietro a Denis o piccola inclinata di lato (Ultra)
  suoni?: Record<string, string>;            // effetti sonori dello stile (asset/suoni): nome → file in public
  titoloProdotto?: boolean;                  // «Titolo prodotto: marca e modello» (src/Mattoni.tsx)
  etichette?: boolean;                       // «Etichette tecniche: sì»
  commenta?: boolean;                        // «Invito a commentare: sì»
  beat?: boolean;                            // montaggio a tempo di musica (stile Beat)
  stock?: boolean;                           // l'AI può chiedere B-roll di repertorio (Pixabay o Pexels, se c'è la chiave)
  fontCorsivo: FontStile;                    // la frase piccola delle scritte a due livelli
  // strati: le parole chiave usano il corsivo, i numeri il sans nero e sono sempre enormi
  enfasiCorsivo?: boolean;
  dietro: boolean;                           // le scritte grandi passano dietro alla persona
  look: 'naturale' | 'caldo' | 'freddo' | 'bianco e nero' | 'teal' | 'chiaro caldo' | 'caldo naturale';  // teal, chiaro caldo e caldo naturale: in ffmpeg, non CSS
  // soggetto in risalto: tu luminoso, sfondo buio e petrolio (scripts/look/risalto.py); «naturale» = sfondo solo un po'
  // più scuro (risaltoLuce, 0,8 = −20%), senza petrolio (documentario verticale, 16/11)
  risalto?: boolean | 'naturale';
  risaltoLuce?: number;
  ganci?: 3;      // «Ganci: 3»: Hook Matrix (scripts/ganci-matrice.mjs)
  hollywood?: boolean; // «Hollywood: sì»: luce anamorfica e scossa ai cambi d'atto (src/hollywood.ts)
  voce?: 'podcast' | 'pulita' | 'broadcast';                        // traccia della voce «da podcast» (regista.mjs voceStile)
  schermate?: 'sopra';                       // schermate animate nella fascia alta, sopra la persona (documentario verticale)
  sfoca?: boolean;                           // con il risalto, anche lo sfondo sfocato
  rivela?: boolean;                          // inizio "prima e dopo": l'immagine piatta che si colora
  stacchi?: boolean;                         // ritmo veloce: la regia può cambiare inquadratura a metà frase
  chiusura?: string;                         // chiusura con logo Instagram e questo nome (es. @itsblackden)
  biancoNero: 'no' | 'uno' | 'momenti' | 'sempre'; // uno = un solo momento breve (Ultra)
  vignetta: number;                          // 0–1
  sfx: boolean;
  musica?: { file: string; volume: number } | null;
};

export const FPS = 30; // predefinito: il video vero usa piano.fps (vedi fpsDi)
export const fpsDi = (p: Pick<Piano, 'fps'>) => (p.fps && p.fps >= 10 && p.fps <= 60 ? p.fps : FPS);
export const W = 1080;
export const H = 1920;

export const durataClip = (c: Clip) => Math.max(0, c.end - c.start);
export const durataTotale = (p: Piano) => p.clips.reduce((s, c) => s + durataClip(c), 0);
