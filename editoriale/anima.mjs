// 📰 Editoriale, pagine in movimento (anti-slop: niente WebGL/three.js o poliedri finti).
// Copertina, «dato» e pagine scelte diventano brevi video (video/NN.mp4, 1080×1350, 6 s): Ken Burns sulla foto,
// testo che entra in sequenza, numero che sale con la sua grafica (quota/confronto/linea del tempo), evidenziatore
// d'oro sulle parole chiave. Il titolo della copertina è già visibile al fotogramma 0 (miniatura del post).
// Se qualcosa va storto (browser, ffmpeg) quella pagina resta solo immagine: il carosello del giorno non salta mai.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { TEMA } from './tema.ts';
import { htmlSlide, apriBrowser, comeDataUri, variantePieno, numeroDaContare, contestoDeck } from './render.mjs';

const due = (n) => String(n).padStart(2, '0');
export const DURATA = 6; // secondi
export const FPS = 30;
export const CONTO = { inizio: 0.15, durata: 0.45 }; // il conto finisce a 0,6 s: il numero intermedio non resta fermo
export const PARTENZA_CONTO = 0.75; // conto e barre partono dal 75%, mai da 0: il fotogramma 0.0s è già leggibile e composto
// copertina (Ken Burns e titolo che entra) e dato (il numero che sale con la sua grafica) si animano sempre
export const animabile = (s) => s.layout === 'copertina' || s.layout === 'dato';
// Denis 7/12: «il 70% delle slide deve avere tassativamente o un'immagine o una grafica animata». Oltre a copertina e dato,
// si animano le pagine senza foto (prima il verdetto, poi le pagine di solo testo dall'ultima) finché non si arriva al 70%
export const QUOTA_VISIVA = 0.7;
export const QUOTA_MOTION = 0.3;
export const conFoto = (s) => Boolean(comeDataUri(s.immagine));
// una slide = una pagina 1080×1350 (blackden-v1)
export function daAnimare(slide) {
  const scelte = new Set(slide.map((s, i) => (animabile(s) ? i : -1)).filter((i) => i >= 0));
  const serve = Math.ceil(QUOTA_VISIVA * slide.length - 1e-9);
  const visive = () => slide.reduce((t, s, i) => t + (scelte.has(i) || conFoto(s) ? 1 : 0), 0);
  const altre = slide.map((s, i) => i).filter((i) => !scelte.has(i) && !conFoto(slide[i]))
    .sort((a, b) => (slide[b].layout === 'verdetto') - (slide[a].layout === 'verdetto') || b - a);
  for (const i of altre) { if (visive() >= serve) break; scelte.add(i); }
  // Denis 7/12: «un 30% minimo di slide con motion graphics». Si animano anche le pagine con foto:
  // prima dato e verdetto (fascia in bicromia), poi i ritagli (foto che si avvicina, etichetta che si disegna)
  const minimo = Math.ceil(QUOTA_MOTION * slide.length - 1e-9);
  const ordine = ['dato', 'verdetto', 'ritaglio'];
  const conFotoDaAnimare = slide.map((s, i) => i).filter((i) => !scelte.has(i) && conFoto(slide[i]) && ordine.includes(slide[i].layout))
    .sort((a, b) => ordine.indexOf(slide[a].layout) - ordine.indexOf(slide[b].layout) || a - b);
  for (const i of conFotoDaAnimare) { if (scelte.size >= minimo) break; scelte.add(i); }
  return [...scelte].sort((a, b) => a - b);
}

export { numeroDaContare, èData } from './render.mjs';

// il movimento: legge window.SCENA ed espone window.__seek(t); tutto dipende solo da t (fotogrammi ripetibili) e a
// t = DURATA la pagina è identica a quella ferma. Prima di __seek non tocca niente (render.mjs misura il testo così com'è).
const ANIMA = String.raw`(() => {
const S = window.SCENA, T = S.durata;
const lim = (v) => Math.min(1, Math.max(0, v));
const esce = (k) => 1 - Math.pow(1 - lim(k), 3); // parte svelta, arriva morbido
const tratto = (t, da, per) => esce((t - da) / per);
const tutti = (q) => [...document.querySelectorAll(q)];
const LINEE = ['filetto', 'riga', 'filo'];
// 1. il testo entra a scalare, un elemento dopo l'altro; filetti e righe si disegnano da sinistra
const entrate = tutti('.contenuto > *').filter((el) => !el.classList.contains('carta')).map((el, k) => ({ el, k, linea: LINEE.some((c) => el.classList.contains(c)) }));
// 2. Ken Burns: la foto si avvicina piano per tutti i 6 secondi e si ferma esattamente com'è nella pagina ferma
const foto = tutti('.slide > .foto, .banda .foto, .carta img');
// 3. il numero che sale, con la sua barra (quota su 100) o le barre del confronto in sequenza
const num = document.querySelector('.numero'), testoNum = num ? num.textContent : '';
const fmt = (v) => S.numero.prima + v.toLocaleString('it-IT', { minimumFractionDigits: S.numero.decimali, maximumFractionDigits: S.numero.decimali, useGrouping: S.numero.punti }) + S.numero.dopo;
const quota = tutti('.viz.percento .riempi'), confronti = tutti('.viz.confronto .riempi');
// 4. la linea del tempo che si disegna e il punto che avanza dalla pagina prima
const barra = document.querySelector('.barra'), linea = document.querySelector('.barra .linea');
// 5. l'evidenziatore d'oro che si stende sulle parole chiave, una dopo l'altra
const evidenzia = tutti('.verdetto .titolo .oro, .testo strong, .testo b');
const fili = tutti('.etichetta .filo');
window.__seek = (t) => {
  for (const { el, k, linea: l } of entrate) {
    const e = tratto(t, 0.12 + 0.16 * k, 0.7);
    // il fotogramma 0.0s è già leggibile e composto (è la miniatura del post): niente dissolvenza da 0, il testo sale soltanto
    // e le righe si allungano da un terzo
    el.style.opacity = '';
    el.style.transform = e >= 1 ? '' : l ? 'scaleX(' + (0.35 + 0.65 * e) + ')' : 'translateY(' + (28 * (1 - e)).toFixed(2) + 'px)';
    if (l) el.style.transformOrigin = 'left center';
  }
  const kb = (1 - Math.cos(Math.PI * lim(t / T))) / 2;
  for (const f of foto) {
    f.style.transformOrigin = '50% 30%';
    f.style.transform = kb >= 1 ? '' : 'scale(' + (1 + 0.08 * (1 - kb)).toFixed(5) + ') translateX(' + (1.6 * (1 - kb)).toFixed(4) + '%)';
  }
  // il conto parte dal 75% del valore e arriva alla cifra della slide (parola per parola) entro 0,6 s; mai da 0
  const c = tratto(t, S.conto.inizio, S.conto.durata), q = S.partenza + (1 - S.partenza) * c;
  if (num && S.numero) { const v = S.numero.valore * q; num.textContent = c >= 1 ? testoNum : fmt(S.numero.decimali ? v : Math.round(v)); }
  for (const r of quota) r.style.transform = 'scaleX(' + (Number(r.dataset.p) * q).toFixed(5) + ')';
  confronti.forEach((r, k) => { r.style.transform = 'scaleX(' + (Number(r.dataset.p) * (S.partenza + (1 - S.partenza) * tratto(t, 0.4 + 0.2 * k, 0.5))).toFixed(5) + ')'; });
  if (linea) { const e = tratto(t, 0.2, 1); linea.style.transform = 'scaleX(' + (0.35 + 0.65 * e) + ')'; linea.style.transformOrigin = 'left center'; }
  if (barra && S.xPrima != null) barra.style.setProperty('--x', (S.xPrima + (S.x - S.xPrima) * tratto(t, 0.5, 1.4)).toFixed(3) + '%');
  // il testo passa da chiaro a scuro insieme all'oro: mai scuro sul fondo scuro mentre l'evidenziatore arriva
  evidenzia.forEach((b, k) => {
    const e = tratto(t, 1.2 + 0.35 * k, 0.55);
    b.style.backgroundSize = (100 * e).toFixed(2) + '% 100%';
    b.style.color = e >= 1 ? '' : 'rgb(' + [244, 241, 234].map((v, j) => Math.round(v + ([20, 20, 22][j] - v) * e)).join(',') + ')';
  });
  for (const f of fili) f.style.transform = 'scaleX(' + (0.35 + 0.65 * tratto(t, 0.5, 0.6)) + ')';
};
window.__anima = true;
})();`;

// la pagina animata: quella ferma più il movimento (niente WebGL: solo la pagina, quindi ogni fotogramma è la pagina vera)
export function htmlAnimata(slide, i, n, variante = 0, deck = undefined) {
  const ferma = htmlSlide(slide, i, n, variante, deck);
  const x = n > 1 ? 14 + (72 * i) / (n - 1) : 50;
  const xPrima = n > 1 && i > 0 ? 14 + (72 * (i - 1)) / (n - 1) : null;
  const dati = { tipo: slide.layout, durata: DURATA, partenza: PARTENZA_CONTO, conto: CONTO, x, xPrima: slide.layout === 'dato' && slide.data ? xPrima : null,
    numero: slide.layout === 'dato' ? numeroDaContare(slide.numero) : null };
  return ferma
    .replace(/<div class="slide ([^"]*)">/, '<div class="slide $1 anima">')
    .replace('</body>', `<script>addEventListener('error',(e)=>{window.__erroreScena=String(e.message)});addEventListener('unhandledrejection',(e)=>{window.__erroreScena=String(e.reason)});window.SCENA=${JSON.stringify(dati).replace(/</g, '\\u003c')};</script><script>${ANIMA}</script></body>`);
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

function codifica(uscita) {
  const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-shortest', '-map', '0:v', '-map', '1:a',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', uscita], { stdio: ['pipe', 'ignore', 'pipe'] });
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
export async function animaPagine(scaletta, dir, { log = () => {}, browser: dato = null } = {}) {
  const n = scaletta.slide.length; // contatore e nomi dei file: una pagina per slide
  const quali = daAnimare(scaletta.slide).map((i) => ({ s: scaletta.slide[i], i, pagina: i }));
  if (!quali.length) return [];
  if (spawnSync('ffmpeg', ['-version']).status !== 0) { log('animazioni saltate: ffmpeg non c\'è'); return []; }
  fs.mkdirSync(path.join(dir, 'video'), { recursive: true });
  const deck = contestoDeck(scaletta.slide);
  const pagine = new Map(quali.map(({ s, i, pagina }) => [`/${due(pagina + 1)}.html`, htmlAnimata(s, pagina, n, variantePieno(scaletta.slide, i), deck)]));
  const srv = await server(pagine);
  const browser = dato || await apriBrowser();
  const fatti = [];
  try {
    for (const { s, pagina } of quali) {
      const nome = due(pagina + 1);
      const uscita = path.join(dir, 'video', `${nome}.mp4`);
      const p = await browser.newPage({ viewport: { width: TEMA.larghezza, height: TEMA.altezza }, deviceScaleFactor: 1 });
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
        const enc = codifica(uscita);
        let ultimo;
        try {
          for (let f = 0; f < DURATA * FPS; f++) {
            await p.evaluate((t) => window.__seek(t), f / FPS);
            ultimo = await p.screenshot({ type: 'jpeg', quality: 92 });
            if (f === 0) await controllaPrimoFotogramma(p, ultimo); // la miniatura su Instagram: già leggibile e composta
            await enc.scrivi(ultimo);
          }
        } finally { await enc.chiudi(); }
        // a conto finito il testo è quello della slide, parola per parola (mai un valore arrotondato o formattato diverso)
        const fine = await p.evaluate(() => document.querySelector('.numero')?.textContent ?? null);
        if (s.layout === 'dato' && fine !== null && fine.trim() !== String(s.numero || '').trim()) throw new Error(`cifra finale «${fine}» diversa da «${s.numero}»`);
        fs.writeFileSync(path.join(dir, 'jpg', `${nome}.jpg`), ultimo);
        await p.screenshot({ path: path.join(dir, `${nome}.png`), type: 'png' });
        fatti.push(`${nome}.mp4`);
      } catch (e) {
        fs.rmSync(uscita, { force: true });
        log(`pagina ${nome}: resta immagine (${String(e.message).split('\n')[0].slice(0, 160)})`);
      } finally { await p.close(); }
    }
  } finally {
    if (!dato) await browser.close();
    srv.close();
  }
  return fatti;
}
