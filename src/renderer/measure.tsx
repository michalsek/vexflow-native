import { Formatter, Stave, Voice as VFVoice } from 'vexflow';
import { Platform } from 'react-native';

import {
  ensureVexflowTextMeasurementCanvas,
  installVexflowReactNativeFallbacks,
} from '../base/setupVexflowReactNative';
import type { Score, Staff } from '../state';
import {
  buildResolvedMeasureStates,
  buildMeasurementGroups,
  indexAttachmentsByOwner,
  makeVFVoice,
  resolveGroupStaves,
} from './scoreParsing';
import {
  alignNoteStarts,
  applyMeasureModifiers,
  getFormatReferenceStave,
  resolveMeasureModifiers,
} from './measureModifiers';
import { mergeNoteBounds, mergeY } from './measureBounds';
import { findMeasureRest, measureRestMinWidth } from './measureRest';
import { applyStaffLines } from './stave';
import { firstTempoDirection, reserveTempoMark } from './tempoMark';
import type { ScoreItemHooks, ScoreOptions } from './types';
import type { StaffVerticalBounds } from './measureBounds';
import type { ResolvedMeasureModifiers } from './measureModifiers';
import type { ResolvedMeasureState } from './scoreParsing';
import {
  VEXFLOW_STAVE_BOTTOM_LINE_OFFSET,
  VEXFLOW_STAVE_TOP_LINE_OFFSET,
} from './Layout/LayoutMetrics';

export interface MeasuredMeasure {
  groupId: string;
  measureIndex: number;
  measureNumbers: number[];
  staffIds: string[];
  staffBounds: StaffVerticalBounds[];
  /**
   * Baseline y of each staff's tempo mark relative to its stave origin, keyed
   * by staff id; absent = no tempo direction on that staff.
   */
  tempoMarkBaselines?: Record<string, number>;
  intrinsicNoteWidth: number;
  /**
   * Extra width the measure needs when it starts a system and
   * `spacing.clefOnEachSystem` adds its clef and key signature; absent = 0.
   */
  systemStartModifierWidth?: number;
}

export interface MeasuredScore {
  measures: MeasuredMeasure[];
  maxIntrinsicNoteWidth: number;
}

interface StaffMeasurementContext {
  ownerStaffId: string;
  staffIndex: number;
  staff: Staff;
  measure: Staff['measures'][number];
  resolvedState: ResolvedMeasureState;
  modifiers: ResolvedMeasureModifiers;
  voiceArtifacts: ReturnType<typeof makeVFVoice>[];
}

/**
 * Measures each staff group by building VexFlow voices and estimating note width.
 */
export function measureScore(
  score: Score,
  options: ScoreOptions,
  { decorateItem }: Pick<ScoreItemHooks, 'decorateItem'> = {}
): MeasuredScore {
  const groups = buildMeasurementGroups(score);
  const attachmentsByOwner = indexAttachmentsByOwner(score);
  const measures: MeasuredMeasure[] = [];
  const {
    spacing: { minIntrinsicSizeMultiplier, clefOnEachSystem },
  } = options;

  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    installVexflowReactNativeFallbacks();
  }
  ensureVexflowTextMeasurementCanvas();

  for (const group of groups) {
    const staves = resolveGroupStaves(score, group);

    if (staves.length === 0) {
      continue;
    }

    const measureCount = Math.min(
      ...staves.map((staff) => staff.measures.length)
    );
    const resolvedStatesByStaff = staves.map((staff) =>
      buildResolvedMeasureStates(score, staff)
    );

    for (let measureIndex = 0; measureIndex < measureCount; measureIndex++) {
      const formatter = new Formatter();
      const allVoices: VFVoice[] = [];
      const measureNumbers: number[] = [];
      const resolvedStateByStaffId = new Map(
        staves.map((staff, staffIndex) => [
          staff.id,
          resolvedStatesByStaff[staffIndex]?.[measureIndex],
        ])
      );
      const staffMeasurementContexts = staves.map(
        (staff, staffIndex): StaffMeasurementContext => {
          const measure = staff.measures[measureIndex]!;
          const resolvedState =
            resolvedStatesByStaff[staffIndex]![measureIndex]!;
          measureNumbers.push(measure.number);

          const voiceArtifacts = measure.voices.map((voice, voiceIndex) =>
            makeVFVoice(score, resolvedState.meter, resolvedState.clef, voice, {
              attachmentsByOwner,
              staff,
              directions: voiceIndex === 0 ? measure.directions : undefined,
              textFontFamily: options.render.textFontFamily,
              itemContext: decorateItem
                ? { decorateItem, staff, measureIndex }
                : undefined,
              resolveClef: (item) =>
                item.targetStaffId
                  ? resolvedStateByStaffId.get(item.targetStaffId)?.clef ??
                    resolvedState.clef
                  : resolvedState.clef,
            })
          );
          const vfVoices = voiceArtifacts.map(({ vfVoice }) => vfVoice);

          formatter.joinVoices(vfVoices);
          allVoices.push(...vfVoices);

          return {
            ownerStaffId: staff.id,
            staffIndex,
            staff,
            measure,
            resolvedState,
            modifiers: resolveMeasureModifiers(measure, measureIndex),
            voiceArtifacts,
          };
        }
      );

      try {
        // Clef, key and time signature sit before the note area, so the
        // intrinsic width must include them or an empty measure with a time
        // signature measures ~0 wide and the signature clips.
        const leftModifierWidth = measureLeftModifierWidth(
          staffMeasurementContexts
        );
        const multiplier = Math.max(1, minIntrinsicSizeMultiplier);
        const noteWidth =
          allVoices.length > 0
            ? formatter.preCalculateMinTotalWidth(allVoices) * multiplier
            : 0;
        // A measure rest's content is one glyph, narrower than the note
        // padding the stave adds around it.
        const intrinsicNoteWidth = Math.max(
          noteWidth + leftModifierWidth,
          measureRestMinWidth(
            staffMeasurementContexts.map(
              ({ measure, modifiers, resolvedState, voiceArtifacts }) => ({
                measureRest: findMeasureRest(
                  voiceArtifacts.map(({ notes }, voiceIndex) => ({
                    items: measure.voices[voiceIndex]?.items ?? [],
                    notes,
                  }))
                ),
                modifiers,
                resolvedState,
              })
            ),
            multiplier
          )
        );
        // The first measure already shows the system-start modifiers.
        const systemStartModifierWidth =
          clefOnEachSystem &&
          measureIndex > 0 &&
          measureLeftModifierWidth(
            staffMeasurementContexts.map((context) => ({
              ...context,
              modifiers: resolveMeasureModifiers(
                context.measure,
                measureIndex,
                true
              ),
            }))
          ) - leftModifierWidth;
        const { staffBounds, tempoMarkBaselines } = measureStaffVerticalBounds({
          allVoices,
          intrinsicNoteWidth,
          staves,
          staffMeasurementContexts,
          textFontFamily: options.render.textFontFamily,
        });

        measures.push({
          groupId: group.groupId,
          measureIndex,
          measureNumbers,
          staffIds: group.staffIds,
          staffBounds,
          ...(tempoMarkBaselines ? { tempoMarkBaselines } : {}),
          intrinsicNoteWidth,
          ...(systemStartModifierWidth ? { systemStartModifierWidth } : {}),
        });
      } catch (error) {
        throw new Error(
          `Error calculating intrinsic note width for group ${
            group.groupId
          }, measure index ${measureIndex}: ${(error as Error).message}`
        );
      }
    }
  }

  return {
    measures,
    maxIntrinsicNoteWidth: measures.reduce(
      (maxWidth, measure) => Math.max(maxWidth, measure.intrinsicNoteWidth),
      0
    ),
  };
}

// Wide enough that VexFlow never clamps the modifier block on the probe stave.
const MODIFIER_PROBE_STAVE_WIDTH = 500;

/**
 * Widest left-modifier block of the measure, measured as the note-start delta
 * between a bare probe stave and one carrying the resolved modifiers.
 */
function measureLeftModifierWidth(
  staffMeasurementContexts: Pick<
    StaffMeasurementContext,
    'resolvedState' | 'modifiers'
  >[]
): number {
  return staffMeasurementContexts.reduce(
    (maxWidth, { resolvedState, modifiers }) => {
      const { showClef, showMeter, showKeySignature, startBarline } = modifiers;

      if (
        !showClef &&
        !showMeter &&
        !showKeySignature &&
        startBarline === 'single'
      ) {
        return maxWidth;
      }

      const bareStave = new Stave(0, 0, MODIFIER_PROBE_STAVE_WIDTH);
      const modifiedStave = applyMeasureModifiers(
        new Stave(0, 0, MODIFIER_PROBE_STAVE_WIDTH),
        modifiers,
        resolvedState
      );

      return Math.max(
        maxWidth,
        modifiedStave.getNoteStartX() - bareStave.getNoteStartX()
      );
    },
    0
  );
}

function measureStaffVerticalBounds({
  allVoices,
  intrinsicNoteWidth,
  staves,
  staffMeasurementContexts,
  textFontFamily,
}: {
  allVoices: VFVoice[];
  intrinsicNoteWidth: number;
  staves: Staff[];
  staffMeasurementContexts: StaffMeasurementContext[];
  textFontFamily: string;
}): Pick<MeasuredMeasure, 'staffBounds' | 'tempoMarkBaselines'> {
  const width = Math.max(intrinsicNoteWidth, 1);
  const renderedStaves = staffMeasurementContexts.map(
    ({ resolvedState, modifiers, staff }) =>
      applyMeasureModifiers(
        applyStaffLines(new Stave(0, 0, width), staff.lines),
        modifiers,
        resolvedState
      )
  );

  alignNoteStarts(renderedStaves);

  const staffIndexById = new Map(
    staves.map((staff, staffIndex) => [staff.id, staffIndex])
  );
  const bounds = renderedStaves.map((stave) => ({
    top: Math.min(VEXFLOW_STAVE_TOP_LINE_OFFSET, stave.getTopLineTopY()),
    bottom: Math.max(
      VEXFLOW_STAVE_BOTTOM_LINE_OFFSET,
      stave.getBottomLineBottomY()
    ),
  }));
  const formatter = new Formatter();

  staffMeasurementContexts.forEach(
    ({ measure, ownerStaffId, staffIndex, voiceArtifacts }) => {
      const vfVoices = voiceArtifacts.map(({ vfVoice }) => vfVoice);

      formatter.joinVoices(vfVoices);

      voiceArtifacts.forEach(({ notes }, voiceIndex) => {
        const items = measure.voices[voiceIndex]?.items ?? [];

        notes.forEach((note, noteIndex) => {
          const ownerStaffIndex =
            staffIndexById.get(
              items[noteIndex]?.targetStaffId ?? ownerStaffId
            ) ?? staffIndex;
          const stave = renderedStaves[ownerStaffIndex];

          if (stave) {
            note.setStave(stave);
          }
        });
      });
    }
  );

  if (allVoices.length > 0 && renderedStaves.length > 0) {
    formatter.formatToStave(allVoices, getFormatReferenceStave(renderedStaves));
  }

  staffMeasurementContexts.forEach(
    ({ measure, ownerStaffId, staffIndex, voiceArtifacts }) => {
      voiceArtifacts.forEach(({ beams, notes, tuplets }, voiceIndex) => {
        const items = measure.voices[voiceIndex]?.items ?? [];

        beams.forEach((beam) => {
          try {
            beam.postFormat();
          } catch {
            // Some VexFlow beam variants require draw-time context; note bounds
            // still give us a conservative staff extent fallback.
          }
        });

        notes.forEach((note, noteIndex) => {
          const ownerStaffIndex =
            staffIndexById.get(
              items[noteIndex]?.targetStaffId ?? ownerStaffId
            ) ?? staffIndex;
          mergeNoteBounds(bounds[ownerStaffIndex], note);
        });

        beams.forEach((beam) => {
          try {
            const beamY = beam.getBeamYToDraw();
            mergeY(bounds[staffIndex], beamY - 8);
            mergeY(bounds[staffIndex], beamY + 8);
          } catch {
            // Beam y is unavailable until VexFlow has enough note geometry.
          }
        });

        tuplets.forEach((tuplet) => {
          try {
            const tupletY = tuplet.getYPosition();
            mergeY(bounds[staffIndex], tupletY - 16);
            mergeY(bounds[staffIndex], tupletY + 8);
          } catch {
            // Tuplet y is unavailable until VexFlow has enough note geometry.
          }
        });
      });
    }
  );

  return {
    staffBounds: bounds,
    tempoMarkBaselines: reserveTempoMarks(
      staffMeasurementContexts,
      renderedStaves,
      bounds,
      textFontFamily
    ),
  };
}

/** Grows each staff's top bound by its tempo mark, measured last so the mark
 * clears everything else above the staff. */
function reserveTempoMarks(
  staffMeasurementContexts: StaffMeasurementContext[],
  renderedStaves: Stave[],
  bounds: StaffVerticalBounds[],
  textFontFamily: string
): Record<string, number> | undefined {
  const baselines: Record<string, number> = {};

  staffMeasurementContexts.forEach(({ measure, staff, staffIndex }) => {
    const direction = firstTempoDirection(measure.directions);
    const stave = renderedStaves[staffIndex];
    const staffBounds = bounds[staffIndex];

    if (!direction || !stave || !staffBounds) {
      return;
    }

    const { baseline, top } = reserveTempoMark(
      stave,
      staffBounds.top,
      direction.tempo,
      textFontFamily
    );

    staffBounds.top = Math.min(staffBounds.top, top);
    baselines[staff.id] = baseline;
  });

  return Object.keys(baselines).length > 0 ? baselines : undefined;
}
