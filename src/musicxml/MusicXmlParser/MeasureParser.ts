import type { Direction, Measure, MeasureState, Voice } from '../../state';
import type { ParserState, StaffBuild } from './InternalTypes';
import { mapBarline, mapClef, mapKeySignature } from './mappers';
import { parseDirection } from './MusicXmlDirections';
import {
  attachPendingGraceNotes,
  collectGraceNote,
  createVoiceItem,
  mergeChordTone,
  pushItem,
} from './MusicXmlNotes';
import { appendSpacerRests, getMeasureDurationTicks } from './MusicXmlTiming';
import { applyNoteAttachments, applyTies } from './Spanners';
import { MusicXmlParseError } from './types';
import {
  attr,
  childText,
  childrenNamed,
  hasChild,
  numberText,
  optionalChild,
  requiredChildText,
  requiredNumberText,
  type XmlElement,
} from './XmlOrder';

type VoiceCursor = {
  ownerStaffIndex: number;
  position: number;
  voice: Voice;
};

export function parseMeasure(
  measure: XmlElement,
  measureIndex: number,
  staves: StaffBuild[],
  state: ParserState
) {
  const number = Number(attr(measure, 'number') ?? measureIndex + 1);
  const measures = staves.map(
    (staff): Measure => ({
      id: `${staff.id}-measure-${(measureIndex + 1).toString()}`,
      number,
      voices: [],
    })
  );
  const voiceMapsByStaff = staves.map(() => new Map<string, Voice>());
  const voiceCursors = new Map<string, VoiceCursor>();
  const directionsByStaff = new Map<number, Direction[]>();
  let currentPosition = 0;

  measure.children.forEach((child) => {
    switch (child.name) {
      case 'attributes':
        applyAttributes(child, measures, staves, state);
        break;
      case 'direction': {
        const { staffIndex, directions } = parseDirection(child, state);

        if (!measures[staffIndex]) {
          throw new MusicXmlParseError(
            `Direction references unknown staff ${(staffIndex + 1).toString()}`
          );
        }

        directionsByStaff.set(staffIndex, [
          ...(directionsByStaff.get(staffIndex) ?? []),
          ...directions,
        ]);
        break;
      }
      case 'note':
        currentPosition = parseNote(
          child,
          measures,
          voiceMapsByStaff,
          voiceCursors,
          staves,
          state,
          currentPosition
        );
        break;
      case 'barline':
        applyBarline(child, measures);
        break;
      case 'backup':
        currentPosition = Math.max(
          0,
          currentPosition - requiredNumberText(child, 'duration')
        );
        break;
      case 'forward':
        currentPosition = parseForward(
          child,
          measures,
          voiceMapsByStaff,
          voiceCursors,
          staves,
          state,
          currentPosition
        );
        break;
      case 'print':
        break;
      default:
        throw new MusicXmlParseError(
          `Unsupported measure element <${child.name}>`
        );
    }
  });

  finalizeMeasureVoices(measures[0]!, voiceCursors, state);

  measures.forEach((staffMeasure, index) => {
    const directions = directionsByStaff.get(index);

    if (directions?.length) {
      staffMeasure.directions = directions;
    }

    staffMeasure.voices = [...voiceMapsByStaff[index]!.values()].sort(
      (left, right) => left.index - right.index
    );
    staves[index]!.measures.push(staffMeasure);
  });
}

function applyAttributes(
  attributes: XmlElement,
  measures: Measure[],
  staves: StaffBuild[],
  state: ParserState
) {
  const measureState: MeasureState = {};
  const key = optionalChild(attributes, 'key');
  const time = optionalChild(attributes, 'time');
  const divisions = numberText(attributes, 'divisions');

  if (divisions) {
    state.divisions = divisions;
  }

  if (key) {
    const fifths = requiredNumberText(key, 'fifths');
    measureState.keySignature = mapKeySignature(fifths, childText(key, 'mode'));
    state.defaults.keySignature ??= measureState.keySignature;
  }

  if (time) {
    measureState.meter = {
      beats: requiredNumberText(time, 'beats'),
      beatUnit: requiredNumberText(time, 'beat-type'),
    };
    state.defaults.meter = measureState.meter;
  }

  childrenNamed(attributes, 'staff-details').forEach((details) => {
    const staff = staves[Number(attr(details, 'number') ?? '1') - 1];
    const lines = numberText(details, 'staff-lines');

    if (staff && (lines === 1 || lines === 3 || lines === 5)) {
      staff.lines ??= lines;
    }
  });

  childrenNamed(attributes, 'clef').forEach((clef) => {
    const staffIndex = Number(attr(clef, 'number') ?? '1') - 1;
    const staff = staves[staffIndex];

    if (!staff || !measures[staffIndex]) {
      throw new MusicXmlParseError('Clef references unknown staff');
    }

    const mappedClef = mapClef(clef);
    staff.defaultClef ??= mappedClef;
    staff.clef = mappedClef;
    measures[staffIndex]!.state = {
      ...measures[staffIndex]!.state,
      clef: mappedClef,
    };
  });

  if (measureState.keySignature || measureState.meter) {
    measures.forEach((measure) => {
      measure.state = {
        ...measure.state,
        ...measureState,
      };
      measure.leftModifiers = {
        ...measure.leftModifiers,
        ...(measureState.keySignature && { showKeySignature: true }),
        ...(measureState.meter && { showMeter: true }),
      };
    });
  }
}

function parseNote(
  note: XmlElement,
  measures: Measure[],
  voiceMapsByStaff: Map<string, Voice>[],
  voiceCursors: Map<string, VoiceCursor>,
  staves: StaffBuild[],
  state: ParserState,
  currentPosition: number
): number {
  const staffNumber = requiredChildText(note, 'staff');
  const staffIndex = Number(staffNumber) - 1;
  const measure = measures[staffIndex];
  const voiceMap = voiceMapsByStaff[staffIndex];
  const targetStaff = staves[staffIndex];

  if (!measure || !voiceMap || !targetStaff) {
    throw new MusicXmlParseError(
      `Note references unknown staff ${staffNumber}`
    );
  }

  if (hasChild(note, 'grace')) {
    const graceVoiceName = childText(note, 'voice');

    if (graceVoiceName) {
      collectGraceNote(note, graceVoiceName, targetStaff.clef, state);
    }

    return currentPosition;
  }

  const voiceName = requiredChildText(note, 'voice');
  const cursor = getVoiceCursor(
    voiceName,
    staffIndex,
    measures,
    voiceMapsByStaff,
    voiceCursors,
    staves
  );
  const voice = cursor.voice;
  const isChordTone = hasChild(note, 'chord');
  const item = createVoiceItem(
    note,
    voice,
    isChordTone,
    targetStaff.clef,
    state
  );
  const ownerStaff = staves[cursor.ownerStaffIndex];
  const noteDuration = isChordTone ? 0 : requiredNumberText(note, 'duration');

  if (!isChordTone) {
    appendRepresentableSpacerRests(
      voice,
      currentPosition - cursor.position,
      state.divisions
    );
  }

  if (ownerStaff?.id !== targetStaff.id) {
    item.targetStaffId = targetStaff.id;
  }

  const itemId = isChordTone
    ? mergeChordTone(voice, item, note)
    : pushItem(voice, item);
  const owner = voice.items[voice.items.length - 1];
  const pitchIndex =
    isChordTone && owner?.type === 'chord'
      ? owner.pitches.length - 1
      : undefined;

  attachPendingGraceNotes(itemId, voiceName, state);
  applyNoteAttachments(note, itemId, staffNumber, voice.id, state, pitchIndex);
  applyTies(note, item, itemId, voiceName, state);

  if (isChordTone) {
    return currentPosition;
  }

  cursor.position = currentPosition + noteDuration;
  return cursor.position;
}

function parseForward(
  forward: XmlElement,
  measures: Measure[],
  voiceMapsByStaff: Map<string, Voice>[],
  voiceCursors: Map<string, VoiceCursor>,
  staves: StaffBuild[],
  state: ParserState,
  currentPosition: number
): number {
  const duration = requiredNumberText(forward, 'duration');
  const voiceName = childText(forward, 'voice');

  if (!voiceName) {
    return currentPosition + duration;
  }

  const staffNumber = childText(forward, 'staff') ?? '1';
  const staffIndex = Number(staffNumber) - 1;
  const cursor = getVoiceCursor(
    voiceName,
    staffIndex,
    measures,
    voiceMapsByStaff,
    voiceCursors,
    staves
  );

  appendRepresentableSpacerRests(
    cursor.voice,
    currentPosition - cursor.position + duration,
    state.divisions
  );
  cursor.position = currentPosition + duration;
  return cursor.position;
}

function getVoiceCursor(
  voiceName: string,
  staffIndex: number,
  measures: Measure[],
  voiceMapsByStaff: Map<string, Voice>[],
  voiceCursors: Map<string, VoiceCursor>,
  staves: StaffBuild[]
): VoiceCursor {
  const existing = voiceCursors.get(voiceName);

  if (existing) {
    return existing;
  }

  const measure = measures[staffIndex];
  const voiceMap = voiceMapsByStaff[staffIndex];

  if (!measure || !voiceMap || !staves[staffIndex]) {
    throw new MusicXmlParseError('Voice references unknown staff');
  }

  const numericIndex = Number(voiceName);
  const voice: Voice = {
    id: `${measure.id}-voice-${voiceName}`,
    name: voiceName,
    index: Number.isFinite(numericIndex) ? numericIndex : voiceMap.size + 1,
    timingMode: 'soft',
    items: [],
  };
  const cursor: VoiceCursor = {
    ownerStaffIndex: staffIndex,
    position: 0,
    voice,
  };
  voiceMap.set(voiceName, voice);
  voiceCursors.set(voiceName, cursor);
  return cursor;
}

function finalizeMeasureVoices(
  measure: Measure,
  voiceCursors: Map<string, VoiceCursor>,
  state: ParserState
) {
  const meter = measure.state?.meter ?? state.defaults.meter;
  const measureDuration = getMeasureDurationTicks(
    state.divisions,
    meter.beats,
    meter.beatUnit
  );

  voiceCursors.forEach((cursor) => {
    appendRepresentableSpacerRests(
      cursor.voice,
      measureDuration - cursor.position,
      state.divisions
    );
    cursor.position = Math.max(cursor.position, measureDuration);
  });
}

function appendRepresentableSpacerRests(
  voice: Voice,
  ticks: number,
  divisions: number
) {
  if (!appendSpacerRests(voice, ticks, divisions)) {
    voice.timingMode = 'soft';
  }
}

function applyBarline(barline: XmlElement, measures: Measure[]) {
  const mapped = mapBarline(barline);

  if (!mapped) {
    return;
  }

  measures.forEach((measure) => {
    if (mapped.location === 'left') {
      measure.leftModifiers = {
        ...measure.leftModifiers,
        startBarline: mapped.value,
      };
    } else {
      measure.rightModifiers = {
        ...measure.rightModifiers,
        endBarline: mapped.value,
      };
    }
  });
}
