import { expect, it } from '@jest/globals';
import { FontWeight, Skia } from '../../__tests__/skiaMock';
import { builtInTextTypeface } from '../builtInTextFont';
import { ACADEMICO_WOFF2 } from '../fonts/academico';

it('decodes the regular face below semibold and the bold face from semibold up, once each', () => {
  Skia.Data.fromBase64.mockImplementation((base64) => ({
    face: base64 === ACADEMICO_WOFF2.bold ? 'bold' : 'regular',
  }));
  Skia.Typeface.MakeFreeTypeFaceFromData.mockImplementation((data) => data);

  expect(
    [
      FontWeight.Normal,
      FontWeight.Medium,
      FontWeight.SemiBold,
      FontWeight.Bold,
    ].map(builtInTextTypeface)
  ).toEqual([
    { face: 'regular' },
    { face: 'regular' },
    { face: 'bold' },
    { face: 'bold' },
  ]);
  expect(Skia.Typeface.MakeFreeTypeFaceFromData).toHaveBeenCalledTimes(2);
});
