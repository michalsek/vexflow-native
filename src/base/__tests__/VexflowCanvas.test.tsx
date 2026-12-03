import { describe, expect, it, jest } from '@jest/globals';
import type { ReactElement } from 'react';
import type { SkTypefaceFontProvider } from 'react-native-skia';
import { useCanvasSize } from 'react-native-skia';

import VexflowCanvas from '../VexflowCanvas';

jest.mock('react', () => ({
  ...jest.requireActual<typeof import('react')>('react'),
  useMemo: (factory: () => unknown) => factory(),
}));
jest.mock('../VexflowRecordingContext', () => ({
  __esModule: true,
  default: jest.fn(() => ({ finish: jest.fn(() => []) })),
}));
jest.mock('../VexflowRecordingReplay', () => ({
  renderVexflowRecordingCommands: jest.fn(),
}));
jest.mock('../pictureRetirement', () => ({ usePictureRetirement: jest.fn() }));

describe('VexflowCanvas', () => {
  it.each([
    { width: 0, height: 0, draws: 0, picture: false },
    { width: 300, height: 200, draws: 1, picture: true },
  ])(
    '$width x $height canvas draws $draws time(s)',
    ({ width, height, draws, picture }) => {
      jest
        .mocked(useCanvasSize)
        .mockReturnValue({ size: { width, height }, onLayout: jest.fn() });
      const onDraw = jest.fn();

      const canvas = VexflowCanvas({
        onDraw,
        fontManager: {} as SkTypefaceFontProvider,
        defaultFont: 'Bravura',
      }) as ReactElement<{ children: ReactElement | null }>;

      expect(onDraw).toHaveBeenCalledTimes(draws);
      if (draws > 0) {
        expect(onDraw).toHaveBeenCalledWith(
          expect.objectContaining({ width, height })
        );
      }
      expect(canvas.props.children !== null).toBe(picture);
    }
  );
});
