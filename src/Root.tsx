import React from 'react';
import { Composition, Still } from 'remotion';
import { Blueprint } from './Blueprint';
import { Cinematico } from './Cinematico';
import { Kal } from './Kal';
import { KalOrizzontale } from './KalOrizzontale';
import { Collage, durataCollage, PropsCollage } from './Collage';
import { Copertina, PropsCopertina } from './Copertina';
import { DocNintendo, DURATA_DOC } from './DocNintendo';
import { PropsRotolo, Rotolo } from './Rotolo';
import { MotionCollage } from './MotionCollage';
import { ListaUI, Pezzo } from './ListaUI';
import { Focus } from './Focus';
import { SuMisura } from './SuMisura';
import { ProvaIcone } from './iconeConcetto';
import { ProvaCaratteri } from './ProvaCaratteri';
import { ProvaFont } from './presentazione/ProvaFont';
import { ProvaScene } from './presentazione/ProvaScene';
import { Presentazione, PropsPresentazione } from './presentazione/Presentazione';
import { Unboxing, PropsUnboxing } from './unboxing/Unboxing';
import { Documentario } from './documentario/Documentario';
import { Redazione, type PropsRedazione } from './redazione/Redazione';
import type { PropsDocumentario } from './documentario/tipi';
import { Racconto } from './racconto/Racconto';
import { Doc169, type PropsDoc169 } from './doc169/Doc169';
import { Racconto as PropsRacconto } from './racconto/tipi';
import { durataTotale, FPS, fpsDi, H, Piano, W } from './piano';
import { ParametricStyleRenderer, type ParametricStyleRendererProps } from './stili/ParametricStyleRenderer';
import { ParametricReelComposition, type ParametricReelProps } from './stili/ParametricReelComposition';
import { DEMO_DURATION_FRAMES, DEMO_FPS, DEMO_TIMELINE } from './stili/demoTimeline';
import { StylePackSchema } from '../stili/schema.ts';
import { dimensioni, formatoValido } from '../stili/formato.ts';
import blackdenV1Raw from '../stili/blackden-v1/style.json';

const defaultStylePack = StylePackSchema.parse(blackdenV1Raw);

// Piano di esempio per lo Studio: il render vero riceve --props=work/piano.json
const esempio: Piano = {
  titolo: 'Esempio',
  tavola: 'TAV. TEST',
  soggetto: 'SOGGETTO',
  clips: [],
  keywords: [{ at: 0.6, dur: 2, word: 'BLUEPRINT', note: '// stile firma', tag: 'A-01' }],
  flickers: [],
  sponsor: null,
};

// ogni stile è una composizione con lo stesso piano (vedi STILI in scripts/regista.mjs)
// fps del piano (camera principale): il girato a 24p resta fluido invece di ripetere fotogrammi
const metadati = ({ props }: { props: Piano }) => ({
  fps: fpsDi(props),
  durationInFrames: Math.max(30, Math.round(durataTotale(props) * fpsDi(props))),
});

export const Root: React.FC = () => (
  <>
    <Composition id="IconeProva" component={ProvaIcone} fps={30} width={1080} height={1920} durationInFrames={54} />
    <Still id="PresentazioneFont" component={ProvaFont} width={2160} height={3840} />
    {/* caratteri BlackDen (30/11): tre coppie titoli + sottotitoli da scegliere */}
    <Still id="ProvaCaratteri" component={ProvaCaratteri} width={1080} height={1920} defaultProps={{ coppia: 'officina' as const }} />
    <Composition id="PresentazioneProva" component={ProvaScene} fps={30} width={2160} height={3840} durationInFrames={480} />
    {/* stile Presentazione del flusso locale: livello trasparente sopra il video vero (pc/locale/presentazione.mjs) */}
    <Composition id="Presentazione" component={Presentazione} fps={30} width={2160} height={3840} durationInFrames={300}
      defaultProps={{ durata: 10, cartella: "presentazione/esempio", scene: [] } as PropsPresentazione}
      calculateMetadata={({ props }) => ({ fps: props.fps ?? 30, durationInFrames: Math.max(1, Math.round(props.durata * (props.fps ?? 30))) })} />
    {/* stile Redazione: grafica trasparente sopra un video di opinione su un fatto di cronaca (pc/locale/redazione.mjs) */}
    <Composition id="Redazione" component={Redazione} fps={30} width={2160} height={3840} durationInFrames={300}
      defaultProps={{ durata: 10, cartella: 'redazione/esempio', elementi: [] } as PropsRedazione}
      calculateMetadata={({ props }) => ({ fps: props.fps ?? 30, durationInFrames: Math.max(1, Math.round(props.durata * (props.fps ?? 30))) })} />
    {/* stile Documentario del flusso locale: piano sequenza verticale con Denis dentro il mondo (pc/locale/doc-mondo.mjs) */}
    <Composition id="Documentario" component={Documentario} fps={30} width={1080} height={1920} durationInFrames={300}
      defaultProps={{ durata: 10, vista: 1600, mondo: { w: 4000, h: 4000, tema: 'archivio' }, camera: [{ t: 0, x: 2000, y: 2000, zoom: 1 }], oggetti: [], eventi: [] } as PropsDocumentario}
      calculateMetadata={({ props }) => ({ fps: props.fps ?? 30, durationInFrames: Math.max(1, Math.round(props.durata * (props.fps ?? 30))) })} />
    {/* stile Unboxing del flusso locale: titolo, schede e chiusura sopra le riprese del prodotto (pc/locale/unboxing.mjs) */}
    <Composition id="Unboxing" component={Unboxing} fps={30} width={2160} height={3840} durationInFrames={300}
      defaultProps={{ durata: 10, cartella: "unboxing/esempio", titolo: "Prodotto", schede: [] } as PropsUnboxing}
      calculateMetadata={({ props }) => ({ fps: props.fps ?? 30, durationInFrames: Math.max(1, Math.round(props.durata * (props.fps ?? 30))) })} />
    <Composition id="Blueprint" component={Blueprint} fps={FPS} width={W} height={H}
      durationInFrames={90} defaultProps={esempio} calculateMetadata={metadati} />
    <Composition id="Cinematico" component={Cinematico} fps={FPS} width={W} height={H}
      durationInFrames={90} calculateMetadata={metadati}
      defaultProps={{ ...esempio, keywords: [{ at: 0.4, dur: 2.5, word: 'ROG ALLY X', tag: 'ASUS', note: '20 anniversario' }] }} />
    <Composition id="Kal" component={Kal} fps={FPS} width={W} height={H}
      durationInFrames={90} calculateMetadata={metadati}
      defaultProps={{ ...esempio, keywords: [{ at: 0.4, dur: 2.5, word: 'RODE WIRELESS', note: 'Pro' }] }} />
    {/* Kal in 16:9 (23/11, TikTok orizzontale) */}
    <Composition id="KalOrizzontale" component={KalOrizzontale} fps={FPS} width={1920} height={1080}
      durationInFrames={90} calculateMetadata={metadati}
      defaultProps={{ ...esempio, keywords: [{ at: 0.4, dur: 2.5, word: 'RODE WIRELESS', note: 'Pro' }] }} />
    <Composition id="MotionCollage" component={MotionCollage} fps={FPS} width={W} height={H}
      durationInFrames={90} calculateMetadata={metadati} defaultProps={esempio} />
    <Composition id="ListaUI" component={ListaUI} fps={FPS} width={W} height={H}
      durationInFrames={90} calculateMetadata={metadati} defaultProps={esempio} />
    <Composition id="Focus" component={Focus} fps={FPS} width={W} height={H}
      durationInFrames={90} calculateMetadata={metadati} defaultProps={esempio} />
    {/* Racconto: piano sequenza cinematografico 21:9 disegnato col codice (src/racconto, props in work/racconto) */}
    {/* Documentario 16:9 (scripts/doc169.mjs): girato col look D2 e titoli con la parola rossa */}
    <Composition id="Doc169" component={Doc169} width={1920} height={1080} fps={24} durationInFrames={240}
      defaultProps={{ video: '', durata: 10, fps: 24, bande: true, titoli: [{ at: 0.5, dur: 6, piccolo: 'Capitolo 1', grande: 'Come è iniziato', rosso: 'tutto' }] } as PropsDoc169}
      calculateMetadata={({ props }) => ({ fps: props.fps || 24, durationInFrames: Math.max(24, Math.round(props.durata * (props.fps || 24))) })} />
    <Composition id="Racconto" component={Racconto} fps={30} width={3840} height={1646} durationInFrames={300}
      calculateMetadata={({ props }: { props: PropsRacconto }) => ({ durationInFrames: Math.max(30, Math.round(props.durata * 30)) })}
      defaultProps={{ durata: 10, mondo: { w: 4000, h: 3000 }, camera: [{ t: 0, x: 2000, y: 1500, zoom: 1 }, { t: 10, x: 2100, y: 1500, zoom: 1.1 }], oggetti: [], eventi: [] } as PropsRacconto} />
    {/* un contenitore di Lista UI da solo (campionario per DaVinci, pc/campionario.mjs) */}
    <Composition id="Pezzo" component={Pezzo} fps={30} width={W} height={H} durationInFrames={90}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(15, Math.round(props.durata * 30)) })}
      defaultProps={{ s: { at: 0, dur: 3, tipo: 'capitolo' as const, numero: 1, titolo: 'Contesto' }, durata: 3 }} />
    {/* stili creati da Drive: la grafica arriva in props.grafica (scripts/stile-su-misura.mjs) */}
    <Composition id="SuMisura" component={SuMisura} fps={FPS} width={W} height={H}
      durationInFrames={90} calculateMetadata={metadati} defaultProps={esempio} />
    {/* motion graphic a ritagli in 4K verticale: tutto in scena.json (pc/collage.mjs) */}
    <Composition id="Collage" component={Collage} fps={30} width={2160} height={3840} durationInFrames={300}
      defaultProps={{ cartella: 'collage/esempio', scene: [] } as PropsCollage}
      calculateMetadata={({ props }) => ({ fps: props.fps ?? 30, durationInFrames: Math.max(1, Math.round(durataCollage(props) * (props.fps ?? 30))) })} />
    {/* documentario a piano sequenza (prova Nintendo): tutto in src/DocNintendo.tsx */}
    <Composition id="DocNintendo" component={DocNintendo} fps={30} width={2160} height={3840} durationInFrames={Math.round(DURATA_DOC * 30)} />
    {/* Rotolo: documentario a piano sequenza descritto da beats.json (pc/rotolo/LEGGIMI.md) */}
    <Composition id="Rotolo" component={Rotolo} fps={30} width={2160} height={3840} durationInFrames={300}
      defaultProps={{ titolo: 'Esempio', cartella: 'collage/doc-nintendo', voce: 'vo.wav', durata: 10, beats: [{ t: 0.5, elementi: [{ tipo: 'anno', testo: '1889' }] }] } as PropsRotolo}
      calculateMetadata={({ props }) => ({ fps: props.fps ?? 30, durationInFrames: Math.max(1, Math.round(props.durata * (props.fps ?? 30))) })} />
    {/* copertina per Reel e TikTok: props da scripts/regista.mjs (copertina) */}
    <Still id="Copertina" component={Copertina} width={W} height={H}
      defaultProps={{ sfondo: 'media/copertina-sfondo.jpg', testo: 'Titolo di prova', evidenzia: ['prova'], grafica: null } as PropsCopertina} />
    {/* la stessa, 16:9: per i video orizzontali (Kal Orizzontale) */}
    <Still id="CopertinaOrizzontale" component={Copertina} width={1920} height={1080}
      defaultProps={{ sfondo: 'media/copertina-sfondo.jpg', testo: 'Titolo di prova', evidenzia: ['prova'], grafica: null } as PropsCopertina} />
    {/* Fase 1 sistema modulare Stili: anteprima parametrica isolata dal Regista legacy */}
    <Composition
      id="ParametricStylePreview"
      component={ParametricStyleRenderer}
      width={1080}
      height={1920}
      fps={DEMO_FPS}
      durationInFrames={DEMO_DURATION_FRAMES}
      defaultProps={{ style: defaultStylePack, timeline: DEMO_TIMELINE, showSafeZone: false } as ParametricStyleRendererProps}
    />
    {/* Fase 4B sistema modulare Stili: composizione di produzione Reel su girato reale */}
    <Composition
      id="ParametricReel"
      component={ParametricReelComposition}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={240}
      calculateMetadata={({ props }: { props: ParametricReelProps }) => {
        const fpsVal = props.fps && props.fps >= 10 && props.fps <= 60 ? props.fps : 30;
        return {
          fps: fpsVal,
          durationInFrames: Math.max(30, Math.round((props.durationSec || 8) * fpsVal)),
          // 11/12 motore unico: 9:16 o 16:9 dalle props
          ...dimensioni(formatoValido(props.formato)),
        };
      }}
      defaultProps={
        {
          style: defaultStylePack,
          fps: 30,
          durationSec: 8,
          clips: [],
          hook: { text: 'ANTEPRIMA REEL PARAMETRICO', accentWords: ['PARAMETRICO'], startSec: 0, endSec: 2.5 },
          words: [],
          cards: [],
          punchIns: [],
          sfxEnabled: true,
          sfxVolumeScale: 1,
        } as ParametricReelProps
      }
    />
  </>
);
