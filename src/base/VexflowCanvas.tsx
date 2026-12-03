import { Canvas, Picture, Skia, useCanvasSize } from 'react-native-skia';
import React, { useMemo } from 'react';
import { StyleSheet } from 'react-native';

import { usePictureRetirement } from './pictureRetirement';
import type { VexflowCanvasProps } from './types';
import VexflowRecordingContext from './VexflowRecordingContext';
import { renderVexflowRecordingCommands } from './VexflowRecordingReplay';

const VexflowCanvas: React.FC<VexflowCanvasProps> = (props) => {
  const { onDraw, fontManager, defaultFont } = props;

  const { size: canvasSize, onLayout } = useCanvasSize();

  const picture = useMemo(() => {
    if (canvasSize.width === 0 || canvasSize.height === 0) {
      return null;
    }

    const recorder = Skia.PictureRecorder();
    const canvas = recorder.beginRecording(
      Skia.XYWHRect(0, 0, canvasSize.width, canvasSize.height)
    );

    const ctx = new VexflowRecordingContext(fontManager, defaultFont);

    onDraw({ ctx, width: canvasSize.width, height: canvasSize.height });
    renderVexflowRecordingCommands(
      canvas,
      ctx.finish(),
      fontManager,
      defaultFont
    );

    return recorder.finishRecordingAsPicture();
  }, [onDraw, canvasSize, fontManager, defaultFont]);

  usePictureRetirement(picture);

  return (
    <Canvas style={styles.canvas} onLayout={onLayout}>
      {picture ? <Picture picture={picture} /> : null}
    </Canvas>
  );
};

export default VexflowCanvas;

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
  },
});
