// 🖼️ Inserti in 3D (Denis 7/12, primo render vero su Gita: foto e screenshot «piatti su sfondo nero con dissolvenze lente»).
// Ogni foto o screenshot che va a tutto schermo diventa una scena three.js di Black Den Motion, fatta prima del render:
// - fondo: la stessa immagine molto sfocata e scurita, con vignettatura (mai nero pieno), fatta qui con ffmpeg;
// - la scheda con spessore e ombra morbida sul fondo, che entra con M3.pushIn (da lontano, curva dei titoli, riflesso di luce
//   a metà, poi 100% → 103%). Zero rotazioni (Style Guide 4.4); colori veri dell'immagine (niente tone mapping, Style Guide 5.2);
// - entra e esce con uno stacco netto (il fondo c'è dal primo fotogramma, niente dissolvenze);
// - screenshot in verticale (testo fitto): la scheda prende tutta la larghezza (960) e si taglia in alto, così si legge dal telefono;
// - pagina di testo orizzontale (Denis 7/12: «la pagina intera in piccolo»): dentro la scheda l'immagine è ingrandita fino al 106%, ma le righe restano
//   intere con un filo di margine (larghezza del testo misurata dai pixel), parte dall'alto
//   e scende piano verso il centro; riconosciuta dai pixel (pagina chiara, grigia, piena di bordi netti), mai dal nome;
// - foto orizzontale: fondo più chiaro (Denis 7/12: con un'immagine 16:9 già scura il fondo al 30% era quasi nero pieno).
// La scheda sta nella striscia y 240–1240 (sopra la riga dei sottotitoli, src/comune.tsx PIENO). Se la scena non riesce,
// src/comune.tsx disegna la riserva 2D (stesso fondo sfocato, leggero scale-in). Niente nomi nei log (repo pubblico).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const W = 1080, H = 1920;
export const STRISCIA = { da: 240, a: 1240 };   // = PIENO di src/comune.tsx
export const LARGA = 960;
export const DENSO = 1;                          // sotto questo rapporto (più alta che larga) è uno screenshot da leggere
export const FONDO = { sigma: 40, luce: 0.3, saturazione: 0.8, vignetta: 'PI/3.2' };   // luce = quanto resta (30%): scuro anche con una foto chiara
// orizzontale: come il fondo di ClipView (luce ~50%, un filo di saturazione, vignettatura morbida)
export const FONDO_ORIZZ = { sigma: 40, luce: 0.48, saturazione: 1.1, vignetta: 'PI/4.5' };
export const ZOOM_TESTO = 1.06;                  // tetto 105–108%: tagliare pallini e fine riga si nota (Denis 7/12)

// pagina di testo? luma media alta, quasi niente colore, tanti bordi netti (lettere). Misurato 7/12: pagina di testo
// luma 233, sat 0,2, bordi 26; dipinto 101 / 12 / 7,7; prodotto su fondo bianco bordi 1. Senza ffmpeg: no.
export function eTesto(sorgente) {
  const misura = (vf) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', sorgente, '-frames:v', '1', '-vf', `scale=512:-2,${vf}signalstats,metadata=print:file=-`, '-f', 'null', '-'], { encoding: 'utf8' });
    const v = (k) => +(r.stdout?.match(new RegExp(`signalstats\\.${k}=([\\d.]+)`))?.[1] ?? NaN);
    return { luma: v('YAVG'), sat: v('SATAVG') };
  };
  const { luma, sat } = misura('');
  if (!(luma > 180 && sat < 10)) return false;
  return misura('format=gray,edgedetect=low=0.1:high=0.3,').luma > 12;
}

// zoom di una pagina di testo: al massimo ZOOM_TESTO, ma le righe restano intere con un filo di margine (MARGINE per lato).
// La larghezza del testo si misura dai pixel (bordi del testo → riquadro); se non si riesce, niente zoom.
export const MARGINE = 0.02;
export function zoomTesto(sorgente) {
  if (!eTesto(sorgente)) return 1;
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', sorgente, '-frames:v', '1', '-vf', 'scale=512:-2,format=gray,edgedetect=low=0.1:high=0.3', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 24 });
  const px = r.stdout, righe = px?.length / 512;
  if (!righe) return 1;
  const colonna = (c) => { let n = 0; for (let y = 0; y < righe; y++) if (px[y * 512 + c] > 60) n++; return n; };
  const piena = (c) => colonna(c) >= 3;                                  // colonna con un po' di bordi del testo
  let x0 = 0, x1 = 511;
  while (x0 < 512 && !piena(x0)) x0++;
  while (x1 > x0 && !piena(x1)) x1--;
  if (x1 <= x0) return 1;
  const bordo = Math.min(x0, 511 - x1) / 512 - MARGINE;
  return bordo > 0.005 ? +Math.min(ZOOM_TESTO, 1 / (1 - 2 * bordo)).toFixed(3) : 1;
}

// misure della scheda e ritaglio dell'immagine: { w, h, ritaglio } con ritaglio = altezza/larghezza tenuta (dall'alto) o null
export function misureScheda(ar) {
  const alta = STRISCIA.a - STRISCIA.da;
  if (ar < DENSO) {
    const h = Math.min(alta, Math.round(LARGA / ar));
    return { w: LARGA, h, ritaglio: h < Math.round(LARGA / ar) ? +(h / LARGA).toFixed(4) : null };
  }
  const w = Math.round(Math.min(LARGA, alta * ar));
  return { w, h: Math.round(w / ar), ritaglio: null };
}

// ffmpeg: l'immagine per la scheda (tagliata in alto se serve) e il fondo sfocato e scurito con vignettatura
export function argomentiImmagini(sorgente, scheda, fondo, ritaglio, f = FONDO) {
  return [
    ['-y', '-v', 'error', '-i', sorgente, '-vf', `${ritaglio ? `crop=iw:min(ih\\,iw*${ritaglio}):0:0,` : ''}scale=${LARGA * 2}:-2:flags=lanczos`, '-frames:v', '1', '-q:v', '2', scheda],
    ['-y', '-v', 'error', '-i', sorgente, '-vf', `scale=${W / 4}:${H / 4}:force_original_aspect_ratio=increase,crop=${W / 4}:${H / 4},gblur=sigma=${f.sigma / 4},`
      + `eq=saturation=${f.saturazione},colorlevels=romax=${f.luce}:gomax=${f.luce}:bomax=${f.luce},scale=${W}:${H}:flags=bicubic,vignette=angle=${f.vignetta}`, '-frames:v', '1', '-q:v', '3', fondo],
  ];
}

// il codice della scena (motore BDM, 1 unità = 1 px a z 0, y verso l'alto, centro del video = 0,0)
export function scenaInserto({ w, h }, { zoom = 1, dur = 3 } = {}) {
  const g = (x) => Number(x).toFixed(1); // numeri per GLSL
  const cy = H / 2 - (STRISCIA.da + STRISCIA.a) / 2;
  return `const T = M3.THREE, R = M3.R;
R.renderer.toneMapping = T.NoToneMapping; // i colori veri dello screenshot
const fondo = document.createElement('div');
Object.assign(fondo.style, { position: 'absolute', left: 0, top: 0, width: '${W}px', height: '${H}px', background: '#0E0F12 url(assets/fondo.jpg) center / cover' });
const stage = document.getElementById('stage'); stage.insertBefore(fondo, stage.firstChild);
// niente bloom: sulle schermate bianche fa un alone (il riflesso del push-in resta)
for (const p of R.composer.passes) if ('strength' in p) p.enabled = false;
const scheda = M3.card({ src: 'assets/scheda.jpg', w: ${w}, h: ${h}, r: ${h < 700 ? 30 : 40}, spessore: 10, y: ${cy} });
const vetro = scheda.userData.fronte.material;
Object.assign(vetro, { color: new T.Color('#000'), emissive: new T.Color('#fff'), emissiveMap: vetro.map, emissiveIntensity: 1 });
// ombra morbida: una lastra sfumata dietro la scheda, un po' più in basso, che si muove con lei (l'ombra della luce era dura)
const ombra = new T.Mesh(new T.PlaneGeometry(${w + 260}, ${h + 260}), new T.ShaderMaterial({ transparent: true, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'varying vec2 vUv; void main(){ vec2 p = (vUv - 0.5) * vec2(${g(w + 260)}, ${g(h + 260)}); vec2 q = abs(p) - vec2(${g(w / 2 - 40)}, ${g(h / 2 - 40)});'
    + ' float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 40.0; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.6 * (1.0 - smoothstep(-30.0, 110.0, d))); }' }));
ombra.position.set(0, -36, -60); ombra.renderOrder = -1; scheda.add(ombra);
scheda.userData.fronte.castShadow = false; scheda.traverse((o) => { o.castShadow = false; });
M3.pushIn(scheda, 0, { dur: 0.45, da: 500, riflesso: 0.8 });${zoom > 1.01 ? `
// testo: l'immagine al ${Math.round(zoom * 100)}% dentro la scheda, centrata in orizzontale; parte dall'alto e scende piano verso il centro
// (M3.anim muove la «y» di un oggetto finto che sposta la texture: dipende solo dal tempo, come il resto)
vetro.map.repeat.set(${(1 / zoom).toFixed(4)}, ${(1 / zoom).toFixed(4)}); vetro.map.offset.set(${((1 - 1 / zoom) / 2).toFixed(4)}, ${(1 - 1 / zoom).toFixed(4)});
const pan = { position: { set y(v) { vetro.map.offset.y = v; } } };
M3.anim(pan, [{ t: 0.45, y: ${(1 - 1 / zoom).toFixed(4)} }, { t: ${g(Math.max(0.5, dur))}, y: ${((1 - 1 / zoom) / 2).toFixed(4)}, ease: 'inOut' }]);` : ''}`;
}

// le corse di clip di fila con la stessa immagine come inserto: [{ file, ar, da, dur, clip: [indici] }]
export function corseImmagini(clips = [], solo = null) {
  const out = [];
  let t = 0;
  clips.forEach((c, i) => {
    const d = c.end - c.start;
    const ins = c.inserto;
    if (ins?.tipo === 'immagine' && !c.broll && (!solo || solo.has(i))) {
      const ultima = out[out.length - 1];
      if (ultima && ultima.file === ins.file && Math.abs(ultima.da + ultima.dur - t) < 1e-6) { ultima.dur += d; ultima.clip.push(i); }
      else out.push({ file: ins.file, ar: ins.ar || 1, da: t, dur: d, clip: [i] });
    }
    t += d;
  });
  return out;
}

/**
 * Le scene 3D degli inserti, in `media` accanto alle immagini. Mette `scena3d` sugli inserti delle clip; se una scena non
 * riesce l'inserto resta senza (riserva 2D). deps: renderScena (scripts/bdm.mjs), run(cmd, args), log.
 */
// k = sotto-fotogrammi dell'otturatore: 2 e non 4 (il movimento è solo il push-in di 0,45 s; a 4 il render era ~4 volte più lento:
// 195 s per 2,4 s di inserto, misurato 7/12)
export async function inserti3D(piano, { media, solo = null, renderScena, run, log = () => {}, fps = 30, k = 2 }) {
  const corse = corseImmagini(piano.clips, solo);
  let fatte = 0;
  for (const c of corse) {
    const sorgente = path.join(media, c.file);
    if (!fs.existsSync(sorgente)) continue;
    const dur = +(c.dur + 0.2).toFixed(2);
    const chiave = crypto.createHash('md5').update(`${c.file}|${fs.statSync(sorgente).size}|${dur}|v4`).digest('hex').slice(0, 12);
    const nome = `ins3d_${chiave}.mp4`, uscita = path.join(media, nome);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ins3d-'));
    try {
      if (!fs.existsSync(uscita)) {
        const m = misureScheda(c.ar), orizz = c.ar >= DENSO;
        const scheda = path.join(tmp, 'scheda.jpg'), fondo = path.join(tmp, 'fondo.jpg');
        for (const a of argomentiImmagini(sorgente, scheda, fondo, m.ritaglio, orizz ? FONDO_ORIZZ : FONDO)) run('ffmpeg', a);
        const mov = path.join(tmp, 'scena.mov');
        await renderScena({ codice: scenaInserto(m, { zoom: orizz ? zoomTesto(sorgente) : 1, dur }), opz: { w: W, h: H, dur }, media: [{ file: scheda, nome: 'scheda.jpg' }, { file: fondo, nome: 'fondo.jpg' }], uscita: mov, fps, k });
        run('ffmpeg', ['-y', '-v', 'error', '-i', mov, '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', `${uscita}.tmp.mp4`]);
        fs.renameSync(`${uscita}.tmp.mp4`, uscita);
      }
      for (const i of c.clip) piano.clips[i].inserto = { ...piano.clips[i].inserto, scena3d: nome };
      fatte++;
    } catch (e) {
      fs.rmSync(`${uscita}.tmp.mp4`, { force: true });
      log(`inserto 3D non riuscito (${String(e.message || e).split('\n')[0].slice(0, 80).replace(/\/\S+/g, '…')}): resta la scheda 2D`);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  if (corse.length) log(`inserti 3D: ${fatte} su ${corse.length}`);
  return fatte;
}
