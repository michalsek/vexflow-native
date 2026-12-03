import { Element, Font } from 'vexflow';
import { Platform } from 'react-native';

import { parseCssFontShorthand } from './cssFontShorthand';

let fallbackInstalled = false;
let textMeasurementCanvasInstalled = false;

const emptyTextMetrics = {
  width: 0,
  actualBoundingBoxAscent: 0,
  actualBoundingBoxDescent: 0,
  actualBoundingBoxLeft: 0,
  actualBoundingBoxRight: 0,
  fontBoundingBoxAscent: 0,
  fontBoundingBoxDescent: 0,
};

const emptyTextMeasurementContext = {
  measureText: () => emptyTextMetrics,
};

export function installVexflowReactNativeFallbacks(): void {
  'worklet';

  if (fallbackInstalled) {
    return;
  }

  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return;
  }

  if ('document' in globalThis) {
    fallbackInstalled = true;
    return;
  }

  Font.fromCSSString = ((cssFontShorthand: string) =>
    parseCssFontShorthand(cssFontShorthand)) as typeof Font.fromCSSString;

  fallbackInstalled = true;
}

export function ensureVexflowTextMeasurementCanvas(): void {
  'worklet';

  if (textMeasurementCanvasInstalled) {
    return;
  }

  const existingCanvas = Element.getTextMeasurementCanvas();
  const existingContext = existingCanvas?.getContext(
    '2d' as unknown as 'webgpu'
  );

  if (existingContext) {
    textMeasurementCanvasInstalled = true;
    return;
  }

  if ('document' in globalThis) {
    return;
  }

  Element.setTextMeasurementCanvas({
    getContext: (type: string) => {
      if (type === '2d') {
        return emptyTextMeasurementContext;
      }

      return null;
    },
  } as unknown as HTMLCanvasElement);
  textMeasurementCanvasInstalled = true;
}
