import type {
  VexflowRecordingCommand,
  VexflowRecordingFont,
  VexflowRecordingLineCap,
  VexflowRecordingPaint,
  VexflowRecordingPathCommand,
  VexflowRecordingRect,
} from './VexflowRecordingTypes';

export function makeRect(
  x: number,
  y: number,
  width: number,
  height: number
): VexflowRecordingRect {
  return { x, y, width, height };
}

export function normalizeLineCap(cap: string): VexflowRecordingLineCap {
  if (cap === 'round' || cap === 'square') {
    return cap;
  }

  return 'butt';
}

export function clonePaint(
  paint: VexflowRecordingPaint
): VexflowRecordingPaint {
  return {
    ...paint,
    ...(paint.lineDash ? { lineDash: [...paint.lineDash] } : null),
  };
}

export function cloneFont(font: VexflowRecordingFont): VexflowRecordingFont {
  return {
    ...font,
    font:
      typeof font.font === 'object' && font.font ? { ...font.font } : font.font,
  };
}

export function clonePathCommand(
  command: VexflowRecordingPathCommand
): VexflowRecordingPathCommand {
  if (command.type === 'addRect' || command.type === 'addArc') {
    return {
      ...command,
      rect: { ...command.rect },
    };
  }

  return { ...command };
}

export function cloneCommand(
  command: VexflowRecordingCommand
): VexflowRecordingCommand {
  switch (command.type) {
    case 'fillRect':
      return {
        ...command,
        rect: { ...command.rect },
        paint: clonePaint(command.paint),
      };
    case 'fillPath':
    case 'strokePath':
      return {
        ...command,
        path: command.path.map((pathCommand) => clonePathCommand(pathCommand)),
        paint: clonePaint(command.paint),
      };
    case 'fillText':
      return {
        ...command,
        paint: clonePaint(command.paint),
        font: cloneFont(command.font),
      };
    case 'clipRect':
    case 'clearRect':
      return {
        ...command,
        rect: { ...command.rect },
      };
    default:
      return { ...command };
  }
}
