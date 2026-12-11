// 🎥 Zoom del girato di ParametricReel (11/12): modulo puro (niente Remotion), lo usano ParametricReelComposition e i test in Node.
type ClipZoom = { fromSec: number; durSec: number; broll: boolean; punch: boolean; fuoco?: [number, number] };
type MotionZoom = { jumpCutZooms: [number, number]; punchInZoom: number; pushInZoom?: number };
type PunchZoom = { startSec: number; endSec: number; zoom?: number };

// Zoom del girato in un istante: lo usano la clip e il ritaglio della persona dei moduli «dietro di me», che deve combaciare
// col girato zoomato. Con motion.pushInZoom (11/12, Denis) ogni clip parlata avanza piano da 1,00 a pushInZoom lungo la
// frase (almeno PUSH_MIN_SEC, così le clip corte non corrono) e il punch-in scatta solo sull'enfasi; senza, jumpCutZooms
// alternati a ogni taglio. B-roll fermo.
const PUSH_MIN_SEC = 3;
export function zoomDelClip(clip: ClipZoom, clipIndex: number, globalSec: number, stylePack: { motion: MotionZoom }, punchIns: PunchZoom[]): number {
  if (clip.broll) return 1;
  const p = punchIns.find((q) => globalSec >= q.startSec && globalSec < q.endSec);
  if (p) return p.zoom ?? stylePack.motion.punchInZoom;
  const push = stylePack.motion.pushInZoom;
  if (push == null && clip.punch) return stylePack.motion.punchInZoom;
  if (push != null) return 1 + (push - 1) * Math.max(0, Math.min(1, (globalSec - clip.fromSec) / Math.max(clip.durSec, PUSH_MIN_SEC)));
  const [zA, zB] = stylePack.motion.jumpCutZooms;
  return clipIndex % 2 === 0 ? zA : zB;
}

// Lo zoom si ancora agli occhi (clip.fuoco, da piano.viso): la testa resta ferma quando cambia la scala
export const FUOCO_DI_BASE = '50% 35%';
export const origineZoom = (clip?: ClipZoom): string => (clip?.fuoco ? `${(clip.fuoco[0] * 100).toFixed(1)}% ${(clip.fuoco[1] * 100).toFixed(1)}%` : FUOCO_DI_BASE);
