import {
  Skia,
  type SkPicture,
  type SkTypefaceFontProvider,
  type Transforms3d,
} from 'react-native-skia';

import FontManager from '../../base/FontManager';
import { renderVexflowRecordingCommands } from '../../base/VexflowRecordingReplay';
import { isVexflowNativeDebugEnabled } from '../../shared/debug';
import { insets, renderOptions, spacing } from '../constants';
import type {
  RendererSize,
  RendererType,
  ScoreOptions,
  ScoreRendererOptions,
  Viewport,
} from '../types';
import { createVisibleViewport } from '../viewport';
import type { CreateScorePictureParams, OverlayProfileState } from './types';

// The worklets plugin rewrites 'worklet' function declarations into
// non-hoisted assignments, so a worklet must precede the worklets calling it.
export function nowMsWorklet(): number {
  'worklet';

  return globalThis.performance?.now?.() ?? 0;
}

function nowMs(): number {
  return globalThis.performance?.now?.() ?? Date.now();
}

function roundMs(value: number): number {
  'worklet';

  return Math.round(value * 10) / 10;
}

export function withDefaultOptions(
  options: ScoreRendererOptions
): ScoreOptions {
  return {
    insets: { ...insets, ...(options.insets || {}) },
    spacing: { ...spacing, ...(options.spacing || {}) },
    render: { ...renderOptions, ...(options.render || {}) },
  };
}

export function createScorePicture({
  contentSize,
  defaultFont,
  fontManager,
  recordedCommands,
  replayFontManager,
  scoreId,
  styleOverrides,
}: CreateScorePictureParams) {
  try {
    const start = nowMs();
    const picture = createScorePictureWorklet({
      contentSize,
      defaultFont,
      fontManager,
      recordedCommands,
      replayFontManager,
      scoreId,
      styleOverrides,
    });

    logScorePictureProfile({
      commandCount: recordedCommands.length,
      contentSize,
      durationMs: nowMs() - start,
      scoreId,
    });

    return picture;
  } catch (error) {
    console.error('ScoreRenderer picture render failed', error);
    throw error;
  }
}

type ReplayFontManagerRegistry = {
  __vexflowNativeReplayFontManagers?: Record<string, FontManager>;
};

/** The replay FontManager for `key` on the calling runtime, built on first
 * use. An instance never crosses runtimes, so each runtime keeps its own and
 * its SkFont caches survive between replays. */
export function getReplayFontManager(
  key: string,
  fontProvider: SkTypefaceFontProvider,
  defaultFont: string
): FontManager {
  'worklet';

  const managers = ((
    globalThis as ReplayFontManagerRegistry
  ).__vexflowNativeReplayFontManagers ??= {});

  return (managers[key] ??= new FontManager(fontProvider, defaultFont));
}

export function releaseReplayFontManager(key: string): void {
  'worklet';

  delete (globalThis as ReplayFontManagerRegistry)
    .__vexflowNativeReplayFontManagers?.[key];
}

export function createScorePictureWorklet({
  contentSize,
  defaultFont,
  fontManager,
  recordedCommands,
  replayFontManager,
  styleOverrides,
}: CreateScorePictureParams): SkPicture {
  'worklet';

  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(
    Skia.XYWHRect(0, 0, contentSize.width, contentSize.height)
  );

  renderVexflowRecordingCommands(
    canvas,
    recordedCommands,
    fontManager,
    defaultFont,
    styleOverrides,
    replayFontManager
  );

  return recorder.finishRecordingAsPicture();
}

/**
 * Maps the content-space picture into the view. Skia applies the transform
 * array right-to-left, so the trailing scale entry runs first and the
 * translate entries then shift by the view-space scroll offset; `contentSize`
 * must be the view-space content size.
 */
export function createPictureTransform(
  scrollOffset: number,
  rendererType: RendererType,
  viewport: Viewport,
  contentSize: RendererSize,
  scale: number = 1
): Transforms3d {
  'worklet';

  const visibleViewport = createVisibleViewport(
    scrollOffset,
    rendererType,
    viewport,
    contentSize
  );

  const transform: Transforms3d = [
    {
      translateX: visibleViewport.x === 0 ? 0 : -visibleViewport.x,
    },
    {
      translateY: visibleViewport.y === 0 ? 0 : -visibleViewport.y,
    },
  ];

  if (scale !== 1) {
    transform.push({ scale });
  }

  return transform;
}

let emptyOverlayPicture: SkPicture | null = null;

/**
 * Shared blank picture returned while no override matches. One per app,
 * never disposed — PictureProps.picture is non-nullable and declarative Skia
 * can't unmount from the UI thread, so an "empty" frame needs a real picture.
 */
export function getEmptyOverlayPicture(): SkPicture {
  if (emptyOverlayPicture == null) {
    const recorder = Skia.PictureRecorder();
    recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
    emptyOverlayPicture = recorder.finishRecordingAsPicture();
  }

  return emptyOverlayPicture;
}

export const EMPTY_OVERLAY_PROFILE: OverlayProfileState = {
  windowStartMs: null,
  count: 0,
  totalMs: 0,
  maxMs: 0,
  commandCount: 0,
};

/** Logs a non-empty profile window and starts a new one. */
export function flushOverlayProfile(
  state: OverlayProfileState,
  scoreId: string
): OverlayProfileState {
  'worklet';

  if (state.count === 0) {
    return state;
  }

  console.info('[ScoreRenderer] overlay profile', {
    scoreId,
    commandCount: state.commandCount,
    count: state.count,
    totalMs: roundMs(state.totalMs),
    meanMs: roundMs(state.totalMs / state.count),
    maxMs: roundMs(state.maxMs),
  });

  return EMPTY_OVERLAY_PROFILE;
}

/** Throttled (≤1/s) record timing; the window opens at its first sample. */
export function addOverlayProfileSample(
  state: OverlayProfileState,
  scoreId: string,
  commandCount: number,
  durationMs: number,
  atMs: number
): OverlayProfileState {
  'worklet';

  const windowStartMs = state.windowStartMs ?? atMs;
  const next = {
    windowStartMs,
    count: state.count + 1,
    totalMs: state.totalMs + durationMs,
    maxMs: Math.max(state.maxMs, durationMs),
    commandCount,
  };

  return atMs - windowStartMs < 1000
    ? next
    : flushOverlayProfile(next, scoreId);
}

function logScorePictureProfile({
  commandCount,
  contentSize,
  durationMs,
  scoreId,
}: {
  commandCount: number;
  contentSize: RendererSize;
  durationMs: number;
  scoreId: string;
}) {
  if (!isVexflowNativeDebugEnabled()) {
    return;
  }

  console.info('[ScoreRenderer] picture profile', {
    scoreId,
    contentSize,
    commandCount,
    durationMs: roundMs(durationMs),
  });
}
