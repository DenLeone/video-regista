// 📰 Editoriale, pagine in movimento: SOLO la copertina e «dato» diventano un breve video (video/NN.mp4, 1080×1350, 6 s).
// Copertina: scena Three.js (scena3d.js) sotto i testi HTML. Con la foto: avvicinamento e profondità, logo estruso nell'angolo libero. Senza: rilievo e logo 3D.
// Copertina coi dati: le barre crescono insieme dal 72%, il rilievo si muove dietro. Dato: il numero conta, con la sua barra.
// Titolo e parola Tiffany sono completi dal fotogramma 0 (è la miniatura nel feed). Se WebGL non parte o ci mette troppo si passa al fondo SVG animato e
// l'esito è «degradato», scritto in qa.json, stato.json e log. Se non va nemmeno quello la pagina resta immagine.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { ANIMATE, COLORI, NEWS, eCopertina, layoutNews } from './design.ts';
import { tracciato } from './loghi.mjs';
import { conQuota, posti, postoCopertina, tracciatoOggetto } from './oggetti.mjs';
import { due } from './pagina.mjs';
import { perLog } from '../scripts/log-pubblico.mjs';
import { segnaVideo } from './qa.mjs';
import { curve, misuraContrasto, sfondoDi, inciso, soggettoCopertina } from './sfondi.mjs';
import { BARRA, barra, boxFoto, htmlSlide, apriBrowser, numeroDaContare } from './render.mjs';

export const DURATA = 6; // secondi
export const FPS = 30;
export const CONTO = { inizio: 0.15, durata: 0.45 }; // il conto finisce a 0,6 s: il numero intermedio non resta fermo
export const PARTENZA_CONTO = 0.75; // conto e barra partono dal 75%, mai da 0: il fotogramma 0.0s è già leggibile e composto
// WebGL via software sui runner senza scheda video. In Chrome recente SwiftShader va chiesto apposta
export const ARGOMENTI_3D = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
export const TEMPO_3D = 240_000; // oltre, il video 3D di una pagina si abbandona
const VENDOR = fileURLToPath(new URL('../motion/bdm/vendor/', import.meta.url)), QUI = fileURLToPath(new URL('.', import.meta.url));
const MODULI = { '/three.module.min.js': VENDOR + 'three.module.min.js', '/three.core.min.js': VENDOR + 'three.core.min.js', '/SVGLoader.js': QUI + 'vendor/SVGLoader.js', '/scena3d.js': QUI + 'scena3d.js' };
export const animabile = (s) => ANIMATE.includes(layoutNews(s));
export const daAnimare = (slide) => slide.map((s, i) => (animabile(s) ? i : -1)).filter((i) => i >= 0);

export { numeroDaContare, èData } from './render.mjs';

// il movimento: legge window.SCENA ed espone window.__seek(t); tutto dipende solo da t (fotogrammi ripetibili) e a
// t = DURATA la pagina è identica a quella ferma. Prima di __seek non tocca niente (la pagina misura il testo così com'è).
const ANIMA = String.raw`(() => {
const S = window.SCENA, T = S.durata, curve = window.CURVE, barra = window.BARRA;
const lim = (v) => Math.min(1, Math.max(0, v));
const tratto = (t, da, per) => 1 - Math.pow(1 - lim((t - da) / per), 3); // parte svelta, arriva morbido
const tutti = (q) => [...document.querySelectorAll(q)];
const entrate = tutti('.contenuto .kicker, .contenuto .numero, .contenuto .titolo, .contenuto .testo, .contenuto .nota');
// la foto parte un filo più grande, attorno al volto se c'è: nessun volto esce mai dal bordo
const foto = tutti('.foto').map((f) => { const r = JSON.parse(f.dataset.riquadri || '[]')[0], b = f.getBoundingClientRect(); const o = r ? [(r.x + r.w / 2 - b.left), (r.y + r.h / 2 - b.top)] : [b.width / 2, b.height * 0.4]; return { img: f.querySelector('img'), o }; });
// senza foto i testi sono completi e fermi dal fotogramma 0 (è la miniatura nel feed): si muove solo il fondo, che arriva alla pagina ferma
const sfondo = document.querySelector('.sfondo'), segno = sfondo && sfondo.dataset.segno === 'curve' ? sfondo.querySelector('.segno') : null, filigrana = sfondo && sfondo.querySelector('.filigrana');
const seme = sfondo ? +sfondo.dataset.seme : 0, curvaFerma = segno && segno.getAttribute('d');
const num = document.querySelector('.numero'), testoNum = num ? num.textContent : '';
const fmt = (v) => S.numero.prima + v.toLocaleString('it-IT', { minimumFractionDigits: S.numero.decimali, maximumFractionDigits: S.numero.decimali, useGrouping: S.numero.punti }) + S.numero.dopo;
const pieni = tutti('.oggetto.pieno'), vuoti = tutti('.oggetto.vuoto'), fantasmi = tutti('.oggetto.fantasma');
const quota = tutti('.barra .riempi'), sbarre = tutti('.sbarra'), blocco = document.querySelector('.cop-blocco');
window.__seek = (t) => {
  if (window.__tre) window.__tre(t);
  if (blocco && foto.length) blocco.style.transform = 'translateY(' + (-10 * (1 - Math.cos(Math.PI * lim(t / T))) / 2).toFixed(2) + 'px)'; // il bordo netto sale appena sulla foto
  const cresce = S.barre + (1 - S.barre) * tratto(t, 0, 1.4);
  for (const b of sbarre) b.setAttribute('d', barra(+b.dataset.w * cresce));
  const onda = t >= T ? 0 : (1 + Math.cos(Math.PI * lim(t / T))) / 2; // da 1 a 0: inizio, metà e fine sono diversi, e a T il fondo è quello della pagina ferma
  if (segno) segno.setAttribute('d', onda ? curve(1.4 * onda, seme) : curvaFerma);
  if (filigrana) filigrana.style.transform = onda ? 'translate(' + (-46 * onda).toFixed(2) + 'px,' + (-20 * onda).toFixed(2) + 'px)' : '';
  // il disegno: gli oggetti pieni oscillano, il tratteggio cammina, e quello che manca per un attimo c'è e poi se ne va
  pieni.forEach((g, k) => { g.style.transform = onda ? 'translateY(' + (-34 * onda * Math.cos(k * 0.9)).toFixed(2) + 'px)' : ''; });
  for (const v of vuoti) v.style.strokeDashoffset = onda ? (-7 * +v.dataset.giro * onda).toFixed(3) : '';
  const f = window.FANTASMA(t); for (const g of fantasmi) { g.style.opacity = f.vista; g.style.transform = 'translateY(' + (-f.su).toFixed(2) + 'px)'; }
  if ((foto.length && !S.copertina) || num) entrate.forEach((el, k) => { const e = tratto(t, 0.12 + 0.14 * k, 0.7); el.style.transform = e >= 1 ? '' : 'translateY(' + (24 * (1 - e)).toFixed(2) + 'px)'; });
  const kb = (1 - Math.cos(Math.PI * lim(t / T))) / 2;
  for (const { img, o } of foto) {
    img.style.transformOrigin = (o[0] - img.offsetLeft) + 'px ' + (o[1] - img.offsetTop) + 'px';
    img.style.transform = kb >= 1 ? '' : 'scale(' + (1 + 0.05 * (1 - kb)).toFixed(5) + ')';
  }
  const c = tratto(t, S.conto.inizio, S.conto.durata), q = S.partenza + (1 - S.partenza) * c;
  if (num && S.numero) { const v = S.numero.valore * q; num.textContent = c >= 1 ? testoNum : fmt(S.numero.decimali ? v : Math.round(v)); }
  for (const r of quota) r.style.transform = c >= 1 ? '' : 'scaleX(' + q.toFixed(5) + ')';
};
window.__anima = true;
})();`;

/** L'oggetto che manca: a 0 non c'è (la miniatura è già giusta), fra 0,5 e 1,6 s compare, poi sale e svanisce. Funzione autonoma: gira anche nella pagina. */
export function fantasma(t) {
  const lim = (v) => Math.min(1, Math.max(0, v)), via = lim((t - 1.6) / 1.1);
  return { vista: +(lim((t - 0.5) / 0.35) * (1 - via)).toFixed(4), su: 150 * via * via };
}

const dentro = (r, b) => r.x >= b.x - 1 && r.x + r.w <= b.x + b.w + 1 && r.y + r.h <= b.y + b.h + 1;
const tocca = (a, b, m = 0) => a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
const HEADER = [{ x: NEWS.x0, y: NEWS.testa, w: 226, h: 32 }, { x: NEWS.x1 - 76, y: NEWS.testa, w: 76, h: 32 }];
/** Da dove parte l'avvicinamento: il più ampio che tiene ogni volto dentro la foto e fuori dall'header per tutto il video. */
export function zoomSicuro(riquadri, centro, box, massimo = 1.08) {
  for (let z = massimo; z > 1.005; z -= 0.01) {
    const ok = riquadri.every((r) => { const q = { x: centro.x + (r.x - centro.x) * z, y: centro.y + (r.y - centro.y) * z, w: r.w * z, h: r.h * z }; return dentro(q, box) && (q.y >= box.y - 1 || r.y <= box.y + 12) && !HEADER.some((h) => tocca(q, h)); });
    if (ok) return +z.toFixed(2);
  }
  return 1;
}
/** Il posto del logo sulla foto: angolo in basso a destra, poi a sinistra. null se lì c'è un volto. { x, y } = centro. */
export function angoloLibero(riquadri, box, [, , bw, bh], lato = 150) {
  const h = Math.min(lato, (lato * 1.9 * bh) / bw), w = (h * bw) / bh, y = box.y + box.h - 58 - h / 2;
  for (const x of [NEWS.x1 - w / 2 - 8, NEWS.x0 + w / 2 + 8]) if (!riquadri.some((r) => tocca({ x: x - w / 2, y: y - h / 2, w, h }, r, 36))) return { x, y, lato };
  return null;
}
/** I dati della scena Three.js per una copertina, o null se la pagina non ne ha una. */
export function scena3d(slide, i, slides = [slide]) {
  const layout = layoutNews(slide);
  if (!eCopertina(layout)) return null;
  const f = sfondoDi({ ...slide, senzaSfondo: false }, i, slides, false), l = f?.logo ? tracciato(f.logo) : null, conFoto = Boolean(slide.immagine && boxFoto(layout) && slide.taglio);
  const seme = [...String(slide.titolo || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 100; // rilievo diverso per ogni titolo, sempre lo stesso per quello
  const base = { durata: DURATA, seme, colori: { fondo: COLORI.fondo, testo: COLORI.testo, accento: COLORI.accento } };
  if (layout === 'copertinaDati') return { ...base, tipo: 'dati', box: { x: 0, y: 0, w: NEWS.w, h: NEWS.h } };
  const box = boxFoto('copertina', conFoto ? slide.fotoLarga : undefined);
  if (!conFoto && conQuota(f?.disegno)) return { ...base, tipo: 'oggetti', box, logo: { d: tracciatoOggetto(f.disegno.oggetto).d, b: tracciatoOggetto(f.disegno.oggetto).b }, posti: posti(f.disegno).posti };
  if (!conFoto) { const s = soggettoCopertina(f); return { ...base, tipo: 'scena', box, logo: s, posto: s && { ...postoCopertina(s.b), inciso: inciso(s) } }; }
  const r = slide.riquadri || [], v = r[0], centro = v ? { x: v.x + v.w / 2, y: v.y + v.h / 2 } : { x: box.w / 2, y: box.h * 0.45 };
  return { ...base, tipo: 'foto', box, logo: l, posto: l ? angoloLibero(r, box, l.b) : null, foto: { src: slide.immagine, taglio: slide.taglio, centro: [centro.x - box.x, centro.y - box.y], raggio: v ? Math.max(130, Math.max(v.w, v.h) * 0.75) : 260, zoom: zoomSicuro(r, centro, box) } };
}

// la pagina animata: quella ferma più il movimento, quindi ogni fotogramma è la pagina vera. `tre` = con la scena Three.js al posto di foto e fondo SVG
export function htmlAnimata(slide, i, n, slides = [slide], { tre = false } = {}) {
  const layout = layoutNews(slide), scena = tre ? scena3d(slide, i, slides) : null;
  const dati = { durata: DURATA, partenza: PARTENZA_CONTO, conto: CONTO, copertina: eCopertina(layout), barre: BARRA.partenza, numero: layout === 'dato' ? numeroDaContare(slide.numero) : null };
  const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
  let html = htmlSlide(slide, i, n, slides).replace(/<div class="slide ([^"]*)">/, (_, c) => `<div class="slide ${c} anima">${scena ? '<canvas class="tre"></canvas>' : ''}`);
  if (scena) html = html.replace('</head>', () => `<style>.tre{position:absolute;left:${scena.box.x}px;top:${scena.box.y}px;width:${scena.box.w}px;height:${scena.box.h}px;z-index:1}.foto,.sfondo{visibility:hidden}.sfondo .vuoto{visibility:visible}</style><script type="importmap">{"imports":{"three":"/three.module.min.js"}}</script></head>`);
  return html.replace('</body>', () => `<script>addEventListener('error',(e)=>{window.__erroreScena=String(e.message||'modulo non caricato')},true);addEventListener('unhandledrejection',(e)=>{window.__erroreScena=String(e.reason)});window.SCENA=${json(dati)};window.CURVE=${curve};window.FANTASMA=${fantasma};window.BARRA=${barra};${scena ? `window.SCENA3D=${json(scena)};` : ''}</script><script>${ANIMA}</script>${scena ? '<script type="module" src="/scena3d.js"></script>' : ''}</body>`);
}

// server locale per le pagine e, per la scena, i moduli di Three.js (nessuna rete)
async function server(pagine) {
  const s = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (pagine.has(u)) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(pagine.get(u)); }
    if (MODULI[u]) { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); return res.end(fs.readFileSync(MODULI[u])); }
    res.writeHead(404); res.end();
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return s;
}

// aq-mode 3 dà più bit alle zone scure: linee sottili e grana su #141416 senza gradini né sfarfallio
const X264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-x264-params', 'aq-mode=3:aq-strength=0.9:deblock=-1,-1'];
// grana ferma di pochi livelli e conversione precisa: senza, la sfumatura del logo sullo scuro esce a bande verdastre (visto il 24/12)
const FILTRO = 'format=rgb24,noise=alls=5,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+full_chroma_inp:sws_dither=ed';
function codifica(uscita, codec = X264) {
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-shortest', '-map', '0:v', '-map', '1:a',
    '-vf', FILTRO, ...codec, '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', uscita], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  let err = '';
  ff.stderr.on('data', (d) => { err += d; });
  const fine = new Promise((ok, ko) => {
    ff.on('error', (e) => ko(new Error(`ffmpeg: ${e.code || e.message}`)));
    ff.on('close', (c) => (c === 0 ? ok() : ko(new Error(`ffmpeg: ${err.slice(0, 200)}`))));
  });
  fine.catch(() => {});
  ff.stdin.on('error', () => {});
  return { scrivi: (b) => Promise.race([fine.then(() => { throw new Error('ffmpeg chiuso'); }), new Promise((ok) => (ff.stdin.write(b) ? ok() : ff.stdin.once('drain', ok)))]), chiudi: () => { ff.stdin.end(); return fine; } };
}

/** Luminanza media e massima di ogni fotogramma del video già compresso. */
export function misuraVideo(file) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-an', '-vf', 'signalstats,metadata=print:file=-', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const di = (k) => [...String(r.stdout || '').matchAll(new RegExp(`signalstats\\.${k}=([\\d.]+)`, 'g'))].map((m) => Number(m[1]));
  return { media: di('YAVG'), massima: di('YMAX') };
}
/** '' se il video è a posto: tutti i fotogrammi, nessuno nero (il titolo chiaro c'è sempre), nessuno scatto di luce fra due fotogrammi (sfarfallio). */
export function difettiVideo({ media, massima }, attesi) {
  if (Math.abs(media.length - attesi) > 1) return `video incompleto: ${media.length} fotogrammi su ${attesi}`;
  const nero = massima.findIndex((v) => v < 120);
  if (nero >= 0) return `fotogramma nero (n. ${nero})`;
  const scatto = media.findIndex((v, i) => i > 0 && Math.abs(v - media[i - 1]) > 2.5);
  return scatto >= 0 ? `sfarfallio al fotogramma ${scatto}` : '';
}

const RITRATTO = { w: 270, h: 338 }; // fotogrammi rimpiccioliti: bastano per movimento e colore
/** Movimento e accento del video già compresso: quanta parte della pagina cambia fra inizio, metà e fine, e quanto Tiffany c'è al fotogramma 0. */
export function misuraMoto(file, n = DURATA * FPS) {
  const quali = [0, Math.floor(n / 2), n - 1], { w, h } = RITRATTO;
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-an', '-vf', `select='${quali.map((k) => `eq(n,${k})`).join('+')}',scale=${w}:${h}:flags=area`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 });
  const peso = w * h * 3, foto = [0, 1, 2].map((k) => r.stdout?.subarray(k * peso, (k + 1) * peso));
  if (foto.some((f) => f?.length !== peso)) return null;
  const diversi = (a, b) => { let c = 0; for (let k = 0; k < peso; k += 3) if (Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2])) > 5) c++; return c / (w * h); };
  const A = [1, 3, 5].map((k) => parseInt(COLORI.accento.slice(k, k + 2), 16));
  let accesi = 0;
  for (let k = 0; k < peso; k += 3) if (A.every((v, c) => Math.abs(foto[0][k + c] - v) < 34)) accesi++;
  return { inizioMeta: +diversi(foto[0], foto[1]).toFixed(4), metaFine: +diversi(foto[1], foto[2]).toFixed(4), inizioFine: +diversi(foto[0], foto[2]).toFixed(4), accento: +(accesi / (w * h)).toFixed(4) };
}
export const MOTO_MINIMO = 0.01, ACCENTO_MINIMO = 0.002; // almeno l'1% della pagina cambia; la parola Tiffany è almeno lo 0,2%
/** '' se il video si muove davvero e il fotogramma 0 ha già l'accento. */
export function difettiMoto(m) {
  if (!m) return 'fotogrammi non leggibili';
  if (m.accento < ACCENTO_MINIMO) return 'manca il Tiffany al fotogramma 0';
  const fermo = [['inizio e metà', m.inizioMeta], ['metà e fine', m.metaFine], ['inizio e fine', m.inizioFine]].find(([, v]) => v < MOTO_MINIMO);
  return fermo ? `video quasi fermo fra ${fermo[0]} (cambia il ${(fermo[1] * 100).toFixed(1).replace('.', ',')}% della pagina)` : '';
}

// Fotogramma 0.0s: titolo presente, cifra mai vuota/«0»/trattino, pagina non nera (un JPG nero 1080×1350 pesa pochi KB)
export async function controllaPrimoFotogramma(p, jpg) {
  const vuoto = await p.evaluate(() => {
    const titolo = (document.querySelector('.titolo')?.textContent || '').trim();
    const num = document.querySelector('.numero');
    const cifra = num ? num.textContent.trim() : null;
    if (!titolo) return 'titolo vuoto';
    if (cifra !== null && (!cifra || /^[\s0\-–—.,]*$/.test(cifra) || /^0\s/.test(cifra))) return `cifra vuota o a zero («${cifra}»)`;
    return '';
  });
  if (vuoto) throw new Error(`fotogramma 0.0s non leggibile: ${vuoto}`);
  if (jpg.length < 25_000) throw new Error('fotogramma 0.0s quasi nero');
}

const entro = (p, ms, cosa) => { let k; return Promise.race([p, new Promise((_, ko) => { k = setTimeout(() => ko(new Error(cosa)), ms); })]).finally(() => clearTimeout(k)); };
const riga = (e) => String(e?.message || e).split('\n')[0].slice(0, 160);

// Un giro completo di una pagina: fotogrammi, compressione, controlli. Restituisce { ultimo, png, motore, moto }; lancia se qualcosa non va.
async function gira(browser, url, uscita, s, { tre, codec, tempo }) {
  const p = await browser.newPage({ viewport: { width: NEWS.w, height: NEWS.h }, deviceScaleFactor: 1 });
  const scade = Date.now() + tempo;
  try {
    const errori = [];
    p.on('pageerror', (e) => errori.push(e.message));
    await p.goto(url, { waitUntil: 'load' });
    await p.waitForFunction((tre) => window.__erroreScena || (window.__pronto === true && window.__anima === true && (!tre || window.__tre_pronta === true)), tre, { timeout: Math.min(60_000, tempo) }).catch(() => {});
    const stato = await p.evaluate(() => ({ ok: window.__anima === true && !window.__erroreScena, tre: window.__tre_pronta === true, errore: String(window.__erroreScena || 'non pronta'), motore: window.__motore3d || '' }));
    if (!stato.ok || (tre && !stato.tre)) throw new Error(`la scena non parte: ${(errori[0] || stato.errore).slice(0, 120)}`);
    const problemi = await p.evaluate(() => window.__problemi || []);
    if (problemi.length) throw new Error(`pagina da non esportare: ${[...new Set(problemi)].join('; ')}`);
    const vai = (t) => entro(p.evaluate((t) => window.__seek(t), t), 20_000, 'fotogramma fermo da 20 secondi');
    if (tre) { // la scena si muove dietro ai testi: devono restare leggibili sempre. Se una scritta soffre, la scena si attenua un gradino alla volta
      const debole = async () => { for (const t of [0, DURATA / 2, DURATA]) { await vai(t); const c = (await misuraContrasto(p, { punta: s.immagine ? 0.95 : 0.999 })).find((x) => x.contrasto < x.minimo); if (c) return c; } return null; };
      let c = await debole();
      for (const luce of [0.8, 0.6, 0.4]) { if (!c) break; await p.evaluate((v) => { document.querySelector('canvas.tre').style.opacity = v; }, luce); c = await debole(); }
      if (c) throw new Error(`contrasto basso sulla scena (${c.dove} ${c.contrasto})`);
    }
    const n = DURATA * FPS, enc = codifica(uscita, codec);
    let ultimo;
    try {
      for (let f = 0; f < n; f++) {
        if (Date.now() > scade) throw new Error(`tempo scaduto (${Math.round(tempo / 1000)} s) al fotogramma ${f} di ${n}`);
        await vai(f / FPS);
        ultimo = await p.screenshot({ type: 'jpeg', quality: 96 });
        if (f === 0) await controllaPrimoFotogramma(p, ultimo); // la miniatura su Instagram: già leggibile e composta
        await enc.scrivi(ultimo);
      }
    } finally { await enc.chiudi(); }
    const guasto = difettiVideo(misuraVideo(uscita), n);
    if (guasto) throw new Error(guasto);
    const moto = eCopertina(layoutNews(s)) ? misuraMoto(uscita, n) : null; // «dato» conta e poi sta fermo: è voluto
    const fermo = moto || eCopertina(layoutNews(s)) ? difettiMoto(moto) : '';
    if (fermo) throw new Error(fermo);
    // a conto finito il testo è quello della slide, parola per parola (mai un valore arrotondato o formattato diverso)
    const fine = await p.evaluate(() => document.querySelector('.numero')?.textContent ?? null);
    const uguale = (x) => String(x || '').replace(/\s+/g, ' ').trim(); // la pagina mette uno spazio che non va a capo prima di «$», «€» e delle unità
    if (layoutNews(s) === 'dato' && fine !== null && uguale(fine) !== uguale(s.numero)) throw new Error(`cifra finale «${fine}» diversa da «${s.numero}»`);
    return { ultimo, png: await p.screenshot({ type: 'png' }), motore: stato.motore, moto };
  } finally { await p.close().catch(() => {}); }
}

// scrive dir/video/NN.mp4 per le pagine da animare (daAnimare) e rifà NN.png e jpg/NN.jpg dall'ultimo fotogramma
// (tutto entrato, numero contato: la pagina completa) solo se il video è riuscito; restituisce i nomi dei video.
// `resoconto` riceve per ogni pagina { dove, esito, motore, renderer, secondi, moto, errore }: va in stato.json
export async function animaPagine(scaletta, dir, { log = () => {}, browser: dato = null, codec, tempo3d = TEMPO_3D, resoconto = [] } = {}) {
  const n = scaletta.slide.length; // contatore e nomi dei file: una pagina per slide
  const quali = daAnimare(scaletta.slide).map((i) => ({ s: scaletta.slide[i], i }));
  if (!quali.length) return [];
  if (spawnSync('ffmpeg', ['-version']).status !== 0) { log('animazioni saltate: ffmpeg non c\'è'); return []; }
  fs.mkdirSync(path.join(dir, 'video'), { recursive: true });
  const pagine = new Map();
  for (const { s, i } of quali) {
    pagine.set(`/${due(i + 1)}.html`, htmlAnimata(s, i, n, scaletta.slide));
    if (eCopertina(layoutNews(s))) pagine.set(`/${due(i + 1)}-3d.html`, htmlAnimata(s, i, n, scaletta.slide, { tre: true }));
  }
  const srv = await server(pagine), url = (x) => `http://127.0.0.1:${srv.address().port}/${x}.html`;
  const browser = dato || await apriBrowser({ args: ARGOMENTI_3D });
  const fatti = [], esiti = [];
  try {
    for (const { s, i } of quali) {
      const nome = due(i + 1), uscita = path.join(dir, 'video', `${nome}.mp4`), inizio = Date.now();
      const secondi = () => +((Date.now() - inizio) / 1000).toFixed(1);
      let r = null, esito = { dove: `${nome}.mp4`, esito: 'ok' };
      try {
        if (eCopertina(layoutNews(s))) {
          try {
            r = await gira(browser, url(`${nome}-3d`), uscita, s, { tre: true, codec, tempo: tempo3d });
            Object.assign(esito, { motore: 'Three.js', renderer: r.motore, software: /swiftshader|llvmpipe|software/i.test(r.motore), secondi: secondi(), moto: r.moto });
            log(`${nome}.mp4: Three.js, ${secondi()} s, ${esito.software ? 'WebGL software (SwiftShader)' : 'scheda video'}`);
          } catch (e) {
            fs.rmSync(uscita, { force: true });
            esito = { dove: `${nome}.mp4`, esito: 'degradato', motore: 'SVG', errore: `Three.js non riuscito: ${riga(e)}`, secondi3d: secondi(), rimedio: 'fondo SVG animato' };
            log(`ATTENZIONE ${nome}.mp4 DEGRADATO: Three.js non riuscito dopo ${secondi()} s (${perLog(e)}), uso il fondo SVG animato`);
          }
        }
        if (!r) { r = await gira(browser, url(nome), uscita, s, { tre: false, codec, tempo: TEMPO_3D }); esito.secondi = secondi(); if (r.moto) esito.moto = r.moto; }
        fs.writeFileSync(path.join(dir, 'jpg', `${nome}.jpg`), r.ultimo);
        fs.writeFileSync(path.join(dir, `${nome}.png`), r.png);
        fatti.push(`${nome}.mp4`);
      } catch (e) {
        fs.rmSync(uscita, { force: true });
        esito = { ...esito, esito: 'immagine', errore: [esito.errore, riga(e)].filter(Boolean).join('; '), rimedio: 'resta immagine', secondi: secondi() };
        log(`pagina ${nome}: resta immagine (${perLog(e)})`);
      }
      esiti.push(esito); resoconto.push(esito);
    }
  } finally {
    if (!dato) await browser.close();
    srv.close();
  }
  segnaVideo(dir, esiti);
  return fatti;
}
