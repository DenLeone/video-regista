// Tema comune delle 4 grafiche del motore unico (11/12): colori e font arrivano dallo StylePack (blackden-v1: carta scura,
// avorio, oro per l'accento, ardesia per numeri e date), mai scritti qui. Più due pezzi condivisi: l'uscita e la grana.
import React from 'react';
import { Easing, interpolate } from 'remotion';

export type TemaGrafiche = {
  sfondo: string;
  testo: string;
  accento: string;
  /** numeri e date (blackden-v1: #7FA6C9). */
  numeri: string;
  /** parole negative, rischi (Style Guide 3.3: rosso mattone). */
  negativo: string;
  fontTitolo: string;
  fontOcchiello: string;
  fontCorpo: string;
  fontMono: string;
  raggio: number;
  ombra: string;
};

export type Formato = '9:16' | '16:9' | '4:3'; // 4:3 (1440×1080): come il 16:9 per i layout, la zona sicura arriva da fuori

/** Uscita che accelera e va (Style Guide 4.4: 5–7 fotogrammi, ease-in): opacità 1 → 0 negli ultimi `n` fotogrammi. */
export function uscita(frame: number, durata: number, n = 6): number {
  return interpolate(frame, [durata - n, durata], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic) });
}

/** Micro-grana leggera e viva (seme che cambia ogni 2 fotogrammi), per le scene a tutto schermo. */
export const Grana: React.FC<{ frame: number; w: number; h: number; opacita?: number }> = ({ frame, w, h, opacita = 0.07 }) => {
  const seme = Math.floor(frame / 2) % 8;
  const id = `grana-mg-${seme}`;
  return (
    <svg width={w} height={h} style={{ position: 'absolute', inset: 0, opacity: opacita, mixBlendMode: 'overlay', pointerEvents: 'none' }}>
      <filter id={id}>
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={seme + 1} />
      </filter>
      <rect width={w} height={h} filter={`url(#${id})`} />
    </svg>
  );
};

/** colore con trasparenza da #RRGGBB. */
export const alfa = (hex: string, a: number) => {
  const h = hex.replace('#', '').slice(0, 6);
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
