// Entrate degli stili parametrici (titolo, card, sottotitoli) sulle molle di curves.ts (11/12, motore unico): stessa funzione
// per ParametricReel e per l'anteprima ParametricStyleRenderer. `durationMs` dello stile = in quanti fotogrammi si posa la molla.
import type { EntryAnimation } from '../../stili/schema.ts';
import { crisp, pop, tra } from './curves.ts';

export type AnimationState = { opacity: number; translateY: number; scale: number };

const FERMO: AnimationState = { opacity: 1, translateY: 0, scale: 1 };

export function computeEntryAnimation(anim: EntryAnimation, localFrame: number, fps: number): AnimationState {
  if (anim.type === 'none' || anim.durationMs <= 0) return FERMO;
  const durata = Math.max(1, Math.round((anim.durationMs / 1000) * fps));
  if (anim.type === 'settle') {
    // leggibile dal fotogramma 0 (Style Guide 2.2): opaco subito, si posa di 14 px e 1,5%
    const p = localFrame <= 0 ? 0 : crisp(localFrame, fps, 0, durata);
    return { opacity: localFrame < 0 ? 0 : 1, translateY: (1 - p) * 14, scale: tra(p, 1.015, 1) };
  }
  if (anim.type === 'pop') {
    const p = pop(localFrame, fps, 0, durata);
    return { opacity: Math.min(1, p * 3), translateY: (1 - Math.min(1, p)) * 12, scale: tra(p, 0.76, 1) };
  }
  const p = crisp(localFrame, fps, 0, durata);
  if (anim.type === 'fade') return { opacity: Math.min(1, p), translateY: 0, scale: 1 };
  // slide-up: salita di 14 px (Style Guide 3.2: 10–14 px in 4–5 fotogrammi), opaca a metà strada
  if (anim.type === 'slide-up') return { opacity: Math.min(1, p * 2), translateY: (1 - p) * 14, scale: 1 };
  // expo-out
  return { opacity: Math.min(1, p * 2.5), translateY: (1 - p) * 40, scale: tra(p, 0.94, 1) };
}
