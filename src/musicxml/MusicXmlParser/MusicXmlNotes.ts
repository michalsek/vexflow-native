import type {
  Chord,
  Clef,
  DurationValue,
  Pitch,
  Voice,
  VoiceItem,
} from '../../state';
import type { ParserState } from './InternalTypes';
import {
  mapDurationType,
  mapNotehead,
  mapPitch,
  mapStemDirection,
  mapUnpitched,
} from './mappers';
import { inferDurationType } from './MusicXmlTiming';
import { MusicXmlParseError } from './types';
import {
  attr,
  childText,
  childrenNamed,
  firstChild,
  hasChild,
  optionalChild,
  requiredNumberText,
  textOf,
  type XmlElement,
} from './XmlOrder';

export function createVoiceItem(
  note: XmlElement,
  voice: Voice,
  isChordTone: boolean,
  clef: Clef,
  state: ParserState
): VoiceItem {
  const duration = parseDuration(note, state);

  if (hasChild(note, 'rest')) {
    if (isChordTone) {
      throw new MusicXmlParseError('Rest chord tones are unsupported');
    }

    return {
      id: '',
      type: 'rest',
      duration,
      voiceId: voice.id,
      kind: attr(note, 'print-object') === 'no' ? 'hidden' : 'visible',
    };
  }

  return {
    id: '',
    type: 'note',
    pitch: parsePitch(note, clef),
    duration,
    voiceId: voice.id,
    stemDirection: mapStemDirection(childText(note, 'stem')),
  };
}

function parseDuration(note: XmlElement, state: ParserState): DurationValue {
  const typeText = childText(note, 'type');
  const type = typeText
    ? mapDurationType(typeText)
    : inferDurationType(requiredNumberText(note, 'duration'), state.divisions);
  const dotCount = childrenNamed(note, 'dot').length;

  if (dotCount > 3) {
    throw new MusicXmlParseError('More than three dots are unsupported');
  }

  return {
    length: type,
    dots: dotCount ? (dotCount as 1 | 2 | 3) : undefined,
  };
}

function parsePitch(note: XmlElement, clef: Clef): Pitch {
  const pitched = optionalChild(note, 'pitch');
  const unpitched = optionalChild(note, 'unpitched');
  const pitch = pitched
    ? mapPitch(pitched, childText(note, 'accidental'))
    : unpitched && mapUnpitched(unpitched, clef);

  if (!pitch) {
    throw new MusicXmlParseError('Missing <pitch> or <unpitched>', {
      path: note.name,
    });
  }

  const notehead = optionalChild(note, 'notehead');
  const shape = notehead && mapNotehead(textOf(notehead));

  if (shape) {
    pitch.notehead = shape;
  }

  if (notehead && attr(notehead, 'parentheses') === 'yes') {
    pitch.parenthesized = true;
  }

  return pitch;
}

/**
 * Grace chord tones keep only their first pitch; the group's slash comes
 * from its first grace note.
 */
export function collectGraceNote(
  note: XmlElement,
  voiceName: string,
  clef: Clef,
  state: ParserState
) {
  if (hasChild(note, 'chord')) {
    return;
  }

  const graceNote = {
    pitch: parsePitch(note, clef),
    duration: parseDuration(note, state),
  };
  const pending = state.pendingGraceNotes.get(voiceName);

  if (pending) {
    pending.notes.push(graceNote);
    return;
  }

  state.pendingGraceNotes.set(voiceName, {
    notes: [graceNote],
    slash: attr(firstChild(note, 'grace'), 'slash') === 'yes',
  });
}

export function attachPendingGraceNotes(
  itemId: string,
  voiceName: string,
  state: ParserState
) {
  const pending = state.pendingGraceNotes.get(voiceName);

  if (!pending) {
    return;
  }

  state.pendingGraceNotes.delete(voiceName);
  state.attachments.push({
    id: `${itemId}-grace`,
    ownerId: itemId,
    type: 'grace',
    notes: pending.notes,
    ...(pending.slash ? { slash: true } : {}),
  });
}

export function pushItem(voice: Voice, item: VoiceItem): string {
  item.id = `${voice.id}-item-${(voice.items.length + 1).toString()}`;
  voice.items.push(item);
  return item.id;
}

export function mergeChordTone(
  voice: Voice,
  item: VoiceItem,
  note: XmlElement
): string {
  const previous = voice.items[voice.items.length - 1];

  if (!previous || item.type !== 'note') {
    throw new MusicXmlParseError('Chord tone has no previous pitched note');
  }

  if (previous.type === 'note') {
    const chord: Chord = {
      id: previous.id,
      type: 'chord',
      pitches: [previous.pitch, item.pitch],
      duration: previous.duration,
      voiceId: previous.voiceId,
      targetStaffId: previous.targetStaffId ?? item.targetStaffId,
      stemDirection:
        mapStemDirection(childText(note, 'stem')) ?? previous.stemDirection,
    };
    voice.items[voice.items.length - 1] = chord;
    return chord.id;
  }

  if (previous.type === 'chord') {
    previous.pitches.push(item.pitch);
    return previous.id;
  }

  throw new MusicXmlParseError('Chord tone cannot follow a rest');
}
