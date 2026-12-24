// 🛍 Editoriale Shop: quali pagine si fanno, con quali foto, e come si disegnano (1080×1920, misure in design.ts).
// Una pagina esiste solo se ha dati veri da mostrare; una foto compare una volta sola; i titoli parlano del prodotto.
import fs from 'node:fs';
import path from 'node:path';
import { COLORI, DATI_SCHEDA_MIN, PILL_NON_PROVATO, RIGA_CARRELLO, SHOP, SLIDE_SHOP, conAccento, enfasiHtml, titoloOro } from './design.ts';
import { adatta, carica, cssBase, documento, esc, fotoHtml, taglioInPagina, testataHtml } from './pagina.mjs';
import { preparaImmagini } from './foto.mjs';
import { apriBrowser } from './render.mjs';
import { analizzaFoto, confiniSuperati, coppieSimili, motivoMisure } from './immagini.mjs';
import { campiShop, controlloFoto, nuovoQa, qaPagina, qaTesti } from './qa.mjs';
import { sovrapposizione } from './scrittura.mjs';

export const MANCA_FOTO = 'manca foto prodotto';

// il marchio è solo itsblackden: «.blackden», «@blackden», «blackden» diventano itsblackden (la @ resta)
export const marchio = (s) => String(s ?? '').replace(/(^|[^\p{L}\p{N}_@.])([@.]?)blackden\b/giu, (m, a, p) => `${a}${p === '@' ? '@' : ''}itsblackden`);
const pulito = (s) => marchio(String(s ?? '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/\s{2,}/g, ' ').trim());
export const fmtStelle = (n) => String(n).replace('.', ',');
const fmtRec = (n) => new Intl.NumberFormat('it-IT', { useGrouping: 'always' }).format(n);

// ── foto → pagine ────────────────────────────────────────────────────────────
const PIENA = { copertina: { x: 0, y: 0, w: SHOP.w, h: SHOP.foto.copertina }, prodotto: { x: 0, y: 0, w: SHOP.w, h: SHOP.foto.prodotto }, perChi: { x: 0, y: SHOP.foto.perChiY0, w: SHOP.w, h: SHOP.h - SHOP.foto.perChiY0 } };
// foto di catalogo (fondo uniforme): il prodotto intero su un riquadro del suo stesso fondo, sotto l'header
const RIQUADRO = { copertina: { x: SHOP.x0, y: SHOP.y0, w: SHOP.x1 - SHOP.x0, h: SHOP.foto.copertina - SHOP.y0 }, prodotto: { x: SHOP.x0, y: SHOP.y0, w: SHOP.x1 - SHOP.x0, h: SHOP.foto.prodotto - SHOP.y0 }, perChi: { x: SHOP.x0, y: SHOP.foto.perChiY0, w: SHOP.x1 - SHOP.x0, h: SHOP.y1 - SHOP.foto.perChiY0 } };
const HEADER = [{ x: SHOP.x0, y: SHOP.testa, w: 340, h: 32 }, { x: SHOP.x1 - 90, y: SHOP.testa, w: 90, h: 32 }];

export const MARGINE_SOTTO = 0.03; // frazione dell'altezza della foto
const conMargine = ([x, y, w, h]) => [x, y, w, Math.min(h + MARGINE_SOTTO, 1 - y)];
const ALTEZZE_PRODOTTO = [SHOP.foto.prodotto, (SHOP.foto.prodotto + SHOP.foto.prodottoMax) / 2, SHOP.foto.prodottoMax];

/** Il posto di una foto in un tipo di pagina, o null se lì taglierebbe un volto o il prodotto. */
export function postoFoto(f, tipo) {
  const a = f.analisi;
  if (!a) return null;
  if (a.bordo?.uniforme >= 0.9 && !a.volti.length) {
    const box = RIQUADRO[tipo], [bx, by, bw, bh] = a.bordo.dentro || [0, 0, 1, 1]; // si inquadra il prodotto, non il bianco attorno
    const k = Math.min((box.w * 0.88) / (bw * a.w), (box.h * 0.88) / (bh * a.h), 2);
    const w = box.w / (a.w * k), h = box.h / (a.h * k);
    return { immagine: f.immagine, pulita: f.pulita === true, video: f.video === true, box, taglio: { x: bx + (bw - w) / 2, y: by + (bh - h) / 2, w, h, scala: +k.toFixed(3) }, riquadri: [], colore: `rgb(${a.bordo.colore.join(',')})`, catalogo: true };
  }
  // senza volto e senza il riquadro del prodotto non si sa che cosa non tagliare
  if (!a.volti.length && !f.prodotto) return null;
  if (tipo === 'prodotto' && f.prodotto) {
    // il riquadro di Gemini è spesso un po' corto: sotto si tiene un margine, e se non basta la foto scende fino a prodottoMax (prova del 23/12: angolo tagliato)
    const tieni = [conMargine(f.prodotto)];
    for (const h of ALTEZZE_PRODOTTO) {
      const box = { ...PIENA.prodotto, h }, t = taglioInPagina(a, box, HEADER, { tieni, testa: 120, libera: 0 });
      if (t) return { immagine: f.immagine, pulita: f.pulita === true, video: f.video === true, box, ...t };
    }
    return null;
  }
  const t = taglioInPagina(a, PIENA[tipo], tipo === 'perChi' ? [] : HEADER, { tieni: f.prodotto ? [f.prodotto] : [], testa: tipo === 'perChi' ? 0 : 120, libera: tipo === 'copertina' ? SHOP.y0 : 0 });
  return t && { immagine: f.immagine, pulita: f.pulita === true, video: f.video === true, box: PIENA[tipo], ...t };
}

// pagina 2 quando il prodotto è troppo alto per la tutta larghezza (Denis, 24/12): la foto, mai deformata, al centro di un pannello pieno fra y 340 e y 1060.
// Le larghezze si provano dalla più grande; sotto i 540 px sarebbe un francobollo e la foto si scarta.
const PANNELLO = { x: SHOP.x0, y: 340, w: SHOP.x1 - SHOP.x0, h: 720 };
const LARGHEZZE_PANNELLO = [PANNELLO.w, 700, 620, 540];
export function postoPannello(f) {
  if (!f.analisi || !f.prodotto) return null;
  for (const w of LARGHEZZE_PANNELLO) {
    const box = { ...PANNELLO, x: PANNELLO.x + (PANNELLO.w - w) / 2, w }, t = taglioInPagina(f.analisi, box, [], { tieni: [conMargine(f.prodotto)] });
    if (t) return { immagine: f.immagine, pulita: f.pulita === true, video: f.video === true, box, pannello: PANNELLO, ...t };
  }
  return null;
}

// La copertina, in ordine di scelta (Denis, 23/12). «solo volto» vuole il prodotto a pagina 2.
const SCELTE = [
  { nome: 'volto e prodotto', va: (f) => f.analisi?.volti.length && f.prodotto, foto: (f) => f },
  { nome: 'prodotto senza volto', va: (f) => !f.analisi?.volti.length, foto: (f) => f },
  { nome: 'solo volto', va: (f) => f.analisi?.volti.length, foto: (f) => ({ ...f, prodotto: null }) },
];
const perche = (f, tipo) => (f.analisi ? confiniSuperati(f.analisi, tipo === 'prodotto' ? { ...PIENA.prodotto, h: SHOP.foto.prodottoMax } : PIENA[tipo], { tieni: f.prodotto ? [tipo === 'prodotto' ? conMargine(f.prodotto) : f.prodotto] : [], libera: tipo === 'copertina' ? SHOP.y0 : PIENA[tipo].y }).join(', ') : 'foto non misurata');

/**
 * Le foto pulite, in ordine di preferenza → { copertina, prodotto, perChi }. Ogni foto si usa una volta, e mai due simili.
 * Copertina: solo da un video di Denis (`video`), mai un ritaglio di schermata. Una sola foto: solo copertina.
 * Nessuna copertina, o solo il volto senza una foto del prodotto: errore, prima di qualsiasi render.
 * `diario` riceve una riga per ogni foto scartata, col confine superato. Mai nomi o testi: va nel log pubblico.
 */
export function assegnaFoto(foto, diario = []) {
  const posti = {}, usate = [], scrivi = (f, r) => diario.push(`${f.nome || `foto ${foto.indexOf(f) + 1}`}: ${r}`);
  const libera = (f) => !usate.some((u) => u === f || u.immagine === f.immagine || u.simili?.includes(f.immagine) || f.simili?.includes(u.immagine));
  const girato = foto.filter((f) => f.video === true);
  for (const f of foto) if (!f.video) scrivi(f, 'mai in copertina, non viene dai tuoi video');
  for (const s of SCELTE) {
    for (const f of girato.filter(s.va)) {
      const p = postoFoto(s.foto(f), 'copertina');
      if (!p) { scrivi(f, `copertina «${s.nome}» no: ${perche(s.foto(f), 'copertina')}`); continue; }
      posti.copertina = { ...p, scelta: s.nome };
      usate.push(f);
      scrivi(f, `in copertina, «${s.nome}»`);
      break;
    }
    if (posti.copertina) break;
  }
  if (!posti.copertina) throw new Error(foto.length ? `${MANCA_FOTO}: ${girato.length ? `nessuno dei ${girato.length} fotogrammi puliti regge la copertina` : 'nessun fotogramma pulito dai video per la copertina'}` : MANCA_FOTO);
  // dentro il carosello prima le foto senza volto: sono quelle fatte per mostrare il prodotto
  const dentro = [...foto.filter((f) => !f.analisi?.volti.length), ...foto.filter((f) => f.analisi?.volti.length)];
  for (const tipo of ['prodotto', 'perChi']) {
    for (const f of dentro) {
      if (usate.includes(f)) continue;
      if (!libera(f)) { if (tipo === 'prodotto') scrivi(f, 'quasi uguale a una foto già usata'); continue; }
      const p = !f.prodotto && f.analisi?.volti.length ? null : postoFoto(f, tipo); // dentro il carosello serve il prodotto, non un altro volto
      if (p) { posti[tipo] = p; usate.push(f); scrivi(f, `a pagina «${tipo}»`); break; }
      scrivi(f, `pagina «${tipo}» no: ${!f.prodotto && f.analisi?.volti.length ? 'il prodotto non si vede intero' : perche(f, tipo)}`);
    }
  }
  // nessuna regge la tutta larghezza: la prima che sta intera nel pannello (anche quella finita a «perChi»: il prodotto viene prima)
  if (!posti.prodotto) {
    for (const f of dentro) {
      const mia = posti.perChi?.immagine === f.immagine;
      if ((usate.includes(f) && !mia) || (!mia && !libera(f)) || (!f.prodotto && f.analisi?.volti.length)) continue;
      const p = postoPannello(f);
      if (!p) { scrivi(f, 'pannello di pagina 2 no: il prodotto non sta intero nemmeno a 540 px di larghezza'); continue; }
      posti.prodotto = p; if (mia) delete posti.perChi; else usate.push(f);
      scrivi(f, `a pagina «prodotto» nel pannello, larga ${p.box.w} px`);
      break;
    }
  }
  if (posti.copertina.scelta === 'solo volto' && !posti.prodotto) throw new Error(`${MANCA_FOTO}: in copertina c'è solo il volto e non resta una foto valida per pagina 2`);
  return posti;
}

// ── dati → pagine ────────────────────────────────────────────────────────────
// «a chi conviene e a chi no» due volte: se verdetto e «per chi» dicono entrambi a chi sì e a chi no, o si somigliano, resta solo il verdetto
const DOPPIO = /(?<![\p{L}])(?:a|per) chi(?![\p{L}])/iu;
export const ripeteVerdetto = (s) => Boolean(s.perChi && s.verdetto) && ((DOPPIO.test(s.perChi) && DOPPIO.test(s.verdetto)) || sovrapposizione(s.perChi, s.verdetto, 3) >= 0.35);
const haVoti = (s) => s.stelle !== null && s.stelle !== undefined;
/** Le pagine da fare, in ordine: ognuna solo se ha dati veri (pura). `posti` da assegnaFoto. */
export function slideShop(s, posti = {}) {
  if (!posti.copertina) throw new Error(MANCA_FOTO);
  const out = [{ tipo: 'copertina', foto: posti.copertina }];
  const paginaProdotto = Boolean(posti.prodotto && s.descrizione);
  if (posti.copertina.scelta === 'solo volto' && !paginaProdotto) throw new Error(`${MANCA_FOTO}: in copertina c'è solo il volto e manca la pagina del prodotto`);
  if (paginaProdotto) out.push({ tipo: 'prodotto', foto: posti.prodotto });
  const paginaPrezzo = Boolean(s.prezzo && (s.sconto || s.prezzoBarrato || haVoti(s)));
  const paginaPro = Boolean(s.pro?.length && s.contro?.length && s.fonteGiudizi?.length);
  // il prezzo da solo non fa una pagina: è una riga della scheda, o sta in testa ai pro e contro
  const dati = [...(s.dati || [])];
  const paginaScheda = dati.length + (s.prezzo && !paginaPrezzo ? 1 : 0) >= DATI_SCHEDA_MIN;
  if (paginaScheda) out.push({ tipo: 'scheda', dati: s.prezzo && !paginaPrezzo ? [...dati, { etichetta: 'Prezzo', valore: s.prezzo }] : dati, conDescrizione: !paginaProdotto && Boolean(s.descrizione) });
  if (paginaPrezzo) out.push({ tipo: 'prezzo' });
  if (paginaPro) out.push({ tipo: 'proContro', prezzo: !paginaPrezzo && !paginaScheda ? s.prezzo || '' : '' });
  const paginaPerChi = Boolean(s.perChi && posti.perChi && out.length < SLIDE_SHOP.max - 1);
  if (paginaPerChi) out.push({ tipo: 'perChi', foto: posti.perChi });
  out.push({ tipo: s.provaDenis ? 'verdetto' : 'inBreve', perChi: paginaPerChi || ripeteVerdetto(s) ? '' : s.perChi || '' });
  if (out.length < SLIDE_SHOP.min) throw new Error(`dati insufficienti: solo ${out.length} pagine, ne servono almeno ${SLIDE_SHOP.min}`);
  return out;
}

/** Un prezzo dentro un giudizio invecchia: gli si mette accanto il giorno delle schermate («75,99 € al 9/12/2026»). `giorno` = AAAA-MM-GG. */
export function conData(testo, prezzo, giorno) {
  const n = /\d+(?:[.,]\d+)*/.exec(prezzo || '')?.[0].replace(/\./g, '\\.'), [a, m, g] = String(giorno || '').split('-').map(Number);
  if (!n || !g || /\d{1,2}\/\d{1,2}/.test(testo)) return testo;
  return testo.replace(new RegExp(`€\\s?${n}(?![\\d]|[.,]\\d)|(?<![\\d.,])${n}\\s?(?:€|euro(?!\\p{L}))`, 'iu'), (x) => `${x} ${[8, 11].includes(g) ? "all'" : 'al '}${g}/${m}/${a}`);
}

// ── HTML ─────────────────────────────────────────────────────────────────────
export function cssShop() {
  const c = COLORI, G = SHOP;
  return `${cssBase(G)}
.sotto-foto{top:var(--da)}
.pannello{position:absolute;z-index:0;background:${c.superficie}}
.contenuto.pieno.aperta{justify-content:space-between}
.nome{font-size:34px;line-height:44px;font-weight:600;color:${c.corpo};margin-top:24px}
.pill{align-self:flex-start;background:${c.superficie};color:${c.corpo};font-size:26px;line-height:32px;font-weight:500;padding:12px 20px;border-radius:26px;margin-top:28px}
.contenuto > .pill:first-child,.contenuto > div > .pill:first-child{margin:0 0 32px;display:inline-block}
.righe{flex:1;display:flex;flex-direction:column;gap:12px;margin-top:40px}
.riga-dato{flex:1;max-height:200px;min-height:92px;background:${c.superficie};border-radius:4px;padding:14px 32px;display:flex;align-items:center;justify-content:space-between;gap:28px}
.riga-dato span{font-size:32px;line-height:40px;color:${c.secondario};flex:0 1 auto}
.riga-dato b{line-height:1.14;font-weight:700;color:${c.testo};text-align:right;max-width:64%}
.s-prezzo .numero{margin-top:36px}
.giudizi{display:flex;flex-direction:column;gap:16px;margin-top:40px}
.giudizi .blocco{padding:40px 36px}
.blocco h3{font-size:30px;line-height:38px;font-weight:600;color:${c.secondario};margin-bottom:18px}
.blocco ul{list-style:none;display:flex;flex-direction:column;gap:24px}
.voce{display:flex;gap:20px;font-size:42px;line-height:54px;color:${c.testo}}
.voce i{font-style:normal;font-weight:700;width:26px;flex-shrink:0;color:${c.secondario}}
.pro .voce i{color:${c.accento}}
.nota{font-size:28px;line-height:38px;color:${c.secondario};margin-top:24px}
.chiude .blocco{margin-top:44px}
.chiude .blocco .testo{margin:0}
.catalogo .foto{border-radius:4px}`;
}

function corpoShop(slide, s) {
  const T = SHOP.titolo, t = s.titoli || {};
  const titolo = (testo, max = T.interno, righe = T.righe) => `<h1 class="titolo" ${adatta(max, T.min, righe)}>${titoloOro(pulito(testo || s.nomePulito), slide.tipo === 'copertina' ? conAccento(pulito(testo || s.nomePulito), s.evidenzia) : s.evidenzia)}</h1>`;
  const par = (x, tit = '') => (x ? `<p class="testo">${enfasiHtml(pulito(x), tit)}</p>` : '');
  const riga = (e, v) => `<div class="riga-dato"><span>${esc(pulito(e))}</span><b class="valore" ${adatta(42, 30, 3)}>${esc(pulito(v))}</b></div>`;
  const pill = s.provaDenis ? '' : `<div class="pill">${PILL_NON_PROVATO}</div>`;
  const sotto = (y, dentro) => `<div class="contenuto sotto-foto" style="--da:${y + 40}px" data-alto="${SHOP.y1 - y - 40}">${dentro}</div>`;
  const pieno = (dentro, classe = '') => `<div class="contenuto pieno ${classe}">${dentro}</div>`;
  switch (slide.tipo) {
    case 'copertina':
      return sotto(SHOP.foto.copertina, `${titolo(s.gancio, T.copertina)}<div class="nome">${esc(pulito(s.nomePulito))}</div>${pill}`);
    case 'prodotto':
      return sotto(slide.foto.box.y + slide.foto.box.h, `${titolo(t.prodotto, T.interno, 2)}${par(s.descrizione, t.prodotto)}`);
    case 'scheda':
      return pieno(`${titolo(t.scheda, T.interno, 2)}${slide.conDescrizione ? par(s.descrizione, t.scheda) : ''}<div class="righe">${slide.dati.map((d) => riga(d.etichetta, d.valore)).join('')}</div>`);
    case 'prezzo': {
      const voci = [s.prezzoBarrato && ['Prezzo pieno', s.prezzoBarrato], s.sconto && ['Sconto', s.sconto], haVoti(s) && ['Voto medio', `${fmtStelle(s.stelle)} su 5`], haVoti(s) && s.recensioni && ['Recensioni', fmtRec(s.recensioni)]].filter(Boolean);
      return pieno(`${titolo(t.prezzo, T.interno, 2)}<div class="numero" ${adatta(SHOP.numero.max, SHOP.numero.min, 1)}>${esc(s.prezzo)}</div><div class="righe">${voci.map(([e, v]) => riga(e, v)).join('')}</div>`);
    }
    case 'proContro': {
      const blocco = (cls, nome, segno, voci) => `<div class="blocco ${cls}"><h3>${nome}</h3><ul>${voci.map((v) => `<li class="voce"><i>${segno}</i><span>${esc(pulito(conData(v, s.prezzo, s.prezzoDel)).replace(/\*+/g, ''))}</span></li>`).join('')}</ul></div>`;
      const nomi = { recensioni: 'recensioni', dati: 'dati della scheda', nota: 'prova di Denis' };
      const fonti = s.fonteGiudizi.map((f) => nomi[f]).filter(Boolean);
      return pieno(`${titolo(t.proContro, T.interno, 2)}${slide.prezzo ? `<div class="nome">${esc(slide.prezzo)}</div>` : ''}<div class="giudizi">${blocco('pro', 'Pro', '+', s.pro)}${blocco('contro', 'Contro', '–', s.contro)}</div><div class="nota">Fonte: ${esc(fonti.join(', '))}</div>`);
    }
    case 'perChi':
      return `<div class="contenuto alto" data-alto="${SHOP.foto.perChiY0 - SHOP.y0 - 40}">${titolo(t.perChi)}${par(s.perChi, t.perChi)}</div>`;
    case 'verdetto':
    case 'inBreve':
      return pieno(`<div>${pill}${titolo(t.chiusura)}${par(s.verdetto, t.chiusura)}${slide.perChi ? `<div class="blocco">${par(slide.perChi)}</div>` : ''}</div><div><div class="nome">${esc(pulito(s.nomePulito))}</div><div class="nota" style="margin-top:8px">${RIGA_CARRELLO}</div></div>`, 'aperta chiude');
    default: throw new Error(`pagina Shop sconosciuta: ${slide.tipo}`);
  }
}

export function htmlShop(slide, s, i, n) {
  const f = slide.foto;
  const pannello = f?.pannello ? `<div class="pannello" style="left:${f.pannello.x}px;top:${f.pannello.y}px;width:${f.pannello.w}px;height:${f.pannello.h}px"></div>` : '';
  const foto = f ? pannello + fotoHtml(f.immagine, f.box, f) : '';
  const dietroHeader = foto && f.box.y < SHOP.testa;
  return documento(SHOP, cssShop(), { classe: `s-${slide.tipo}${dietroHeader ? ' su-foto' : ''}${f?.catalogo ? ' catalogo' : ''}`,
    html: `${foto}${dietroHeader ? '<div class="scrim-alto"></div>' : ''}${testataHtml(i, n)}${corpoShop(slide, s)}` });
}

/** Ultimo controllo sulle foto come sono in pagina: passate dal filtro (interfaccia, commissioni), misure a posto, mai due volte la stessa. */
export async function qaFotoShop(slides, { analizza = analizzaFoto, simili = coppieSimili } = {}) {
  const con = slides.map((x, i) => ({ foto: x.foto, i })).filter((x) => x.foto);
  const e = [], no = (i, errore) => e.push({ controllo: controlloFoto(errore), dove: `pagina ${i + 1}`, errore });
  const immagini = con.map((x) => x.foto.immagine), analisi = await analizza(immagini);
  con.forEach(({ foto, i }, k) => {
    if (!foto.pulita) no(i, 'foto non passata dal filtro commissioni e interfaccia');
    if (slides[i].tipo === 'copertina' && !foto.video) no(i, 'la foto di copertina non viene dai video di Denis');
    const m = motivoMisure(analisi[k], { shop: true });
    if (m) no(i, m);
  });
  for (const [, b] of (await simili(immagini)) || []) no(con[b].i, 'foto uguale o quasi a un\'altra');
  return e;
}

// scrive dir/01.png …; lancia se una pagina non è pulita (meglio nessun carosello che uno sbagliato). Nei messaggi mai i testi: repo pubblico
export async function renderizzaShop(slides, s, dir, { log = () => {}, analizza = analizzaFoto, simili = coppieSimili } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const qa = nuovoQa('shop', dir);
  qa.blocca([...qaTesti(campiShop(s), `${s.prodotto || ''} ${s.nomePulito || ''}`), ...await qaFotoShop(slides, { analizza, simili }),
    ...(s.verificata ? [] : [{ controllo: 'fatti', dove: 'testi', errore: 'non confrontati con le foto e la scheda' }])]);
  const trovati = (s.corretti || []).map(({ aperto, ...x }) => ({ aperto, voce: { controllo: 'fatti', rimedio: 'testo riscritto e ricontrollato', ...x } }));
  qa.corretto(trovati.filter((x) => !x.aperto).map((x) => x.voce));
  qa.aperto(trovati.filter((x) => x.aperto).map((x) => x.voce)); // porte non nominate e ripetizioni rimaste: in qa.json l'esito è «ok con riserva»
  const browser = await apriBrowser();
  const fatti = [];
  try {
    const pagina = await browser.newPage({ viewport: { width: SHOP.w, height: SHOP.h }, deviceScaleFactor: 1 });
    // foto scure o piatte: recupero leggero e a tetto; mai bianco e nero (i colori del prodotto sono veri); quelle di catalogo non si toccano
    const con = slides.map((x) => x.foto).filter(Boolean);
    const tratte = await preparaImmagini(con, pagina, { uniforma: false, piatte: true, salta: (f) => f.catalogo });
    if (tratte.recuperate.length) log(`foto: recuperate (scure o piatte) ${tratte.recuperate.length} su ${tratte.foto}`);
    for (const [i, sl] of slides.entries()) {
      const { problemi } = await carica(pagina, htmlShop(sl, s, i, slides.length));
      qa.blocca(qaPagina(problemi, i + 1));
      const nome = `${String(i + 1).padStart(2, '0')}.png`;
      await pagina.screenshot({ path: path.join(dir, nome), type: 'png', clip: { x: 0, y: 0, width: SHOP.w, height: SHOP.h } });
      fatti.push(nome);
    }
  } finally {
    await browser.close();
  }
  qa.fine();
  return fatti;
}
