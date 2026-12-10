// Root Remotion leggero dedicato alla composizione `ParametricStylePreview`.
import React from 'react';
import { Composition } from 'remotion';
import { ParametricStyleRenderer, type ParametricStyleRendererProps } from './ParametricStyleRenderer';
import { DEMO_DURATION_FRAMES, DEMO_FPS, DEMO_TIMELINE } from './demoTimeline';
import { StylePackSchema } from '../../stili/schema.ts';
import blackdenV1Raw from '../../stili/blackden-v1/style.json';

const defaultStylePack = StylePackSchema.parse(blackdenV1Raw);

export const StiliPreviewRoot: React.FC = () => (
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
);
