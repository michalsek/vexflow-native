# Rendering (`vexflow-native/renderer`)

`ScoreRenderer` renders a [`Score`](state.md) with VexFlow into a Skia
canvas, with pan scrolling, scrollbars, a playhead overlay and per-item style
overrides driven from the UI thread.

## Props

- `score`: typed score state to render.
- `defaultFont`: font family name used as the default VexFlow font; must
  match a family passed to `useFonts`.
- `fontManager`: font provider returned by `useFonts` from react-native-skia.
- `colorScheme`: optional `foreground`, `background` and `ledgerLine`
  colors. VexFlow's black strokes/fills map to `foreground`, its `#444`
  ledger lines to `ledgerLine` (falling back to `foreground`). The scrollbars use `foreground` at reduced
  opacity.
- `itemStyleOverrides`: optional Reanimated shared value mapping score item
  ids to replay-time overrides (`fillColor`, `strokeColor`, `shadowColor`,
  `shadowBlur`, `lineDash`). Applied without re-recording the score. A
  tempo mark recolors via `itemStyleOverrides[directionId]`, which recolors
  every mark sharing that id.
- `decorateItem` / `onDrawItem`: per-item hooks, see
  [Escape hatch](#escape-hatch-per-item-hooks).
- `rendererType`: `document` (default; systems wrap vertically),
  `documentEven` (even measure widths across document systems) or
  `infiniteScore` (one horizontal system, pans horizontally).
- `options`: partial settings merged over the defaults —
  `insets` (`top`/`right`/`bottom`/`left`, default 24),
  `spacing` (`staffGap` between systems, default 96;
  `minIntrinsicSizeMultiplier`, default 2; `uniformSystemPitch`, default
  `false` — `documentEven` only: every system of a staff group shares the
  tallest system's vertical extent and staff offsets, so staves sit on an
  evenly spaced grid instead of each system advancing by its own height; use
  it when rows of two renderers laid out side by side, such as a two-page
  spread, must line up; see [Page spacing](#page-spacing) for
  `firstSystemIndent`, `systemGap`, `lastSystemFill` and `clefOnEachSystem`)
  and `render`:
  - `scale`: uniform notation scale, default 1. Lossless — the notation is
    re-rasterized at the final size; non-finite or non-positive values are
    treated as 1.
  - `fixedNoteSpacing`: positions every tick context at its
    time-proportional x inside the note area instead of VexFlow's
    duration-weighted spacing, so with a `spacer` voice covering each lattice
    tick engraved x positions are a pure function of time. Default `false`.
  - `textFontFamily`: font family list for the text drawn on a score —
    annotations, lyrics and text directions. A family the font provider holds
    is taken from it; otherwise the system font manager resolves the list.
    The web (CanvasKit) has no system fonts, so there a list naming no
    provider family draws with the built-in Academico face (VexFlow's default
    text font, regular and bold); name a provider family for another face.
    Default `Arial, Helvetica, sans-serif`.
- `scrollEnabled` / `showScrollbars`: pan scrolling and overflow scrollbars,
  both default `true`.
- `scrollOffset`: optional controlled Reanimated shared value for the scroll
  position along the renderer's axis. The renderer reads and writes it (pan
  gesture, decay, clamping) and external writes move the content — the seam
  for playback auto-scroll. Must stay the same shared value for the
  component's lifetime.
- `playhead`: optional Reanimated shared value positioning a playhead overlay
  (`{ x, y, height }` in `onItemsLayout` coordinates, `null` hides it). `x`
  is the playhead's center line; `y`/`height` bound the system band it spans.
  The overlay tracks scrolling on the UI thread without re-recording.
- `playheadStyle`: `color` (default: color scheme foreground), `width`
  (default 2), `borderRadius` (default half the width), `opacity`
  (default 0.9).
- `contentInsetEnd`: view-space points of empty room past the end of the
  content along the scroll axis (below a vertical score, after a horizontal
  one), so the end can scroll clear of something drawn over the renderer,
  such as a toolbar or a sheet. It counts in `maxScroll` and the scrollbars;
  changing it never re-measures or re-records. Default 0.
- `onScrollGeometry`: fired when the scroll envelope changes — `axis`,
  `viewportSize`, `contentSize` (without the inset), `maxScroll` (0 when the
  content and inset fit) and `contentInsetEnd`.
- `onItemsLayout`: fired after each recording pass, see
  [Layout contract](#layout-contract).
- `onReady`: fired once per mount, when the score picture has been recorded
  for a non-empty viewport; it does not wait for rasterization or
  presentation. Later re-records (resize, option changes) do not re-fire it —
  the seam for hiding a loading indicator.

On the first pass with a non-empty viewport the callbacks fire in the order
`onItemsLayout` → `onScrollGeometry` → `onReady`.

## Page spacing

`options.spacing` fields for page-like documents. Lengths are content units
(VexFlow units before `render.scale`; a five-line staff is 40 tall).

- `firstSystemIndent` (`document`; default 0): the first system of each staff
  group starts this much later and is narrower by the same amount.
- `systemGap` (default: `max(82, staffGap / 8)`): vertical gap between
  systems, clamped to >= 0; non-finite values count as unset. With
  `uniformSystemPitch` the pitch becomes the shared system height plus
  `systemGap`. Lower it for paged layouts that need more systems per page.
- `lastSystemFill` (`document`; default `justify`): `natural` keeps the last
  system of each staff group at its intrinsic width instead of stretching it
  to the full line; a one-system score counts as its own last system.
  `documentEven` never stretches a partial last system.
- `clefOnEachSystem` (default `true`): draws the clef and key signature on
  the first measure of every system, as engraving convention repeats them
  (the time signature is not repeated). Line breaking reserves their width;
  `false` draws them on the first measure of the score only. A measure's
  explicit `leftModifiers.showClef` / `showKeySignature` still wins.

## Engraving without a view

`engraveScore` runs the same pipeline as `ScoreRenderer` and returns its
display list instead of drawing it — for print, export or a custom canvas. It
is a plain function: no hooks, no mounted view, but the fonts in
`fontManager` must be loaded.

```ts
import { renderVexflowRecordingCommands } from 'vexflow-native';
import { engraveScore } from 'vexflow-native/renderer';

const { commands, contentSize, systems, itemsLayout } = engraveScore({
  score,
  defaultFont: 'Bravura',
  fontManager,
  width: 595, // view space; the height follows from the content
  options: {
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    spacing: { firstSystemIndent: 40, lastSystemFill: 'natural' },
  },
});

// Inside a Skia drawing callback or picture recorder:
renderVexflowRecordingCommands(canvas, commands, fontManager, 'Bravura');
```

Parameters: `score`, `defaultFont`, `fontManager`, `width`, and optionally
`colorScheme`, `options`, `rendererType` (default `document`), `height` (read
by `infiniteScore`, which centers on it, and by a score without measures;
default 0), `decorateItem` and `onDrawItem` — all with the meaning of the
`ScoreRenderer` props.

Result:

- `commands`: the display list, in **content space**. Scale the canvas by
  `options.render.scale` before replaying to get the view-space picture.
- `contentSize`: content space.
- `systems`: one entry per system, top to bottom per staff group, in content
  space — `groupId`, `systemIndex` (within the group), `x`, `width`, `y`,
  `height`, `measureIndices`. `y`/`height` cover the system's layout band
  **and everything drawn for it** (clefs, ledger lines, stems, modifiers,
  text), so the list can be clipped to one system — to move systems across
  pages, say — without cutting ink. Bands of neighbouring systems can
  overlap when `systemGap` is smaller than what sticks out of a system.
- `itemsLayout`: the value `onItemsLayout` receives, in view space.

### Highlighting items on a custom canvas

`ScoreOverlayPicture` draws the same item highlights as `ScoreRenderer`.
Render it above the base picture with the same Skia transform and clip.
Use the content size and commands from the same engraving and the fonts
you passed to `engraveScore`.

```tsx
import { useMemo } from 'react';
import { buildVexflowGroupIndex } from 'vexflow-native';
import { ScoreOverlayPicture } from 'vexflow-native/renderer';

// Inside your component, index the commands once per engraving.
const groupIndex = useMemo(() => buildVexflowGroupIndex(commands), [commands]);

<ScoreOverlayPicture
  contentSize={contentSize}
  defaultFont="Bravura"
  fontManager={fontManager}
  groupIndex={groupIndex}
  itemStyleOverrides={itemStyleOverrides}
  scoreId={score.id}
/>;
```

Update the `itemStyleOverrides` shared value to highlight items by ID.
Set its value to `{}` to clear the highlights. The overlay repaints only
the affected groups over the base picture, so use opaque colors for recoloring.

## Layout contract

`onItemsLayout` receives a `ScoreItemsLayout`: `items` keyed by item id,
`measures` (one entry per rendered stave of a measure), `contentSize` and
`tempoMarks`.
Coordinates are **view-space points at scroll offset 0** — after
`render.scale`, not tracking scrolling; subtract the current scroll offset
along the scroll axis for on-screen positions.

When a measure's notes need more room than its note area at VexFlow's
minimum spacing, their spacing is compressed to fit the area. Dense bars may
then crowd. What hangs left of the first note (grace notes, accidentals)
is not compressed, and a bar is left as formatted when a single note is
wider than the room after the first. Such a measure's entries carry
`noteSpacingScale` (the compression factor, below 1); re-engrave at a smaller
`render.scale` when crowding is unwanted. A rest that is the only visible item of a
staff's measure (hidden and spacer rests aside) is centred in the bar, as a
measure rest; the measure is at least wide enough to leave one staff space,
times `minIntrinsicSizeMultiplier`, each side of the rest glyph.

Item entry (`ScoreItemLayout`):

- `x`, `width`: the formatted note block. Glyphs draw to the right of `x`.
- `headCenterX`: center of the notehead span — the coordinate to align
  external UI to. Hidden and spacer rests fall back to the center of a
  notional notehead at the block's left edge, so they agree with a real note
  on the same tick.
- `measureIndex`.
- `modifierBounds`: union box (`left`/`right`/`top`/`bottom`) of the item's
  drawn modifiers — articulations, annotations, dynamics, lyrics, grace
  notes, parentheses, accidentals, dots; absent without modifiers.

Measure entry (`ScoreMeasureItemsLayout`):

- `groupId`, `staffId`, `measureIndex`, `systemIndex`.
- `x`, `width`: stave origin and width; `staveNoteStartX`/`staveNoteEndX`
  bound the note area. Every stave of a group starts its notes after the
  group's widest clef, key and time signature block, so same-tick notes line
  up across staves.
- `y`, `height`: the measure's system band (all staves of the group).
- `staveLineTopY`/`staveLineBottomY`: top edge of the top line and bottom
  edge of the bottom line, spanning the full five-line geometry even when
  `Staff.lines` hides lines.
- `visibleLineYs`: stroke centre y of each drawn staff line, top to bottom
  (5, 3 or 1 entries). On a five-line staff `visibleLineYs[0] ===
staveLineTopY` and the last entry is `staveLineBottomY − lineWidth`; with
  hidden lines `staveLineTopY`/`staveLineBottomY` still span the five-line
  geometry, so read the drawn line from `visibleLineYs`.
- `noteSpacingScale`: below 1 when the measure's note spacing was compressed
  to fit; absent otherwise.

Tempo mark entry (`ScoreTempoMarkLayout`), one per drawn mark in draw order
in `tempoMarks` (always emitted by the renderer, `[]` without tempo
directions). Look a mark up by `directionId`; direction ids need not be
unique across measures, so match `measureIndex`/`staffId` too when they
repeat:

- `directionId`: the `Direction.id` the mark was drawn from.
- `staffId`, `measureIndex`, `systemIndex`.
- `bounds`: box (`left`/`right`/`top`/`bottom`) of the whole mark — text,
  note glyph, dots, `=` and number.
- `bpmBounds`: box of the BPM number alone, so apps can position UI over it.

## Escape hatch: per-item hooks

When the score model has no attachment for a mark you need, `ScoreRenderer`
lets you reach the VexFlow note of every item without leaving the typed
score. Both hooks are optional and keep the item's layout, style overrides
and `onItemsLayout` entry intact.

- `decorateItem(item, note, { clef, staff, measureIndex, attachments })` runs
  once per drawable item (never for `hidden`/`spacer` rests) in **both** the
  measurement and the drawing pass, after the item's own attachments are
  applied, before the measure's text directions and before formatting — so
  any modifier you add (`Articulation`, `Ornament`,
  `Annotation`, …) counts in the intrinsic width and in the vertical staff
  bounds. It must be deterministic in its inputs and free of side effects:
  the VexFlow objects are rebuilt on every pass, so never cache by note
  identity.
- `onDrawItem(ctx, item, note, layout)` runs in the drawing pass only, right
  after the note and its modifiers are drawn and inside the item's color
  group (so `itemStyleOverrides` apply to what you draw). `layout` is the
  item's geometry in **content space** — the space `ctx` draws in, VexFlow
  units before `options.render.scale`; `onItemsLayout` receives the same
  entry multiplied by the scale.

The VexFlow classes the hooks need are re-exported from
`vexflow-native/renderer` (`StaveNote`, `Modifier`, `Articulation`,
`Annotation`, `Ornament`, `RenderContext`); `vexflow` is a peer dependency,
so these are your own copy of the classes and `instanceof` checks against
them hold. Define the hooks outside the component (or wrap them in
`useCallback` inside it) — a new function identity re-records the score.

```tsx
import {
  Articulation,
  ScoreRenderer,
  type DecorateItem,
  type DrawItem,
} from 'vexflow-native/renderer';

const decorateItem: DecorateItem = (item, note) => {
  if (item.type === 'note' && item.id.startsWith('snap-')) {
    note.addModifier(new Articulation('ao')); // snap pizzicato
  }
};

const onDrawItem: DrawItem = (ctx, item, _note, layout) => {
  if (item.id === 'target') {
    const top = layout.modifierBounds?.top ?? 0;

    ctx.beginPath();
    ctx.arc(layout.headCenterX, top, 6, 0, 2 * Math.PI, false);
    ctx.stroke();
  }
};

<ScoreRenderer
  score={score}
  defaultFont="Bravura"
  fontManager={fontManager}
  decorateItem={decorateItem}
  onDrawItem={onDrawItem}
/>;
```
