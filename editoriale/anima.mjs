// 📰 Editoriale, pagine in movimento: SOLO copertina e «dato» diventano un breve video (video/NN.mp4, 1080×1350, 6 s).
// Copertina con foto: la foto si avvicina piano e il testo sale. Senza foto: titolo e parola Tiffany completi dal fotogramma 0, si muove solo il fondo.
// Dato: il numero conta, con la sua barra se è una percentuale spiegata.
// Il fotogramma 0 è già leggibile (miniatura del post). Se qualcosa va storto (browser, ffmpeg) quella pagina resta immagine.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { ANIMATE, NEWS, layoutNews } from './design.ts';
import { due } from './pagina.mjs';
import { segnaVideo } from './qa.mjs';
import { curve } from './sfondi.mjs';
import { htmlSlide, apriBrowser, numeroDaContare } from './render.mjs';

export const DURATA = 6; // secondi
export const FPS = 30;
export const CONTO = { inizio: 0.15, durata: 0.45 }; // il conto finisce a 0,6 s: il numero intermedio non resta fermo
export const PARTENZA_CONTO = 0.75; // conto e barra partono dal 75%, mai da 0: il fotogramma 0.0s è già leggibile e composto
export const animabile = (s) => ANIMATE.includes(layoutNews(s));
export const daAnimare = (slide) => slide.map((s, i) => (animabile(s) ? i : -1)).filter((i) => i >= 0);

export { numeroDaContare, èData } from './render.mjs';

// il movimento: legge window.SCENA ed espone window.__seek(t); tutto dipende solo da t (fotogrammi ripetibili) e a
// t = DURATA la pagina è identica a quella ferma. Prima di __seek non tocca niente (la pagina misura il testo così com'è).
const ANIMA = String.raw`(() => {
const S = window.SCENA, T = S.durata, curve = window.CURVE;
const lim = (v) => Math.min(1, Math.max(0, v));
const tratto = (t, da, per) => 1 - Math.pow(1 - lim((t - da) / per), 3); // parte svelta, arriva morbido
const tutti = (q) => [...document.querySelectorAll(q)];
const entrate = tutti('.contenuto .kicker, .contenuto .numero, .contenuto .titolo, .contenuto .testo, .contenuto .nota');
// la foto parte un filo più grande, attorno al volto se c'è: nessun volto esce mai dal bordo
const foto = tutti('.foto').map((f) => { const r = JSON.parse(f.dataset.riquadri || '[]')[0], b = f.getBoundingClientRect(); const o = r ? [(r.x + r.w / 2 - b.left), (r.y + r.h / 2 - b.top)] : [b.width / 2, b.height * 0.4]; return { img: f.querySelector('img'), o }; });
// senza foto i testi sono completi e fermi dal fotogramma 0 (è la miniatura nel feed): si muove solo il fondo, andata e ritorno
const sfondo = document.querySelector('.sfondo'), segno = sfondo && sfondo.dataset.segno === 'curve' ? sfondo.querySelector('.segno') : null, filigrana = sfondo && sfondo.querySelector('.filigrana');
const seme = sfondo ? +sfondo.dataset.seme : 0, curvaFerma = segno && segno.getAttribute('d');
const num = document.querySelector('.numero'), testoNum = num ? num.textContent : '';
const fmt = (v) => S.numero.prima + v.toLocaleString('it-IT', { minimumFractionDigits: S.numero.decimali, maximumFractionDigits: S.numero.decimali, useGrouping: S.numero.punti }) + S.numero.dopo;
const quota = tutti('.barra .riempi');
window.__seek = (t) => {
  const onda = t <= 0 || t >= T ? 0 : Math.sin(2 * Math.PI * t / T); // a 0 e a T il fondo è quello della pagina ferma: il video gira senza salti
  if (segno) segno.setAttribute('d', onda ? curve(0.9 * onda, seme) : curvaFerma);
  if (filigrana) filigrana.style.transform = onda ? 'translate(' + (-26 * onda).toFixed(2) + 'px,' + (-14 * onda).toFixed(2) + 'px)' : '';
  if (foto.length || num) entrate.forEach((el, k) => { const e = tratto(t, 0.12 + 0.14 * k, 0.7); el.style.transform = e >= 1 ? '' : 'translateY(' + (24 * (1 - e)).toFixed(2) + 'px)'; });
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

// la pagina animata: quella ferma più il movimento, quindi ogni fotogramma è la pagina vera
export function htmlAnimata(slide, i, n, slides = [slide]) {
  const dati = { durata: DURATA, partenza: PARTENZA_CONTO, conto: CONTO, numero: layoutNews(slide) === 'dato' ? numeroDaContare(slide.numero) : null };
  return htmlSlide(slide, i, n, slides)
    .replace(/<div class="slide ([^"]*)">/, '<div class="slide $1 anima">')
    .replace('</body>', () => `<script>addEventListener('error',(e)=>{window.__erroreScena=String(e.message)});addEventListener('unhandledrejection',(e)=>{window.__erroreScena=String(e.reason)});window.SCENA=${JSON.stringify(dati).replace(/</g, '\\u003c')};window.CURVE=${curve};</script><script>${ANIMA}</script></body>`);
}

// server locale per le pagine
async function server(pagine) {
  const s = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (pagine.has(u)) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(pagine.get(u)); }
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

// scrive dir/video/NN.mp4 per le pagine da animare (daAnimare) e rifà NN.png e jpg/NN.jpg dall'ultimo fotogramma
// (tutto entrato, numero contato: la pagina completa) solo se il video è riuscito; restituisce i nomi dei video
export async function animaPagine(scaletta, dir, { log = () => {}, browser: dato = null, codec } = {}) {
  const n = scaletta.slide.length; // contatore e nomi dei file: una pagina per slide
  const quali = daAnimare(scaletta.slide).map((i) => ({ s: scaletta.slide[i], i, pagina: i }));
  if (!quali.length) return [];
  if (spawnSync('ffmpeg', ['-version']).status !== 0) { log('animazioni saltate: ffmpeg non c\'è'); return []; }
  fs.mkdirSync(path.join(dir, 'video'), { recursive: true });
  const pagine = new Map(quali.map(({ s, i, pagina }) => [`/${due(pagina + 1)}.html`, htmlAnimata(s, pagina, n, scaletta.slide)]));
  const srv = await server(pagine);
  const browser = dato || await apriBrowser();
  const fatti = [], esiti = [];
  try {
    for (const { s, pagina } of quali) {
      const nome = due(pagina + 1);
      const uscita = path.join(dir, 'video', `${nome}.mp4`);
      const p = await browser.newPage({ viewport: { width: NEWS.w, height: NEWS.h }, deviceScaleFactor: 1 });
      try {
        const errori = [];
        p.on('pageerror', (e) => errori.push(e.message));
        await p.goto(`http://127.0.0.1:${srv.address().port}/${nome}.html`, { waitUntil: 'load' });
        await p.waitForFunction(() => (window.__pronto === true && window.__anima === true) || window.__erroreScena, null, { timeout: 60000 })
          .catch(() => {});
        const rotta = await p.evaluate(() => (window.__anima === true ? null : String(window.__erroreScena || 'non pronta')));
        if (rotta) throw new Error(`la scena non parte: ${(errori[0] || rotta).slice(0, 120)}`);
        const problemi = await p.evaluate(() => window.__problemi || []);
        if (problemi.length) throw new Error(`pagina da non esportare: ${[...new Set(problemi)].join('; ')}`);
        const enc = codifica(uscita, codec);
        let ultimo, primo, meta;
        try {
          for (let f = 0; f < DURATA * FPS; f++) {
            await p.evaluate((t) => window.__seek(t), f / FPS);
            ultimo = await p.screenshot({ type: 'jpeg', quality: 96 });
            if (f === 0) primo = ultimo;
            if (f === FPS) meta = ultimo;
            if (f === 0) await controllaPrimoFotogramma(p, ultimo); // la miniatura su Instagram: già leggibile e composta
            await enc.scrivi(ultimo);
          }
        } finally { await enc.chiudi(); }
        if (primo.equals(meta)) throw new Error('non si muove niente');
        const guasto = difettiVideo(misuraVideo(uscita), DURATA * FPS);
        if (guasto) throw new Error(guasto);
        // a conto finito il testo è quello della slide, parola per parola (mai un valore arrotondato o formattato diverso)
        const fine = await p.evaluate(() => document.querySelector('.numero')?.textContent ?? null);
        if (layoutNews(s) === 'dato' && fine !== null && fine.trim() !== String(s.numero || '').trim()) throw new Error(`cifra finale «${fine}» diversa da «${s.numero}»`);
        fs.writeFileSync(path.join(dir, 'jpg', `${nome}.jpg`), ultimo);
        await p.screenshot({ path: path.join(dir, `${nome}.png`), type: 'png' });
        fatti.push(`${nome}.mp4`);
        esiti.push({ dove: `${nome}.mp4`, esito: 'ok' });
      } catch (e) {
        fs.rmSync(uscita, { force: true });
        esiti.push({ dove: `${nome}.mp4`, errore: String(e.message).split('\n')[0].slice(0, 160), rimedio: 'resta immagine' });
        log(`pagina ${nome}: resta immagine (${String(e.message).split('\n')[0].slice(0, 160)})`);
      } finally { await p.close(); }
    }
  } finally {
    if (!dato) await browser.close();
    srv.close();
  }
  segnaVideo(dir, esiti);
  return fatti;
}
