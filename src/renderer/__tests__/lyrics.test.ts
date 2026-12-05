import { beforeAll, expect, it, jest } from '@jest/globals';

// Platform 'web' routes text measurement to the Element measurement canvas
// installed below instead of the Skia-backed TextMeasureContext.
jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

import { Skia } from 'react-native-skia';
import { Element } from 'vexflow';

import type { NoteAttachment, Pitch, Score, VoiceItem } from '../../state';
import { engraveScore } from '../engraveScore';
import type { EngraveScoreParams } from '../engraveScore';
import { fakeFontProvider, measurementCanvasStub } from './stubs';

const FORTE = '';
/** `measurementCanvasStub` metrics of every text. */
const ASCENT = 10;
const DESCENT = 2;

const note = (id: string, pitch: Pitch, stemDown = false): VoiceItem => ({
  id,
  type: 'note',
  pitch,
  duration: { length: 'q' },
  voiceId: 'v',
  ...(stemDown ? { stemDirection: 'down' } : {}),
});

const lyric = (ownerId: string, verse: number): NoteAttachment => ({
  id: `${ownerId}-v${verse}`,
  ownerId,
  type: 'lyric',
  text: `${ownerId}-v${verse}`,
  verse,
});

// Measure 1 has a below dynamic and a low stem-down note; measure 2 only
// plain notes, one verse 3 and no verse 2: two lines in every system.
const SCORE: Score = {
  id: 'verse-lines',
  defaults: { meter: { beats: 4, beatUnit: 4 } },
  attachments: [
    { id: 'forte', ownerId: 'dynamic', type: 'dynamic', dynamic: 'f' },
    ...['dynamic', 'low', 'plain'].flatMap((id) => [
      lyric(id, 1),
      lyric(id, 2),
    ]),
    lyric('next', 1),
    lyric('next', 3),
  ],
  staves: [
    {
      id: 'staff',
      order: 0,
      defaultClef: 'treble',
      measures: [
        [
          note('dynamic', { step: 'B', octave: 4 }),
          note('low', { step: 'A', octave: 3 }, true),
          note('plain', { step: 'B', octave: 4 }),
          note('bare', { step: 'B', octave: 4 }),
        ],
        [
          note('next', { step: 'B', octave: 4 }),
          note('next-2', { step: 'B', octave: 4 }),
          note('next-3', { step: 'B', octave: 4 }),
          note('next-4', { step: 'B', octave: 4 }),
        ],
      ].map((items, index) => ({
        id: `m${index}`,
        number: index + 1,
        voices: [{ id: 'v', index: 0, items }],
      })),
    },
  ],
};

beforeAll(() => {
  Element.setTextMeasurementCanvas(measurementCanvasStub);
  jest.mocked(Skia.Font).mockReturnValue({
    measureText: () => ({ x: 0, y: -10, width: 8, height: 12 }),
  } as never);
});

it.each<[string, Partial<EngraveScoreParams>, number]>([
  ['a document', { rendererType: 'document' }, 2],
  [
    'an even document with fixed note spacing',
    {
      rendererType: 'documentEven',
      options: { render: { fixedNoteSpacing: true } },
    },
    2,
  ],
  ['an infinite score', { rendererType: 'infiniteScore' }, 1],
])(
  'sets each verse on one level line per system below the other ink in %s',
  (_name, params, systemCount) => {
    const { commands, itemsLayout } = engraveScore({
      score: SCORE,
      defaultFont: 'Bravura',
      fontManager: fakeFontProvider as never,
      width: 200,
      ...params,
    });
    const texts = commands.flatMap((command) =>
      command.type === 'fillText' ? [command] : []
    );
    const baselineOf = (text: string) =>
      texts.find((command) => command.text === text)!.y;
    const measureOf = (itemId: string) =>
      itemsLayout.measures[itemsLayout.items[itemId]!.measureIndex]!;
    // System index -> verse -> distinct baselines of that verse's lyrics.
    const lines = new Map<number, Map<string, Set<number>>>();

    texts.forEach(({ text, y }) => {
      const [owner, verse] = text.split('-v');

      if (verse === undefined) {
        return;
      }

      const { systemIndex } = measureOf(owner!);
      const verses = lines.get(systemIndex) ?? new Map();

      verses.set(verse, (verses.get(verse) ?? new Set()).add(y));
      lines.set(systemIndex, verses);
    });

    expect(lines.size).toBe(systemCount);
    lines.forEach((verses, systemIndex) => {
      const baselines = [...verses.entries()]
        .sort(([left], [right]) => Number(left) - Number(right))
        .map(([, ys]) => {
          expect(ys.size).toBe(1);
          return [...ys][0]!;
        });
      const { y, height } = itemsLayout.measures.find(
        (measure) => measure.systemIndex === systemIndex
      )!;

      baselines.slice(1).forEach((baseline, line) => {
        expect(baseline - baselines[line]!).toBeGreaterThan(ASCENT + DESCENT);
      });
      expect(baselines.at(-1)! + DESCENT).toBeLessThanOrEqual(y + height);
    });
    expect(baselineOf('dynamic-v1') - ASCENT).toBeGreaterThan(
      texts.find((command) => command.text === FORTE)!.y + DESCENT
    );
    expect(itemsLayout.items.low!.modifierBounds!.bottom).toBe(
      baselineOf('low-v2') + DESCENT
    );

    if (systemCount > 1) {
      expect(
        baselineOf('next-v1') - measureOf('next').staveLineTopY
      ).toBeLessThan(baselineOf('plain-v1') - measureOf('plain').staveLineTopY);
    }
  }
);

it("clears a staff's verse lines before the next staff of its group", () => {
  const staff = (id: string, order: number, items: VoiceItem[]) => ({
    id,
    order,
    defaultClef: 'treble' as const,
    measures: [
      { id: `${id}-m`, number: 1, voices: [{ id: 'v', index: 0, items }] },
    ],
  });
  const bars = (prefix: string, pitch: Pitch, stemDown = false) =>
    [0, 1, 2, 3].map((index) => note(`${prefix}${index}`, pitch, stemDown));
  const { commands, itemsLayout } = engraveScore({
    score: {
      id: 'two-staff-lyrics',
      defaults: { meter: { beats: 4, beatUnit: 4 } },
      staffGroups: [{ id: 'group', role: 'section', staffIds: ['up', 'lo'] }],
      attachments: [0, 1, 2, 3].flatMap((index) => [
        lyric(`up${index}`, 1),
        lyric(`up${index}`, 2),
      ]),
      staves: [
        staff('up', 0, bars('up', { step: 'A', octave: 3 }, true)),
        staff('lo', 1, bars('lo', { step: 'B', octave: 4 })),
      ],
    },
    defaultFont: 'Bravura',
    fontManager: fakeFontProvider as never,
    width: 400,
  });
  const lastVerseInk = Math.max(
    ...commands.flatMap((command) =>
      command.type === 'fillText' && command.text.endsWith('-v2')
        ? [command.y + DESCENT]
        : []
    )
  );
  const lower = itemsLayout.measures.find(({ staffId }) => staffId === 'lo')!;

  expect(lastVerseInk).toBeGreaterThan(-Infinity);
  expect(lower.staveLineTopY).toBeGreaterThan(lastVerseInk);
});
