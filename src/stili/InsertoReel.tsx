// 🖼️ Una foto o un video inserito nel motore unico: disegna quello che ha deciso scripts/stili/inserti-reel.mjs (pieno, fascia, schermo).
// Zero rotazioni e zero dissolvenze (Style Guide 4.4): a tutto schermo stacco netto, nella fascia la scheda sale in 10 fotogrammi.
import React from 'react';
import { AbsoluteFill, Img, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { OMBRA_SCHEDA, slancio, VIGNETTA } from '../comune';
import { postoSchermo, type Riquadro } from '../prove';
import type { StylePack } from '../../stili/schema.ts';

export type ReelInserto = {
  file: string;
  tipo: 'video' | 'immagine';
  fromSec: number;
  durSec: number;
  start?: number;
  audio?: boolean;
  /** foto della libreria: saturazione −8% (Style Guide 5.2). Le foto della cartella restano coi loro colori. */
  stock?: boolean;
  /** c'è ancora il titolo del gancio: la scheda sta sotto, la foto piena ha un velo in alto. */
  titolo?: boolean;
  /** stesso video della clip prima che prosegue: la scheda non rientra. */
  continua?: boolean;
  modo: 'pieno' | 'fascia' | 'schermo';
  ar?: number;
  box?: Riquadro;
  /** pagina verticale fitta di testo: tutta la larghezza, tagliata in basso (Denis 7/12: così si legge dal telefono). */
  dallAlto?: boolean;
  posizione?: [number, number];
  fuoco?: [number, number];
};

const ZOOM = 1.05; // = ZOOM_FOTO di scripts/stili/inserti-reel.mjs
const ARIA_TITOLO = 30;

export const InsertoReel: React.FC<{ ins: ReelInserto; stylePack: StylePack; fondoTitolo: number }> = ({ ins, stylePack, fondoTitolo }) => {
  const fr = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const zoom = 1 + (ZOOM - 1) * Math.min(1, fr / Math.max(1, ins.durSec * fps - 1)); // lineare, per tutta la durata
  const src = staticFile(`media/${ins.file}`);
  const filtro = ins.stock ? 'saturate(0.92)' : undefined;

  if (ins.modo === 'pieno') {
    const [x, y] = ins.posizione ?? [50, 50], [fx, fy] = ins.fuoco ?? [50, 50];
    const pc = (px: number) => `${((px / height) * 100).toFixed(1)}%`, sub = stylePack.subtitles.y;
    return (
      <AbsoluteFill style={{ backgroundColor: stylePack.canvas.backgroundColor, overflow: 'hidden' }}>
        {ins.tipo === 'video'
          ? <OffthreadVideo src={src} startFrom={Math.round((ins.start || 0) * fps)} muted={!ins.audio} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${x}% ${y}%`, transform: `scale(${zoom})`, transformOrigin: `${fx}% ${fy}%`, filter: filtro }} />}
        {/* velo sotto i sottotitoli: i colori della foto sono imprevedibili, l'oro ci spariva sopra */}
        {stylePack.cinema?.scrimInferiore ? null : (
          <AbsoluteFill style={{ background: `linear-gradient(to bottom, rgba(0,0,0,0) ${pc(sub - 320)}, rgba(0,0,0,0.55) ${pc(sub - 30)}, rgba(0,0,0,0.55) ${pc(sub + 200)}, rgba(0,0,0,0.25) 100%)` }} />
        )}
        {ins.titolo ? <AbsoluteFill style={{ background: `linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0.5) ${pc(fondoTitolo)}, rgba(0,0,0,0) ${pc(fondoTitolo + 260)})` }} /> : null}
      </AbsoluteFill>
    );
  }

  const ar = ins.ar ?? 1;
  const box = ins.box ?? boxSchermo(ar, stylePack, width > height, ins.titolo ? fondoTitolo + ARIA_TITOLO : 0, Boolean(ins.dallAlto));
  const sale = ins.modo === 'fascia' && !ins.continua ? slancio(fr, 0, 10) : 1;
  const stile: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', objectPosition: ins.dallAlto ? '50% 0%' : '50% 50%', display: 'block', filter: filtro };
  // il riquadro è la misura finale: si parte dal 95% e si arriva lì, così la scheda non esce mai dal suo posto
  const scala = ins.tipo === 'immagine' ? zoom / ZOOM : 1;
  return (
    <AbsoluteFill>
      {ins.modo === 'schermo' ? <Fondo src={ins.tipo === 'immagine' ? src : null} colore={stylePack.canvas.backgroundColor} /> : null}
      <div
        style={{
          position: 'absolute', left: box.left, top: box.top, width: box.w, height: box.h, borderRadius: 28, overflow: 'hidden',
          backgroundColor: stylePack.canvas.backgroundColor, boxShadow: `${OMBRA_SCHEDA}, 0 0 0 1px rgba(255,255,255,0.12)`,
          opacity: Math.min(1, sale * 1.6), transform: `translateY(${(1 - sale) * 40}px) scale(${scala})`,
        }}
      >
        {ins.tipo === 'video'
          ? <OffthreadVideo src={src} startFrom={Math.round((ins.start || 0) * fps)} muted={!ins.audio} style={stile} />
          : <Img src={src} style={stile} />}
      </div>
    </AbsoluteFill>
  );
};

// La scheda a tutto schermo, intera: nel 9:16 dove stanno le prove visive (src/prove.ts, fuori dai tasti di Instagram e sopra i sottotitoli),
// nel 16:9 e nel 4:3 al centro della zona sicura
function boxSchermo(ar: number, stylePack: StylePack, orizzontale: boolean, daY: number, dallAlto: boolean): Riquadro {
  if (!orizzontale) return postoSchermo(ar, 1, daY || undefined, dallAlto);
  const z = stylePack.canvas.safeZone, y0 = Math.max(z.yMin, daY), alt = stylePack.subtitles.y - 40 - y0;
  const w = Math.floor(Math.min(z.xMax - z.xMin, alt * ar)), h = Math.floor(w / ar);
  return { left: Math.round((z.xMin + z.xMax - w) / 2), top: Math.round(y0 + (alt - h) / 2), w, h };
}

// Fondo della scheda: la stessa foto quasi irriconoscibile (molto sfocata, scura, poco satura) sul colore dello stile, con la vignettatura.
// Si sfoca in piccolo e si ingrandisce: stesso aspetto, molto meno lavoro a fotogramma. Un video ha solo il colore dello stile.
const Fondo: React.FC<{ src: string | null; colore: string }> = ({ src, colore }) => (
  <AbsoluteFill style={{ backgroundColor: colore, overflow: 'hidden' }}>
    {src ? <Img src={src} style={{ position: 'absolute', left: '37.5%', top: '37.5%', width: '25%', height: '25%', objectFit: 'cover', filter: 'blur(18px) brightness(0.45) saturate(0.6)', transform: 'scale(5)', opacity: 0.6 }} /> : null}
    <AbsoluteFill style={{ background: VIGNETTA }} />
  </AbsoluteFill>
);
