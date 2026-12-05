import type { SkTypefaceFontProvider } from 'react-native-skia';
import type { GestureType } from 'react-native-gesture-handler';
import type { SharedValue } from 'react-native-reanimated';

import type { VexflowRecordingCommand } from '../../base';
import type FontManager from '../../base/FontManager';
import type { VexflowRecordingGroupIndex } from '../../base/VexflowRecordingIndex';
import type {
  RendererSize,
  ScoreItemStyleOverrides,
  ScoreRendererProps,
  ScrollAxis,
} from '../types';

export type { ScrollAxis } from '../types';

export type ScoreScrollState = {
  axis: ScrollAxis;
  contentSize: SharedValue<RendererSize>;
  panGesture: GestureType;
  scrollOffset: SharedValue<number>;
  viewportSize: SharedValue<RendererSize>;
};

export interface CreateScorePictureParams {
  contentSize: RendererSize;
  defaultFont: string;
  fontManager: SkTypefaceFontProvider;
  recordedCommands: readonly VexflowRecordingCommand[];
  replayFontManager?: FontManager;
  scoreId: string;
  styleOverrides?: ScoreItemStyleOverrides;
}

export interface ScoreOverlayPictureProps {
  contentSize: RendererSize;
  defaultFont: string;
  fontManager: SkTypefaceFontProvider;
  groupIndex: VexflowRecordingGroupIndex;
  itemStyleOverrides: NonNullable<ScoreRendererProps['itemStyleOverrides']>;
  scoreId: string;
}

export interface OverlayRecordSample {
  commandCount: number;
  durationMs: number;
  /** When the recording finished. */
  atMs: number;
}

export interface OverlayProfileState {
  /** First sample of the open window; null while it is empty. */
  windowStartMs: number | null;
  count: number;
  totalMs: number;
  maxMs: number;
  /** Command count of the latest sample. */
  commandCount: number;
}
