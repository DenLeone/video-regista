// Fixture standard per l'anteprima parametrica `ParametricStylePreview` (180 frame @ 30 fps = 6 secondi).
// Nessuna dipendenza da Google Drive o da file di Denis: tutto sintetico e sicuro per il repo pubblico.

export type DemoWord = {
  readonly text: string;
  readonly startSec: number;
  readonly endSec: number;
  /** Parola da colorare con `subtitles.accentColor` (es. dai sampleSegments di Gemini). */
  readonly accent?: boolean;
  /** Modo della battuta per questa parola (kinetic-stack / word-pop), se diverso da quello dello stile. */
  readonly mode?: 'kinetic-stack' | 'word-pop';
};

export type DemoHook = {
  readonly text: string;
  readonly accentWords: readonly string[];
  readonly startSec: number;
  readonly endSec: number;
};

export type DemoCard = {
  readonly kicker: string;
  readonly metric: string;
  readonly title: string;
  readonly body: string;
  readonly startSec: number;
  readonly endSec: number;
};

export type DemoTimeline = {
  readonly durationSec: number;
  /** null = il video clonato non ha titolo (override con `hook: null`). */
  readonly hook: DemoHook | null;
  readonly punchInAtSec: number;
  readonly punchInDurationSec: number;
  readonly words: readonly DemoWord[];
  /** null = il video clonato non ha card (override con `card: null`). */
  readonly card: DemoCard | null;
};

export const DEMO_DURATION_FRAMES = 180;
export const DEMO_FPS = 30;

export const DEMO_TIMELINE: DemoTimeline = {
  durationSec: 6.0,
  hook: {
    text: 'QUESTO TEST DIMOSTRA TUTTO',
    accentWords: ['DIMOSTRA', 'TUTTO'],
    startSec: 0,
    endSec: 2.5,
  },
  punchInAtSec: 2.5,
  punchInDurationSec: 1.0,
  words: [
    { text: 'Cambiando', startSec: 0.2, endSec: 0.75 },
    { text: 'solo', startSec: 0.75, endSec: 1.25 },
    { text: 'questo', startSec: 1.25, endSec: 1.8 },
    { text: 'file', startSec: 1.8, endSec: 2.35 },
    { text: 'cambia', startSec: 2.35, endSec: 2.9 },
    { text: "l'intero", startSec: 2.9, endSec: 3.45 },
    { text: 'stile', startSec: 3.45, endSec: 4.05 },
    { text: 'del', startSec: 4.05, endSec: 4.65 },
    { text: 'video', startSec: 4.65, endSec: 5.25 },
    { text: 'intero.', startSec: 5.25, endSec: 5.85 },
  ],
  card: {
    kicker: 'Dossier · 2026',
    metric: '1,18×',
    title: 'Prova parametrica dal JSON',
    body: 'Font, colori, bordi, rotazione e grana arrivano solo dallo StylePack.',
    startSec: 3.5,
    endSec: 4.9,
  },
};
