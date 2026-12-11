// 📰 Editoriale, pagine in movimento (7/12, Denis: «three.js spacca, nel carosello possiamo mettere anche le immagini
// in movimento»). Copertina e pagine «dato» diventano video brevi (video/NN.mp4, 1080×1350, 6 s, in loop pulito);
// le altre restano immagini. Stessa pagina HTML della versione ferma, più una scena three.js dietro al testo:
//   · copertina: la foto su un piano 3D con la camera che gira piano (parallasse), polvere dorata, un riflesso di luce;
//   · dato: archi concentrici sottili e una griglia di linee lontana (parallasse leggera), il numero che conta fino al valore,
//     il punto della linea del tempo che avanza. Sobrio, va bene per qualsiasi tema (prima: anelli «atomo», 7/12).
// Il fotogramma 0 è già la pagina completa e leggibile (è la miniatura del post): il JPG di quella pagina è proprio lui.
// Se qualcosa va storto (WebGL, ffmpeg) quella pagina resta solo immagine: il carosello del giorno non salta mai per questo.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { TEMA } from './tema.ts';
import { htmlSlide, apriBrowser, comeDataUri, variantePieno, contestoDeck } from './render.mjs';

const QUI = path.dirname(new URL(import.meta.url).pathname);
const VENDOR = path.join(QUI, '..', 'motion', 'bdm', 'vendor');
const due = (n) => String(n).padStart(2, '0');
export const DURATA = 6; // secondi
export const FPS = 30;
export const CONTO = { inizio: 0.15, durata: 0.45 }; // il conto finisce a 0,6 s: il numero intermedio non resta fermo
export const PARTENZA_CONTO = 0.75; // il conto parte dal 75% del valore, mai da 0: il fotogramma 0.0s è già leggibile (e non mente troppo sulla miniatura)
// un «dato» con la foto vera dietro (7/12) resta fermo: la scena three.js coprirebbe la foto
export const animabile = (s) => s.layout === 'copertina' || (s.layout === 'dato' && !conFoto(s));
// Denis 7/12: «il 70% delle slide deve avere tassativamente o un'immagine o una grafica three.js». Oltre a copertina e dato,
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
  // Denis 7/12: «un 30% minimo di slide con motion graphics» (quel giorno tutte foto vere → 0 video). Si animano anche
  // le pagine con foto: prima dato e verdetto (foto a tutta pagina su un piano 3D), poi i ritagli (scena dietro la carta)
  const minimo = Math.ceil(QUOTA_MOTION * slide.length - 1e-9);
  const ordine = ['dato', 'verdetto', 'ritaglio'];
  const conFotoDaAnimare = slide.map((s, i) => i).filter((i) => !scelte.has(i) && conFoto(slide[i]) && ordine.includes(slide[i].layout))
    .sort((a, b) => ordine.indexOf(slide[a].layout) - ordine.indexOf(slide[b].layout) || a - b);
  for (const i of conFotoDaAnimare) { if (scelte.size >= minimo) break; scelte.add(i); }
  return [...scelte].sort((a, b) => a - b);
}

// Le date non sono quantità: «16 dicembre», «dicembre 2024», «lunedì 3», «12/10/2024», «1979», «80 d.C.» non contano mai
const MESI = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|gen|feb|mar|apr|mag|giu|lug|ago|set|sett|ott|nov|dic';
const GIORNI = 'lunedì|lunedi|martedì|martedi|mercoledì|mercoledi|giovedì|giovedi|venerdì|venerdi|sabato|domenica';
export function èData(testo) {
  const t = String(testo || '').trim().toLowerCase();
  if (new RegExp(`(^|[^\\p{L}])(${MESI}|${GIORNI})(?![\\p{L}])`, 'u').test(t)) return true; // c'è un mese o un giorno della settimana
  if (/\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}/.test(t) || /^\d{1,2}[/]\d{1,2}$/.test(t)) return true; // 12/10/2024, 3/12
  if (/(^|\s)(a\.?\s?c\.?|d\.?\s?c\.?|a\.?\s?e\.?v\.?|e\.?\s?v\.?)(\s|$)/.test(t)) return true; // 80 d.C., 44 a.C.
  return /^(nel\s+|del\s+|dal\s+|anno\s+)?(1[0-9]{3}|20[0-9]{2})$/.test(t); // un anno da solo: «1979», «nel 2010»
}

// «275.000», «5 milioni», «1,2 miliardi»: il numero iniziale (per contare) e il resto; null se non si conta (es. «N64», una data)
export function numeroDaContare(testo) {
  if (èData(testo)) return null;
  const m = String(testo || '').match(/^(\D{0,2}?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(.*)$/s);
  if (!m) return null;
  const intero = Number(m[2].replace(/\./g, ''));
  const decimali = m[3] ? m[3].length : 0;
  return { prima: m[1], valore: intero + (decimali ? Number(`0.${m[3]}`) : 0), decimali, punti: m[2].includes('.'), dopo: m[4], testo: String(testo).trim() };
}

// la scena: legge window.SCENA, disegna su #anima, espone window.__seek(t) (tutto dipende solo da t)
const SCENA = String.raw`
import * as THREE from 'three';
const S = window.SCENA, W = 1080, H = 1350, T = S.durata, TAU = Math.PI * 2;
const cv = document.getElementById('anima');
const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setPixelRatio(1); r.setSize(W, H, false); r.outputColorSpace = THREE.SRGBColorSpace;
const scena = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(35, W / H, 10, 10000);
const D = (H / 2) / Math.tan(THREE.MathUtils.degToRad(35 / 2)); // a z = 0 un pixel è un pixel
cam.position.set(0, 0, D);
const oro = new THREE.Color(S.oro), ardesia = new THREE.Color(S.neutro); // «ardesia» = grigio avorio: niente azzurro nel carosello

// polvere: ogni granello sale di un numero intero di schermi in un giro, così il loop non salta
function polvere(n, colore, zMin, zMax, dim) {
  const g = new THREE.BufferGeometry(), base = new Float32Array(n * 3), giri = [];
  let seme = 7; const rnd = () => ((seme = (seme * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) { base[i * 3] = (rnd() - .5) * W * 1.6; base[i * 3 + 1] = (rnd() - .5) * H * 1.6; base[i * 3 + 2] = zMin + rnd() * (zMax - zMin); giri.push(rnd() < .7 ? 1 : 2); }
  g.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
  const m = new THREE.PointsMaterial({ color: colore, size: dim, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending, map: puntino(), sizeAttenuation: true });
  const p = new THREE.Points(g, m); scena.add(p);
  return (t) => {
    const a = g.attributes.position.array, k = t / T;
    for (let i = 0; i < n; i++) {
      const alto = H * 1.6, y = base[i * 3 + 1] + k * giri[i] * alto;
      a[i * 3 + 1] = ((y + alto / 2) % alto + alto) % alto - alto / 2;
      a[i * 3] = base[i * 3] + Math.sin(TAU * (k + i * .013)) * 14;
    }
    g.attributes.position.needsUpdate = true;
  };
}
function puntino() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const passi = [];
if (S.foto) { // copertina, dato o verdetto con la foto a tutta pagina
  const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = S.foto; });
  const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  const cover = Math.max(W / img.width, H / img.height) * 1.12; // un po' più grande: la camera gira senza scoprire i bordi
  const piano = new THREE.Mesh(new THREE.PlaneGeometry(img.width * cover, img.height * cover), new THREE.MeshBasicMaterial({ map: tex }));
  scena.add(piano);
  passi.push((t) => { // un giro chiuso: stessa posizione a 0 e a T
    const a = TAU * t / T;
    cam.position.set(Math.sin(a) * 26, (1 - Math.cos(a)) * 10, D * (0.985 - 0.03 * (1 - Math.cos(a)) / 2));
    cam.lookAt(Math.sin(a) * 8, 0, -600);
  });
} else if (S.tipo === 'copertina') {
  passi.push((t) => { const a = TAU * t / T; cam.position.set(Math.sin(a) * 40, Math.cos(a) * 20 - 20, D); cam.lookAt(0, 0, -600); });
}
if (S.tipo === 'dato' && !S.foto) {
  const linee = (punti, colore, opacita) => {
    const m = new THREE.LineBasicMaterial({ color: colore, transparent: true, opacity: opacita, depthWrite: false });
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(punti), m); return l;
  };
  const arco = (raggio, da, lungo) => Array.from({ length: 121 }, (_, j) => { const a = da + lungo * j / 120; return new THREE.Vector3(Math.cos(a) * raggio, Math.sin(a) * raggio, 0); });
  // griglia lontana: si muove meno degli archi quando la camera si sposta (parallasse)
  const griglia = new THREE.Group(); griglia.position.z = -900;
  for (let x = -1200; x <= 1200; x += 120) griglia.add(linee([new THREE.Vector3(x, -1500, 0), new THREE.Vector3(x, 1500, 0)], ardesia, .07));
  for (let y = -1500; y <= 1500; y += 120) griglia.add(linee([new THREE.Vector3(-1200, y, 0), new THREE.Vector3(1200, y, 0)], ardesia, .07));
  scena.add(griglia);
  // cerchi concentrici sottili, e sopra un arco oro per cerchio che oscilla piano
  const centro = new THREE.Group(); centro.position.set(260, 160, -320); scena.add(centro);
  const archi = [0, 1, 2, 3, 4].map((k) => {
    const raggio = 240 + k * 95;
    centro.add(linee(arco(raggio, 0, TAU), ardesia, .16 - k * .02));
    const a = linee(arco(raggio, 0, .5 + k * .18), oro, .5 - k * .07); centro.add(a); return a;
  });
  passi.push((t) => {
    const a = TAU * t / T; // tutto torna al punto di partenza a t = T (loop pulito)
    archi.forEach((m, k) => { m.rotation.z = 1.2 * k + Math.sin(a + k * .9) * .35 * (k % 2 ? -1 : 1); });
    cam.position.set(Math.sin(a) * 34, Math.cos(a) * 16 - 16, D); cam.lookAt(0, 0, -600);
  });
}
passi.push(polvere(S.tipo === 'copertina' ? 220 : S.foto ? 140 : 60, oro, -500, 500, 7));
passi.push(polvere(70, ardesia, -300, 300, 5));

// la parte HTML: numero che conta, punto che avanza, riflesso di luce (tutto da t)
const num = document.querySelector('.numero'), punto = document.querySelector('.barra'), lampo = document.querySelector('.lampo');
const curva = (k) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)); // parte veloce, arriva morbido
const fmt = (v) => { const n = S.numero; const s = v.toLocaleString('it-IT', { minimumFractionDigits: n.decimali, maximumFractionDigits: n.decimali, useGrouping: n.punti }); return n.prima + s + n.dopo; };
const PARTENZA = S.partenza; // il conto va da PARTENZA × valore al valore, mai da 0
function html(t) {
  if (num && S.numero) { // alla fine il testo è quello della slide, parola per parola
    const k = curva(Math.min(1, Math.max(0, (t - S.conto.inizio) / S.conto.durata))), v = S.numero.valore * (PARTENZA + (1 - PARTENZA) * k);
    num.textContent = k >= 1 ? S.numero.testo : fmt(S.numero.decimali ? v : Math.round(v));
  }
  if (punto && S.xPrima != null) { const k = curva(Math.min(1, Math.max(0, (t - .2) / 1.2))); punto.style.setProperty('--x', (S.xPrima + (S.x - S.xPrima) * k).toFixed(2) + '%'); }
  if (lampo) { const k = Math.min(1, Math.max(0, (t - 1.1) / 1.4)); lampo.style.transform = 'translateX(' + (-120 + 240 * k) + '%) skewX(-18deg)'; lampo.style.opacity = k > 0 && k < 1 ? 1 : 0; }
}
window.__seek = (t) => { for (const p of passi) p(t); html(t); r.render(scena, cam); };
window.__seek(S.numero ? T : 0); // misura il testo col valore finale
window.__anima = true;
`;

const LAMPO_CSS = `.lampo{position:absolute;top:-10%;bottom:-10%;left:0;width:38%;z-index:3;pointer-events:none;opacity:0;mix-blend-mode:screen;
background:linear-gradient(90deg,rgba(255,236,200,0) 0%,rgba(255,236,200,.13) 50%,rgba(255,236,200,0) 100%)}
#anima{position:absolute;inset:0;width:1080px;height:1350px;z-index:1}
.anima .foto{display:none}.anima .numero{font-variant-numeric:tabular-nums}`;

// la pagina animata: quella ferma + canvas, riflesso e scena
export function htmlAnimata(slide, i, n, variante = 0, deck = undefined) {
  const ferma = htmlSlide(slide, i, n, variante, deck);
  const x = n > 1 ? 14 + (72 * i) / (n - 1) : 50;
  const xPrima = n > 1 && i > 0 ? 14 + (72 * (i - 1)) / (n - 1) : null;
  const foto = ['copertina', 'dato', 'verdetto'].includes(slide.layout) ? (ferma.match(/<img class="foto" src="([^"]+)"/) || [])[1] || null : null;
  const dati = { tipo: slide.layout, durata: DURATA, oro: TEMA.colori.oro, neutro: TEMA.colori.testo, partenza: PARTENZA_CONTO, conto: CONTO, foto, x, xPrima: slide.layout === 'dato' && slide.data ? xPrima : null,
    numero: slide.layout === 'dato' ? numeroDaContare(slide.numero) : null };
  return ferma
    .replace('</style>', `${LAMPO_CSS}</style><script type="importmap">{"imports":{"three":"/vendor/three.module.min.js"}}</script>`)
    .replace(/<div class="slide ([^"]*)">/, '<div class="slide $1 anima"><canvas id="anima" width="1080" height="1350"></canvas><div class="lampo"></div>')
    .replace('</body>', `<script>addEventListener('error',(e)=>{window.__erroreScena=String(e.message)});addEventListener('unhandledrejection',(e)=>{window.__erroreScena=String(e.reason)});window.SCENA=${JSON.stringify(dati).replace(/</g, '\\u003c')};</script><script type="module">${SCENA}</script></body>`);
}

// server locale: le pagine e three.js (i moduli non si caricano da file://)
async function server(pagine) {
  const s = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (pagine.has(u)) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(pagine.get(u)); }
    const f = path.join(VENDOR, path.normalize(u.replace(/^\/vendor\//, '')));
    if (u.startsWith('/vendor/') && f.startsWith(VENDOR) && fs.existsSync(f)) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(fs.readFileSync(f)); }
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
// (numero già contato, scia finita: la pagina completa) solo se il video è riuscito; restituisce i nomi dei video
export async function animaPagine(scaletta, dir, { log = () => {}, browser: dato = null } = {}) {
  const n = scaletta.slide.length; // contatore e nomi dei file: una pagina per slide
  const quali = daAnimare(scaletta.slide).map((i) => ({ s: scaletta.slide[i], i, pagina: i }));
  if (!quali.length) return [];
  if (spawnSync('ffmpeg', ['-version']).status !== 0) { log('animazioni saltate: ffmpeg non c\'è'); return []; }
  fs.mkdirSync(path.join(dir, 'video'), { recursive: true });
  const deck = contestoDeck(scaletta.slide);
  const pagine = new Map(quali.map(({ s, i, pagina }) => [`/${due(pagina + 1)}.html`, htmlAnimata(s, pagina, n, variantePieno(scaletta.slide, i), deck)]));
  const srv = await server(pagine);
  const browser = dato || await apriBrowser({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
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
