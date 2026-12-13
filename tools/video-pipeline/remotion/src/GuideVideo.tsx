import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Composition,
  OffthreadVideo,
  Sequence,
  staticFile,
} from 'remotion';

// Token values mirrored from src/lib/brand.ts (ADR 0025) dark palette +
// brand accents. This tooling project does not import the app bundle;
// keep in sync with brand.ts when the palette changes.
export const TOKENS = {
  bg: '#111312', // BRAND_PALETTES.dark.bg
  surface: '#191C1B', // dark.surface
  ink: '#F4F5F4', // dark.ink
  primary: '#6EE7CF', // dark.primary
  captionBg: 'rgba(11, 11, 11, 0.78)',
  captionInk: '#FFFFFF',
  highlight: '#6EE7CF',
};

export type Highlight = {x: number; y: number; width: number; height: number} | null;

export type SceneProp = {
  id: string;
  kind: 'ui_capture' | 'overlay' | 'title';
  narration_vi: string;
  overlay_text: string | null;
  durationInFrames: number;
  from: number;
  clip: string | null;
  audio: string | null;
  highlight: Highlight;
};

export type GuideProps = {
  scenes: SceneProp[];
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
};

const CAPTION_FONT_SIZE = 48; // readable at 720 wide (44-56px band)

const SceneView: React.FC<{scene: SceneProp}> = ({scene}) => (
  <AbsoluteFill style={{backgroundColor: TOKENS.bg}}>
    {scene.clip ? (
      <OffthreadVideo
        src={staticFile(scene.clip)}
        style={{width: '100%', height: '100%', objectFit: 'cover'}}
      />
    ) : (
      <AbsoluteFill
        style={{
          backgroundColor: TOKENS.surface,
          alignItems: 'center',
          justifyContent: 'center',
          padding: 64,
        }}
      >
        <div
          style={{
            color: TOKENS.primary,
            fontFamily: 'sans-serif',
            fontSize: 64,
            fontWeight: 700,
            textAlign: 'center',
            lineHeight: 1.25,
          }}
        >
          {scene.overlay_text ?? scene.narration_vi}
        </div>
      </AbsoluteFill>
    )}
    {scene.highlight ? (
      <div
        style={{
          position: 'absolute',
          left: scene.highlight.x,
          top: scene.highlight.y,
          width: scene.highlight.width,
          height: scene.highlight.height,
          border: `6px solid ${TOKENS.highlight}`,
          borderRadius: 18,
        }}
      />
    ) : null}
    {scene.narration_vi ? (
      <div
        style={{
          position: 'absolute',
          left: 24,
          right: 24,
          bottom: 36,
          backgroundColor: TOKENS.captionBg,
          borderRadius: 18,
          padding: '20px 28px',
        }}
      >
        <div
          style={{
            color: TOKENS.captionInk,
            fontFamily: 'sans-serif',
            fontSize: CAPTION_FONT_SIZE,
            fontWeight: 600,
            lineHeight: 1.3,
            textAlign: 'center',
          }}
        >
          {scene.narration_vi}
        </div>
      </div>
    ) : null}
    {scene.audio ? <Audio src={staticFile(scene.audio)} /> : null}
  </AbsoluteFill>
);

export const GuideVideo: React.FC<GuideProps> = ({scenes}) => (
  <AbsoluteFill>
    {scenes.map((scene) => (
      <Sequence
        key={scene.id}
        from={scene.from}
        durationInFrames={scene.durationInFrames}
      >
        <SceneView scene={scene} />
      </Sequence>
    ))}
  </AbsoluteFill>
);

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="GuideVideo"
      component={GuideVideo}
      durationInFrames={900}
      fps={30}
      width={720}
      height={1280}
      defaultProps={
        {
          scenes: [],
          durationInFrames: 900,
          fps: 30,
          width: 720,
          height: 1280,
        } satisfies GuideProps
      }
      calculateMetadata={({props}) => ({
        durationInFrames: Math.max(1, props.durationInFrames || 900),
        fps: props.fps || 30,
        width: props.width || 720,
        height: props.height || 1280,
      })}
    />
  </>
);
