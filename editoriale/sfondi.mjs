// 🌐 Il fondo delle pagine News senza foto: SVG ripetibile (niente canvas, WebGL o numeri casuali), sotto i testi e sotto la grana.
// Col marchio: il suo logo in filigrana, tagliato dal bordo in basso a destra. Senza: curve di livello, o una griglia sottile sulle pagine «dato».
// La copertina ha anche le curve dietro al logo: sono la parte che si muove nel video. Una maschera spegne tutto verso il testo.
import { COLORI, NEWS, layoutNews } from './design.ts';
import { marchioDi, tracciato } from './loghi.mjs';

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

/** Che cosa va dietro la pagina: { logo, segno, seme }. null = niente (c'è una foto, o il controllo del contrasto l'ha tolto). */
export function sfondoDi(slide, i = 0, slides = [slide], conFoto = Boolean(slide.immagine)) {
  if (conFoto || slide.senzaSfondo) return null;
  const layout = layoutNews(slide), logo = marchioDi(slide, slides);
  return { logo, segno: logo && layout !== 'copertina' ? '' : layout === 'dato' ? 'griglia' : 'curve', seme: i * 1.7 };
}

export function sfondoHtml(f) {
  if (!f) return '';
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

// ── contrasto vero: la pagina fotografata senza testi, il punto più chiaro dietro ogni scritta ──
export const CONTRASTO = { testo: 7, piccolo: 4.5 };
const TESTI = '.contenuto .titolo, .contenuto .numero, .contenuto .kicker, .contenuto .testo, .contenuto .voce > *, .contenuto .nota, .logo, .contatore, .crediti';
/** [{ dove, contrasto, minimo }] per ogni scritta della pagina già caricata. */
export async function misuraContrasto(pagina) {
  await pagina.addStyleTag({ content: '.senza-testi .contenuto,.senza-testi .logo,.senza-testi .contatore,.senza-testi .crediti{opacity:0!important}' });
  await pagina.evaluate(() => document.documentElement.classList.add('senza-testi'));
  const png = (await pagina.screenshot({ type: 'png' })).toString('base64');
  return pagina.evaluate(async ({ png, TESTI, min }) => {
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
      const s = getComputedStyle(el), t = lum(...s.color.match(/[\d.]+/g).slice(0, 3).map(Number)), f = l[Math.floor((l.length - 1) * 0.999)];
      return { dove: '.' + (el.classList[0] || el.parentElement.classList[0]), contrasto: +((Math.max(t, f) + 0.05) / (Math.min(t, f) + 0.05)).toFixed(1), minimo: parseFloat(s.fontSize) >= 32 && !el.classList.contains('nota') ? min.testo : min.piccolo };
    });
  }, { png, TESTI, min: CONTRASTO });
}
