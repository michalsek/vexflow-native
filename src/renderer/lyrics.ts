import {
  Annotation,
  AnnotationVerticalJustify,
  BoundingBox,
  Font,
  ModifierPosition,
} from 'vexflow';
import type { Note } from 'vexflow';

import type { LyricAttachment } from '../state';

const LYRIC = {
  font: { size: 10, weight: 'normal' },
  /** One staff space between a staff's lowest other ink and the tallest
   * verse-1 letter. */
  verseClearance: 10,
  /** Baseline-to-baseline distance of consecutive verse lines, in ems. */
  verseLineHeightEm: 1.2,
};

/** The verse lines a staff needs: the distinct verses present, in order, and
 * the tallest ascent and descent among their lyrics. */
export interface VerseLines {
  verses: number[];
  ascent: number;
  descent: number;
}

/** Baseline y of each verse line relative to the stave origin, by verse. */
export type VerseBaselines = ReadonlyMap<number, number>;

/** Undefined verses sort first, as their own verse line. */
export function verseOf(lyric: LyricAttachment): number {
  return lyric.verse ?? -Infinity;
}

/**
 * A lyric reserves its width like any annotation but is drawn on its verse
 * line, which the layout places per system once the staff's other ink is
 * known; until placed it draws nothing and has no ink.
 */
export class Lyric extends Annotation {
  private baselineY?: number;

  constructor(text: string, readonly verse: number, textFontFamily: string) {
    super(text);
    this.setFont({ family: textFontFamily, ...LYRIC.font });
    // Neither TOP nor BOTTOM, so `Annotation.format` reserves the lyric's
    // width without stacking it under the note's other marks.
    this.setVerticalJustification(AnnotationVerticalJustify.CENTER);
  }

  setBaselineY(baselineY: number) {
    this.baselineY = baselineY;
  }

  getBoundingBox(): BoundingBox {
    if (this.baselineY !== undefined) {
      return super.getBoundingBox();
    }

    // Unplaced: empty at the notehead, so it widens no note or staff bounds.
    const note = this.checkAttachedNote();

    return new BoundingBox(note.getAbsoluteX(), note.getYs()[0]!, 0, 0);
  }

  draw() {
    this.setRendered();

    if (this.baselineY === undefined) {
      return;
    }

    const ctx = this.checkContext();
    const start = this.checkAttachedNote().getModifierStartXY(
      ModifierPosition.ABOVE,
      this.checkIndex()
    );

    ctx.openGroup('annotation', this.getAttribute('id'));
    this.x = start.x - this.getWidth() / 2;
    this.y = this.baselineY;
    this.renderText(ctx, 0, 0);
    ctx.closeGroup();
  }
}

/** The verse lines of a note's lyrics; undefined without lyrics. */
export function noteVerseLines(note: Note): VerseLines | undefined {
  return note
    .getModifiers()
    .filter((modifier) => modifier instanceof Lyric)
    .reduce<VerseLines | undefined>((lines, lyric) => {
      const { actualBoundingBoxAscent, actualBoundingBoxDescent } =
        lyric.getTextMetrics();

      return mergeVerseLines(lines, {
        verses: [lyric.verse],
        ascent: actualBoundingBoxAscent,
        descent: actualBoundingBoxDescent,
      });
    }, undefined);
}

export function mergeVerseLines(
  left: VerseLines | undefined,
  right: VerseLines | undefined
): VerseLines | undefined {
  if (!left || !right) {
    return left ?? right;
  }

  return {
    verses: [...new Set([...left.verses, ...right.verses])].sort(
      (a, b) => a - b
    ),
    ascent: Math.max(left.ascent, right.ascent),
    descent: Math.max(left.descent, right.descent),
  };
}

/**
 * One level line per verse below `contentBottom` (stave-origin space): verse
 * lines in verse order, a line height apart, the first clearing the content.
 * `bottom` is the lowest ink of the last line.
 */
export function layoutVerseLines(
  contentBottom: number,
  { verses, ascent, descent }: VerseLines
): { baselines: VerseBaselines; bottom: number } {
  const lineHeight =
    Font.convertSizeToPixelValue(LYRIC.font.size) * LYRIC.verseLineHeightEm;
  const firstBaseline = contentBottom + LYRIC.verseClearance + ascent;
  const baselines = new Map(
    verses.map((verse, line) => [verse, firstBaseline + line * lineHeight])
  );

  return {
    baselines,
    bottom: firstBaseline + (verses.length - 1) * lineHeight + descent,
  };
}

/** Places the lyrics of a note, already on its stave, on their verse lines. */
export function placeLyrics(note: Note, baselines: VerseBaselines | undefined) {
  if (!baselines) {
    return;
  }

  const staveY = note.checkStave().getY();

  note
    .getModifiers()
    .filter((modifier) => modifier instanceof Lyric)
    .forEach((lyric) => {
      const baseline = baselines.get(lyric.verse);

      if (baseline !== undefined) {
        lyric.setBaselineY(staveY + baseline);
      }
    });
}
