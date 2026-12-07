/*
  Black Den Motion — modalità 3D (v1.2)
  Skill creata da Den (Black Den) · IG @itsblackden · TikTok @itsblackden · YouTube @itsblackden

  Scena 3D vera (three.js, licenza MIT, in vendor/) sotto i testi HTML di motion.js:
  schede (screenshot, loghi, interfacce) che volano nello spazio, UNA luce principale con ombre morbide,
  camera su un'unica curva continua, profondità di campo che mette a fuoco quello che la camera guarda,
  bagliore leggero sulle parti chiare. Tutto dipende solo da t, come il resto della skill.

  Unità: pixel. Una scheda larga 600 a z = 0 occupa 600 px dello schermo con la camera di partenza.
*/
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const M = window.M;
const M3 = (window.M3 = { THREE });
const caricamenti = [];
const anim = [];
const VERTICI = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
class SalvaAlfa extends Pass { // copia l'immagine (con l'alfa) prima del bloom, senza cambiare quella che passa avanti
  constructor(w, h) {
    super();
    this.needsSwap = false;
    this.t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    this.q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null } }, vertexShader: VERTICI,
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }' }));
  }
  render(renderer, writeBuffer, readBuffer) {
    this.q.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.t);
    this.q.render(renderer);
  }
}
// alfa = quella di prima, o quanto è chiaro il bagliore dove prima non c'era niente (colori premoltiplicati)
const rimettiAlfa = (tex) => {
  const p = new ShaderPass({ uniforms: { tDiffuse: { value: null }, tPrima: { value: null } }, vertexShader: VERTICI,
    fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tPrima; varying vec2 vUv;
      void main() { vec4 c = texture2D(tDiffuse, vUv); float a = texture2D(tPrima, vUv).a;
        gl_FragColor = vec4(c.rgb, max(a, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0))); }` });
  p.uniforms.tPrima.value = tex;
  return p;
};

let R = null; // { renderer, scene, camera, composer, bokeh, D }
const rad = (g) => (g || 0) * Math.PI / 180;
const ease = (n) => (M.EASE[n || 'inOut'] || M.EASE.inOut);
// colori del brand: BRAND.colors.accent (formato di brand.js) o BRAND.accent
const B = () => { const b = window.BRAND || {}; return { ...b, ...(b.colors || {}) }; };

/* ---------- Scena ---------- */
// M3.init({ fov, bg, nebbia, luce: {da: [x,y,z], intensita, colore}, ambiente, fuoco: {apertura, sfocaturaMax} | false,
//           bagliore: {forza, raggio, soglia} | false, pavimento: true|false })
M3.init = (o = {}) => {
  const { width: W, height: H } = M.META;
  const fov = o.fov ?? 35;
  const D = (H / 2) / Math.tan(rad(fov / 2)); // distanza a cui 1 unità = 1 px
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: o.bg === null, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.esposizione ?? 1.25;
  const cv = renderer.domElement;
  Object.assign(cv.style, { position: 'absolute', left: 0, top: 0, width: W + 'px', height: H + 'px' });
  const stage = document.getElementById('stage');
  stage.insertBefore(cv, stage.firstChild);

  const scene = new THREE.Scene();
  const fondo = o.bg === null ? null : new THREE.Color(o.bg || B().bg || '#07070a');
  scene.background = fondo;
  if (fondo && o.nebbia !== false) scene.fog = new THREE.Fog(fondo, D * 0.9, D * 3.2);

  const camera = new THREE.PerspectiveCamera(fov, W / H, 10, D * 8);
  camera.position.set(0, 0, D);

  // UNA sola luce principale (il look cinematografico), più un riempimento debolissimo
  const l = o.luce || {};
  const key = new THREE.DirectionalLight(l.colore || '#ffffff', l.intensita ?? 2.6);
  key.position.set(...(l.da || [-0.6 * D, 0.9 * D, 0.8 * D]));
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -W, right: W, top: H, bottom: -H, near: 10, far: D * 4 });
  key.shadow.radius = 6;
  key.shadow.bias = -0.0004;
  scene.add(key, new THREE.AmbientLight('#ffffff', o.ambiente ?? 0.55));

  if (o.pavimento) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(W * 6, W * 6), new THREE.ShadowMaterial({ opacity: 0.35 }));
    p.rotation.x = -Math.PI / 2; p.position.y = -H * 0.42; p.receiveShadow = true; scene.add(p);
  }

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(window.devicePixelRatio || 1);
  composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  let bokeh = null;
  if (o.fuoco !== false) {
    const f = o.fuoco || {};
    bokeh = new BokehPass(scene, camera, { focus: D, aperture: f.apertura ?? 0.00012, maxblur: f.sfocaturaMax ?? 0.012 });
    composer.addPass(bokeh);
  }
  if (o.bagliore !== false) {
    const g = o.bagliore || {};
    // Sfondo trasparente (fasce sopra il girato): il bloom di three.js sporca l'alfa (sfondo nero al 60%, un velo sulla
    // faccia). Si salva l'alfa della scena prima del bloom e si rimette dopo; il bagliore resta solo dove c'è luce.
    const prima = o.bg === null ? new SalvaAlfa(W * renderer.getPixelRatio(), H * renderer.getPixelRatio()) : null;
    if (prima) composer.addPass(prima);
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(W, H), g.forza ?? 0.35, g.raggio ?? 0.5, g.soglia ?? 0.82));
    if (prima) composer.addPass(rimettiAlfa(prima.t.texture));
  }
  composer.addPass(new OutputPass());
  R = { renderer, scene, camera, composer, bokeh, D, fov };
  M3.D = D;
  M3.R = R; // per le scene fatte a mano: scene, camera e THREE (M3.THREE) per oggetti oltre alle schede
  return R;
};

/* ---------- Texture ---------- */
// adatta = [w, h]: la foto riempie la scheda senza deformarsi (ritaglio al centro, come object-fit: cover)
const carica = (src, adatta = null) => {
  const tex = new THREE.TextureLoader().load(src, adatta ? (t) => {
    const r = (t.image.width / t.image.height) / (adatta[0] / adatta[1]);
    if (r > 1) { t.repeat.set(1 / r, 1); t.offset.set((1 - 1 / r) / 2, 0); } else { t.repeat.set(1, r); t.offset.set(0, (1 - r) / 2); }
  } : undefined);
  caricamenti.push(new Promise((ok) => { const img = new Image(); img.onload = img.onerror = ok; img.src = src; }));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
};

// Interfaccia di esempio disegnata (quando non c'è uno screenshot vero): 'chat' | 'lista' | 'grafico' | 'profilo'
M3.ui = (tipo = 'lista', { w = 600, h = 420, colori } = {}) => {
  const c = document.createElement('canvas');
  const k = 2; c.width = w * k; c.height = h * k;
  const x = c.getContext('2d'); x.scale(k, k);
  const acc = (colori && colori[0]) || B().accent || '#2EE6D6', acc2 = (colori && colori[1]) || B().accent2 || '#FF4D6D';
  x.fillStyle = B().panel || '#15161b'; x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(0, 0, w, 54);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => { x.fillStyle = col; x.beginPath(); x.arc(28 + i * 22, 27, 7, 0, 7); x.fill(); });
  const riga = (yy, ww, op = 0.18) => { x.fillStyle = `rgba(255,255,255,${op})`; x.beginPath(); x.roundRect(32, yy, ww, 14, 7); x.fill(); };
  if (tipo === 'grafico') {
    const g = x.createLinearGradient(0, 90, 0, h - 30); g.addColorStop(0, acc); g.addColorStop(1, 'rgba(0,0,0,0)');
    const ys = [0.75, 0.62, 0.68, 0.45, 0.5, 0.3, 0.22, 0.12].map((v) => 90 + v * (h - 130));
    x.beginPath(); x.moveTo(32, h - 30); ys.forEach((y, i) => x.lineTo(32 + i * ((w - 64) / 7), y)); x.lineTo(w - 32, h - 30); x.fillStyle = g; x.globalAlpha = 0.5; x.fill(); x.globalAlpha = 1;
    x.beginPath(); ys.forEach((y, i) => (i ? x.lineTo : x.moveTo).call(x, 32 + i * ((w - 64) / 7), y)); x.strokeStyle = acc; x.lineWidth = 5; x.stroke();
  } else if (tipo === 'chat') {
    x.fillStyle = 'rgba(255,255,255,0.1)'; x.beginPath(); x.roundRect(w * 0.38, 84, w * 0.55, 56, 18); x.fill();
    x.fillStyle = acc; x.beginPath(); x.arc(46, 186, 14, 0, 7); x.fill();
    riga(170, w * 0.6, 0.28); riga(196, w * 0.7); riga(222, w * 0.5);
    x.fillStyle = 'rgba(255,255,255,0.08)'; x.beginPath(); x.roundRect(24, h - 78, w - 48, 52, 26); x.fill();
    x.fillStyle = acc; x.beginPath(); x.arc(w - 52, h - 52, 18, 0, 7); x.fill();
  } else {
    for (let i = 0; i < 4; i++) {
      const yy = 84 + i * ((h - 110) / 4);
      x.fillStyle = i === 0 ? acc : i === 1 ? acc2 : 'rgba(255,255,255,0.12)';
      x.beginPath(); x.roundRect(32, yy, 54, 54, 14); x.fill();
      riga(yy + 8, w * 0.5, 0.3); riga(yy + 32, w * 0.35);
    }
  }
  return c.toDataURL('image/png');
};

/* ---------- Schede ---------- */
const forma = (w, h, r) => {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
};
const uvNormali = (g, w, h) => {
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getY(i) + h / 2) / h);
  uv.needsUpdate = true;
};

// M3.card({ src | ui, w, h, r, spessore, x, y, z, rx, ry, rz, s, trasparente, colore })
// Una scheda con angoli arrotondati e un po' di spessore: screenshot, logo (trasparente: true) o interfaccia di esempio.
M3.card = (o = {}) => {
  const w = o.w ?? 600, h = o.h ?? 400, r = Math.min(o.r ?? 34, w / 2, h / 2), sp = o.spessore ?? (o.trasparente ? 0 : 12);
  const g = new THREE.Group();
  const geo = new THREE.ShapeGeometry(forma(w, h, r), 24); uvNormali(geo, w, h);
  const src = o.src || (o.ui ? M3.ui(o.ui, { w, h }) : null);
  const mat = new THREE.MeshStandardMaterial({ color: src ? '#ffffff' : (o.colore || B().panel || '#1b1c22'), map: src ? carica(src, o.adatta ? [w, h] : null) : null,
    roughness: 0.42, metalness: 0.05, transparent: true, alphaTest: o.trasparente ? 0.02 : 0 });
  const fronte = new THREE.Mesh(geo, mat); fronte.position.z = 0.6; fronte.castShadow = !o.trasparente; g.add(fronte);
  if (sp > 0) {
    const corpo = new THREE.Mesh(new THREE.ExtrudeGeometry(forma(w, h, r), { depth: sp, bevelEnabled: true, bevelThickness: 2, bevelSize: 2, bevelSegments: 3, curveSegments: 24 }),
      new THREE.MeshStandardMaterial({ color: o.bordo || '#0d0e12', roughness: 0.35, metalness: 0.35, transparent: true }));
    corpo.position.z = -sp - 2.5; corpo.castShadow = true; g.add(corpo); // lo smusso (2 px) resta dietro la faccia
  }
  // riflesso: banda di luce che attraversa la scheda (M3.riflesso)
  const shine = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { p: { value: -1 }, forza: { value: 0.32 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform float p; uniform float forza; void main(){ float d = abs(vUv.x + vUv.y*0.35 - p); float a = smoothstep(0.045, 0.0, d) * forza; gl_FragColor = vec4(vec3(1.0), a); }',
  }));
  shine.position.z = 1.2; g.add(shine);
  g.userData = { fronte, shine, materiali: g.children.map((m) => m.material) };
  g.position.set(o.x || 0, o.y || 0, o.z || 0);
  g.rotation.set(rad(o.rx), rad(o.ry), rad(o.rz));
  g.scale.setScalar(o.s ?? 1);
  R.scene.add(g);
  return g;
};

/* ---------- Animazione ---------- */
// M3.anim(oggetto, [{ t, x, y, z, rx, ry, rz, s, o, ease }]) — come i keyframe di motion.js; ease vale per il tratto che arriva lì.
const CHIAVI = ['x', 'y', 'z', 'rx', 'ry', 'rz', 's', 'o'];
M3.anim = (obj, keys) => {
  const k = [...keys].sort((a, b) => a.t - b.t);
  const val = (p, T) => {
    const con = k.filter((q) => q[p] != null);
    if (!con.length) return null;
    if (T <= con[0].t) return con[0][p];
    for (let i = 1; i < con.length; i++) if (T < con[i].t) {
      const a = con[i - 1], b = con[i], u = ease(b.ease)((T - a.t) / (b.t - a.t));
      return a[p] + (b[p] - a[p]) * u;
    }
    return con[con.length - 1][p];
  };
  anim.push((T) => {
    for (const p of CHIAVI) {
      const v = val(p, T);
      if (v == null) continue;
      if (p === 'x' || p === 'y' || p === 'z') obj.position[p] = v;
      else if (p === 's') obj.scale.setScalar(v);
      else if (p === 'o') (obj.userData.materiali || []).forEach((m) => { if (m.uniforms) m.uniforms.forza.value = 0.32 * v; else m.opacity = v; });
      else obj.rotation[p[1]] = rad(v);
    }
  });
};

// M3.riflesso(scheda, t, dur): la luce passa sulla scheda una volta (con il suono shimmer di motion.js)
M3.riflesso = (card, t, dur = 0.7) => {
  anim.push((T) => { card.userData.shine.material.uniforms.p.value = -0.4 + 1.8 * Math.min(1, Math.max(0, (T - t) / dur)) - (T < t ? 1 : 0); });
  if (M.sfx) M.sfx(t, 'shimmer', { gain: 0.5 });
};

// M3.pushIn(obj, t, { dur, da, riflesso, vivo }) — l'ingresso della Style Guide (7/12, Denis: niente rotazioni 3D gratuite):
// l'oggetto arriva da `da` px più lontano verso di noi (curva 0.16,1,0.3,1 come i titoli, ~0,45 s) e compare; a metà del
// push-in la luce direzionale passa sul materiale (M3.riflesso, se l'oggetto ce l'ha); poi resta vivo, 100% → 103% lento.
const EASE_ENTRATA = (u) => { // cubic-bezier(0.16, 1, 0.3, 1), risolta con Newton sulla x
  let x = u;
  for (let i = 0; i < 6; i++) { const bx = 3 * (1 - x) ** 2 * x * 0.16 + 3 * (1 - x) * x * x * 0.3 + x ** 3 - u; const d = 3 * (1 - x) ** 2 * 0.16 + 6 * (1 - x) * x * (0.3 - 0.16) + 3 * x * x * (1 - 0.3); if (Math.abs(d) < 1e-6) break; x -= bx / d; }
  x = Math.min(1, Math.max(0, x));
  return 3 * (1 - x) ** 2 * x * 1 + 3 * (1 - x) * x * x * 1 + x ** 3;
};
M3.pushIn = (obj, t, o = {}) => {
  const { dur = 0.45, da = 500, riflesso = 0.8, vivo = true } = o;
  const z = obj.position.z, s0 = obj.scale.x;
  anim.push((T) => {
    const u = EASE_ENTRATA(Math.min(1, Math.max(0, (T - t) / dur)));
    obj.position.z = z - da * (1 - u);
    obj.visible = T >= t;
    const dopo = Math.max(0, T - t - dur);
    obj.scale.setScalar(s0 * (vivo ? 1 + Math.min(0.03, dopo * 0.012) : 1));
  });
  if (riflesso && obj.userData?.shine) M3.riflesso(obj, t + dur * 0.5, riflesso);
  return obj;
};

// Interfaccia finta per lo schermo del telefono (quando non c'è uno screenshot): come quella di P.phone
const uiTelefono = (w, h) => {
  const c = document.createElement('canvas'), k = 3; c.width = w * k; c.height = h * k;
  const x = c.getContext('2d'); x.scale(k, k);
  const g0 = x.createLinearGradient(0, 0, w * 0.35, h); g0.addColorStop(0, '#1b1b1b'); g0.addColorStop(1, '#0d0d0d');
  x.fillStyle = g0; x.fillRect(0, 0, w, h);
  const box = (bx, by, bw, bh, r, col) => { x.fillStyle = col; x.beginPath(); x.roundRect(bx, by, bw, bh, r); x.fill(); };
  box(34, 110, (w - 68) * 0.6, 44, 12, '#2a2a2a');
  const g = x.createLinearGradient(34, 182, w - 34, 482); g.addColorStop(0, B().accent || '#FF6A13'); g.addColorStop(1, B().accent2 || '#FFD39A');
  box(34, 182, w - 68, 300, 28, g);
  for (let i = 0; i < 3; i++) { const yy = 510 + i * 106; box(34, yy, 84, 84, 22, '#2a2a2a'); box(152, yy + 29, w - 186, 26, 13, '#262626'); }
  return c.toDataURL('image/png');
};

// M3.telefono({ t, hold, src, x, y, w, out, sfx }) — il telefono 3D vero (Denis, prova A/B del 6/12: «three.js tutta la vita»).
// Stessi parametri e stessi tempi di P.phone: x, y = angolo in alto a sinistra in px del video (x null = centrato), w = larghezza.
// Scocca in metallo con spessore e bordi smussati, vetro nero, isola, schermo che si illumina da solo (screenshot in src,
// altrimenti un'interfaccia finta), ombra morbida sul fondo. Restituisce il gruppo (per M3.oscilla, M3.riflesso, M3.anim in più).
// Le schermate devono avere i colori veri: per questo il tone mapping «cinema» (ACES, desatura l'arancio) si spegne per tutta la scena.
M3.telefono = (o = {}) => {
  const { t = 0, hold = 3, src = null, x = null, y = 520, w = 500, out = true } = o;
  const T = THREE, { width: VW, height: VH } = M.META;
  const h = Math.round(w * 2.05), r = w * 0.155, sp = Math.round(w * 0.074), bordo = Math.round(w * 0.026);
  R.renderer.toneMapping = T.NoToneMapping;
  // riflessi per il metallo: pannelli luminosi di uno «studio» trasformati in mappa d'ambiente (una volta per scena)
  if (!R.scene.environment) {
    const studio = new T.Scene();
    const pannello = (pw, ph, pos, rot, col) => { const m = new T.Mesh(new T.PlaneGeometry(pw, ph), new T.MeshBasicMaterial({ color: col, side: T.DoubleSide }));
      m.position.set(...pos); m.rotation.set(...rot); studio.add(m); };
    pannello(6, 2, [-4, 3, 2], [0, Math.PI / 3, 0], '#ffffff');
    pannello(3, 3, [0, 0, 6], [0, Math.PI, 0], '#555555');
    pannello(2, 6, [5, 0, -1], [0, -Math.PI / 2.4, 0], '#ffd8b8');
    pannello(8, 1, [0, -4, 3], [Math.PI / 2, 0, 0], '#333333');
    R.scene.environment = new T.PMREMGenerator(R.renderer).fromScene(studio, 0.02).texture;
  }
  const sw = w - 2 * bordo, sh = h - 2 * bordo;
  const tel = M3.card({ src: src || uiTelefono(sw, sh), adatta: !!src, w: sw, h: sh, r: r - bordo * 0.6, spessore: 0 });
  // lo schermo si illumina da solo, come un display vero: i colori restano quelli dello screenshot
  const vetro = tel.userData.fronte.material;
  Object.assign(vetro, { color: new T.Color('#000'), emissive: new T.Color('#fff'), emissiveMap: vetro.map, emissiveIntensity: 1, roughness: 0.12, metalness: 0, envMapIntensity: 0.6 });
  tel.userData.fronte.castShadow = false;
  const metallo = new T.MeshStandardMaterial({ color: '#9a9aa2', metalness: 1, roughness: 0.22, envMapIntensity: 1.6, transparent: true });
  const smusso = Math.max(2, Math.round(w * 0.009));
  const scocca = new T.Mesh(new T.ExtrudeGeometry(forma(w - 2 * smusso, h - 2 * smusso, r - smusso), { depth: sp - 2 * smusso, bevelEnabled: true,
    bevelThickness: smusso, bevelSize: smusso, bevelSegments: 6, curveSegments: 32 }), metallo);
  scocca.position.z = -sp + smusso - 0.3; scocca.castShadow = true; tel.add(scocca);
  const nero = new T.Mesh(new T.ShapeGeometry(forma(w - bordo * 0.55, h - bordo * 0.55, r - bordo * 0.3), 32), new T.MeshStandardMaterial({ color: '#050505', roughness: 0.2, transparent: true }));
  nero.position.z = 0.2; tel.add(nero);
  const isola = new T.Mesh(new T.ShapeGeometry(forma(w * 0.26, w * 0.076, w * 0.038), 16), new T.MeshBasicMaterial({ color: '#000', transparent: true }));
  isola.position.set(0, sh / 2 - w * 0.044 - w * 0.038, 1.0); tel.add(isola);
  tel.userData.materiali.push(metallo, nero.material, isola.material);
  // ombra morbida sul fondo (solo con lo sfondo pieno: sopra un video trasparente sarebbe una macchia)
  if (R.scene.background) {
    const muro = new T.Mesh(new T.PlaneGeometry(VW * 4, VH * 3), new T.ShadowMaterial({ opacity: 0.45 }));
    muro.position.z = -w * 0.9; muro.receiveShadow = true; R.scene.add(muro);
  }
  // stessi keyframe di P.phone (in 3D la y va verso l'alto: entra dal basso, esce in alto)
  const X = (x == null ? 0 : x + w / 2 - VW / 2), Y = VH / 2 - (y + h / 2), end = t + hold;
  const keys = [{ t, o: 0, y: Y - 380, rx: 28, ry: 24, s: 0.9 }, { t: t + 1.0, o: 1, y: Y, rx: 10, ry: 12, s: 1, ease: 'expoOut' },
    { t: end, o: 1, y: Y, s: 1, rx: 6, ry: -10, ease: 'inOut' }];
  if (out) keys.push({ t: end + 0.5, o: 0, y: Y + 260, rx: -12, ry: -16, s: 0.95, ease: 'in' });
  tel.position.x = X;
  M3.anim(tel, keys);
  M3.riflesso(tel, t + 1.1, 0.8);
  if (M.sfx && M.AUDIO.auto && o.sfx !== false) { M.sfx(t, 'whoosh', { dur: 1.0, gain: 0.8 }); if (out) M.sfx(end, 'whoosh', { dur: 0.6, gain: 0.5, seed: 5 }); }
  return tel;
};

// M3.camera([{ pos: [x,y,z], guarda: [x,y,z] }, …], { da, a, ease, fuoco })
// UNA curva continua che passa da tutti i punti (Catmull-Rom), percorsa a velocità uniforme con un solo easing:
// niente cambi di direzione bruschi, niente "zoom avanti e poi indietro". La messa a fuoco segue il punto guardato.
M3.camera = (punti, { da = 0, a = M.META.duration, ease: e = 'inOut', tensione = 0.5 } = {}) => {
  const pos = new THREE.CatmullRomCurve3(punti.map((p) => new THREE.Vector3(...p.pos)), false, 'catmullrom', tensione);
  const look = new THREE.CatmullRomCurve3(punti.map((p) => new THREE.Vector3(...(p.guarda || [0, 0, 0]))), false, 'catmullrom', tensione);
  anim.push((T) => {
    const u = ease(e)(Math.min(1, Math.max(0, (T - da) / (a - da))));
    const P = pos.getPointAt(u), L = look.getPointAt(u);
    R.camera.position.copy(P); R.camera.lookAt(L);
    if (R.bokeh) R.bokeh.uniforms.focus.value = P.distanceTo(L);
  });
};

// M3.oscilla(oggetto, {ampiezza, velocita}): un movimento minimo continuo, così niente sta mai fermo.
// Si somma alle animazioni (viene tolto e rimesso a ogni fotogramma: il risultato dipende solo da t).
const oscilla = [];
M3.oscilla = (obj, { ampiezza = 6, velocita = 0.6, fase = 0 } = {}) => {
  const st = { dy: 0, dry: 0 };
  oscilla.push({
    togli: () => { obj.position.y -= st.dy; obj.rotation.y -= st.dry; st.dy = st.dry = 0; },
    metti: (T) => { st.dy = Math.sin(T * velocita * 2 + fase) * ampiezza; st.dry = rad(Math.sin(T * velocita + fase) * ampiezza * 0.4); obj.position.y += st.dy; obj.rotation.y += st.dry; },
  });
};

/* ---------- Avvio ---------- */
// Va chiamato al posto di M.boot(). Il 3D riceve il tempo vero di ogni sotto-fotogramma: con --mblur anche la
// camera e le schede hanno il motion blur reale. Il render aspetta che tutte le texture siano caricate.
M3.boot = () => {
  const seek = M.seek;
  M.seek = (t, tf = t) => {
    seek(t, tf);
    for (const o of oscilla) o.togli();
    for (const f of anim) f(t);
    for (const o of oscilla) o.metti(t);
    R.composer.render();
  };
  M.boot();
  const prima = window.__ready;
  window.__ready = Promise.all([prima, ...caricamenti]).then(() => { M.seek(0); return true; });
};
