import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Composition,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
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

// V2 layout (ADR 0166 / PO-V2-5): canvas 1920x1080. App region is the left
// pillarbox (499px wide = 390/844 * 1080, full height, contain). Subtitle
// lives in the right panel ONLY => subtitle rect ∩ app rect = empty.
export const APP_W = 499;
export const CANVAS_W = 1920;
export const CANVAS_H = 1080;

export type Highlight = {x: number; y: number; width: number; height: number} | null;

export type Callout = {kicker: string; title: string; body: string} | null;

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
  callout?: Callout;
  cta_text?: string | null;
  clip_from_frame?: number;
  highlight_at_frame?: number;
  highlight_until_frame?: number;
  press_at_frame?: number;
  push_in?: boolean;
};

export type GuideProps = {
  scenes: SceneProp[];
  durationInFrames: number;
  fps: number;
  width: number;
  height: number;
};

const CAPTION_FONT_SIZE = 44; // >=36px at 1920 wide, max 2 lines in right panel

// LOCAL RENDER PATCH (uncommitted): right panel is filled per beat with a
// callout card (kicker badge + title + body) and a deterministic animated
// waveform, so it is never ~65% empty black. Subtitle stays bottom-right.
const Waveform: React.FC<{frame: number}> = ({frame}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 8, height: 72}}>
    {Array.from({length: 28}, (_, i) => {
      const h = 14 + 44 * Math.abs(Math.sin(frame * 0.32 + i * 1.37));
      return <div key={i} style={{width: 10, height: h, borderRadius: 5, backgroundColor: TOKENS.primary, opacity: 0.85}} />;
    })}
  </div>
);

const RightPanel: React.FC<{
  scene: SceneProp;
  frame: number;
}> = ({scene, frame}) => (
  <div style={{flex: 1, position: 'relative', backgroundColor: TOKENS.surface, padding: '56px 48px 0'}}>
    <div style={{fontFamily: 'sans-serif', color: TOKENS.primary, fontSize: 76, fontWeight: 800, letterSpacing: 0.5}}>KwanTalk</div>
    <div style={{fontFamily: 'sans-serif', color: TOKENS.captionInk, opacity: 0.75, fontSize: 30, marginTop: 6}}>Nghe. Nghĩ. Nói thành lời.</div>
    {scene.callout ? (
      <div style={{marginTop: 44, backgroundColor: TOKENS.bg, border: `2px solid ${TOKENS.primary}`, borderRadius: 24, padding: '32px 36px'}}>
        <div style={{display: 'inline-block', backgroundColor: TOKENS.primary, color: '#0B0B0B', fontFamily: 'sans-serif', fontWeight: 800, fontSize: 26, borderRadius: 999, padding: '8px 20px'}}>{scene.callout.kicker}</div>
        <div style={{color: TOKENS.captionInk, fontFamily: 'sans-serif', fontSize: 52, fontWeight: 700, lineHeight: 1.22, marginTop: 22}}>{scene.callout.title}</div>
        <div style={{color: TOKENS.captionInk, opacity: 0.85, fontFamily: 'sans-serif', fontSize: 34, lineHeight: 1.35, marginTop: 14}}>{scene.callout.body}</div>
      </div>
    ) : null}
    <div style={{marginTop: 40}}>
      <Waveform frame={frame} />
    </div>
    {scene.cta_text ? (
      <div style={{marginTop: 36, backgroundColor: TOKENS.primary, borderRadius: 24, padding: '28px 36px', color: '#0B0B0B', fontFamily: 'sans-serif', fontSize: 46, fontWeight: 800, lineHeight: 1.25}}>{scene.cta_text}</div>
    ) : null}
    {scene.narration_vi ? (
      <div style={{position: 'absolute', left: 48, right: 48, bottom: 64, backgroundColor: TOKENS.captionBg, borderRadius: 18, padding: '24px 32px'}}>
        <div style={{color: TOKENS.captionInk, fontFamily: 'sans-serif', fontSize: CAPTION_FONT_SIZE, fontWeight: 600, lineHeight: 1.3, textAlign: 'left', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}>
          {scene.narration_vi}
        </div>
      </div>
    ) : null}
  </div>
);

const SceneView: React.FC<{scene: SceneProp}> = ({scene}) => {
  const frame = useCurrentFrame();
  const scale = scene.push_in
    ? interpolate(frame, [0, Math.max(1, scene.durationInFrames)], [1, 1.05], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 1;
  const origin = scene.highlight
    ? `${scene.highlight.x + scene.highlight.width / 2}px ${scene.highlight.y + scene.highlight.height / 2}px`
    : 'center';
  // LOCAL RENDER PATCH (uncommitted): highlight appears at the tap moment
  // with a press pulse (shrink 0.92 for ~8 frames, then settle).
  const hlAt = scene.highlight_at_frame ?? 0;
  const pressAt = scene.press_at_frame ?? hlAt;
  const hlUntil = scene.highlight_until_frame ?? -1;
  const hlVisible = frame >= hlAt && (hlUntil < 0 || frame <= hlUntil);
  const pressScale = interpolate(
    frame,
    [pressAt, pressAt + 3, pressAt + 8],
    [1, 0.92, 1],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  if (!scene.clip) {
    // Hook / CTA scenes: brand mark is a small layer on the left; the
    // pain callout (or CTA text) fills the right panel. No static title card.
    return (
      <AbsoluteFill style={{backgroundColor: TOKENS.bg, flexDirection: 'row'}}>
        <div style={{width: APP_W, height: CANVAS_H, flexShrink: 0, backgroundColor: TOKENS.surface, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 40}}>
          <div style={{color: TOKENS.primary, fontFamily: 'sans-serif', fontSize: 64, fontWeight: 800, textAlign: 'center', lineHeight: 1.2}}>KwanTalk</div>
          <div style={{color: TOKENS.captionInk, opacity: 0.75, fontFamily: 'sans-serif', fontSize: 28, textAlign: 'center', marginTop: 12}}>Nghe. Nghĩ. Nói thành lời.</div>
          <div style={{marginTop: 44}}>
            <Waveform frame={frame} />
          </div>
        </div>
        <RightPanel scene={scene} frame={frame} />
        {scene.audio ? <Audio src={staticFile(scene.audio)} /> : null}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{backgroundColor: TOKENS.bg, flexDirection: 'row'}}>
      <div style={{position: 'relative', width: APP_W, height: CANVAS_H, overflow: 'hidden', flexShrink: 0, backgroundColor: '#000'}}>
        <div style={{width: '100%', height: '100%', transform: `scale(${scale})`, transformOrigin: origin}}>
          <OffthreadVideo src={staticFile(scene.clip)} startFrom={scene.clip_from_frame ?? 0} style={{width: '100%', height: '100%', objectFit: 'contain'}} />
        </div>
        {scene.highlight && hlVisible ? (
          <div style={{position: 'absolute', left: scene.highlight.x, top: scene.highlight.y, width: scene.highlight.width, height: scene.highlight.height, border: `6px solid ${TOKENS.highlight}`, borderRadius: 18, transform: `scale(${pressScale})`}} />
        ) : null}
      </div>
      <RightPanel scene={scene} frame={frame} />
      {scene.audio ? <Audio src={staticFile(scene.audio)} /> : null}
    </AbsoluteFill>
  );
};

export const GuideVideo: React.FC<GuideProps> = ({scenes}) => (
  <AbsoluteFill>
    {scenes.map((scene) => (
      <Sequence key={scene.id} from={scene.from} durationInFrames={scene.durationInFrames}>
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
      width={1920}
      height={1080}
      defaultProps={{scenes: [], durationInFrames: 900, fps: 30, width: 1920, height: 1080} satisfies GuideProps}
      calculateMetadata={({props}) => ({
        durationInFrames: Math.max(1, props.durationInFrames || 900),
        fps: props.fps || 30,
        width: props.width || 1920,
        height: props.height || 1080,
      })}
    />
  </>
);
