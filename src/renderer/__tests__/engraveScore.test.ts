import { beforeAll, describe, expect, it, jest } from '@jest/globals';

// Platform 'web' routes text measurement to the Element measurement canvas
// installed below instead of the Skia-backed TextMeasureContext.
jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

import { createHash } from 'crypto';

import { Skia } from 'react-native-skia';
import { Element } from 'vexflow';

import type {
  KeySignature,
  Measure,
  NoteAttachment,
  Score,
  Staff,
  StaffLines,
  VoiceItem,
} from '../../state';
import { engraveScore } from '../engraveScore';
import type { ScoreRendererOptions } from '../types';
import { fakeFontProvider, measurementCanvasStub } from './stubs';

const MEASURE_COUNT = 8;
const WIDTH = 500;

const SCORE: Score = {
  id: 'engrave-score',
  defaults: { meter: { beats: 4, beatUnit: 4 } },
  staves: [
    {
      id: 'staff-1',
      order: 0,
      defaultClef: 'treble',
      measures: Array.from({ length: MEASURE_COUNT }, (_, measureIndex) => ({
        id: `measure-${measureIndex}`,
        number: measureIndex + 1,
        voices: [
          {
            id: `voice-${measureIndex}`,
            index: 0,
            items: Array.from(
              { length: 4 },
              (_item, itemIndex): VoiceItem => ({
                id: `m${measureIndex}-n${itemIndex}`,
                type: 'note',
                pitch: { step: 'C', octave: 5 },
                duration: { length: 'q' },
                voiceId: `voice-${measureIndex}`,
              })
            ),
          },
        ],
      })),
    },
  ],
};

// Recorded on the release before these options (2.1.0) with this score, width
// and the stubbed text metrics.
const DEFAULT_ENGRAVING = {
  commandCount: 347,
  sha256: '7d9fc82b2923d2425d7074c68709900a00bfe2e51904e388000b88ca0aef65df',
};

const engrave = (options?: ScoreRendererOptions, score = SCORE) =>
  engraveScore({
    score,
    defaultFont: 'Bravura',
    fontManager: fakeFontProvider as never,
    options,
    width: WIDTH,
  });

const engraveSingleMeasure = (
  voices: VoiceItem[][],
  { lines, attachments }: { lines?: StaffLines; attachments?: NoteAttachment[] }
) =>
  engraveScore({
    score: {
      id: 'single-measure-score',
      defaults: { meter: { beats: 4, beatUnit: 4 } },
      attachments,
      staves: [
        {
          id: 'staff-1',
          order: 0,
          defaultClef: 'treble',
          lines,
          measures: [
            {
              id: 'measure-0',
              number: 1,
              voices: voices.map((items, index) => ({
                id: `voice-${index}`,
                index,
                items: items.map((voiceItem) => ({
                  ...voiceItem,
                  voiceId: `voice-${index}`,
                })),
              })),
            },
          ],
        },
      ],
    },
    defaultFont: 'Bravura',
    fontManager: fakeFontProvider as never,
    width: 320,
  });

const item = (
  id: string,
  type: 'note' | 'rest' | 'spacer',
  length: '32' | 'q' | 'h' | 'w'
): VoiceItem =>
  type === 'note'
    ? {
        id,
        type,
        pitch: { step: 'C', octave: 5 },
        duration: { length },
        voiceId: '',
      }
    : {
        id,
        type: 'rest',
        ...(type === 'spacer' && { kind: 'spacer' }),
        duration: { length },
        voiceId: '',
      };

beforeAll(() => {
  Element.setTextMeasurementCanvas(measurementCanvasStub);
  jest.mocked(Skia.Font).mockReturnValue({
    measureText: () => ({ x: 0, y: -10, width: 8, height: 12 }),
  } as never);
});

describe('engraveScore', () => {
  it('engraves first-measure-only modifiers exactly as before the page spacing options', () => {
    const {
      commands,
      contentSize,
      itemsLayout: { tempoMarks, ...itemsLayout },
    } = engrave({ spacing: { clefOnEachSystem: false } });
    const rounded = JSON.stringify(
      { commands, contentSize, itemsLayout },
      (_key, value) =>
        typeof value === 'number' ? Math.round(value * 1000) / 1000 : value
    );

    expect(commands).toHaveLength(DEFAULT_ENGRAVING.commandCount);
    expect(createHash('sha256').update(rounded).digest('hex')).toBe(
      DEFAULT_ENGRAVING.sha256
    );
    expect(tempoMarks).toEqual([]);
  });

  it('reports every system with a band that covers its layout band', () => {
    const { systems, itemsLayout } = engrave();

    expect(systems.length).toBeGreaterThan(1);
    expect(systems.flatMap((system) => system.measureIndices)).toEqual(
      Array.from({ length: MEASURE_COUNT }, (_, index) => index)
    );
    systems.forEach((system) => {
      const measure = itemsLayout.measures.find(
        ({ systemIndex }) => systemIndex === system.systemIndex
      )!;

      expect(system.y).toBeLessThanOrEqual(measure.y);
      expect(system.y + system.height).toBeGreaterThanOrEqual(
        measure.y + measure.height
      );
    });
  });

  it.each([
    { clefOnEachSystem: true, modifiedSystems: 'every system' },
    { clefOnEachSystem: false, modifiedSystems: 'the first system' },
  ])(
    'clefOnEachSystem $clefOnEachSystem draws the clef and key at the start of $modifiedSystems',
    ({ clefOnEachSystem }) => {
      const { commands, systems, itemsLayout } = engrave(
        { spacing: { clefOnEachSystem } },
        {
          ...SCORE,
          defaults: { ...SCORE.defaults, keySignature: { tonic: 'D' } },
        }
      );
      const glyphs = (text: string) =>
        commands.flatMap((command) =>
          command.type === 'fillText' && command.text === text ? [command] : []
        );
      const systemStarts = systems
        .slice(0, clefOnEachSystem ? undefined : 1)
        .map(
          (system) =>
            itemsLayout.measures.find(
              ({ measureIndex }) => measureIndex === system.measureIndices[0]
            )!
        );
      const drawnIn = (text: string) =>
        systemStarts.map(
          ({ x, y, height, staveNoteStartX }) =>
            glyphs(text).filter(
              (glyph) =>
                glyph.x >= x &&
                glyph.x < staveNoteStartX &&
                glyph.y >= y &&
                glyph.y <= y + height
            ).length
        );

      expect(systems.length).toBeGreaterThan(1);
      // SMuFL gClef and accidentalSharp; D major carries two sharps.
      expect(glyphs('\ue050')).toHaveLength(systemStarts.length);
      expect(glyphs('\ue262')).toHaveLength(2 * systemStarts.length);
      expect(drawnIn('\ue050')).toEqual(systemStarts.map(() => 1));
      expect(drawnIn('\ue262')).toEqual(systemStarts.map(() => 2));
    }
  );

  it.each<{
    name: string;
    top: Pick<Staff, 'defaultClef'> & Pick<Measure, 'leftModifiers'>;
    keySignature?: KeySignature;
  }>([
    {
      name: 'a time signature',
      top: { defaultClef: 'treble', leftModifiers: { showMeter: true } },
    },
    {
      name: 'a key signature',
      top: { defaultClef: 'treble' },
      keySignature: { tonic: 'E' },
    },
    {
      name: 'a lone repeat-begin barline',
      top: {
        defaultClef: 'treble',
        leftModifiers: { showClef: false, startBarline: 'repeat-begin' },
      },
    },
  ])(
    'lines up same-tick notes across staves when one carries $name',
    ({ top, keySignature }) => {
      const staff = (
        id: string,
        { defaultClef, leftModifiers }: typeof top,
        order: number
      ): Staff => ({
        id,
        order,
        defaultClef,
        measures: [
          {
            id: `${id}-m`,
            number: 1,
            leftModifiers,
            voices: [
              {
                id: `${id}-v`,
                index: 0,
                items: Array.from({ length: 4 }, (_, index) => ({
                  ...item(`${id}-${index}`, 'note', 'q'),
                  voiceId: `${id}-v`,
                })),
              },
            ],
          },
        ],
      });
      const { itemsLayout } = engraveScore({
        score: {
          id: 'aligned-staves',
          defaults: { meter: { beats: 4, beatUnit: 4 }, keySignature },
          staffGroups: [
            { id: 'group', role: 'section', staffIds: ['top', 'bottom'] },
          ],
          staves: [
            staff('top', top, 0),
            staff('bottom', { defaultClef: 'percussion' }, 1),
          ],
        },
        defaultFont: 'Bravura',
        fontManager: fakeFontProvider as never,
        width: WIDTH,
      });
      const [topMeasure, bottomMeasure] = itemsLayout.measures;

      expect(topMeasure!.staveNoteStartX).toBe(bottomMeasure!.staveNoteStartX);
      [0, 1, 2, 3].forEach((index) =>
        expect(itemsLayout.items[`top-${index}`]!.x).toBeCloseTo(
          itemsLayout.items[`bottom-${index}`]!.x
        )
      );
    }
  );

  it.each<{ name: string; attachments?: NoteAttachment[] }>([
    { name: 'beamed 32nds' },
    {
      // A context wider than the last one binds the squeeze, not the last.
      name: '32nds with a lyric before the last',
      attachments: [
        { id: 'lyric', ownerId: 'n30', type: 'lyric', text: 'syllable' },
      ],
    },
  ])(
    'draws a bar of $name wider than the page inside the note area',
    ({ attachments }) => {
      // At minimum spacing this bar needs about twice the 320 page.
      const { commands, itemsLayout } = engraveSingleMeasure(
        [
          Array.from({ length: 32 }, (_, index) =>
            item(`n${index}`, 'note', '32')
          ),
        ],
        { attachments }
      );
      const { staveNoteEndX } = itemsLayout.measures[0]!;
      const drawnXs: number[] = [];

      JSON.stringify(commands, (key, value) => {
        if (key === 'x') {
          drawnXs.push(value);
        }
        return value;
      });

      expect(Math.max(...drawnXs)).toBeLessThanOrEqual(staveNoteEndX);
      Object.values(itemsLayout.items).forEach(({ x, width }) =>
        expect(x + width).toBeLessThanOrEqual(staveNoteEndX)
      );
    }
  );

  it.each([
    { name: '32 32nds', length: '32' as const, count: 32, squeezed: true },
    { name: '4 quarters', length: 'q' as const, count: 4, squeezed: false },
  ])(
    'reports noteSpacingScale for a bar of $name: $squeezed',
    ({ length, count, squeezed }) => {
      const { itemsLayout } = engraveSingleMeasure(
        [
          Array.from({ length: count }, (_, index) =>
            item(`n${index}`, 'note', length)
          ),
        ],
        {}
      );
      const { noteSpacingScale } = itemsLayout.measures[0]!;

      if (squeezed) {
        expect(noteSpacingScale).toBeGreaterThan(0);
        expect(noteSpacingScale).toBeLessThan(1);
      } else {
        expect(noteSpacingScale).toBeUndefined();
      }
    }
  );

  it.each<{ name: string; voices: VoiceItem[][]; centred: boolean }>([
    { name: 'alone', voices: [[item('r', 'rest', 'w')]], centred: true },
    {
      name: 'over a spacer voice',
      voices: [
        [item('r', 'rest', 'w')],
        ['s0', 's1', 's2', 's3'].map((id) => item(id, 'spacer', 'q')),
      ],
      centred: true,
    },
    {
      name: 'beside a note in its voice',
      voices: [[item('r', 'rest', 'h'), item('n', 'note', 'h')]],
      centred: false,
    },
    {
      name: "beside another voice's notes",
      voices: [
        ['a', 'b', 'c', 'd'].map((id) => item(id, 'note', 'q')),
        [item('r', 'rest', 'w')],
      ],
      centred: false,
    },
  ])('a rest $name is centred in the bar: $centred', ({ voices, centred }) => {
    const { itemsLayout } = engraveSingleMeasure(voices, { lines: 1 });
    const { staveNoteStartX, staveNoteEndX } = itemsLayout.measures[0]!;
    const offCentre = Math.abs(
      itemsLayout.items.r!.headCenterX - (staveNoteStartX + staveNoteEndX) / 2
    );

    // VexFlow centres within the span left of the last tick's width, so a
    // spacer voice's last tick moves the rest by half a spacer.
    expect(offCentre < 5).toBe(centred);
  });

  it.each<{ lastSystemFill: 'justify' | 'natural'; measureIndex: number }>([
    { lastSystemFill: 'natural', measureIndex: 1 },
    { lastSystemFill: 'natural', measureIndex: 3 },
    { lastSystemFill: 'justify', measureIndex: 1 },
    { lastSystemFill: 'justify', measureIndex: 3 },
  ])(
    'a measure rest keeps a staff space to its barlines (lastSystemFill $lastSystemFill, measure $measureIndex)',
    ({ lastSystemFill, measureIndex }) => {
      const restOnly = (index: number) => index % 2 === 1;
      const { itemsLayout } = engraveScore({
        score: {
          id: 'measure-rest-score',
          defaults: { meter: { beats: 4, beatUnit: 4 } },
          staves: [
            {
              id: 'staff-1',
              order: 0,
              defaultClef: 'percussion',
              measures: Array.from({ length: 4 }, (_, index) => ({
                id: `measure-${index}`,
                number: index + 1,
                ...(index === 3 && {
                  rightModifiers: { endBarline: 'end' },
                }),
                voices: [
                  {
                    id: `voice-${index}`,
                    index: 0,
                    items: restOnly(index)
                      ? [item(`r${index}`, 'rest', 'w')]
                      : ['a', 'b', 'c', 'd'].map((id) =>
                          item(`${id}${index}`, 'note', 'q')
                        ),
                  },
                ],
              })),
            },
          ],
        },
        defaultFont: 'Bravura',
        fontManager: fakeFontProvider as never,
        options: { spacing: { lastSystemFill } },
        width: 400,
      });
      const measure = itemsLayout.measures[measureIndex]!;
      const rest = itemsLayout.items[`r${measureIndex}`]!;
      // A final barline's ink reaches 5 in from the stave's right edge.
      const barlineInk = measureIndex === 3 ? 5 : 0;

      expect(rest.x - measure.x).toBeGreaterThanOrEqual(10);
      expect(
        measure.x + measure.width - barlineInk - (rest.x + rest.width)
      ).toBeGreaterThanOrEqual(10);
    }
  );
});
