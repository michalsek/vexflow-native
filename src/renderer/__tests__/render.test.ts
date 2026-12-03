import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { VoiceItem } from '../../state';

const mockFormatterJoinVoices = jest.fn();
const mockFormatterFormatToStave = jest.fn();
const mockStaveAddClef = jest.fn();
const mockStaveAddKeySignature = jest.fn();
const mockStaveAddTimeSignature = jest.fn();
const mockStaveSetBegBarType = jest.fn();
const mockStaveSetEndBarType = jest.fn();
const mockStaveSetConfigForLines = jest.fn();
const mockStaveSetContext = jest.fn();
const mockStaveDraw = jest.fn();
const mockStaveInstances: Array<{
  constructorArgs: unknown[];
  getNoteStartX: () => number;
}> = [];
/** Width the mock stave charges per added time signature; clefs contribute 0
 * so existing single-staff fixture values stay stable. */
const MOCK_TIME_SIGNATURE_WIDTH = 20;
/** Mock staff-line band: top line 10 below the stave origin, 40 tall. */
const MOCK_STAVE_LINE_TOP_OFFSET = 10;
const MOCK_STAVE_LINE_SPAN = 40;
const MOCK_STAVE_LINE_GAP = MOCK_STAVE_LINE_SPAN / 4;
const mockStaveConnectorType = {
  SINGLE_RIGHT: 0,
  SINGLE_LEFT: 1,
  BRACE: 3,
  BRACKET: 4,
};
const mockStaveConnectorInstances: unknown[] = [];
const mockStaveConnectorSetContext = jest.fn();
const mockStaveConnectorSetType = jest.fn();
const mockStaveConnectorDraw = jest.fn();
const mockNoteSetStave = jest.fn();
const mockNoteSetContext = jest.fn();
const mockNoteDrawWithStyle = jest.fn();
const mockVoiceSetRendered = jest.fn();
const mockBeginColorGroup = jest.fn();
const mockEndColorGroup = jest.fn();
const mockRecordingContext = {
  beginColorGroup: mockBeginColorGroup,
  endColorGroup: mockEndColorGroup,
};
/** Successive notes in a voice report strictly increasing absolute x values,
 * mimicking formatToStave's tick order. */
const MOCK_NOTE_FIRST_X = 60;
const MOCK_NOTE_X_STEP = 30;
const MOCK_NOTE_WIDTH = 12;
/** Mocked notehead span; its center (5) deliberately differs from the
 * fallback block center (6) so tests can tell the two apart. */
const MOCK_HEAD_BEGIN_OFFSET = 1;
const MOCK_HEAD_END_OFFSET = 9;
const MOCK_HEAD_CENTER_OFFSET =
  (MOCK_HEAD_BEGIN_OFFSET + MOCK_HEAD_END_OFFSET) / 2;

/** Mock modifier: a 6x4 box at the note's x, 20 below the origin. */
const makeMockModifier = (absX: number) => ({
  getCategory: () => 'Articulation',
  getBoundingBox: () => ({
    getX: () => absX,
    getY: () => 20,
    getW: () => 6,
    getH: () => 4,
  }),
});

/** Builds the mock notes of one voice; `headSpan` overrides the notehead-span
 * getters (`() => null` omits them entirely, like a GhostNote);
 * `withModifier` hangs one mock modifier off every note. */
const makeMockNotes = (
  itemCount: number,
  headSpan?: (absX: number) => { begin: number; end: number } | null,
  withModifier = false
) =>
  Array.from({ length: itemCount }, (_, index) => {
    const absX = MOCK_NOTE_FIRST_X + index * MOCK_NOTE_X_STEP;
    const span =
      headSpan === undefined
        ? {
            begin: absX + MOCK_HEAD_BEGIN_OFFSET,
            end: absX + MOCK_HEAD_END_OFFSET,
          }
        : headSpan(absX);

    return {
      drawWithStyle: mockNoteDrawWithStyle,
      setContext: mockNoteSetContext.mockReturnThis(),
      setStave: mockNoteSetStave,
      getAbsoluteX: () => absX,
      getWidth: () => MOCK_NOTE_WIDTH,
      getModifiers: () => (withModifier ? [makeMockModifier(absX)] : []),
      ...(span
        ? {
            getNoteHeadBeginX: () => span.begin,
            getNoteHeadEndX: () => span.end,
          }
        : {}),
    };
  });

const makeMockVoiceResult = (
  voice: { items: unknown[] },
  headSpan?: (absX: number) => { begin: number; end: number } | null,
  withModifier = false
) => ({
  vfVoice: { setRendered: mockVoiceSetRendered },
  notes: makeMockNotes(voice.items.length, headSpan, withModifier),
  beams: [
    {
      postFormat: jest.fn(),
      setContext: mockBeamSetContext.mockReturnValue({ draw: mockBeamDraw }),
    },
  ],
  tuplets: [
    {
      setContext: mockTupletSetContext.mockReturnValue({
        draw: mockTupletDraw,
      }),
    },
  ],
});

const mockMakeVFVoice = jest.fn(
  (
    _score: unknown,
    _meter: unknown,
    _clef: unknown,
    voice: { items: unknown[] },
    _options?: unknown
  ) => makeMockVoiceResult(voice)
);

jest.mock('vexflow', () => ({
  BarlineType: { SINGLE: 1, DOUBLE: 2, END: 3, REPEAT_BEGIN: 4, REPEAT_END: 5 },
  Formatter: class MockFormatter {
    joinVoices = mockFormatterJoinVoices;
    formatToStave = mockFormatterFormatToStave;
    getTickContexts = () => undefined;
  },
  Stave: class MockStave {
    constructor(...constructorArgs: unknown[]) {
      this.constructorArgs = constructorArgs;
      mockStaveInstances.push(this);
    }

    constructorArgs: unknown[];
    timeSignatureCount = 0;
    addClef = mockStaveAddClef;
    addKeySignature = mockStaveAddKeySignature;
    addTimeSignature = (...args: unknown[]) => {
      this.timeSignatureCount += 1;
      return mockStaveAddTimeSignature(...args);
    };
    setBegBarType = mockStaveSetBegBarType;
    setEndBarType = mockStaveSetEndBarType;
    getNumLines = () => 5;
    setConfigForLines = mockStaveSetConfigForLines.mockReturnThis();
    setContext = mockStaveSetContext.mockReturnThis();
    draw = mockStaveDraw.mockReturnThis();
    getNoteStartX = () =>
      (this.constructorArgs[0] as number) +
      10 +
      this.timeSignatureCount * MOCK_TIME_SIGNATURE_WIDTH;
    getNoteEndX = () =>
      (this.constructorArgs[0] as number) + (this.constructorArgs[2] as number);
    getTopLineTopY = () =>
      (this.constructorArgs[1] as number) + MOCK_STAVE_LINE_TOP_OFFSET;
    getBottomLineBottomY = () => this.getTopLineTopY() + MOCK_STAVE_LINE_SPAN;
    getYForLine = (line: number) =>
      this.getTopLineTopY() + line * MOCK_STAVE_LINE_GAP;
  },
  Parenthesis: class MockParenthesis {
    static CATEGORY = 'Parenthesis';
  },
  StaveConnector: class MockStaveConnector {
    static type: Record<string, number> = {
      SINGLE_RIGHT: 0,
      SINGLE_LEFT: 1,
      BRACE: 3,
      BRACKET: 4,
    };

    topStave: unknown;
    bottomStave: unknown;

    constructor(mockTopStave: unknown, mockBottomStave: unknown) {
      this.topStave = mockTopStave;
      this.bottomStave = mockBottomStave;
      mockStaveConnectorInstances.push(this);
    }

    setType = mockStaveConnectorSetType.mockReturnThis();
    setContext = mockStaveConnectorSetContext.mockReturnThis();
    draw = mockStaveConnectorDraw.mockReturnThis();
  },
  Voice: class MockVoice {},
}));

const mockBeamSetContext = jest.fn();
const mockBeamDraw = jest.fn();
const mockTupletSetContext = jest.fn();
const mockTupletDraw = jest.fn();

const MOCK_NOTEHEAD_WIDTH = 8;

jest.mock('../scoreParsing', () => ({
  indexAttachmentsByOwner: jest.fn(() => new Map()),
  noteheadWidth: jest.fn(() => MOCK_NOTEHEAD_WIDTH),
  makeVFVoice: jest.fn(
    (
      score: unknown,
      meter: unknown,
      clef: unknown,
      voice: { items: unknown[] },
      options?: unknown
    ) => mockMakeVFVoice(score, meter, clef, voice, options)
  ),
}));

import { BarlineType } from 'vexflow';
import { renderScore } from '../render';
import type { Measure, Score, StaffLines } from '../../state';
import type { ScoreLayoutPlan } from '../layout';
import { insets, renderOptions, spacing } from '../constants';

const TEST_OPTIONS = {
  insets: { ...insets },
  spacing: { ...spacing },
  render: { ...renderOptions },
};
const SINGLE_STAFF_BOUNDS = [{ top: 40, bottom: 80 }];
const TWO_STAFF_BOUNDS = [
  { top: 40, bottom: 80 },
  { top: 40, bottom: 80 },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockStaveInstances.length = 0;
  mockStaveConnectorInstances.length = 0;
});

describe('renderScore', () => {
  it('draws beams and tuplets produced by makeVFVoice', () => {
    const score: Score = {
      id: 'render-score',
      defaults: {
        meter: { beats: 4, beatUnit: 4 },
      },
      staves: [
        {
          id: 'staff-1',
          order: 0,
          defaultClef: 'treble',
          measures: [
            {
              id: 'measure-1',
              number: 1,
              voices: [{ id: 'voice-1', index: 0, items: [] }],
            },
          ],
        },
      ],
    };

    const layoutPlan: ScoreLayoutPlan = {
      rendererType: 'documentEven',
      contentSize: { width: 200, height: 100 },
      systems: [
        {
          groupId: 'staff:staff-1',
          systemIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffCount: 1,
          staffYOffsets: [0],
          measureIndices: [0],
        },
      ],
      measures: [
        {
          groupId: 'staff:staff-1',
          measureIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffYOffsets: [0],
          systemIndex: 0,
        },
      ],
      groups: [
        {
          groupId: 'staff:staff-1',
          staffIds: ['staff-1'],
          staves: score.staves,
          resolvedStatesByStaff: [
            [{ clef: 'treble', meter: score.defaults.meter }],
          ],
          measures: [
            {
              groupId: 'staff:staff-1',
              measureIndex: 0,
              intrinsicWidth: 152,
              measureNumbers: [1],
              staffBounds: SINGLE_STAFF_BOUNDS,
            },
          ],
        },
      ],
    };

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(mockVoiceSetRendered).toHaveBeenCalledTimes(1);
    expect(mockBeamSetContext).toHaveBeenCalledTimes(1);
    expect(mockBeamDraw).toHaveBeenCalledTimes(1);
    expect(mockTupletSetContext).toHaveBeenCalledTimes(1);
    expect(mockTupletDraw).toHaveBeenCalledTimes(1);
  });

  it('builds fresh VexFlow voices while using measured layout data', () => {
    const item = { id: 'item-1', targetStaffId: undefined };
    const score: Score = {
      id: 'render-fresh-artifacts',
      defaults: {
        meter: { beats: 4, beatUnit: 4 },
      },
      staves: [
        {
          id: 'staff-1',
          order: 0,
          defaultClef: 'treble',
          measures: [
            {
              id: 'measure-1',
              number: 1,
              voices: [
                {
                  id: 'voice-1',
                  index: 0,
                  items: [item as VoiceItem],
                },
              ],
            },
          ],
        },
      ],
    };
    const layoutPlan: ScoreLayoutPlan = {
      rendererType: 'documentEven',
      contentSize: { width: 200, height: 100 },
      systems: [
        {
          groupId: 'staff:staff-1',
          systemIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffCount: 1,
          staffYOffsets: [0],
          measureIndices: [0],
        },
      ],
      measures: [
        {
          groupId: 'staff:staff-1',
          measureIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffYOffsets: [0],
          systemIndex: 0,
        },
      ],
      groups: [
        {
          groupId: 'staff:staff-1',
          staffIds: ['staff-1'],
          staves: score.staves,
          resolvedStatesByStaff: [
            [{ clef: 'treble', meter: score.defaults.meter }],
          ],
          measures: [
            {
              groupId: 'staff:staff-1',
              measureIndex: 0,
              intrinsicWidth: 152,
              measureNumbers: [1],
              staffBounds: SINGLE_STAFF_BOUNDS,
            },
          ],
        },
      ],
    };

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(mockMakeVFVoice).toHaveBeenCalledTimes(1);
    expect(mockVoiceSetRendered).toHaveBeenCalledTimes(1);
    expect(mockBeginColorGroup).toHaveBeenCalledWith('item-1');
    expect(mockNoteSetContext).toHaveBeenCalledWith(mockRecordingContext);
    expect(mockNoteDrawWithStyle).toHaveBeenCalledTimes(1);
    expect(mockEndColorGroup).toHaveBeenCalledTimes(1);
    expect(mockBeamDraw).toHaveBeenCalledTimes(1);
  });

  it('closes item color groups when a tickable draw fails', () => {
    const item = { id: 'throwing-item', targetStaffId: undefined };
    const score: Score = {
      id: 'render-failing-item',
      defaults: {
        meter: { beats: 4, beatUnit: 4 },
      },
      staves: [
        {
          id: 'staff-1',
          order: 0,
          defaultClef: 'treble',
          measures: [
            {
              id: 'measure-1',
              number: 1,
              voices: [
                {
                  id: 'voice-1',
                  index: 0,
                  items: [item as VoiceItem],
                },
              ],
            },
          ],
        },
      ],
    };
    const layoutPlan: ScoreLayoutPlan = {
      rendererType: 'documentEven',
      contentSize: { width: 200, height: 100 },
      systems: [
        {
          groupId: 'staff:staff-1',
          systemIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffCount: 1,
          staffYOffsets: [0],
          measureIndices: [0],
        },
      ],
      measures: [
        {
          groupId: 'staff:staff-1',
          measureIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffYOffsets: [0],
          systemIndex: 0,
        },
      ],
      groups: [
        {
          groupId: 'staff:staff-1',
          staffIds: ['staff-1'],
          staves: score.staves,
          resolvedStatesByStaff: [
            [{ clef: 'treble', meter: score.defaults.meter }],
          ],
          measures: [
            {
              groupId: 'staff:staff-1',
              measureIndex: 0,
              intrinsicWidth: 152,
              measureNumbers: [1],
              staffBounds: SINGLE_STAFF_BOUNDS,
            },
          ],
        },
      ],
    };
    const error = new Error('draw failed');
    mockNoteDrawWithStyle.mockImplementationOnce(() => {
      throw error;
    });

    expect(() =>
      renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      )
    ).toThrow(error);

    expect(mockBeginColorGroup).toHaveBeenCalledWith('throwing-item');
    expect(mockEndColorGroup).toHaveBeenCalledTimes(1);
  });

  it('assigns cross-staff voice items to their target staves', () => {
    const score: Score = {
      id: 'cross-staff-render',
      defaults: {
        meter: { beats: 4, beatUnit: 4 },
      },
      staffGroups: [
        {
          id: 'piano',
          role: 'grandStaff',
          staffIds: ['top', 'bottom'],
        },
      ],
      staves: [
        {
          id: 'top',
          order: 0,
          defaultClef: 'treble',
          measures: [
            {
              id: 'top-m1',
              number: 1,
              voices: [
                {
                  id: 'top-v1',
                  index: 1,
                  items: [
                    {
                      id: 'top-v1-n1',
                      type: 'note',
                      voiceId: 'top-v1',
                      pitch: { step: 'C', octave: 5 },
                      duration: { length: 'q' },
                    },
                    {
                      id: 'top-v1-n2',
                      type: 'note',
                      voiceId: 'top-v1',
                      targetStaffId: 'bottom',
                      pitch: { step: 'C', octave: 3 },
                      duration: { length: 'q' },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          id: 'bottom',
          order: 1,
          defaultClef: 'bass',
          measures: [{ id: 'bottom-m1', number: 1, voices: [] }],
        },
      ],
    };
    const layoutPlan: ScoreLayoutPlan = {
      rendererType: 'documentEven',
      contentSize: { width: 200, height: 180 },
      systems: [
        {
          groupId: 'piano',
          systemIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffCount: 2,
          staffYOffsets: [0, 120],
          measureIndices: [0],
        },
      ],
      measures: [
        {
          groupId: 'piano',
          measureIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffYOffsets: [0, 120],
          systemIndex: 0,
        },
      ],
      groups: [
        {
          groupId: 'piano',
          staffIds: ['top', 'bottom'],
          staves: score.staves,
          resolvedStatesByStaff: [
            [{ clef: 'treble', meter: score.defaults.meter }],
            [{ clef: 'bass', meter: score.defaults.meter }],
          ],
          measures: [
            {
              groupId: 'piano',
              measureIndex: 0,
              intrinsicWidth: 152,
              measureNumbers: [1, 1],
              staffBounds: TWO_STAFF_BOUNDS,
            },
          ],
        },
      ],
    };

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(mockStaveInstances[0]?.constructorArgs).toEqual([24, 24, 152]);
    expect(mockStaveInstances[1]?.constructorArgs).toEqual([24, 144, 152]);
    expect(mockNoteSetStave).toHaveBeenNthCalledWith(1, mockStaveInstances[0]);
    expect(mockNoteSetStave).toHaveBeenNthCalledWith(2, mockStaveInstances[1]);

    const makeVoiceOptions = mockMakeVFVoice.mock.calls[0]?.[4] as
      | { resolveClef: (item: VoiceItem) => string; staff: unknown }
      | undefined;
    expect(makeVoiceOptions?.staff).toBe(score.staves[0]);
    expect(
      makeVoiceOptions?.resolveClef(
        score.staves[0]!.measures[0]!.voices[0]!.items[1]!
      )
    ).toBe('bass');
  });

  it('draws brace and barline connectors for grand staff systems', () => {
    const score = makeConnectorScore('brace');
    const layoutPlan = makeConnectorLayoutPlan(score, [0, 1]);

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(getConnectorTypes()).toEqual([
      mockStaveConnectorType.BRACE,
      mockStaveConnectorType.SINGLE_LEFT,
      mockStaveConnectorType.SINGLE_LEFT,
      mockStaveConnectorType.SINGLE_RIGHT,
    ]);
    expect(mockStaveConnectorDraw).toHaveBeenCalledTimes(4);
  });

  it('draws bracket connectors for bracketed multistaff groups', () => {
    const score = makeConnectorScore('bracket');
    const layoutPlan = makeConnectorLayoutPlan(score, [0]);

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(getConnectorTypes()).toEqual([
      mockStaveConnectorType.BRACKET,
      mockStaveConnectorType.SINGLE_LEFT,
      mockStaveConnectorType.SINGLE_RIGHT,
    ]);
  });

  it('draws only barline connectors for line multistaff groups', () => {
    const score = makeConnectorScore('line');
    const layoutPlan = makeConnectorLayoutPlan(score, [0]);

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(getConnectorTypes()).toEqual([
      mockStaveConnectorType.SINGLE_LEFT,
      mockStaveConnectorType.SINGLE_RIGHT,
    ]);
    expect(getConnectorTypes()).not.toContain(mockStaveConnectorType.BRACE);
    expect(getConnectorTypes()).not.toContain(mockStaveConnectorType.BRACKET);
  });

  it('does not draw connectors for single-staff groups', () => {
    const score: Score = {
      id: 'single-staff-render',
      defaults: {
        meter: { beats: 4, beatUnit: 4 },
      },
      staffGroups: [
        {
          id: 'solo-group',
          role: 'custom',
          staffIds: ['solo'],
        },
      ],
      staves: [
        {
          id: 'solo',
          order: 0,
          defaultClef: 'treble',
          measures: [
            {
              id: 'solo-m1',
              number: 1,
              voices: [],
            },
          ],
        },
      ],
    };
    const layoutPlan: ScoreLayoutPlan = {
      rendererType: 'documentEven',
      contentSize: { width: 200, height: 100 },
      systems: [
        {
          groupId: 'solo-group',
          systemIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffCount: 1,
          staffYOffsets: [0],
          measureIndices: [0],
        },
      ],
      measures: [
        {
          groupId: 'solo-group',
          measureIndex: 0,
          x: 24,
          y: 24,
          width: 152,
          height: 135,
          staffYOffsets: [0],
          systemIndex: 0,
        },
      ],
      groups: [
        {
          groupId: 'solo-group',
          staffGroup: score.staffGroups?.[0],
          staffIds: ['solo'],
          staves: score.staves,
          resolvedStatesByStaff: [
            [{ clef: 'treble', meter: score.defaults.meter }],
          ],
          measures: [
            {
              groupId: 'solo-group',
              measureIndex: 0,
              intrinsicWidth: 152,
              measureNumbers: [1],
              staffBounds: SINGLE_STAFF_BOUNDS,
            },
          ],
        },
      ],
    };

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(mockStaveConnectorDraw).not.toHaveBeenCalled();
  });

  it('calls onDrawItem once per drawn item after its draw, skipping spacer rests', () => {
    const q = { length: 'q' as const };
    const { score, layoutPlan } = makeShowMeterFixture(undefined, undefined, {
      items: [
        {
          id: 'spacer',
          type: 'rest',
          voiceId: 'voice-1',
          kind: 'spacer',
          duration: q,
        },
        {
          id: 'drawn',
          type: 'note',
          voiceId: 'voice-1',
          pitch: { step: 'C', octave: 4 },
          duration: q,
        },
      ],
    });
    const onDrawItem = jest.fn();
    // The spacer is a GhostNote: no notehead-span getters.
    mockMakeVFVoice.mockImplementationOnce((_score, _meter, _clef, voice) =>
      makeMockVoiceResult(voice, (absX) =>
        absX === MOCK_NOTE_FIRST_X
          ? null
          : {
              begin: absX + MOCK_HEAD_BEGIN_OFFSET,
              end: absX + MOCK_HEAD_END_OFFSET,
            }
      )
    );

    renderScore(
      mockRecordingContext as never,
      score,
      layoutPlan,
      TEST_OPTIONS,
      {
        onDrawItem,
      }
    );

    expect(onDrawItem).toHaveBeenCalledTimes(1);
    expect(onDrawItem.mock.calls[0]![0]).toBe(mockRecordingContext);
    expect(onDrawItem.mock.calls[0]![1]).toMatchObject({ id: 'drawn' });
    expect(onDrawItem.mock.calls[0]![3]).toEqual({
      x: MOCK_NOTE_FIRST_X + MOCK_NOTE_X_STEP,
      width: MOCK_NOTE_WIDTH,
      headCenterX:
        MOCK_NOTE_FIRST_X + MOCK_NOTE_X_STEP + MOCK_HEAD_CENTER_OFFSET,
      measureIndex: 0,
    });
    expect(onDrawItem.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockNoteDrawWithStyle.mock.invocationCallOrder[1]!
    );
    expect(onDrawItem.mock.invocationCallOrder[0]).toBeLessThan(
      mockEndColorGroup.mock.invocationCallOrder[1]!
    );
  });

  it('adds the time signature when showMeter is set on the measure', () => {
    const { score, layoutPlan } = makeShowMeterFixture({ showMeter: true });

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(mockStaveAddTimeSignature).toHaveBeenCalledTimes(1);
    expect(mockStaveAddTimeSignature).toHaveBeenCalledWith('4/4');
  });

  it('does not add a time signature when showMeter is absent', () => {
    const { score, layoutPlan } = makeShowMeterFixture(undefined);

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(mockStaveAddTimeSignature).not.toHaveBeenCalled();
  });

  it('adds the clef on the first measure unless showClef is false', () => {
    const shown = makeShowMeterFixture(undefined);

    renderScore(
      mockRecordingContext as never,
      shown.score,
      shown.layoutPlan,
      TEST_OPTIONS
    );

    expect(mockStaveAddClef).toHaveBeenCalledTimes(1);
    expect(mockStaveAddClef).toHaveBeenCalledWith('treble');

    mockStaveAddClef.mockClear();
    const hidden = makeShowMeterFixture({ showClef: false });

    renderScore(
      mockRecordingContext as never,
      hidden.score,
      hidden.layoutPlan,
      TEST_OPTIONS
    );

    expect(mockStaveAddClef).not.toHaveBeenCalled();
  });

  it('routes endBarline to setEndBarType', () => {
    const { score, layoutPlan } = makeShowMeterFixture(undefined, undefined, {
      rightModifiers: { endBarline: 'end' },
    });

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(mockStaveSetEndBarType).toHaveBeenCalledWith(BarlineType.END);
  });

  it('hides all but the middle stave line for a one-line staff', () => {
    const { score, layoutPlan } = makeShowMeterFixture(undefined, 1);

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(mockStaveSetConfigForLines).toHaveBeenCalledTimes(1);
    expect(mockStaveSetConfigForLines).toHaveBeenCalledWith([
      { visible: false },
      { visible: false },
      { visible: true },
      { visible: false },
      { visible: false },
    ]);
  });

  it('keeps the default five stave lines untouched', () => {
    const { score, layoutPlan } = makeShowMeterFixture(undefined);

    renderScore(mockRecordingContext as never, score, layoutPlan, TEST_OPTIONS);

    expect(mockStaveSetConfigForLines).not.toHaveBeenCalled();
  });

  describe('items layout', () => {
    const makeItemsLayoutFixture = () => {
      const items = [
        { id: 'note-1', type: 'note' },
        { id: 'rest-1', type: 'rest' },
        { id: 'note-2', type: 'note' },
      ] as unknown as VoiceItem[];
      const score: Score = {
        id: 'items-layout-render',
        defaults: {
          meter: { beats: 4, beatUnit: 4 },
        },
        staves: [
          {
            id: 'staff-1',
            order: 0,
            defaultClef: 'percussion',
            measures: [
              {
                id: 'measure-1',
                number: 1,
                voices: [{ id: 'voice-1', index: 0, items }],
              },
            ],
          },
        ],
      };
      const layoutPlan: ScoreLayoutPlan = {
        rendererType: 'document',
        contentSize: { width: 393, height: 116 },
        systems: [
          {
            groupId: 'staff:staff-1',
            systemIndex: 0,
            x: 24,
            y: 24,
            width: 345,
            height: 68,
            staffCount: 1,
            staffYOffsets: [0],
            measureIndices: [0],
          },
        ],
        measures: [
          {
            groupId: 'staff:staff-1',
            measureIndex: 0,
            x: 24,
            y: 24,
            width: 345,
            height: 68,
            staffYOffsets: [0],
            systemIndex: 0,
          },
        ],
        groups: [
          {
            groupId: 'staff:staff-1',
            staffIds: ['staff-1'],
            staves: score.staves,
            resolvedStatesByStaff: [
              [{ clef: 'percussion', meter: score.defaults.meter }],
            ],
            measures: [
              {
                groupId: 'staff:staff-1',
                measureIndex: 0,
                intrinsicWidth: 345,
                measureNumbers: [1],
                staffBounds: SINGLE_STAFF_BOUNDS,
              },
            ],
          },
        ],
      };

      return { score, layoutPlan };
    };

    it('collects one entry per voice item, rests included, in tick order', () => {
      const { score, layoutPlan } = makeItemsLayoutFixture();

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      const ids = ['note-1', 'rest-1', 'note-2'];
      expect(Object.keys(itemsLayout.items).sort()).toEqual([...ids].sort());

      const xs = ids.map((id) => itemsLayout.items[id]!.x);
      for (let index = 1; index < xs.length; index += 1) {
        expect(xs[index]!).toBeGreaterThan(xs[index - 1]!);
      }

      for (const id of ids) {
        expect(itemsLayout.items[id]).toEqual({
          x: expect.any(Number),
          width: MOCK_NOTE_WIDTH,
          headCenterX: expect.any(Number),
          measureIndex: 0,
        });
      }
    });

    it('emits headCenterX at the notehead-span center, inside (x, x + width]', () => {
      const { score, layoutPlan } = makeItemsLayoutFixture();

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      for (const id of ['note-1', 'rest-1', 'note-2']) {
        const item = itemsLayout.items[id]!;

        expect(item.headCenterX).toBe(item.x + MOCK_HEAD_CENTER_OFFSET);
        expect(item.headCenterX).toBeGreaterThan(item.x);
        expect(item.headCenterX).toBeLessThanOrEqual(item.x + item.width);
        // Span-derived, not the fallback block center.
        expect(item.headCenterX).not.toBe(item.x + item.width / 2);
      }
    });

    it('falls back to the notional notehead center for notes without span getters (GhostNote)', () => {
      const { score, layoutPlan } = makeItemsLayoutFixture();
      mockMakeVFVoice.mockImplementationOnce((_score, _meter, _clef, voice) =>
        makeMockVoiceResult(voice, () => null)
      );

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      for (const item of Object.values(itemsLayout.items)) {
        expect(item.headCenterX).toBe(
          item.x + Math.min(MOCK_NOTE_WIDTH, MOCK_NOTEHEAD_WIDTH) / 2
        );
      }
    });

    it('falls back to the notional notehead center when the reported span is nonsensical', () => {
      const { score, layoutPlan } = makeItemsLayoutFixture();
      // Span entirely LEFT of the note block: center <= x.
      mockMakeVFVoice.mockImplementationOnce((_score, _meter, _clef, voice) =>
        makeMockVoiceResult(voice, (absX) => ({
          begin: absX - 20,
          end: absX - 4,
        }))
      );

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      for (const item of Object.values(itemsLayout.items)) {
        expect(item.headCenterX).toBe(
          item.x + Math.min(MOCK_NOTE_WIDTH, MOCK_NOTEHEAD_WIDTH) / 2
        );
      }
    });

    it('reports per-measure stave note bounds that bracket the first item', () => {
      const { score, layoutPlan } = makeItemsLayoutFixture();

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      expect(itemsLayout.measures).toEqual([
        {
          groupId: 'staff:staff-1',
          staffId: 'staff-1',
          measureIndex: 0,
          systemIndex: 0,
          x: 24,
          width: 345,
          staveNoteStartX: 34,
          staveNoteEndX: 369,
          y: 24,
          height: 68,
          staveLineTopY: 34,
          staveLineBottomY: 74,
          visibleLineYs: [34, 44, 54, 64, 74],
        },
      ]);

      const firstItemX = itemsLayout.items['note-1']!.x;
      const measure = itemsLayout.measures[0]!;
      expect(measure.staveNoteStartX).toBeLessThanOrEqual(firstItemX);
      expect(firstItemX).toBeLessThan(measure.staveNoteEndX);
    });

    it('emits only the drawn lines of a one-line staff as visibleLineYs', () => {
      const { score, layoutPlan } = makeItemsLayoutFixture();
      score.staves[0]!.lines = 1;

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      expect(itemsLayout.measures[0]!.visibleLineYs).toEqual([54]);
    });

    it('emits drawn modifier boxes as modifierBounds, omitted without modifiers', () => {
      const { score, layoutPlan } = makeItemsLayoutFixture();
      mockMakeVFVoice.mockImplementationOnce((_score, _meter, _clef, voice) =>
        makeMockVoiceResult(voice, undefined, true)
      );

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      for (const item of Object.values(itemsLayout.items)) {
        expect(item.modifierBounds).toEqual({
          left: item.x,
          right: item.x + 6,
          top: 20,
          bottom: 24,
        });
      }

      const bare = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      for (const item of Object.values(bare.items)) {
        expect(item).not.toHaveProperty('modifierBounds');
      }
    });

    it('mirrors the layout plan content size', () => {
      const { score, layoutPlan } = makeItemsLayoutFixture();

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      expect(itemsLayout.contentSize).toEqual(layoutPlan.contentSize);
    });

    it('returns empty items for a measure with no voices', () => {
      const { score, layoutPlan } = makeItemsLayoutFixture();
      score.staves[0]!.measures[0]!.voices = [];

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      expect(itemsLayout.items).toEqual({});
      expect(itemsLayout.measures).toHaveLength(1);
    });
  });

  describe('staff groups with differing left modifiers', () => {
    /** Two-staff group where only the bottom staff shows a time signature,
     * so the two staves have different note-start x values. */
    const makeUnevenModifierFixture = () => {
      const item = { id: 'top-item-1', targetStaffId: undefined };
      const score: Score = {
        id: 'uneven-modifier-render',
        defaults: {
          meter: { beats: 4, beatUnit: 4 },
        },
        staffGroups: [
          {
            id: 'piano',
            role: 'grandStaff',
            staffIds: ['top', 'bottom'],
          },
        ],
        staves: [
          {
            id: 'top',
            order: 0,
            defaultClef: 'treble',
            measures: [
              {
                id: 'top-m1',
                number: 1,
                voices: [
                  { id: 'top-v1', index: 0, items: [item as VoiceItem] },
                ],
              },
            ],
          },
          {
            id: 'bottom',
            order: 1,
            defaultClef: 'bass',
            measures: [
              {
                id: 'bottom-m1',
                number: 1,
                leftModifiers: { showMeter: true },
                voices: [],
              },
            ],
          },
        ],
      };
      const layoutPlan: ScoreLayoutPlan = {
        rendererType: 'documentEven',
        contentSize: { width: 200, height: 180 },
        systems: [
          {
            groupId: 'piano',
            systemIndex: 0,
            x: 24,
            y: 24,
            width: 152,
            height: 135,
            staffCount: 2,
            staffYOffsets: [0, 120],
            measureIndices: [0],
          },
        ],
        measures: [
          {
            groupId: 'piano',
            measureIndex: 0,
            x: 24,
            y: 24,
            width: 152,
            height: 135,
            staffYOffsets: [0, 120],
            systemIndex: 0,
          },
        ],
        groups: [
          {
            groupId: 'piano',
            staffGroup: score.staffGroups?.[0],
            staffIds: ['top', 'bottom'],
            staves: score.staves,
            resolvedStatesByStaff: [
              [{ clef: 'treble', meter: score.defaults.meter }],
              [{ clef: 'bass', meter: score.defaults.meter }],
            ],
            measures: [
              {
                groupId: 'piano',
                measureIndex: 0,
                intrinsicWidth: 152,
                measureNumbers: [1, 1],
                staffBounds: TWO_STAFF_BOUNDS,
              },
            ],
          },
        ],
      };

      return { score, layoutPlan };
    };

    it('emits one measures entry per rendered stave with its own note bounds', () => {
      const { score, layoutPlan } = makeUnevenModifierFixture();

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      expect(itemsLayout.measures).toEqual([
        {
          groupId: 'piano',
          staffId: 'top',
          measureIndex: 0,
          systemIndex: 0,
          x: 24,
          width: 152,
          staveNoteStartX: 34,
          staveNoteEndX: 176,
          y: 24,
          height: 135,
          staveLineTopY: 34,
          staveLineBottomY: 74,
          visibleLineYs: [34, 44, 54, 64, 74],
        },
        {
          groupId: 'piano',
          staffId: 'bottom',
          measureIndex: 0,
          systemIndex: 0,
          x: 24,
          width: 152,
          staveNoteStartX: 34 + MOCK_TIME_SIGNATURE_WIDTH,
          staveNoteEndX: 176,
          y: 24,
          height: 135,
          // bottom stave origin = system y 24 + its staffYOffset 120
          staveLineTopY: 24 + 120 + MOCK_STAVE_LINE_TOP_OFFSET,
          staveLineBottomY:
            24 + 120 + MOCK_STAVE_LINE_TOP_OFFSET + MOCK_STAVE_LINE_SPAN,
          visibleLineYs: [0, 1, 2, 3, 4].map(
            (line) =>
              24 + 120 + MOCK_STAVE_LINE_TOP_OFFSET + line * MOCK_STAVE_LINE_GAP
          ),
        },
      ]);
    });

    it('formats voices against the stave with the largest note-start x', () => {
      const { score, layoutPlan } = makeUnevenModifierFixture();

      const itemsLayout = renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      // The bottom stave carries the time signature and thus the largest
      // note-start x — the justify width must come from its note area.
      const bottomStave = mockStaveInstances[1]!;
      expect(mockFormatterFormatToStave).toHaveBeenCalledTimes(1);
      expect(mockFormatterFormatToStave).toHaveBeenCalledWith(
        expect.anything(),
        bottomStave
      );

      // The formatted note starts at/after the bottom stave's note-start x.
      expect(itemsLayout.items['top-item-1']!.x).toBeGreaterThanOrEqual(
        bottomStave.getNoteStartX()
      );
    });

    it('keeps formatting against the first stave when note areas are equal', () => {
      const { score, layoutPlan } = makeShowMeterFixture(undefined);

      renderScore(
        mockRecordingContext as never,
        score,
        layoutPlan,
        TEST_OPTIONS
      );

      expect(mockFormatterFormatToStave).toHaveBeenCalledWith(
        expect.anything(),
        mockStaveInstances[0]
      );
    });
  });
});

function makeShowMeterFixture(
  leftModifiers: Measure['leftModifiers'],
  lines?: StaffLines,
  extras: {
    rightModifiers?: Measure['rightModifiers'];
    keyed?: boolean;
    items?: VoiceItem[];
  } = {}
): { score: Score; layoutPlan: ScoreLayoutPlan } {
  const score: Score = {
    id: 'show-meter-render',
    defaults: {
      meter: { beats: 4, beatUnit: 4 },
      ...(extras.keyed ? { keySignature: { tonic: 'G' as const } } : {}),
    },
    staves: [
      {
        id: 'staff-1',
        order: 0,
        defaultClef: 'treble',
        ...(lines === undefined ? {} : { lines }),
        measures: [
          {
            id: 'measure-1',
            number: 1,
            ...(leftModifiers ? { leftModifiers } : {}),
            ...(extras.rightModifiers
              ? { rightModifiers: extras.rightModifiers }
              : {}),
            voices: [{ id: 'voice-1', index: 0, items: extras.items ?? [] }],
          },
        ],
      },
    ],
  };
  const layoutPlan: ScoreLayoutPlan = {
    rendererType: 'documentEven',
    contentSize: { width: 200, height: 100 },
    systems: [
      {
        groupId: 'staff:staff-1',
        systemIndex: 0,
        x: 24,
        y: 24,
        width: 152,
        height: 135,
        staffCount: 1,
        staffYOffsets: [0],
        measureIndices: [0],
      },
    ],
    measures: [
      {
        groupId: 'staff:staff-1',
        measureIndex: 0,
        x: 24,
        y: 24,
        width: 152,
        height: 135,
        staffYOffsets: [0],
        systemIndex: 0,
      },
    ],
    groups: [
      {
        groupId: 'staff:staff-1',
        staffIds: ['staff-1'],
        staves: score.staves,
        resolvedStatesByStaff: [[{ clef: 'treble', ...score.defaults }]],
        measures: [
          {
            groupId: 'staff:staff-1',
            measureIndex: 0,
            intrinsicWidth: 152,
            measureNumbers: [1],
            staffBounds: SINGLE_STAFF_BOUNDS,
          },
        ],
      },
    ],
  };

  return { score, layoutPlan };
}

function getConnectorTypes() {
  return mockStaveConnectorSetType.mock.calls.map(([type]) => type);
}

function makeConnectorScore(
  symbol: NonNullable<Score['staffGroups']>[number]['symbol']
): Score {
  return {
    id: `connector-${symbol}`,
    defaults: {
      meter: { beats: 4, beatUnit: 4 },
    },
    staffGroups: [
      {
        id: 'piano',
        role: 'grandStaff',
        symbol,
        staffIds: ['top', 'bottom'],
      },
    ],
    staves: [
      {
        id: 'top',
        order: 0,
        defaultClef: 'treble',
        measures: [
          { id: 'top-m1', number: 1, voices: [] },
          { id: 'top-m2', number: 2, voices: [] },
        ],
      },
      {
        id: 'bottom',
        order: 1,
        defaultClef: 'bass',
        measures: [
          { id: 'bottom-m1', number: 1, voices: [] },
          { id: 'bottom-m2', number: 2, voices: [] },
        ],
      },
    ],
  };
}

function makeConnectorLayoutPlan(
  score: Score,
  measureIndices: number[]
): ScoreLayoutPlan {
  return {
    rendererType: 'documentEven',
    contentSize: { width: 320, height: 180 },
    systems: [
      {
        groupId: 'piano',
        systemIndex: 0,
        x: 24,
        y: 24,
        width: 272,
        height: 135,
        staffCount: 2,
        staffYOffsets: [0, 120],
        measureIndices,
      },
    ],
    measures: measureIndices.map((measureIndex) => ({
      groupId: 'piano',
      measureIndex,
      x: 24 + measureIndex * 136,
      y: 24,
      width: 136,
      height: 135,
      staffYOffsets: [0, 120],
      systemIndex: 0,
    })),
    groups: [
      {
        groupId: 'piano',
        staffGroup: score.staffGroups?.[0],
        staffIds: ['top', 'bottom'],
        staves: score.staves,
        resolvedStatesByStaff: [
          [
            { clef: 'treble', meter: score.defaults.meter },
            { clef: 'treble', meter: score.defaults.meter },
          ],
          [
            { clef: 'bass', meter: score.defaults.meter },
            { clef: 'bass', meter: score.defaults.meter },
          ],
        ],
        measures: measureIndices.map((measureIndex) => ({
          groupId: 'piano',
          measureIndex,
          intrinsicWidth: 136,
          measureNumbers: [measureIndex + 1, measureIndex + 1],
          staffBounds: TWO_STAFF_BOUNDS,
        })),
      },
    ],
  };
}
