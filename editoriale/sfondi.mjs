// 🌐 Il fondo delle pagine News senza foto: SVG ripetibile (niente canvas, WebGL o numeri casuali), sotto i testi e sotto la grana.
// Col marchio: il suo logo in filigrana, tagliato dal bordo in basso a destra. Senza: curve di livello, o una griglia sottile sulle pagine «dato».
// Una maschera spegne tutto verso il testo. La copertina senza foto ha la scena 3D nel video (scena3d.js): qui c'è la sua versione ferma, che resta
// anche quando WebGL non parte: curve e logo nella metà alta, dove non c'è testo.
import { COLORI, NEWS, layoutNews } from './design.ts';
import { marchioDi, tracciato } from './loghi.mjs';
import { conQuota, disegnoHtml, disegnoPulito, oggettoNel, posa, postoCopertina, tracciatoOggetto } from './oggetti.mjs';
import { quoteDi } from './scrittura.mjs';

export const OPACITA = { logo: 0.12, segno: 0.15 }; // logo: tetto valido ovunque, anche dietro kicker, fonte e contatore (contrasto in qa.json)

/** Le curve di livello. `fase` 0 = pagina ferma. Funzione autonoma: gira uguale qui e dentro la pagina animata. */
export function curve(fase, seme) {
  let p = '';
  for (let k = 0; k < 16; k++) for (let x = -20; x <= 1100; x += 20) {
    const y = 600 + k * 50 + 70 * Math.sin(x / 210 + k * 0.16 + seme + fase) + 34 * Math.sin(x / 95 + k * 0.33 + seme * 2 - fase);
    p += `${x === -20 ? 'M' : 'L'}${x} ${y.toFixed(1)}`;
  }
  return p;
}
const griglia = () => { let p = ''; for (let x = 90; x < NEWS.w; x += 90) p += `M${x} 0V${NEWS.h}`; for (let y = 90; y < NEWS.h; y += 90) p += `M0 ${y}H${NEWS.w}`; return p; };

/**
 * Senza foto le pagine interne erano tutte titolo e testo (24/12). UNA prende un disegno nella metà alta, come una «scena»: la quota che scrive (10 persone, quelle di cui
 * parla in Tiffany) o la cosa che nomina, mai la stessa della copertina. Solo se nessuna pagina interna ha una foto. → { pagina, disegno } o null.
 */
export function disegnoInterno(slides) {
  if (slides.slice(1).some((s) => s.immagine)) return null;
  const cop = slides[0]?.immagine ? null : disegnoPulito(slides[0]?.disegno), giaQuota = cop?.su ? (cop.parte / cop.su) * 100 : -99;
  const idee = slides.flatMap((s, i) => {
    if (i === 0 || i === slides.length - 1 || layoutNews(s) !== 'testo' || !s.testo || marchioDi(s, slides)) return [];
    const quote = [...new Set(quoteDi(`${s.titolo}. ${s.testo}`))], tonda = Math.round((quote[0] || 0) / 10);
    if (quote.length === 1 && Math.abs(quote[0] - tonda * 10) <= 3 && tonda > 0 && tonda < 10 && Math.abs(quote[0] - giaQuota) > 5) return [{ pagina: i, voto: 3, disegno: { oggetto: 'persona', parte: tonda, su: 10, vuoti: false } }];
    // dal testo no: una parola di passaggio («macchina virtuale») non è ciò di cui parla la pagina
    const nelTitolo = oggettoNel(s.titolo), oggetto = [nelTitolo, disegnoPulito(s.disegno)?.oggetto].find((o) => o && o !== cop?.oggetto);
    return oggetto ? [{ pagina: i, voto: oggetto === nelTitolo ? 2 : 1, disegno: { oggetto } }] : [];
  });
  const { pagina, disegno } = idee.sort((a, b) => b.voto - a.voto || a.pagina - b.pagina)[0] || {};
  return disegno ? { pagina, disegno } : null;
}

/** Che cosa va dietro la pagina: { logo, segno, seme }. null = niente (c'è una foto, o il controllo del contrasto l'ha tolto). */
export function sfondoDi(slide, i = 0, slides = [slide], conFoto = Boolean(slide.immagine)) {
  if (conFoto || slide.senzaSfondo) return null;
  if (slide.illustra) return { logo: null, segno: '', seme: 0, disegno: slide.illustra };
  const disegno = layoutNews(slide) === 'copertina' ? disegnoPulito(slide.disegno) : null;
  if (conQuota(disegno)) return { logo: null, segno: '', seme: 0, copertina: true, disegno }; // la quota è la notizia: vince anche sul logo
  const layout = layoutNews(slide), logo = layout === 'copertinaDati' ? null : marchioDi(slide, slides); // col grafico il logo sarebbe di troppo
  return { logo, segno: logo && layout !== 'copertina' ? '' : layout === 'dato' ? 'griglia' : 'curve', seme: i * 1.7, ...(layout === 'copertina' ? { copertina: true, ...(!logo && disegno ? { disegno } : {}) } : {}) }; // il soggetto (marchio od oggetto) sta sempre sul rilievo
}

export function sfondoHtml(f) {
  if (!f) return '';
  if (f.copertina && !conQuota(f.disegno)) return copertinaFerma(f);
  if (f.disegno) return disegnoHtml(f.disegno);
  const l = f.logo && tracciato(f.logo);
  const segno = f.segno ? `<path class="segno" d="${f.segno === 'curve' ? curve(0, f.seme) : griglia()}" stroke="${COLORI.accento}" stroke-opacity="${OPACITA.segno}" stroke-width="1.5" fill="none"/>` : '';
  // scala uguale sui due assi: il logo non si deforma mai. Quelli compatti escono un po' dal bordo; le scritte larghe (Sony, Samsung) restano intere
  let posa = '';
  if (l) {
    const [bx, by, bw, bh] = l.b, larga = bw / bh > 2.5, k = larga ? 760 / bw : 690 / Math.max(bw, bh);
    const x = larga ? NEWS.x1 + 24 - bw * k : NEWS.w - bw * k * 0.76, y = NEWS.h - 60 - bh * k;
    posa = `translate(${(x - bx * k).toFixed(1)} ${(y - by * k).toFixed(1)}) scale(${k.toFixed(3)})`;
  }
  const logo = l ? `<g class="filigrana"><path transform="${posa}" d="${l.d}"${l.regola ? ` fill-rule="${l.regola}"` : ''} fill="${COLORI.testo}" fill-opacity="${OPACITA.logo}"/></g>` : '';
  return `<svg class="sfondo" data-logo="${l ? f.logo : ''}" data-segno="${f.segno}" data-seme="${f.seme}" width="${NEWS.w}" height="${NEWS.h}" viewBox="0 0 ${NEWS.w} ${NEWS.h}" style="position:absolute;inset:0;z-index:0"><defs><linearGradient id="sf" x1="0" y1="0" x2="1" y2="1"><stop offset=".35" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="sm" maskUnits="userSpaceOnUse" x="0" y="0" width="${NEWS.w}" height="${NEWS.h}"><rect width="${NEWS.w}" height="${NEWS.h}" fill="url(#sf)"/></mask></defs><g mask="url(#sm)">${segno}${logo}</g></svg>`;
}

/** Il tracciato in primo piano sulla copertina senza foto: il marchio, se no l'oggetto. null = solo rilievo. */
export const soggettoCopertina = (f) => (f?.logo ? tracciato(f.logo) : f?.disegno ? tracciatoOggetto(f.disegno.oggetto) : null);

/** Le scritte larghe (Samsung, Sony) restano lisce: incise non si leggono. */
export const inciso = (l) => l.b[2] / l.b[3] <= 2.5;

/** La metà alta della copertina senza foto, disegnata in SVG: qui non c'è testo, quindi soggetto pieno e grande, inciso dalle stesse curve del fondo. */
function copertinaFerma(f) {
  const l = soggettoCopertina(f), y1 = NEWS.copertina.fotoY1;
  let logo = '';
  if (l) {
    const { t } = posa(l, postoCopertina(l.b)), regola = l.regola ? ` fill-rule="${l.regola}" clip-rule="${l.regola}"` : '';
    logo = `<g class="filigrana"><clipPath id="sc"><path transform="${t}" d="${l.d}"${regola}/></clipPath><path transform="${t}" d="${l.d}"${regola} fill="${COLORI.testo}"/>${inciso(l) ? `<g clip-path="url(#sc)"><path transform="translate(0 -480)" d="${curve(0, f.seme)}" stroke="${COLORI.fondo}" stroke-opacity=".55" stroke-width="3" fill="none"/></g>` : ''}</g>`;
  }
  return `<svg class="sfondo" data-logo="${f.logo || ''}"${f.disegno ? ` data-oggetto="${f.disegno.oggetto}"` : ''} data-segno="curve" data-seme="${f.seme}" width="${NEWS.w}" height="${y1}" viewBox="0 0 ${NEWS.w} ${y1}" style="position:absolute;left:0;top:0;z-index:0"><defs><linearGradient id="sf" x1="0" y1="0" x2="0" y2="1"><stop offset=".14" stop-color="#000"/><stop offset=".45" stop-color="#fff"/><stop offset=".8" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="sm" maskUnits="userSpaceOnUse" x="0" y="0" width="${NEWS.w}" height="${y1}"><rect width="${NEWS.w}" height="${y1}" fill="url(#sf)"/></mask></defs><g mask="url(#sm)"><g transform="translate(0 -480)"><path class="segno" d="${curve(0, f.seme)}" stroke="${COLORI.accento}" stroke-opacity=".45" stroke-width="2" fill="none"/></g></g>${logo}</svg>`;
}

// ── contrasto vero: la pagina fotografata senza testi, il punto più chiaro dietro ogni scritta ──
export const CONTRASTO = { testo: 7, piccolo: 4.5 };
const TESTI = '.contenuto .titolo, .contenuto .numero, .contenuto .kicker, .contenuto .testo, .contenuto .voce > *, .contenuto .riga-g > span, .contenuto .riga-g > b, .contenuto .nota, .frase, .logo, .contatore, .crediti';
/** [{ dove, contrasto, minimo }] per ogni scritta della pagina già caricata. */
export async function misuraContrasto(pagina, { punta = 0.999 } = {}) { // punta = quanta parte dello sfondo deve reggere (una foto ha sempre qualche pixel chiaro)
  await pagina.addStyleTag({ content: '.senza-testi .contenuto,.senza-testi .frase,.senza-testi .logo,.senza-testi .contatore,.senza-testi .crediti{opacity:0!important}' });
  await pagina.evaluate(() => document.documentElement.classList.add('senza-testi'));
  const png = (await pagina.screenshot({ type: 'png' })).toString('base64');
  return pagina.evaluate(async ({ png, TESTI, min, punta }) => {
    document.documentElement.classList.remove('senza-testi');
    const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return [...document.querySelectorAll(TESTI)].filter((el) => el.textContent.trim()).map((el) => {
      const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect();
      const x0 = Math.max(0, Math.floor(b.left)), y0 = Math.max(0, Math.floor(b.top)), w = Math.min(im.width - x0, Math.ceil(b.width)), h = Math.min(im.height - y0, Math.ceil(b.height));
      const d = x.getImageData(x0, y0, Math.max(1, w), Math.max(1, h)).data, l = [];
      for (let k = 0; k < d.length; k += 4) l.push(lum(d[k], d[k + 1], d[k + 2]));
      l.sort((p, q) => p - q);
      const s = getComputedStyle(el), t = lum(...s.color.match(/[\d.]+/g).slice(0, 3).map(Number)), f = l[Math.floor((l.length - 1) * punta)];
      return { dove: '.' + (el.classList[0] || el.parentElement.classList[0]), contrasto: +((Math.max(t, f) + 0.05) / (Math.min(t, f) + 0.05)).toFixed(1), minimo: parseFloat(s.fontSize) >= 32 && !el.classList.contains('nota') ? min.testo : min.piccolo };
    });
  }, { png, TESTI, min: CONTRASTO, punta });
}

// Quanta parte della foto sopra il testo ha dei contorni (0–1). Misurate il 28/12: la fascia sfocata bocciata da Denis 0,006, le pagine buone da 0,05 in su
export const DETTAGLIO_MINIMO = 0.02;
const SOTTO_TESTATA = 110;
/** Che cosa si vede davvero della foto fra la testata e l'inizio del testo (`cima`), sfumature comprese. */
export async function dettaglioVisibile(pagina, cima) {
  const alto = Math.round(cima) - SOTTO_TESTATA;
  if (!(alto >= 40)) return 0;
  await pagina.addStyleTag({ content: '.solo-foto .contenuto{opacity:0!important}' });
  await pagina.evaluate(() => document.documentElement.classList.add('solo-foto'));
  const png = (await pagina.screenshot({ type: 'png', clip: { x: 0, y: SOTTO_TESTATA, width: NEWS.w, height: alto } })).toString('base64');
  return pagina.evaluate(async (png) => {
    document.documentElement.classList.remove('solo-foto');
    const im = new Image(); im.src = 'data:image/png;base64,' + png; await im.decode();
    const c = document.createElement('canvas'), w = c.width = Math.round(im.width / 5), h = c.height = Math.round(im.height / 5); // rimpicciolita: contano le forme, non la grana
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, g = (i, j) => { const k = 4 * (j * w + i); return 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]; };
    let bordi = 0;
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) if (Math.max(Math.abs(g(i + 1, j) - g(i, j)), Math.abs(g(i, j + 1) - g(i, j))) >= 6) bordi++;
    return bordi / ((w - 1) * (h - 1));
  }, png);
}
