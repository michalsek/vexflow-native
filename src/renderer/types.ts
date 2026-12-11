import type { SkTypefaceFontProvider } from 'react-native-skia';
import type { SharedValue } from 'react-native-reanimated';
import type { RenderContext, StaveNote } from 'vexflow';

import type { VexflowStyleOverride } from '../base';
import type { Clef, NoteAttachment, Score, Staff, VoiceItem } from '../state';
import type { ScoreColorScheme } from './colorScheme';

export type RendererType = 'infiniteScore' | 'document' | 'documentEven';
export type ScoreItemStyleOverride = VexflowStyleOverride;
export type ScoreItemStyleOverrides = Record<string, ScoreItemStyleOverride>;

/** Scroll direction of a renderer type: `infiniteScore` pans horizontally,
 * the document types scroll vertically. */
export type ScrollAxis = 'horizontal' | 'vertical';

/**
 * Position of the playhead overlay, in the same view-space coordinates as
 * {@link ScoreItemsLayout} (scroll offset 0). `x` is the playhead's center
 * line; `y`/`height` bound the system band it should span. `null` hides it.
 */
export interface ScorePlayheadState {
  x: number;
  y: number;
  height: number;
}

/** Appearance of the playhead overlay; unset fields use renderer defaults. */
export interface ScorePlayheadStyle {
  /** Defaults to the resolved color scheme's foreground. */
  color?: string;
  /** Line width in view-space points, default 2. */
  width?: number;
  /** Corner radius, default half the width. */
  borderRadius?: number;
  /** Opacity while visible, default 0.9. */
  opacity?: number;
}

/**
 * Scroll envelope of the current recording pass, in view space. `maxScroll`
 * is the largest valid scroll offset along `axis` (0 when content fits).
 */
export interface ScoreScrollGeometry {
  axis: ScrollAxis;
  viewportSize: RendererSize;
  contentSize: RendererSize;
  maxScroll: number;
  /** The `contentInsetEnd` that `maxScroll` counts. */
  contentInsetEnd: number;
}

/** Where a voice item sits when its VexFlow note is built. */
export interface ScoreItemContext {
  clef: Clef;
  staff: Staff;
  measureIndex: number;
  /** For rests, the rest-eligible subset (everything but grace). */
  attachments: readonly NoteAttachment[];
}

/**
 * Called once per drawable item (not hidden/spacer rests) in BOTH the
 * measurement and the drawing pass, after the item's own attachments are
 * applied, before measure directions and before formatting, so added
 * modifiers count in width and vertical bounds. Must be deterministic in its
 * inputs; `note` is rebuilt on every pass.
 */
export type DecorateItem = (
  item: VoiceItem,
  note: StaveNote,
  context: ScoreItemContext
) => void;

/**
 * Called in the drawing pass only, right after the note and its modifiers
 * are drawn, inside the item's color group. `layout` is the item's geometry
 * in content space — the space `ctx` draws in (VexFlow units before
 * `render.scale`); `onItemsLayout` receives the same entry scaled to view
 * space.
 */
export type DrawItem = (
  ctx: RenderContext,
  item: VoiceItem,
  note: StaveNote,
  layout: Readonly<ScoreItemLayout>
) => void;

export interface ScoreItemHooks {
  decorateItem?: DecorateItem;
  onDrawItem?: DrawItem;
}

export interface ScoreRendererProps extends ScoreItemHooks {
  score: Score;
  defaultFont: string;
  fontManager: SkTypefaceFontProvider;
  colorScheme?: ScoreColorScheme;
  itemStyleOverrides?: SharedValue<ScoreItemStyleOverrides>;
  rendererType?: RendererType;
  options?: ScoreRendererOptions;
  scrollEnabled?: boolean;
  showScrollbars?: boolean;
  /**
   * Controlled scroll offset along the renderer's {@link ScrollAxis}. When
   * provided, the renderer reads AND writes this value (pan gesture, decay,
   * re-clamping) instead of an internal one, and external writes move the
   * content. Must be the same SharedValue for the component's lifetime.
   */
  scrollOffset?: SharedValue<number>;
  /**
   * View-space points of empty room past the end of the content along the
   * scroll axis (under a vertical score, after a horizontal one), so its end
   * can scroll clear of something drawn over the renderer. Counts in
   * `maxScroll`; changing it never re-measures or re-records. Default 0.
   */
  contentInsetEnd?: number;
  /**
   * Playhead overlay position in {@link ScoreItemsLayout} view-space
   * coordinates (scroll offset 0); `null` hides the overlay. Drivable from
   * the UI thread — the overlay follows scrolling and clipping on its own.
   */
  playhead?: SharedValue<ScorePlayheadState | null>;
  playheadStyle?: ScorePlayheadStyle;
  /**
   * Fired whenever the scroll envelope changes: the axis, the viewport size,
   * or the view-space content size (and with it `maxScroll`).
   */
  onScrollGeometry?: (geometry: ScoreScrollGeometry) => void;
  /**
   * Fired after every recording pass with the final geometry of the rendered
   * score. Coordinates are view-space points at scroll offset 0 and do not
   * track scrolling; subtract the current scroll offset along the scroll
   * axis to obtain on-screen positions.
   *
   * @param layout Geometry of all rendered items and measures.
   */
  onItemsLayout?: (layout: ScoreItemsLayout) => void;
  onReady?: () => void;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface ScoreInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ScoreSpacing {
  staffGap: number;
  minIntrinsicSizeMultiplier: number;
  /**
   * `documentEven` only: place every system of a staff group at one uniform
   * pitch. All systems share the tallest system's vertical extent, so staves
   * sit on a fixed grid instead of each system advancing by its own height —
   * rows of two renderers laid out side by side stay aligned. Default false.
   */
  uniformSystemPitch: boolean;
  /**
   * `document` only: indent of the first system of each staff group, in
   * content units (before `render.scale`). That system starts later and is
   * narrower by the same amount. Default 0.
   */
  firstSystemIndent: number;
  /**
   * Vertical gap between systems in content units, clamped to >= 0. With
   * `uniformSystemPitch` the pitch is the shared system height plus this gap.
   * Undefined or non-finite = the built-in `max(82, staffGap / 8)`.
   */
  systemGap?: number;
  /**
   * `document` only: `justify` stretches the last system of each staff group
   * to the full width like every other system; `natural` keeps its intrinsic
   * width (a one-system score counts as its own last system). `documentEven`
   * never stretches a partial last system. Default `justify`.
   */
  lastSystemFill: 'justify' | 'natural';
  /**
   * Draw the clef and key signature on the first measure of every system, as
   * engraving convention repeats them; line breaking reserves their width.
   * `false` draws them on the first measure of the score only. A measure's
   * explicit `leftModifiers.showClef` / `showKeySignature` still wins.
   * Default true.
   */
  clefOnEachSystem: boolean;
}

export interface RenderOptions {
  /** Currently unused — reserved for future raster-density control. */
  pixelRatio: number;
  /**
   * Uniform notation scale, default 1. Scaling is lossless — the notation is
   * re-rasterized at the final size. Non-finite or non-positive values are
   * treated as 1.
   */
  scale: number;
  debug: boolean;
  /**
   * Position every tick context at its time-proportional x inside the note
   * area instead of VexFlow's duration-weighted spacing. With a `spacer`
   * voice covering each lattice tick, engraved x positions become a pure
   * function of time — content edits cannot reflow them. Meant for
   * step-editor previews; default false (classic engraving spacing).
   */
  fixedNoteSpacing: boolean;
  /**
   * Font family list for the text drawn on a score: annotations, lyrics and
   * text directions. A family the font provider holds is taken from it;
   * otherwise the system font manager resolves the list. Without system fonts
   * (CanvasKit on the web) a list naming no provider family draws with the
   * built-in Academico face, VexFlow's default text font. Default
   * `Arial, Helvetica, sans-serif`.
   */
  textFontFamily: string;
}

export interface ScoreOptions {
  spacing: ScoreSpacing;
  insets: ScoreInsets;
  render: RenderOptions;
}

/**
 * Partial options accepted by the `ScoreRenderer` `options` prop, merged over
 * the library defaults.
 */
export interface ScoreRendererOptions {
  spacing?: Partial<ScoreSpacing>;
  insets?: Partial<ScoreInsets>;
  render?: Partial<RenderOptions>;
}

/** Final formatted geometry of one rendered voice item (note, chord or rest). */
export interface ScoreItemLayout {
  /**
   * Left edge of the formatted note block. Glyphs draw to the right of it, so
   * use {@link headCenterX} for visual alignment.
   */
  x: number;
  /** Formatted width of the item. */
  width: number;
  /**
   * Center of the item's notehead span — the coordinate external UI should
   * align to. Items without a notehead (hidden and spacer rests) fall back to
   * the center of a notional notehead at the block's left edge, so they agree
   * with a real note on the same tick.
   */
  headCenterX: number;
  measureIndex: number;
  /**
   * Union box of the item's drawn modifiers (articulations, annotations,
   * dynamics, lyrics, grace notes, parentheses, accidentals, dots), in the
   * same space as `x`. undefined when the item has no modifiers.
   */
  modifierBounds?: ScoreItemBounds;
}

export interface ScoreItemBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Geometry of one rendered stave of a measure. Entries of the same measure
 * share `x`/`width` and `staveNoteStartX` (notes of a group start after its
 * widest clef, key and time signature block); `staveNoteEndX` is per stave.
 */
export interface ScoreMeasureItemsLayout {
  groupId: string;
  staffId: string;
  measureIndex: number;
  systemIndex: number;
  /** Stave origin x. */
  x: number;
  /** Stave width. */
  width: number;
  /** X where notes start, shared by every stave of the measure's group. */
  staveNoteStartX: number;
  /** X where the note area of this stave ends. */
  staveNoteEndX: number;
  /** Top of the measure's system block (all staves of the group). */
  y: number;
  /** Height of the measure's system block. */
  height: number;
  /** Top edge of this stave's top staff line (hidden lines included). */
  staveLineTopY: number;
  /** Bottom edge of this stave's bottom staff line (hidden lines included). */
  staveLineBottomY: number;
  /**
   * Stroke centre y of each drawn line, top to bottom (5, 3 or 1 entries).
   * On a five-line staff `visibleLineYs[0] === staveLineTopY` and the last
   * entry is `staveLineBottomY - lineWidth`; with hidden lines
   * `staveLineTopY`/`staveLineBottomY` still span the five-line geometry, so
   * read the drawn line from here. Always emitted by the renderer.
   */
  visibleLineYs?: number[];
  /**
   * Factor the measure's note spacing was compressed by to fit its note area;
   * absent when uncompressed. Re-engrave at a smaller `render.scale` to avoid
   * the crowding.
   */
  noteSpacingScale?: number;
}

/** Geometry of one drawn tempo mark, same space as {@link ScoreItemsLayout}. */
export interface ScoreTempoMarkLayout {
  /** `Direction.id` the mark was drawn from; not unique across measures. */
  directionId: string;
  staffId: string;
  measureIndex: number;
  systemIndex: number;
  /** Whole mark: text, note glyph, dots, `=` and number. */
  bounds: ScoreItemBounds;
  /** The BPM number alone. */
  bpmBounds: ScoreItemBounds;
}

/**
 * Geometry of all rendered items keyed by item id, plus per-stave measure
 * bounds. Coordinates and `contentSize` are view-space at scroll offset 0.
 */
export interface ScoreItemsLayout {
  items: Record<string, ScoreItemLayout>;
  measures: ScoreMeasureItemsLayout[];
  contentSize: RendererSize;
  /** Drawn tempo marks in draw order. Always emitted by the renderer. */
  tempoMarks?: ScoreTempoMarkLayout[];
}

export interface RendererPoint {
  x: number;
  y: number;
}

export interface RendererSize {
  width: number;
  height: number;
}

export interface RendererRect extends RendererPoint, RendererSize {}

export interface VisibleViewport extends RendererRect {}
