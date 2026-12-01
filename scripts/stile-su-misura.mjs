// Stili "su misura": Denis li crea da Drive senza codice. Ogni stile è una cartella in
// "12 · Risorse/Stili/<Nome>/" (cartelle.mjs DIR_STILI) con:
//   stile.txt   righe "Chiave: valore" (vedi MODELLO qui sotto; quello che non è grafica va all'AI)
//   asset/      font (.ttf .otf .woff .woff2), musica (.mp3 .m4a .wav), LUT creativa (.cube)
//   esempi/     video di riferimento (non usati dal montaggio)
// Il render usa la composizione SuMisura (src/SuMisura.tsx) con la grafica letta da qui.

/** @typedef {import('../src/piano').GraficaStile} GraficaStile */
import { NOMI_ICONE } from './icone-concetto.mjs';

export const MODELLO = `STILE SU MISURA — compila i campi e salva. Le righe con # sono note.
Per usarlo: "Stile: <nome della cartella>" nel brief, oppure scegli lo stile dal bot.

Nome: (nome dello stile)
Quando usarlo: (argomenti, tipo di video)
Tono: (es. intimo, ironico, tecnico)

# --- SCRITTE ---
# Font: un nome di Google Fonts (fonts.google.com) con il peso, es. "EB Garamond 600" (senza peso = normale),
# oppure il nome di un file di font messo in asset/ (es. "MioFont" per asset/MioFont.otf)
Apertura: normale             # normale | grande (prima frase a lettere enormi, parola per parola)
Font apertura: Inter Tight 800
Colore apertura: #FFD86B
Sottotitoli: frase            # frase (2–5 parole) | parola (una alla volta) | blocchi (tutto il parlato a blocchi davanti al petto: corsivo piccolo parola per parola e parole chiave enormi, come il Motion) | strati (come i blocchi, ma parole sottili e parole chiave grassissime in minuscolo, una sopra l'altra, colori a giro: Ultra) | nessuno
Font sottotitoli: Montserrat 700
Colore sottotitoli: #FFFFFF
Maiuscolo sottotitoli: no     # sì | no | minuscole (tutto minuscolo con la punteggiatura, come i reel tech americani)
Maiuscolo parole grandi: no   # sì = solo le parole grosse in maiuscolo, le piccole restano come sono dette
Posizione sottotitoli: basso  # alto | centro | basso. Vale anche per gli strati (alto = terzo alto, non sulle gambe)
Righe: 4                      # con Sottotitoli: strati, quante righe stanno insieme (1–4). 2 evita che il numero finisca addosso alla frase
Dimensione sottotitoli: 56    # in pixel su 1080 di larghezza (40–90)
Titoli: sì                    # sì = 3–5 titoli (nome prodotto, dati) | frasi = 3–5 frasi forti a due livelli (corsivo piccolo + parole enormi) | parole grandi = le frasi forti che dici, una parola alla volta enormi al centro (il resto piccolo in basso) | cartelli = 1–3 scritte a tutto schermo su fondo scuro, battute a macchina | no
Entrata parole grandi: sfocata  # sfocata | scramble (lettere a caso che si fissano) | pop (comparsa sul posto: gli strati non scivolano da sinistra)
Font titoli: Montserrat 900
Font corsivo: Playfair Display Italic 400   # la frase piccola delle scritte a due livelli; con Enfasi corsivo, anche le parole chiave
Enfasi corsivo: no            # sì, solo con Sottotitoli: strati. Parole chiave in Font corsivo, numeri e percentuali in Font titoli, sempre enormi
Scritte dietro di me: no      # sì = le scritte grandi passano dietro alla persona. Con gli strati, le parole chiave e i numeri stanno dietro, le parole piccole davanti, il blocco sale alle spalle
Colore titoli: #FFFFFF
Colore accento: #FFE62E       # sottotitolo dei titoli
Colori parole grandi: #F4E41C, #F2231B, #C6E01F, #E4E4E4   # con Sottotitoli: strati, le parole chiave prendono questi colori a giro
Posizione titoli: alto        # alto | centro | basso
Titolo prodotto: no           # marca e modello = una volta, all'inizio: marca enorme nel colore d'accento e modello bianco largo sopra
Etichette tecniche: no        # sì = specifiche (es. «0,2 s», «8K») con una linea che punta al dettaglio inquadrato

# --- IMMAGINE ---
Look: naturale                # sempre naturale: Denis non vuole modifiche ai colori (gli altri look sono disattivati)
Soggetto in risalto: no       # sempre no (colori naturali)
Sfondo sfocato: no            # sempre no (colori naturali)
Bianco e nero: no             # no | uno (un solo momento breve: Ultra) | momenti (l'AI mette in b/n i momenti di racconto) | sempre
Vignettatura: 0               # sempre 0 (colori naturali)
Inizio: normale               # sempre normale ("prima e dopo" disattivato: colori naturali)
Tagli dentro le frasi: no     # sì = ritmo veloce: l'inquadratura può cambiare a metà frase, sulla parola che nomina la cosa
Invito a commentare: no       # sì = finale «COMMENTA: PAROLA» + «CHE TI MANDO IL LINK» (la parola la sceglie l'AI)
Prima e dopo affiancati: no   # sì = 1–2 volte una tendina divide il quadro: a sinistra il girato grezzo (senza scritte né grafiche) con «RAW», a destra il montato con «EDITED BY AI» (~3 s)
Guide tipografiche: no        # sì = 1–3 parole chiave enormi nel Font corsivo con le linee di registro (riga di base, altezza della x) e i mirini agli angoli, sopra la testa o su fondo scuro
Commenti a schermo: no        # sì = 1 volta arrivano commenti finti con la parola chiave (es. «EDIT») e un contatore di cuori che sale: invito a commentare a metà video
Cursore: no                   # sì = sulle registrazioni dello schermo una freccia del mouse va sul tasto e clicca (cerchio che si allarga)
Chiusura: no                  # no | il tuo nome Instagram (es. @itsblackden): finale scurito con logo e nome
Firma: no                     # no | il tuo nome Instagram: logo e nome fissi in basso a sinistra per tutto il video
Transizioni: no               # no | fumo (nuvola che copre il taglio nei cambi di scena scelti dall'AI) | sfocata (scia sfocata veloce sul taglio) | pellicola (bruciatura di pellicola, lampo caldo arancione sul taglio: film burn / light leak)
Icone concetto: no            # sì = quadratini bianchi arrotondati con una piccola icona (corsa, diamante, messaggio…) che entrano a «pop» vicino alle mani quando nomini la cosa (al massimo 5, mai sul volto)
Parole sul petto: no          # sì = con gli strati e «Scritte dietro di me», le parole piccole stanno sotto il mento (all'altezza del petto) e non sulla faccia
Entrata parole piccole: no    # dolce = dissolvenza + sfocatura + piccola salita (invece dello scatto)
Apertura tessere: no          # sì = i primi 0,8 s il quadro è coperto da quadrati di vetro smerigliato che si spengono a caso
Pagina profilo: no            # sì = 1 volta il video diventa la miniatura di una pagina profilo social finta e poi torna a tutto schermo (~2,4 s)
Nome profilo: @tuoprofilo     # il nome che si legge sulla pagina profilo (con la @)
Nome visibile: Il Tuo Nome    # facoltativo: il nome esteso sotto la @
Numeri profilo: 420 post, 11 mila follower, 346 seguiti   # facoltativo: i numeri sulla pagina profilo
Parole medie: no              # sì = con gli strati, alcune parole piccole (scelte dall'AI) escono più grosse e in grassetto
Scheda editor: no             # sì = 1–2 volte il video si rimpicciolisce dentro una finestra bianca da programma di montaggio (strumenti a sinistra, timeline sotto) per ~2,5 s
Cornice pellicola: no         # no | super 8 (bordo nero da pellicola Super 8 con i fori, fisso per tutto il video: look vintage/analogico)
Inserti: scheda               # scheda (arrotondata, tipo telefono) | laterale (piccola e inclinata accanto a te, al massimo una ogni 10 s: Ultra) | tv (televisore anni '70 con barre colorate all'accensione) | reazione (le clip di un altro in una scheda in prospettiva dietro di te, con la sua voce più bassa; schede informative di vetro scritte dall'AI: Blackden)
B-roll stock: no              # sì = l'AI può coprire alcune frasi con B-roll: prima i video e le foto di Assets/Sfondi e B-roll, poi Pixabay/Pexels (secret PIXABAY_API_KEY)

# --- AUDIO ---
Effetti sonori: sì            # sì | no
Musica: no                    # sì = un brano a caso tra quelli in asset/ (o il nome del file)
Volume musica: 12             # 0–100, sotto la voce

# --- REGIA (indicazioni per l'AI, scrivi liberamente) ---
Ritmo dei tagli:
Inquadrature:
Apertura e chiusura:
Cose da evitare:
Sequenza dell'originale:      # video senza voce: una inquadratura per riga «N) da–a s · cosa si vede» (il Copiatore la misura); il montaggio la copia identica
Altro:
`;

const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const si = (v) => /^(si|sì|yes|true|1|on)\b/i.test(norm(v));
const colore = (v, base) => (/^#?[0-9a-f]{6}$/i.test(String(v || '').trim()) ? `#${String(v).trim().replace(/^#/, '').toUpperCase()}` : base);
const numero = (v, base, min, max) => { const n = Number(String(v || '').replace(',', '.').match(/-?\d+(\.\d+)?/)?.[0]); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : base; };
const posizione = (v, base) => (['alto', 'centro', 'basso'].find((p) => norm(v).startsWith(p)) || base);
const PESI = { thin: 100, light: 300, regular: 400, normal: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 };
/** "EB Garamond 600" / "Inter Tight Black" / "Playfair Display Italic 400" → { famiglia, peso, corsivo } */
export function font(v, base) {
  let t = String(v || '').trim();
  if (!t) return base;
  let peso = 400; // senza peso scritto: normale (molti font da titolo, come Anton, hanno solo quello)
  let corsivo = false;
  const c = /\s+(italic|corsivo)\b/i.exec(t);
  if (c) { corsivo = true; t = (t.slice(0, c.index) + t.slice(c.index + c[0].length)).trim(); }
  const m = /\s+(\d{3})$/.exec(t) || /\s+(thin|light|regular|normal|medium|semibold|bold|extrabold|black)$/i.exec(t);
  if (m) { peso = /^\d+$/.test(m[1]) ? Number(m[1]) : PESI[m[1].toLowerCase()]; t = t.slice(0, m.index).trim(); }
  return corsivo ? { famiglia: t, peso, corsivo } : { famiglia: t, peso };
}

/** @type {GraficaStile} */
export const BASE = {
  nome: 'Su misura',
  apertura: 'normale', fontApertura: { famiglia: 'Inter Tight', peso: 800 }, coloreApertura: '#FFD86B',
  sottotitoli: 'frase', fontSottotitoli: { famiglia: 'Montserrat', peso: 700 }, coloreSottotitoli: '#FFFFFF',
  maiuscolo: false, posizione: 'basso', dimensione: 56,
  titoli: true, fontTitoli: { famiglia: 'Montserrat', peso: 900 }, coloreTitoli: '#FFFFFF', accento: '#FFE62E', posTitoli: 'alto',
  tipoTitoli: 'titoli', fontCorsivo: { famiglia: 'Playfair Display', peso: 400, corsivo: true }, dietro: false,
  look: 'naturale', biancoNero: 'no', vignetta: 0.2, sfx: true, musica: null, risalto: false, rivela: false,
};

// look fatti in ffmpeg al taglio dei pezzi: esposizione del soggetto e del volto (colore.mjs
// curvaChiara) e poi il colore. "chiaro caldo": scelto da Denis tra 9 prove su Manifestazioni (20/10)
export const LOOK_FFMPEG = {
  'chiaro caldo': { esposizione: { obiettivo: 0.5, obiettivoPelle: 0.33 }, filtro: 'colortemperature=temperature=5600,eq=saturation=1.08' },
  // documentario verticale (16/11): la variante «E caldo» scelta da Denis tra le prove sul girato Sony S-Log3
  'caldo naturale': { filtro: 'colorbalance=rs=0.02:bs=-0.03:rm=0.03:gm=0.005:bm=-0.035:rh=0.02:bh=-0.025,eq=saturation=1.04' },
};
// 🎙 voce «da podcast» (campo «Voce: podcast»): la versione 3 delle prove del 16/11, scelta da Denis.
// Equalizzatore (corpo sui bassi, meno rimbombo, presenza e aria), de-esser, compressore e limitatore
export const CATENA_PODCAST = 'highpass=f=70,lowshelf=f=120:g=3,equalizer=f=300:t=q:w=1.5:g=-3,equalizer=f=3500:t=q:w=1.4:g=3,'
  + 'highshelf=f=10000:g=2,deesser=i=0.4,acompressor=threshold=0.063:ratio=4:attack=5:release=120:makeup=3,alimiter=limit=0.89,loudnorm=I=-14:TP=-1:LRA=5';

// campi che decidono la grafica; tutto il resto va all'AI come indicazione di regia
const GRAFICA = ['nome', 'apertura', 'font apertura', 'colore apertura', 'sottotitoli', 'font sottotitoli', 'colore sottotitoli',
  'maiuscolo sottotitoli', 'posizione sottotitoli', 'dimensione sottotitoli', 'titoli', 'font titoli', 'colore titoli',
  'colore accento', 'posizione titoli', 'look', 'bianco e nero', 'vignettatura', 'effetti sonori', 'musica', 'volume musica',
  'font corsivo', 'enfasi corsivo', 'scritte dietro di me', 'soggetto in risalto', 'sfondo sfocato', 'inizio', 'chiusura', 'tagli dentro le frasi',
  'entrata parole grandi', 'firma', 'transizioni', 'cornice pellicola', 'inserti', 'b-roll stock', 'colori parole grandi', 'montaggio',
  'maiuscolo parole grandi', 'righe', 'titolo prodotto', 'etichette tecniche', 'invito a commentare', 'colore su misura', 'voce', 'schermate', 'icone concetto', 'scheda editor', 'parole sul petto', 'entrata parole piccole', 'apertura tessere', 'pagina profilo', 'nome profilo', 'nome visibile', 'numeri profilo', 'parole medie', 'prima e dopo affiancati', 'guide tipografiche', 'commenti a schermo', 'cursore'];

/** stile.txt → { grafica, testoAI, musica, campi } */
export function leggiStile(testo, nomeCartella) {
  const campi = {};
  const perAI = [];
  let continua = false; // una riga senza "Chiave:" prosegue il campo di regia sopra
  let inRegia = false;  // dopo «# --- REGIA»: le righe che hanno il nome di un campo già impostato sono indicazioni per l'AI e non lo cambiano
  for (const riga of String(testo || '').split(/\r?\n/)) {
    if (/^\s*#/.test(riga)) { if (/^\s*#\s*-+\s*REGIA/i.test(riga)) inRegia = true; else if (/^\s*#\s*-+\s*\S/.test(riga)) inRegia = false; continue; }
    const m = /^\s*([^:\d][^:]{1,39}):\s*(.*)$/.exec(riga);
    if (!m) {
      // le righe numerate («1) 0,00–1,33 s · …», la Sequenza dell'originale) restano una per riga
      if (continua && riga.trim()) perAI[perAI.length - 1] += /^\s*\d+[).]/.test(riga) ? `\n${riga.trim()}` : ` ${riga.trim()}`;
      else continua = false;
      continue;
    }
    const chiave = norm(m[1]);
    const valore = m[2].replace(/\s+#(?![0-9a-f]{6}\b).*$/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    continua = false;
    if (GRAFICA.includes(chiave) && !(inRegia && chiave in campi)) campi[chiave] = valore;
    // un campo di regia col valore sulle righe sotto (es. «Sequenza dell'originale:») non va perso
    else if (!/^per usarlo$/.test(chiave)) { perAI.push(`${m[1].trim()}: ${valore}`.trimEnd()); continua = true; }
  }
  const g = structuredClone(BASE);
  g.nome = campi.nome || nomeCartella || BASE.nome;
  if (campi.apertura) g.apertura = /grand/.test(norm(campi.apertura)) ? 'grande' : 'normale';
  g.fontApertura = font(campi['font apertura'], g.fontApertura);
  g.coloreApertura = colore(campi['colore apertura'], g.coloreApertura);
  if (campi.sottotitoli) g.sottotitoli = /strat|ultra/.test(norm(campi.sottotitoli)) ? 'strati' : /blocc|motion/.test(norm(campi.sottotitoli)) ? 'blocchi' : /parol/.test(norm(campi.sottotitoli)) ? 'parola' : /^(no|nessun)/.test(norm(campi.sottotitoli)) ? 'nessuno' : 'frase';
  g.fontSottotitoli = font(campi['font sottotitoli'], g.fontSottotitoli);
  // sottotitoli mai sotto il peso 500 (30/11): il 300 di Ultra sopra i B-roll chiari non si legge («dura due», «si ricarica»
  // nel banco). Con un carattere da file vince il file della famiglia più vicino a 500 (scegliFont); se c'è solo il Light, resta quello
  if (Number(g.fontSottotitoli.peso) < 500) g.fontSottotitoli = { ...g.fontSottotitoli, peso: 500 };
  g.coloreSottotitoli = colore(campi['colore sottotitoli'], g.coloreSottotitoli);
  if (campi['maiuscolo sottotitoli']) {
    g.minuscolo = /minusc/.test(norm(campi['maiuscolo sottotitoli']));
    g.maiuscolo = !g.minuscolo && si(campi['maiuscolo sottotitoli']);
  }
  g.posizione = posizione(campi['posizione sottotitoli'], g.posizione);
  g.dimensione = numero(campi['dimensione sottotitoli'], g.dimensione, 30, 120);
  if (campi.titoli) {
    const t = norm(campi.titoli);
    g.tipoTitoli = /cartell/.test(t) ? 'cartelli' : /parol/.test(t) ? 'parole' : /fras|scritt/.test(t) ? 'frasi' : 'titoli';
    g.titoli = g.tipoTitoli !== 'titoli' || si(campi.titoli);
  }
  g.fontCorsivo = font(campi['font corsivo'], g.fontCorsivo);
  if (campi['enfasi corsivo']) g.enfasiCorsivo = si(campi['enfasi corsivo']);
  if (campi['scritte dietro di me']) g.dietro = si(campi['scritte dietro di me']);
  g.fontTitoli = font(campi['font titoli'], g.fontTitoli);
  g.coloreTitoli = colore(campi['colore titoli'], g.coloreTitoli);
  g.accento = colore(campi['colore accento'], g.accento);
  g.posTitoli = posizione(campi['posizione titoli'], g.posTitoli);
  const look = norm(campi.look);
  if (look) g.look = /teal|petrol|arancio/.test(look) ? 'teal' : /chiar/.test(look) && /cald/.test(look) ? 'chiaro caldo' : /cald/.test(look) && /natur/.test(look) ? 'caldo naturale' : /cald/.test(look) ? 'caldo' : /fredd/.test(look) ? 'freddo' : /bianco|b\/n|bn/.test(look) ? 'bianco e nero' : 'naturale';
  if (campi['soggetto in risalto']) g.risalto = si(campi['soggetto in risalto']);
  if (campi['sfondo sfocato']) g.sfoca = si(campi['sfondo sfocato']);
  if (campi.inizio) g.rivela = /prima|dopo|rivel/.test(norm(campi.inizio));
  if (campi['tagli dentro le frasi']) g.stacchi = si(campi['tagli dentro le frasi']);
  const chiusura = (/@[\w.]+/.exec(campi.chiusura || '') || [])[0];
  if (chiusura) g.chiusura = chiusura;
  const firma = (/@[\w.]+/.exec(campi.firma || '') || [])[0];
  if (firma) g.firma = firma;
  if (campi['entrata parole grandi']) {
    const entrata = norm(campi['entrata parole grandi']);
    g.entrata = /pop|compar|scatto/.test(entrata) ? 'pop' : /scramb|lettere|decod/.test(entrata) ? 'scramble' : 'sfocata';
  }
  if (campi['maiuscolo parole grandi']) g.maiuscoloGrandi = si(campi['maiuscolo parole grandi']);
  if (campi.righe) g.righe = numero(campi.righe, 4, 1, 4);
  if (campi.transizioni) {
    const t = norm(campi.transizioni);
    g.fumo = /fum|sfoc|scia|blur|pellicol|burn|leak|bruciat/.test(t);
    if (/sfoc|scia|blur/.test(t)) g.transizione = 'sfocata';
    if (/pellicol|burn|leak|bruciat/.test(t)) g.transizione = 'pellicola';
  }
  if (campi['cornice pellicola'] && !/^no\b/.test(norm(campi['cornice pellicola']))) g.vuoleCornicePellicola = true;
  const palette = (campi['colori parole grandi'] || '').match(/#?[0-9a-f]{6}\b/gi);
  if (palette?.length) g.palette = palette.map((c) => colore(c, '#FFFFFF'));
  if (campi.inserti) g.cornice = /tv|telev/.test(norm(campi.inserti)) ? 'tv' : /reaz|rispost|blackden/.test(norm(campi.inserti)) ? 'reazione' : /lato|later|piccol/.test(norm(campi.inserti)) ? 'laterale' : 'scheda';
  if (campi['b-roll stock']) g.stock = si(campi['b-roll stock']);
  if (campi['icone concetto']) g.iconeConcetto = si(campi['icone concetto']);
  if (campi['scheda editor']) g.schedaEditor = si(campi['scheda editor']);
  if (campi['parole sul petto']) g.sulPetto = si(campi['parole sul petto']);
  if (campi['entrata parole piccole']) g.entrataPiccole = /dolc|sfoc|salit|dissolv/.test(norm(campi['entrata parole piccole'])) ? 'dolce' : undefined;
  if (campi['apertura tessere']) g.tessere = si(campi['apertura tessere']);
  if (campi['pagina profilo']) g.paginaProfilo = si(campi['pagina profilo']);
  { const n = /@[\w.]+/.exec(campi['nome profilo'] || ''); if (n) g.nomeProfilo = n[0]; }
  if (campi['nome visibile']) g.nomeVisibile = String(campi['nome visibile']).trim().slice(0, 30);
  { // «420 post, 11 mila follower, 346 seguiti»: i tre numeri nell'ordine post, follower, seguiti
    const m = /^\s*(\S+(?:\s+mila|\s*K|\s+mln)?)\s*post\W+(\S+(?:\s+mila|\s*K|\s+mln)?)\s*follower\W+(\S+(?:\s+mila|\s*K|\s+mln)?)\s*seguiti/i.exec(campi['numeri profilo'] || '');
    if (m) g.numeriProfilo = [m[1], m[2], m[3]];
  }
  if (campi['parole medie']) g.paroleMedie = si(campi['parole medie']);
  // mattoni del 13/11 (src/Mattoni.tsx)
  if (campi['titolo prodotto']) g.titoloProdotto = !/^no\b/.test(norm(campi['titolo prodotto']));
  if (campi['etichette tecniche']) g.etichette = si(campi['etichette tecniche']);
  if (campi['invito a commentare']) g.commenta = si(campi['invito a commentare']);
  // mattoni del 01/12 (stile «Claude Studio»)
  if (campi['prima e dopo affiancati']) g.primaDopo = si(campi['prima e dopo affiancati']);
  if (campi['guide tipografiche']) g.guide = si(campi['guide tipografiche']);
  if (campi['commenti a schermo']) g.commenti = si(campi['commenti a schermo']);
  if (campi['cursore']) g.cursore = si(campi['cursore']);
  // Montaggio: beat = video a tempo di musica, senza voce né regia dell'AI (scripts/beat.mjs)
  if (/beat|tempo/.test(norm(campi.montaggio))) g.beat = true;
  // i blocchi fanno già le parole chiave enormi: "parole grandi" o "frasi" in più si sovrapporrebbero
  // (stile studiato dall'AI sul Motion, 25/10); restano i cartelli a tutto schermo
  if ((g.sottotitoli === 'blocchi' || g.sottotitoli === 'strati') && (g.tipoTitoli === 'parole' || g.tipoTitoli === 'frasi')) g.tipoTitoli = 'cartelli';
  const bn = norm(campi['bianco e nero']);
  if (bn) g.biancoNero = /sempre|tutto/.test(bn) ? 'sempre' : /^no/.test(bn) ? 'no' : /^(uno|una|un momento|1)\b/.test(bn) ? 'uno' : 'momenti';
  if (g.biancoNero === 'sempre') g.look = 'bianco e nero';
  g.vignetta = numero(campi.vignettatura, g.vignetta * 100, 0, 100) / 100;
  if (campi['effetti sonori']) g.sfx = si(campi['effetti sonori']);
  // musica: "sì" = a caso tra i brani in asset, altrimenti il nome del file da usare
  const musica = campi.musica && !/^no\b/.test(norm(campi.musica)) ? (si(campi.musica) ? '*' : campi.musica) : null;
  const volumeMusica = numero(campi['volume musica'], 12, 0, 100) / 100;
  // voce «da podcast» sulla traccia della voce (regista.mjs voceStile)
  if (/podcast|radio|piena/.test(norm(campi.voce || ''))) g.voce = 'podcast';
  // «Voce: pulita» (27/11): rumore e rimbombo via (scripts/voce-pulita.mjs)
  else if (/pulit/.test(norm(campi.voce || ''))) g.voce = 'pulita';
  // schermate animate nella fascia alta, sopra la persona (documentario verticale, 16/11)
  if (campi.schermate && !/^no\b/.test(norm(campi.schermate))) g.schermate = 'sopra';
  // colori sempre naturali, qualunque cosa dica lo stile (Denis, 25/10: "non voglio modifiche"):
  // niente look, risalto, sfocatura, vignetta né "prima e dopo". Resta solo la conversione tecnica (I-Log, S-Log3).
  // Eccezione SOLO per gli stili con «Colore su misura: sì» (Denis, 16/11, documentario verticale: «più caldo il
  // color grading, con il back leggermente più scuro»): look «caldo naturale» e risalto «naturale» (sfondo un po'
  // più scuro, niente petrolio, es. «naturale -20%»). Tutto il resto resta spento anche lì.
  if (si(campi['colore su misura'] || '')) {
    if (g.look !== 'caldo naturale') g.look = 'naturale';
    const r = norm(campi['soggetto in risalto'] || '');
    const pct = /(\d{1,2})\s*%/.exec(r);
    g.risalto = /natur/.test(r) ? 'naturale' : false;
    if (g.risalto) g.risaltoLuce = pct ? +(1 - Number(pct[1]) / 100).toFixed(2) : 0.8;
  } else {
    g.look = 'naturale';
    g.risalto = false;
  }
  g.sfoca = false;
  g.rivela = false;
  g.vignetta = 0;
  if (g.biancoNero === 'sempre') g.biancoNero = 'no';
  // niente nome Instagram nei video (Denis, 22/10: "non mi servono i miei tag"), anche se uno stile
  // su Drive lo chiede ancora (12K Quality aveva "Chiusura: @_black_den")
  g.chiusura = null;
  g.firma = null;
  return { grafica: g, testoAI: perAI.filter((r) => !/:\s*$/.test(r)).join('\n'), musica, volumeMusica };
}

// istruzioni di grafica per l'AI (sezione {{GRAFICA}} del prompt) per uno stile su misura
// `disponibili.stock`: c'è una chiave di Pixabay o Pexels (senza, l'AI non chiede B-roll di repertorio)
export function promptSuMisura(g, testoAI, disponibili = {}) {
  const righe = [`## Grafica: stile «${g.nome}» (su misura)`];
  righe.push(`- Le scritte delle parole dette (${g.apertura === 'grande' ? 'scritta d\'apertura e ' : ''}sottotitoli) le mette lo script da solo: non scriverle.`);
  if (g.apertura === 'grande') {
    righe.push('- **Apertura a lettere enormi**: la prima frase del montaggio (le prime 1–2 frasi, al massimo ~5 s) diventa una scritta a due livelli, parola per parola: le parole chiave enormi, le altre piccole in corsivo. Scegli come apertura un aggancio forte e breve, che si capisce da solo, con Denis in camera.',
      '- `enfasi` (campo in cima alla regia, accanto a `titolo`): 2–4 parole dell\'apertura da fare enormi, esattamente come le dice (es. `["STANCO", "MEZZ\'ORA"]`): i concetti, non articoli o verbi di servizio.');
  }
  if (g.sottotitoli === 'blocchi' || g.sottotitoli === 'strati') {
    righe.push(g.sottotitoli === 'strati'
      ? '- **Tutto il parlato a strati**: lo script mostra ogni parola detta, sottile e bianca, e fa ENORMI e grassissime (colorate a giro) le parole chiave che scegli tu, una sopra l\'altra.'
      : '- **Tutto il parlato a blocchi**: lo script mostra ogni parola detta, in piccolo corsivo, e fa ENORMI (colorate, con le lettere che si compongono) le parole chiave che scegli tu.',
      '- `enfasi` (campo in cima alla regia, accanto a `titolo`): le parole chiave di TUTTO il video, nell\'ordine in cui le dice: una ogni ~2–3 s di parlato (circa 20–25 al minuto). Ognuna 1–3 parole dette di fila (al massimo ~13 caratteri), copiate esattamente come le dice (es. `["DIMESSO", "I SUOI RUOLI", "CENSURATO", "45 EURO"]`): i concetti che pesano (nomi, numeri, verbi e aggettivi forti), mai articoli, preposizioni o verbi di servizio. Una parola ripetuta più volte va scritta tante volte quante deve uscire grande.');
  }
  if (g.dietro) righe.push('- Le scritte grandi passano dietro a Denis (ritaglio automatico): mettile su inquadrature dove lui è in campo, a figura intera o mezzo busto.');
  // mattoni del 13/11 (src/Mattoni.tsx)
  if (g.titoloProdotto) righe.push('- **Titolo prodotto** (campo in cima alla regia): `"titolo_prodotto": {"marca": "INSTA360", "modello": "X5", "frase": "F003", "ritardo": 0.2}`: UNA volta, quando Denis nomina il prodotto per la prima volta (di solito nei primi secondi), su un\'inquadratura dove si vede bene il prodotto e NON c\'è un altro titolo. Marca e modello esatti, come scritti sul prodotto.');
  if (g.etichette) righe.push('- **Etichette tecniche** (campo in cima alla regia): `"etichette": [{"frase": "F010", "ritardo": 0.3, "testo": "8K 360°", "sotto": "risoluzione", "x": 0.55, "y": 0.40}]`: 2–4 in tutto, quando Denis dice un dato tecnico (numero, misura, funzione) MENTRE si vede il pezzo del prodotto a cui si riferisce (B-roll o macro). `testo` = il dato, cortissimo (max ~10 caratteri, es. "0,2 S", "1/1.5\"", "IP68"); `sotto` = 1–3 parole su cosa è (facoltativo); `x`, `y` = dove si trova quel pezzo nel video verticale finale (0–1 da sinistra e dall\'alto; guardalo nei fogli provino; il centro è 0.5, 0.45). Mai due etichette a meno di 4 s, mai sul volto di Denis. Solo dati che Denis dice davvero.');
  if (g.commenta) righe.push('- **Invito a commentare** (campo in cima alla regia): `"commenta": {"parola": "X5", "riga": "CHE TI MANDO IL LINK"}`: finale a tutto schermo negli ultimi 3 s. `parola` = una parola corta (max 10 lettere) legata al prodotto, che la gente scrive nei commenti per ricevere il link (di solito il nome o il modello). Lascia gli ultimi 3 s del video su un\'inquadratura tranquilla (prodotto o Denis), senza altre scritte.');
  // mattoni del 01/12 (stile «Claude Studio», src/Mattoni.tsx). Tempi: `frase` + `dette` (la parola detta da cui parte), come la scheda editor
  if (g.primaDopo) righe.push('- **Prima e dopo affiancati** (campo in cima alla regia): `"prima_dopo": [{"frase": "F006", "dette": "<parola detta>", "sinistra": "RAW", "destra": "EDITED BY AI"}]`: 1–2 volte, per ~3 s una tendina divide il quadro a metà: a sinistra lo stesso girato GREZZO (senza scritte né grafiche), a destra il montato. Mettila quando Denis parla del montaggio, del prima e dopo o del risultato, su un momento con scritte o grafiche a schermo (sennò le due metà sono uguali). `sinistra`/`destra` = due etichette corte (max 16 caratteri). Mai nei primi 2 s né negli ultimi 3 s, mai sulla scheda editor o sulla pagina profilo.');
  if (g.guide) righe.push('- **Guide tipografiche** (campo in cima alla regia): `"guide": [{"frase": "F004", "dette": "<parola detta>", "testo": "EDIT", "scuro": false}]`: 1–3 volte, la parola chiave detta in quel momento esce enorme nel font corsivo con le linee di registro (riga di base, altezza della x) e i mirini agli angoli che si disegnano attorno. `testo` = 1 parola (max 12 lettere), quella che Denis dice. `scuro: true` = fondo scuro a tutto schermo (per le frasi-concetto), sennò sta sopra la testa. Mai insieme a un titolo, a una parola gigante o a una schermata; almeno 6 s tra una e l\'altra.');
  if (g.commenti) righe.push('- **Commenti a schermo** (campo in cima alla regia): `"commenti": {"frase": "F012", "dette": "<parola detta>", "parola": "EDIT"}`: UNA volta, ~3,5 s: in basso a sinistra arrivano uno dopo l\'altro commenti finti che scrivono tutti la `parola` (max 12 lettere) e un contatore di cuori sale. Mettilo quando Denis invita a commentare o dice cosa scrivere nei commenti (di solito a metà o verso la fine). ' + (g.commenta ? 'Mai negli ultimi 3 s (lì c\'è il finale «COMMENTA»).' : 'Mai negli ultimi 3 s.'));
  if (g.cursore) righe.push('- **Cursore** (campo in cima alla regia): `"cursore": [{"frase": "F008", "dette": "<parola detta>", "x": 0.62, "y": 0.48}]`: SOLO sulle registrazioni dello schermo e sugli screenshot: una freccia del mouse entra, va sul tasto o sulla voce di cui parla Denis e clicca (cerchio che si allarga). `x`, `y` = dove sta il tasto nel video verticale finale (0–1 da sinistra e dall\'alto; guardalo nei fogli provino). 1 clic per voce, al massimo 4 in tutto, mai sul volto di Denis.');
  if (g.titoli && g.tipoTitoli === 'frasi') {
    righe.push('- `keywords` = le FRASI FORTI: 3–5 momenti del video (dopo l\'apertura) in cui Denis dice qualcosa di forte (una promessa, un numero, una svolta del racconto, la chiusura). Ognuna ancorata alla frase in cui la dice (`frase`, `ritardo` 0–1 s), `dur` 2–3,5 s, a distanza di almeno 6 s una dall\'altra.',
      '  - Sono le SUE parole, prese dalla frase: `tag` = la parte piccola che introduce (in corsivo, 2–6 parole, es. "e la cosa che mi ha"), `word` = 1–3 parole chiave enormi (es. "STUPITO", "45 EURO"), `note` = coda piccola facoltativa (es. "più di tutto"). Mai inventare parole che non dice.',
      '  - L\'ultima può chiudere il video sulla frase finale, con `"fino_alla_fine": true`.');
  } else if (g.titoli && g.tipoTitoli === 'parole') {
    righe.push('- `keywords` = le FRASI FORTI DETTE IN GRANDE: i pezzi del parlato che reggono il video, mostrati enormi al centro una parola alla volta mentre Denis li dice (il resto del parlato lo mette lo script, piccolo in basso).',
      '  - La PRIMA è l\'aggancio, sulle primissime parole del video (es. "questa è la prima tastiera che…"). Poi i numeri e i dati, i momenti "wow", cosa cambia per chi la usa, la chiusura.',
      '  - 5–10 in tutto, una ogni 4–8 s; ognuna 2–8 parole dette di fila (al massimo ~4 s di parlato); mai due attaccate: in mezzo almeno qualche parola in piccolo.',
      '  - Ognuna: `frase` (dove la dice) e `dette` = le parole ESATTE come le dice, copiate dalla trascrizione, di seguito e nello stesso ordine (es. `"dette": "una tastiera 100%"`); `word` = le stesse parole. Lo script le aggancia da solo all\'istante in cui le dice: niente `ritardo` né `dur`.',
      '  - Sui B-roll SENZA parlato puoi mettere un\'etichetta: `elemento` (numero da 1 dell\'elemento della sequenza), `word` = 1–3 parole su cosa si vede (es. "knob del volume"), `dur` 1,5–2,5 s; al massimo una per B-roll.');
  } else if (g.titoli && g.tipoTitoli === 'cartelli') {
    righe.push('- `keywords` = 1–3 CARTELLI: scritte a tutto schermo su fondo scurito, battute a macchina, che riassumono un passaggio forte del racconto (es. "IL POLITICO PIÙ POTENTE"). Ognuno ancorato alla frase (`frase`, `ritardo` 0–1 s), `dur` 1,8–3 s, a distanza di almeno 15 s.',
      '  - `word`: 2–5 parole (max ~24 caratteri), prese da quello che dice o un riassunto fedele; `note`: seconda riga facoltativa, 1–2 parole (es. "DOPO…"). Niente `tag`, niente esito. Meglio su un B-roll (o repertorio) che sul volto.');
  } else if (g.titoli) {
    righe.push('- `keywords` = i TITOLI: 3–5 in tutto, mai la trascrizione. Ognuno ancorato a una frase usata (`frase`, `ritardo` 0–1 s; senza parlato `elemento`), `dur` 2–3,5 s.',
      '  - `word`: nome del prodotto o un dato brevissimo (max ~16 caratteri); `tag`: etichetta piccola sopra (marca o categoria, facoltativa); `note`: sottotitolo sotto, 1–4 parole (senza "// ").',
      '  - Il primo titolo è il prodotto o il tema; poi i numeri e le specifiche che Denis dice; l\'esito solo se c\'è un giudizio (vedi "L\'esito"), con `"fino_alla_fine": true`.');
  } else righe.push('- `keywords`: [] (questo stile non ha titoli; nemmeno l\'esito).');
  if (g.stacchi) {
    righe.push('- **Tagli anche dentro le frasi**: su una frase lunga puoi cambiare inquadratura a metà con `"stacco": {"dopo": "<parola>", "broll": "<id>", "da": <s>}` (oppure `"camera": "<id>"` al posto di `broll`/`da`): dopo quella parola, detta nella frase e copiata uguale, si passa a quell\'inquadratura per il resto della frase, con la voce che continua.',
      '  - Stacca sulla parola che nomina la cosa, per mostrarla in quell\'istante (es. frase sul volto "…e poi c\'è lo schermettino" → `"stacco": {"dopo": "schermettino", "broll": "<dettaglio dello schermo>", "da": 12.0}`). Il ritmo (quanto durano le inquadrature) lo dicono le indicazioni di Denis per questo stile qui sotto.',
      '  - **Raffica di dettagli**: `stacco` può essere una lista (fino a 6), in ordine di parola: quando Denis elenca cose che si vedono ("ha il display, il knob, le luci"), un dettaglio per ognuna, 0,5–1 s l\'uno (es. `"stacco": [{"dopo": "display", "broll": "C0928", "da": 3.0}, {"dopo": "knob", "broll": "C0930", "da": 8.5}]`). Ogni pezzo almeno ~0,5 s; nei B-roll a 50/60 fps puoi aggiungere `"lento": true` al singolo stacco.');
  }
  if (g.fumo) righe.push(`- **Transizioni ${g.transizione === 'sfocata' ? 'sfocate' : g.transizione === 'pellicola' ? 'a pellicola bruciata' : 'a fumo'}**: \`"fumo": true\` sull'elemento della sequenza dove la scena cambia davvero (dal volto a un B-roll o al repertorio e ritorno, o quando cambia argomento): ${g.transizione === 'sfocata' ? 'l\'immagine si sfoca con una scia veloce sul taglio' : 'una nuvola copre il taglio'}. 2–5 in un video di un minuto, almeno 8 s una dall'altra, mai sul primo elemento.`);
  const libreria = (disponibili.libreria || []).slice(0, 120);
  if (g.stock && (disponibili.stock || libreria.length)) {
    righe.push(disponibili.stock
      ? '- **B-roll di repertorio**: su un elemento con `frase` puoi mettere `"stock": "<ricerca in inglese, 2–4 parole>"` al posto di `camera`/`broll`: lo script cerca un video di repertorio e lo mostra a tutto schermo mentre Denis parla. La ricerca descrive una cosa concreta che si vede e illustra quello che dice in quel momento (es. "server room lights", "crowd protest street", "old tv static", "money counting hands"), niente nomi di persone o marchi.'
      : '- **B-roll di repertorio**: su un elemento con `frase` puoi mettere `"stock": "<nome di un file qui sotto>"` al posto di `camera`/`broll`: lo script mostra quel video a tutto schermo mentre Denis parla. Solo se illustra davvero quello che dice.',
      ...(libreria.length ? [`  - **Prima la libreria di Denis** (video e foto suoi, il nome dice cosa si vede): se uno illustra la frase, scrivi il suo nome esatto, es. \`"stock": "${libreria[0]}"\`.${disponibili.stock ? ' Solo se nessuno va bene, una ricerca in inglese.' : ''} Nomi: ${libreria.join(', ')}.`] : []),
      '  - Circa uno ogni 10–15 s, su frasi da 1,5 a 6 s; mai l\'aggancio né la chiusura (lì il volto), mai due di fila; stessa ricerca su due frasi = stesso video, pezzi diversi. Se non trova niente resta l\'inquadratura normale.');
  }
  if (g.cornice === 'reazione') {
    righe.push('- **Stile reazione**: Denis risponde a un altro creator. Le sue clip (Sorgenti: CLIP DI UN ALTRO) entrano in una scheda inclinata in alto, dietro a Denis: `"inserto": "<id>", "inserto_da": <secondo della clip>` sulla frase in cui Denis la presenta, la cita o la commenta. Il pezzo giusto lo scegli dal testo della clip (cosa dice e quando): quando Denis dice "lui dice che…", mostra il momento in cui lo dice.',
      '  - Le clip CON LA SUA VOCE si sentono sotto la voce di Denis: mettile dove serve sentire le sue parole (le frasi che Denis riprende o smentisce), con `inserto_da` all\'inizio di quella frase della clip.',
      '  - Le clip si alternano spesso (una ogni 5–15 s di discorso, la stessa clip anche più volte su pezzi diversi): il video è un botta e risposta. La COPERTINA va sull\'aggancio, la prima frase.',
      '  - `"zoom": true` sull\'elemento: la clip è ingrandita sulla faccia (per sottolineare un\'espressione o una frase assurda), al massimo 2–3 volte.',
      '  - Screenshot di testi, leggi, articoli, profili e commenti (immagini verticali): `"inserto": "<id>"` con `"telefono": true` per mostrarli dentro un telefono.',
      '- `schede` (campo in cima alla regia, accanto a `keywords`): 2–5 SCHEDE INFORMATIVE di vetro scuro sui passaggi in cui Denis spiega leggi, numeri o fatti (es. cosa dice la legge sul volto coperto, i dati sulla violenza di genere, la libertà di culto). Ognuna: `{"frase": "F012", "dur": 5, "titolo": "QUADRO NORMATIVO & LEGALE", "colore": "blu", "sezioni": [{"titolo": "1. Cosa dice la legge", "testo": "…"}], "sintesi": "…"}`.',
      '  - `colore`: rosso (avvisi, conseguenze), blu (leggi e norme), verde (dati, ricerche), giallo (contesto), viola (social). Titolo in maiuscolo, 2–4 parole. 2–4 sezioni brevi (1–2 frasi ciascuna), `sintesi` in una frase.',
      '  - Il contenuto viene SOLO da quello che Denis dice nel video e da fatti certi e generali: niente numeri, articoli di legge o date che Denis non dice e di cui non sei sicuro. Meglio una scheda in meno che un dato inventato.',
      '  - Mai due schede a meno di 15 s una dall\'altra; mai sopra una clip con la voce dell\'altro.');
  }
  if (g.paginaProfilo) righe.push(
    '- **Pagina profilo social**: campo `pagina_profilo` in cima alla regia (accanto a `keywords`): una lista di UN solo `{"frase": "F004", "dette": "<parola detta>"}`. Per circa 2,4 secondi il video diventa la miniatura di una pagina profilo social finta (foto, numeri, griglia) e poi torna a tutto schermo. Mettila entro i primi 6 secondi, dopo la frase d\'apertura, su una frase che compare davvero nella `sequenza` (se la frase non è nel montaggio la pagina salta); mai insieme a un\'icona, a una scheda editor o a una parola gigante.');
  if (g.paroleMedie && g.sottotitoli === 'strati') righe.push(
    '- **Parole medie**: campo `enfasi_media` in cima alla regia (accanto a `enfasi`): una lista di parole singole (come le dice, max ~14 lettere) che escono un po\' più grosse e in grassetto, senza essere giganti: una ogni ~3 secondi di parlato (circa 15–20 al minuto), diverse da quelle di `enfasi` (esempi: «soldi», «sponsor», «albero»). Sono i sostantivi e i verbi che pesano, mai articoli o preposizioni.');
  if (g.schedaEditor) righe.push(
    '- **Scheda da editor**: campo `scheda_editor` in cima alla regia (accanto a `keywords`): una lista di `{"frase": "F010", "dette": "<parola detta>"}`. Per circa 2,5 secondi il video si rimpicciolisce dentro una finestra bianca da programma di montaggio (strumenti a sinistra, timeline sotto) e poi torna a tutto schermo.',
    '  - 1 o 2 in tutto il video, su frasi che compaiono davvero nella `sequenza`, almeno 8 secondi una dall\'altra, mai nei primi 2 secondi né alla fine; falla su un cambio di argomento o su una frase sul montaggio, il lavoro, il metodo. Non mettere nello stesso momento un inserto, un\'icona o una parola gigante.');
  if (g.iconeConcetto) righe.push(
    `- **Icone di concetto**: campo \`icone_concetto\` in cima alla regia (accanto a \`keywords\`): una lista di \`{"frase": "F012", "icona": "<nome>", "dette": "<parola detta>", "lato": "destra"}\`. Un quadratino bianco con una piccola icona entra a «pop» vicino alle mani sulla parola che nomina la cosa. Scegli frasi che compaiono davvero nella \`sequenza\` (quelle tolte dal montaggio fanno saltare l'icona). Nomi ammessi (solo questi): ${NOMI_ICONE.join(', ')}.`,
    '  - Poche: 3–5 in tutto il video, almeno 3 secondi una dall\'altra, solo quando Denis nomina una cosa concreta che l\'icona rappresenta (una corsa, un diamante, un messaggio…); mai una per ogni frase. `dette` = la parola precisa. `lato`: `destra` o `sinistra`, alternali.');
  if (g.cornice === 'laterale') righe.push('- **Inserti piccoli di lato** (foto, schermate, B-roll come `inserto`): una scheda piccola e inclinata accanto a Denis, mai sopra di lui. Pochi: al massimo uno ogni 10 s (2–3 in 30 s), ognuno su una frase da 1,5–3 s che nomina proprio quella cosa. Lo script toglie quelli in più.');
  if (g.cornice === 'tv') righe.push('- Gli inserti compaiono dentro un televisore anni \'70 (barre colorate all\'accensione): perfetti per filmati, schermate e foto di cui Denis parla.');
  // 📱 documentario verticale (16/11): schermate animate nella fascia alta, sopra la testa (src/SchermateSopra.tsx)
  if (g.schermate === 'sopra') righe.push(
    '- **Schermate sopra la testa** (la parte principale dello stile): Denis parla nella metà bassa; nella fascia alta, sopra la sua testa, compaiono schermate animate pulite. Campo `schermate` in cima alla regia (accanto a `keywords`): una lista di `{"frase": "F012", "ritardo": 0.2, "dur": 3, "tipo": "...", ...}`, ognuna ancorata a una frase usata nel montaggio (`ritardo` = secondi dopo l\'inizio della frase). Ritmo: una schermata ogni 2–4 s, quasi sempre una in scena, mai due insieme; l\'ultima frase (la chiusura) senza schermata. SOLO questi tipi:',
    '  - `chat`: la chat di Claude (o dell\'AI che Denis nomina). `{"tipo": "chat", "titolo": "Claude", "testo": "<quello che Denis dice di scrivere, con le sue parole>", "risposta": "<1–2 frasi brevi di risposta, vere e coerenti, max ~200 caratteri>"}`. Sulla frase in cui dice di chiedere o scrivere qualcosa all\'AI. `dur` 4–6.',
    '  - `terminale`: comandi che si battono da soli. `{"tipo": "terminale", "titolo": "Claude Code", "voci": ["<comando 1>", "<comando 2>"]}` (1–4 righe; solo comandi veri, dal brief o detti da Denis, mai inventati). Quando parla di installare o di un comando. `dur` 3–5.',
    '  - `numeri`: dati enormi, uno sotto l\'altro. `{"tipo": "numeri", "titolo": "<2–3 parole>", "voci": ["300+ skill", "70+ agenti", "gratis"]}` (2–4 voci: numero + parola). Quando dice numeri o quantità. `dur` 2,5–4.',
    '  - `titolo`: scritta grande, la parola chiave tra asterischi finisce nel riquadro arancio. `{"tipo": "titolo", "titolo": "<riga piccola, facoltativa>", "testo": "LA *GOD MODE* DI CLAUDE"}` (max ~28 caratteri). Per il gancio e per i concetti forti. `dur` 2–3.',
    '  - `repo`: scheda di GitHub. `{"tipo": "repo", "titolo": "<utente / progetto>", "testo": "<descrizione breve>", "voci": ["gratis", "MIT"]}`. Quando nomina un progetto su GitHub. `dur` 2,5–4.',
    '  - `immagine`: una foto della cartella (`media`: id o nome del file, vedi immagini). `{"tipo": "immagine", "titolo": "<didascalia breve>", "media": ["IMG_1234"]}`. `dur` 2–3.',
    '  - `lista`: voci che entrano una alla volta, ognuna col suo contatore che sale. `{"tipo": "lista", "titolo": "<2–3 parole>", "voci": ["300 skill", "74 agenti", "27 azioni"]}` (2–4 voci, numero + parola). Quando elenca più quantità di fila: più ricca di `numeri`. `dur` 3–4,5.',
    '  - `primadopo`: confronto con barra che cresce e badge ×N. `{"tipo": "primadopo", "titolo": "<cosa misura>", "voci": ["<prima, es. 100>", "<dopo, es. 1000>"]}`. Quando dice «da X a Y», «prima… ora…». `dur` 3–4.',
    '  - `logo`: un logo o una foto della cartella in 3D con riflesso, nome sotto. `{"tipo": "logo", "titolo": "<nome>", "testo": "<2–5 parole, facoltativo>", "media": ["logo-ecc"]}`. Quando nomina un prodotto, un marchio o un sito di cui c\'è il logo tra le immagini. `dur` 2–3.',
    '  - `parola`: la parola del gancio esplode al centro della fascia, con scintille. `{"tipo": "parola", "titolo": "<riga piccola, facoltativa>", "testo": "*GOD MODE*"}` (1–3 parole, quella forte tra asterischi). Solo nei primi 2 s o sulla frase più forte, al massimo 2 volte. `dur` 1,5–2,5.',
    '- Nelle schermate: parole di Denis e fatti veri, niente numeri o nomi inventati (i dati veri, se ci sono, sono nel brief e vincono). Se la trascrizione ha sbagliato un nome (es. «Cloud» per «Claude», «Digit Hub» per «GitHub»), scrivi il nome giusto.',
    ...(g.sulPetto ? [] : ['- `keywords`: [] (le schermate prendono il posto delle scritte grandi).']));
  // Elaborato (28/11, Denis: «informativo e intrattenente, meno statico», parla a ripresa unica): schermate informative sopra la testa, più piccole
  // e più rade di Ultron; le parole grandi dietro la testa (`enfasi`) restano
  if (g.schermate === 'sopra' && g.sulPetto) righe.push(
    '- **Schermate informative (Elaborato)**: Denis parla in una ripresa unica e il video deve informare e intrattenere, mai statico. Una schermata ogni 6–9 s circa (la persona resta protagonista), mai due insieme, mai nei primi 2,5 s, mai sulla pagina profilo o sulla scheda editor, mai sulla chiusura. Scegli il tipo da QUELLO CHE DENIS DICE: un dato o un numero detto → `numeri` o `lista`; un confronto («da X a Y», «prima… ora…») → `primadopo`; un nome (persona, luogo, organizzazione, prodotto, legge) → `titolo` con il nome e `titolo` piccolo che dice cos\'è, usando SOLO quello che Denis dice; un\'idea da far ricordare → `parola`; un\'azione al computer → `chat` o `terminale`; una foto o un logo della cartella → `immagine` o `logo`. Almeno 4 tipi diversi, `dur` 2,5–4. Niente fatti, numeri o date che Denis non ha detto (se serve un\'informazione che non c\'è, non fare la schermata).',
    '- Le parole grandi dietro la testa restano: continua a scegliere `enfasi` come da indicazioni (le schermate si aggiungono, non le sostituiscono).');
  // ✨ Ultron 2 (18/11, Denis: «scarno, mi aspettavo motion graphic migliori e più elaborate»): più fitte e varie,
  // più uno spazio «animazione» che dopo il render riempie l'animazione scritta da Claude (scripts/ultron.mjs)
  if (g.schermate === 'sopra' && /motion\s*graphics?\s*:\s*s[iì](?!\p{L})/iu.test(testoAI)) righe.push(
    '- **Motion graphic (Ultron)**: il video deve sembrare montato da un motion designer. Una schermata ogni 2–3 s, SEMPRE una in scena (dal primo secondo all\'ultima frase esclusa), mai lo stesso tipo due volte di fila, almeno 5 tipi diversi nel video. Preferisci i tipi ricchi (`lista`, `primadopo`, `logo`, `chat`, `terminale`) alle scritte; usa tutte le foto e i loghi utili della cartella.',
    '  - `animazione`: UNA (al massimo due nei video oltre 40 s) animazione speciale disegnata apposta, sul momento più visivo. `{"tipo": "animazione", "dur": 3.5, "testo": "<2–4 parole, di riserva>", "prompt": "<in italiano: cosa si vede e come si muove, oggetti, colori, 3–4 s, niente testo lungo, niente loghi di marchi>"}`. Qui il render lascia la fascia vuota: la riempie un\'animazione fatta dopo. `dur` 3–4.',
    // 01/12, Denis: «una grafica creata da zero a schermo intero… non forzata, ma se dico che più mandarini si raccolgono meno ne restano, farlo diventare un grafico»
    '  - **A schermo intero** (`"intero": true` su un\'`animazione`): quando Denis spiega un concetto che si può DISEGNARE (una quantità che cresce o cala, causa → effetto, un processo a passi, un confronto di numeri detti), l\'animazione diventa una scena a tutto schermo creata da zero, con uno sfondo e un movimento tutti suoi (grafico che cresce, oggetti che si spostano, schema che si costruisce); la voce continua sotto. Il `prompt` descrive la scena come la farebbe un motion designer: cosa si vede, come si muove, i numeri SOLO se Denis li dice. Al massimo UNA (due nei video oltre 40 s), `dur` 3–5, mai nei primi 2,5 s né sulla chiusura, mai insieme a un\'altra schermata. Mai forzata: se nessuna frase si presta, non metterla.');
  if (g.biancoNero === 'uno') righe.push('- **Bianco e nero**: UN SOLO momento in tutto il video, breve (1–3 s): `"bn": true` su un solo elemento della sequenza, su un passaggio di racconto o riflessione. Mai sul volto che dà un dato o sul prodotto. Lo script tiene solo il primo.');
  if (g.biancoNero === 'momenti') righe.push('- **Bianco e nero**: metti `"bn": true` sugli elementi della sequenza che raccontano (ricordi, riflessioni, B-roll d\'atmosfera), circa un terzo; il volto che parla al presente e il prodotto restano a colori.');
  righe.push('- `flickers`: []. `tavola`: "". `soggetto`: nome breve del prodotto o del tema. `sponsor`: null (se il brief cita uno sponsor, mettilo come titolo, se lo stile ha i titoli).');
  if (testoAI.trim()) righe.push('', `### Indicazioni di Denis per questo stile (stile.txt)`, ...testoAI.trim().split('\n').map((r) => `- ${r}`),
    '(Queste indicazioni valgono più delle regole generali sulle inquadrature, ma non di quelle sul racconto.)');
  return righe.join('\n');
}
