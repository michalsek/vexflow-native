import { Stave } from 'vexflow';

import type { VoiceItem } from '../state';
import { applyMeasureModifiers } from './measureModifiers';
import type { ResolvedMeasureModifiers } from './measureModifiers';
import type { ResolvedMeasureState, VFVoiceNote } from './scoreParsing';

/**
 * Room each side of a measure rest's glyph: one staff space, in content units
 * before the intrinsic size multiplier.
 */
const MEASURE_REST_SIDE_ROOM = 10;

// Wide enough that VexFlow never clamps the modifier blocks on the probe stave.
const PROBE_STAVE_WIDTH = 500;

/**
 * The rest of a staff measure whose only visible item is that rest, which is
 * engraved centred in the bar as a measure rest. Hidden and spacer rests
 * don't count. `notes` are index-aligned with `items`.
 */
export function findMeasureRest(
  voices: Array<{ items: VoiceItem[]; notes: VFVoiceNote[] }>
): VFVoiceNote | undefined {
  const visible = voices.flatMap(({ items, notes }) =>
    items.flatMap((item, index) =>
      item.type !== 'rest' || (item.kind ?? 'visible') === 'visible'
        ? [{ item, note: notes[index]! }]
        : []
    )
  );

  return visible.length === 1 && visible[0]!.item.type === 'rest'
    ? visible[0]!.note
    : undefined;
}

/**
 * Smallest measure width that keeps every staff's measure rest centred with
 * `MEASURE_REST_SIDE_ROOM` (scaled by `multiplier`) each side of its glyph,
 * after the stave's own modifiers and note padding; 0 without measure rests.
 * The rests must be pre-formatted.
 */
export function measureRestMinWidth(
  staves: Array<{
    measureRest: VFVoiceNote | undefined;
    modifiers: ResolvedMeasureModifiers;
    resolvedState: ResolvedMeasureState;
  }>,
  multiplier: number
): number {
  const restWidths = staves.flatMap(({ measureRest }) =>
    measureRest ? [measureRest.getWidth()] : []
  );

  if (restWidths.length === 0) {
    return 0;
  }

  const noteAreaInset = Math.max(
    ...staves.map(({ modifiers, resolvedState }) => {
      const stave = applyMeasureModifiers(
        new Stave(0, 0, PROBE_STAVE_WIDTH),
        modifiers,
        resolvedState
      );

      return (
        PROBE_STAVE_WIDTH -
        (stave.getNoteEndX() - stave.getNoteStartX()) +
        Stave.defaultPadding
      );
    })
  );

  return (
    noteAreaInset +
    (Math.max(...restWidths) + 2 * MEASURE_REST_SIDE_ROOM) * multiplier
  );
}
