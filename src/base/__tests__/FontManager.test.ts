import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { FontInfo } from 'vexflow';
import {
  FontSlant,
  FontWeight,
  FontWidth,
  Skia,
} from '../../__tests__/skiaMock';
import FontManager from '../FontManager';

jest.mock('../builtInTextFont', () => ({
  builtInTextTypeface: (weight: number) => ({ source: 'built-in', weight }),
}));

const mockSkiaFont = Skia.Font;
const mockSystemFontMgr = Skia.FontMgr.System;

type MockFontProvider = {
  countFamilies: ReturnType<typeof jest.fn>;
  getFamilyName: ReturnType<typeof jest.fn>;
  matchFamilyStyle: ReturnType<typeof jest.fn>;
};

function createFontProvider(families: string[]): MockFontProvider {
  return {
    countFamilies: jest.fn(() => families.length),
    getFamilyName: jest.fn((index: number) => families[index] ?? ''),
    matchFamilyStyle: jest.fn((family: string, style: unknown) => ({
      family,
      style,
    })),
  };
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('FontManager', () => {
  it('throws when the configured default family is not available', () => {
    const fontProvider = createFontProvider(['Bravura', 'Academico']);

    expect(() => new FontManager(fontProvider as never, 'Fallback')).toThrow(
      'Default font "Fallback" is not available in the font provider. Available fonts: Bravura, Academico'
    );
  });

  it.each([
    ['Missing, academico', 'Academico'],
    ['BRAVURA', 'Bravura'],
    ['Missing', 'DefaultFamily'],
  ])('resolves "%s" to the registered family %s', (requested, expected) => {
    const fontProvider = createFontProvider([
      'DefaultFamily',
      'Bravura',
      'Academico',
    ]);
    const manager = new FontManager(fontProvider as never, 'DefaultFamily');

    expect(manager.resolveFontDescriptor(requested).family).toBe(expected);
  });

  it('falls back to the default family and parses size from a FontInfo object', () => {
    const fontProvider = createFontProvider(['DefaultFamily', 'Bravura']);
    const manager = new FontManager(fontProvider as never, 'DefaultFamily');
    const font = {
      family: 'Missing',
      size: '150%',
    } as FontInfo;

    expect(manager.resolveFontDescriptor(font)).toEqual({
      family: 'DefaultFamily',
      size: 18,
      weight: FontWeight.Normal,
      slant: FontSlant.Upright,
      width: FontWidth.Normal,
    });
  });

  it('creates a Skia font with the resolved family, size, weight, and slant', () => {
    const fontProvider = createFontProvider(['DefaultFamily', 'Academico']);
    const manager = new FontManager(fontProvider as never, 'DefaultFamily');
    const typeface = { name: 'Academico-MediumOblique' };
    const font = {
      family: 'Missing, academico',
      size: '2em',
    } as FontInfo;

    fontProvider.matchFamilyStyle.mockReturnValue(typeface);
    mockSkiaFont.mockReturnValue({ typeface, size: 32 });

    expect(manager.createSkFont(font, undefined, 500, 'oblique')).toEqual({
      typeface,
      size: 32,
    });

    expect(fontProvider.matchFamilyStyle).toHaveBeenCalledWith('Academico', {
      weight: FontWeight.Medium,
      slant: FontSlant.Oblique,
      width: FontWidth.Normal,
    });

    expect(mockSkiaFont).toHaveBeenCalledWith(typeface, 32);
  });

  it('throws when the font provider cannot supply a matching typeface', () => {
    const fontProvider = createFontProvider(['DefaultFamily']);
    const manager = new FontManager(fontProvider as never, 'DefaultFamily');

    fontProvider.matchFamilyStyle.mockReturnValue(null);

    expect(() => manager.createSkFont('', undefined, 'bold', 'italic')).toThrow(
      'Failed to create SkFont. No matching typeface found for family "DefaultFamily" with weight "Bold" and slant "Italic".'
    );
  });

  it('returns the identical SkFont for a repeated descriptor', () => {
    const fontProvider = createFontProvider(['DefaultFamily', 'Academico']);
    const manager = new FontManager(fontProvider as never, 'DefaultFamily');

    fontProvider.matchFamilyStyle.mockReturnValue({ name: 'Academico' });
    mockSkiaFont.mockImplementation(() => ({ kind: 'sk-font' }));

    const first = manager.createSkFont('Academico', 16, 'bold');
    const again = manager.createSkFont('Academico', 16, 'bold');

    expect(again).toBe(first);
    expect(fontProvider.matchFamilyStyle).toHaveBeenCalledTimes(1);
    expect(mockSkiaFont).toHaveBeenCalledTimes(1);
  });

  it('creates distinct SkFonts for distinct descriptors', () => {
    const fontProvider = createFontProvider(['DefaultFamily', 'Academico']);
    const manager = new FontManager(fontProvider as never, 'DefaultFamily');

    fontProvider.matchFamilyStyle.mockReturnValue({ name: 'Academico' });
    mockSkiaFont.mockImplementation(() => ({ kind: 'sk-font' }));

    const small = manager.createSkFont('Academico', 16);
    const large = manager.createSkFont('Academico', 24);

    expect(large).not.toBe(small);
    expect(mockSkiaFont).toHaveBeenCalledTimes(2);
  });

  const knownTo = (families: string[]) => () => ({
    countFamilies: () => families.length,
    matchFamilyStyle: (family: string) =>
      families.includes(family) ? { source: 'system', family } : null,
  });
  const noSystemFonts = () => ({
    countFamilies: () => 0,
    matchFamilyStyle: () => {
      throw new Error('no fonts');
    },
  });
  const systemThrows = () => {
    throw new Error('unsupported');
  };

  it.each([
    [
      'a provider family',
      'Missing, Academico',
      400,
      knownTo(['Missing']),
      { family: 'Academico' },
    ],
    [
      'a system family',
      'Arial, Helvetica',
      400,
      knownTo(['Helvetica']),
      { source: 'system', family: 'Helvetica' },
    ],
    [
      'a family the system lacks',
      'Missing',
      400,
      knownTo(['Helvetica']),
      { family: 'DefaultFamily' },
    ],
    [
      'no system fonts',
      'Arial, Helvetica',
      400,
      noSystemFonts,
      { source: 'built-in', weight: FontWeight.Normal },
    ],
    [
      'no system fonts, bold',
      'Arial',
      'bold',
      noSystemFonts,
      { source: 'built-in', weight: FontWeight.Bold },
    ],
    [
      'no system font manager',
      'Arial',
      400,
      systemThrows,
      { source: 'built-in', weight: FontWeight.Normal },
    ],
    [
      'no system fonts, music font',
      'Missing, DefaultFamily',
      400,
      noSystemFonts,
      { family: 'DefaultFamily' },
    ],
  ])(
    'resolves a typeface for %s',
    (_case, family, weight, systemFontMgr, expected) => {
      const fontProvider = createFontProvider(['DefaultFamily', 'Academico']);
      const manager = new FontManager(fontProvider as never, 'DefaultFamily');

      mockSystemFontMgr.mockImplementation(systemFontMgr);
      manager.createSkFont({ family, size: 10 } as FontInfo, undefined, weight);

      expect(mockSkiaFont.mock.calls[0]?.[0]).toMatchObject(expected);
    }
  );
});
