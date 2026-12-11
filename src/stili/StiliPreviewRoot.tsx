// Root Remotion leggero dedicato alle composizioni modulari Stili (`ParametricStylePreview` e `ParametricReel`).
import React from 'react';
import { Composition } from 'remotion';
import { ParametricStyleRenderer, type ParametricStyleRendererProps } from './ParametricStyleRenderer';
import { ParametricReelComposition, type ParametricReelProps } from './ParametricReelComposition';
import { DEMO_DURATION_FRAMES, DEMO_FPS, DEMO_TIMELINE } from './demoTimeline';
import { StylePackSchema } from '../../stili/schema.ts';
import { dimensioni, formatoValido } from '../../stili/formato.ts';
import blackdenV1Raw from '../../stili/blackden-v1/style.json';

const defaultStylePack = StylePackSchema.parse(blackdenV1Raw);

export const StiliPreviewRoot: React.FC = () => (
  <>
    <Composition
      id="ParametricStylePreview"
      component={ParametricStyleRenderer}
      width={1080}
      height={1920}
      fps={DEMO_FPS}
      durationInFrames={DEMO_DURATION_FRAMES}
      defaultProps={
        {
          style: defaultStylePack,
          timeline: DEMO_TIMELINE,
          showSafeZone: false,
        } as ParametricStyleRendererProps
      }
    />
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
