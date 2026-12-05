import { FontWeight, Skia } from 'react-native-skia';
import type { SkTypeface } from 'react-native-skia';
import { ACADEMICO_WOFF2 } from './fonts/academico';

// Deliberately not a worklet: FontManager (a worklet class) captures
// builtInTextTypeface as a remote-function reference on native, so the font
// data never enters a worklet closure. Called only without system fonts (the
// web), where worklets run on the JS thread.
const decoded: Partial<
  Record<keyof typeof ACADEMICO_WOFF2, SkTypeface | null>
> = {};

/** The built-in Latin text face (Academico; bold from semibold up), decoded
 * on first use once per JS runtime. */
export function builtInTextTypeface(weight: FontWeight): SkTypeface | null {
  const face = weight >= FontWeight.SemiBold ? 'bold' : 'regular';

  if (decoded[face] === undefined) {
    decoded[face] = Skia.Typeface.MakeFreeTypeFaceFromData(
      Skia.Data.fromBase64(ACADEMICO_WOFF2[face])
    );
  }

  return decoded[face];
}
