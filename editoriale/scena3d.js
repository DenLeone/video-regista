// 🧊 La scena Three.js della copertina News: gira nel browser, dentro la pagina animata (anima.mjs), sotto i testi HTML.
// Tutto dipende solo da t: niente requestAnimationFrame, niente orologio, niente numeri casuali. Stesso t = stesso fotogramma.
//   foto    la foto vera su un piano: avvicinamento lento attorno al volto, soggetto e sfondo si muovono di pochi pixel in modo diverso,
//           logo estruso nell'angolo libero (mai su volti, header o titolo)
//   scena   senza foto: rilievo con curve di livello e il soggetto (logo od oggetto) grande in primo piano, inciso dalle stesse curve
//   oggetti quando il fatto è una quota: gli oggetti del disegno (oggetti.mjs) con lo spessore, ognuno al suo posto
//   dati    il rilievo resta appena visibile dietro al grafico
// Colori scritti già in sRGB (ShaderMaterial senza gestione del colore): escono identici al CSS della pagina.
import * as THREE from 'three';
import { SVGLoader } from './SVGLoader.js';

THREE.ColorManagement.enabled = false;
const C = window.SCENA3D, W = C.box.w, H = C.box.h, T = C.durata; // la tela è grande quanto la scena, non quanto la pagina
const rgb = (hex) => new THREE.Color(hex);
const FONDO = rgb(C.colori.fondo), AVORIO = rgb(C.colori.testo), ACCENTO = rgb(C.colori.accento);
const lim = (v) => Math.min(1, Math.max(0, v));
const arriva = (t, da, per) => 1 - Math.pow(1 - lim((t - da) / per), 3); // parte svelta, arriva morbida

const canvas = document.querySelector('canvas.tre');
const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
R.outputColorSpace = THREE.LinearSRGBColorSpace;
R.setPixelRatio(1); R.setSize(W, H, false); R.autoClear = false; R.setClearColor(0x000000, 0);
const gl = R.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
window.__motore3d = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));

// ── il rilievo ──
const RILIEVO = `
uniform float seme, fase;
float quota(vec2 p){ return .62*sin(.52*p.x+seme)*cos(.47*p.y+seme*1.3+fase*.5) + .30*sin(1.15*p.x-.72*p.y+seme*2.+fase) + .14*sin(2.1*p.x+1.6*p.y+seme*.7-fase*.8) + .05*sin(4.3*p.x-3.1*p.y+seme); }`;
function rilievo(forza, segno = 0.42) {
  const g = new THREE.PlaneGeometry(26, 20, 300, 230); g.rotateX(-Math.PI / 2);
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { seme: { value: C.seme }, fase: { value: 0 }, fondo: { value: FONDO }, avorio: { value: AVORIO }, accento: { value: ACCENTO }, forza: { value: forza }, segno: { value: segno }, basso: { value: C.tipo === 'dati' ? -200 : 0 }, alto: { value: H }, luce: { value: new THREE.Vector3() } },
    vertexShader: `${RILIEVO}
      varying float vQ; varying vec3 vN; varying float vD;
      void main(){ vec3 p=position; float e=.05; vQ=quota(p.xz); p.y+=vQ;
        vN=normalize(vec3(vQ-quota(position.xz+vec2(e,0.)), e, vQ-quota(position.xz+vec2(0.,e))));
        vec4 m=modelViewMatrix*vec4(p,1.); vD=-m.z; gl_Position=projectionMatrix*m; }`,
    fragmentShader: `uniform vec3 fondo, avorio, accento, luce; uniform float forza, segno, basso, alto; varying float vQ, vD; varying vec3 vN;
      void main(){
        float f=vQ*9., w=fwidth(f), d=abs(fract(f-.5)-.5)/w, riga=(1.-smoothstep(.55,1.5,d))*(1.-smoothstep(.35,.8,w));
        float n5=abs(mod(floor(f+.5),5.)); float grossa=step(n5,.5);
        float l=max(0.,dot(normalize(vN),normalize(luce)));
        vec3 c=fondo+vec3(.085,.105,.118)*pow(l,1.6);
        c=mix(c, mix(avorio,accento,grossa), riga*mix(segno,1.,grossa)*(segno+(1.-segno)*l));
        float nebbia=smoothstep(6.5,15.,vD), giu=smoothstep(basso,basso+150.,gl_FragCoord.y), su=1.-smoothstep(alto-250.,alto-90.,gl_FragCoord.y);
        gl_FragColor=vec4(mix(fondo,c,(1.-nebbia)*giu*su*forza),1.);
      }`,
  }));
}

// ── il logo: il tracciato SVG estruso, tinta unita, mai deformato ──
function logo(l, altezza, { faccia = AVORIO, spessore = 2.2, fianco = ACCENTO, largo = altezza * 1.9, inciso = 0 } = {}) {
  const dati = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${l.d}"${l.regola ? ` fill-rule="${l.regola}"` : ''}/></svg>`);
  const forme = dati.paths.flatMap((p) => SVGLoader.createShapes(p));
  const [bx, by, bw, bh] = l.b, k = Math.min(altezza / bh, largo / bw), u = Math.max(bw, bh) / 24; // u = 1 per i loghi (riquadro 24×24)
  const g = new THREE.ExtrudeGeometry(forme, { depth: spessore * u, bevelEnabled: true, bevelThickness: 0.12 * u, bevelSize: 0.06 * u, bevelSegments: 2, curveSegments: 14 });
  g.translate(-(bx + bw / 2), -(by + bh / 2), -spessore * u / 2); g.scale(k, -k, k); // la y dell'SVG va in giù
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true,
    uniforms: { avorio: { value: faccia }, accento: { value: fianco }, fondo: { value: FONDO }, luce: { value: new THREE.Vector3() }, vista: { value: 1 }, inciso: { value: inciso }, seme: { value: C.seme }, fase: { value: 0 } },
    vertexShader: 'varying vec3 vN, vL; varying vec2 vP; void main(){ vP=position.xy/150.; vL=normal; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `${RILIEVO} uniform vec3 avorio, accento, fondo, luce; uniform float vista, inciso; varying vec3 vN, vL; varying vec2 vP;
      void main(){ float faccia=step(.7,abs(normalize(vL).z)); float l=abs(dot(normalize(vN),normalize(luce)));
        vec3 davanti=avorio*(inciso>.5?.74+.26*l:.60+.40*l);
        if(inciso>.5){ // le curve del rilievo scavate nella faccia: un solco scuro e il suo filo di luce
          float q=quota(vP), f=q*7., w=fwidth(f), d=abs(fract(f-.5)-.5)/w;
          davanti*=.88+.12*smoothstep(-1.,1.,q); davanti=mix(davanti,fondo,.62*(1.-smoothstep(1.1,2.2,d))); }
        vec3 c=mix(mix(fondo,accento,inciso>.5?.30+.70*l:.18+.42*l), davanti, faccia); gl_FragColor=vec4(c,vista); }`,
  }));
  m.userData = { w: bw * k, h: bh * k };
  return m;
}

// ── la foto sul suo piano: 1 unità = 1 pixel della pagina ──
async function piano(f) {
  const im = new Image(); im.src = f.src; await im.decode();
  const tx = new THREE.Texture(im); tx.colorSpace = THREE.NoColorSpace; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.anisotropy = 4; tx.needsUpdate = true;
  const t = f.taglio, b = C.box, g = new THREE.PlaneGeometry(b.w, b.h, 90, 64);
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { foto: { value: tx }, taglio: { value: new THREE.Vector4(t.x, t.y, t.w, t.h) }, centro: { value: new THREE.Vector2(f.centro[0], f.centro[1]) }, raggio: { value: f.raggio }, dim: { value: new THREE.Vector2(b.w, b.h) }, zoom: { value: 1 }, scosta: { value: new THREE.Vector2() }, lama: { value: 0 }, fondo: { value: FONDO } },
    vertexShader: `uniform vec2 centro, dim, scosta; uniform float raggio; varying vec2 vP;
      void main(){ vec2 p=vec2(position.x+dim.x*.5, dim.y*.5-position.y); vP=p;
        float vicino=exp(-dot(p-centro,p-centro)/(2.*raggio*raggio)); // il soggetto è più vicino dello sfondo
        vec2 orlo=smoothstep(vec2(0.),vec2(120.),p)*smoothstep(vec2(0.),vec2(120.),dim-p); // i bordi restano fermi: mai un buco
        vec2 s=scosta*vicino*orlo.x*orlo.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x+s.x,position.y-s.y,vicino*30.,1.); }`,
    fragmentShader: `uniform sampler2D foto; uniform vec4 taglio; uniform vec2 centro, dim; uniform float zoom, lama; uniform vec3 fondo; varying vec2 vP;
      void main(){ vec2 p=centro+(vP-centro)/zoom; vec2 uv=taglio.xy+p/dim*taglio.zw; vec3 c=texture2D(foto,vec2(uv.x,1.-uv.y)).rgb;
        float x=(vP.x+vP.y*.45)/(dim.x+dim.y*.45)-lama; c*=1.+.10*exp(-x*x/.012);
        c=mix(c,fondo,.42*smoothstep(dim.y-150.,dim.y,vP.y)); gl_FragColor=vec4(c,1.); }`,
  }));
}

const D = 2400, pixel = new THREE.PerspectiveCamera(2 * Math.atan(H / 2 / D) * 180 / Math.PI, W / H, 10, 6000); pixel.position.z = D;
const inPagina = (m, x, y) => m.position.set(x - C.box.x - W / 2, H / 2 - (y - C.box.y), 0);
const vista = new THREE.PerspectiveCamera(34, C.box.w / C.box.h, 0.1, 60);
const sfondo = new THREE.Scene(), davanti = new THREE.Scene();
let terra = null, marchio = null, foto = null, oggetti = [];

if (C.tipo === 'foto') {
  foto = await piano(C.foto); inPagina(foto, C.box.x + C.box.w / 2, C.box.y + C.box.h / 2); davanti.add(foto);
  if (C.logo && C.posto) { marchio = logo(C.logo, C.posto.lato); marchio.position.z = 60; davanti.add(marchio); }
} else if (C.tipo === 'oggetti') {
  // quello che manca è il tratteggio della pagina: qui c'è solo la sua comparsa (window.FANTASMA)
  oggetti = C.posti.map((p, i) => {
    const m = logo(C.logo, p.h, { largo: p.w, faccia: p.stato === 'pieno' ? AVORIO : ACCENTO, fianco: p.stato === 'pieno' ? ACCENTO : AVORIO, spessore: C.posti.length > 1 ? 4.4 : 3.4 });
    m.userData = { ...m.userData, ...p, i, cx: p.x + p.w / 2, cy: p.y + p.h / 2 }; davanti.add(m); return m;
  });
} else {
  terra = rilievo(C.tipo === 'dati' ? 0.24 : 1, C.tipo === 'scena' && !C.logo ? 0.8 : 0.42); sfondo.add(terra);
  if (C.tipo === 'scena' && C.logo) { marchio = logo(C.logo, C.posto.h, { largo: C.posto.w, spessore: C.posto.inciso ? 3.2 : 1.2, inciso: C.posto.inciso ? 1 : 0 }); davanti.add(marchio); }
}

window.__tre = (t) => {
  const p = lim(t / T), giro = arriva(t, 0, 1.6);
  R.clear();
  if (foto) {
    const u = foto.material.uniforms;
    u.zoom.value = 1 + (C.foto.zoom - 1) * (1 - (1 - Math.cos(Math.PI * p)) / 2);
    u.scosta.value.set(-9 + 18 * p, -3 + 6 * p);
    u.lama.value = -0.25 + 1.5 * p;
    if (marchio) {
      inPagina(marchio, C.posto.x, C.posto.y + 26 * (1 - giro)); marchio.position.z = 60;
      marchio.rotation.set(0.10, -0.75 + 0.35 * giro + 0.75 * p, 0);
      marchio.material.uniforms.luce.value.set(-0.9 + 1.5 * p, 0.45, 0.75); marchio.material.uniforms.vista.value = 0.55 + 0.45 * giro;
    }
    R.render(davanti, pixel);
    return;
  }
  if (oggetti.length) {
    for (const m of oggetti) {
      const { i, cx, cy, stato } = m.userData, solo = oggetti.length === 1, s = m.material.uniforms, f = stato === 'vuoto' ? window.FANTASMA(t) : null;
      inPagina(m, cx, cy - (f ? f.su : 0));
      const q = 0.5 * Math.PI * (p * 1.5 + i * 0.16); // onda: ogni oggetto un po' dopo il vicino, mai di taglio
      m.rotation.set(solo ? 0.10 : 0.06, (solo ? 0.62 : 0.52) * Math.cos(q + 0.35) * -1, 0);
      s.luce.value.set(-0.8 + 1.3 * p, 0.4, 0.75); s.vista.value = f ? f.vista : 1; m.visible = s.vista.value > 0.002;
    }
    R.render(davanti, pixel);
    return;
  }
  const u = terra.material.uniforms;
  u.fase.value = 0.55 * p; u.luce.value.set(-0.95 + 0.7 * p, 0.42, -0.35);
  vista.position.set(-1.5 + 2.4 * p, 2.75 - 0.25 * p, 7.1 - 0.7 * p); vista.lookAt(0.15, 0.55, 0);
  if (marchio) {
    inPagina(marchio, C.posto.x + C.posto.w / 2, C.posto.y + C.posto.h / 2 + 14 * (1 - giro));
    marchio.rotation.set(0.10, -0.55 + 0.22 * giro + 0.68 * p, 0);
    const m = marchio.material.uniforms; m.luce.value.set(-0.85 + 1.5 * p, 0.4, 0.7); m.fase.value = 0.9 * p;
  }
  R.render(sfondo, vista);
  if (marchio) { R.clearDepth(); R.render(davanti, pixel); } // il logo sempre davanti: una collina non lo taglia mai
};
window.__tre(0);
const errore = gl.getError(), rotti = R.info.programs.filter((x) => x.diagnostics && !x.diagnostics.runnable);
if (errore || rotti.length || gl.isContextLost()) throw new Error(`WebGL: ${errore ? `errore ${errore}` : rotti.length ? 'shader non compilato' : 'contesto perso'}`);
window.__tre_pronta = true;
