import type { FontInfo } from 'vexflow';
import { FontWeight, FontSlant, FontWidth, Skia } from 'react-native-skia';
import type {
  SkFont,
  SkFontMgr,
  SkTypeface,
  SkTypefaceFontProvider,
} from 'react-native-skia';
import { builtInTextTypeface } from './builtInTextFont';

interface ResolvedFont {
  family: string;
  size: number;
  weight: FontWeight;
  slant: FontSlant;
  width: FontWidth;
}

const PT_TO_PX = 4 / 3; // 1pt = 1.333px

function parseSize(size?: string | number): number {
  'worklet';

  if (typeof size === 'number') {
    return size;
  }

  if (typeof size === 'string') {
    const match = size.trim().match(/^(\d+(?:\.\d+)?)(px|pt|em|%)?$/);

    if (match) {
      const value = parseFloat(match[1] || '30');
      const unit = match[2] || 'pt';

      switch (unit) {
        case 'px':
          return value * 0.75; // 1px = 0.75pt
        case 'em':
          return value * 12; // Assuming 1em = 16px = 12pt
        case '%':
          return value * 0.12; // Assuming 100% = 12pt
        case 'pt':
        default:
          return value;
      }
    }
  }

  return 30; // Default font size in points
}

function parseWeight(weight?: string | number): FontWeight {
  'worklet';

  const weightStr = String(weight || 'normal').toLowerCase();

  return (
    {
      'normal': FontWeight.Normal,
      'bold': FontWeight.Bold,
      '100': FontWeight.Thin,
      '200': FontWeight.ExtraLight,
      '300': FontWeight.Light,
      '400': FontWeight.Normal,
      '500': FontWeight.Medium,
      '600': FontWeight.SemiBold,
      '700': FontWeight.Bold,
      '800': FontWeight.ExtraBold,
      '900': FontWeight.Black,
    }[weightStr] || FontWeight.Normal
  );
}

function parseSlant(style?: string): FontSlant {
  'worklet';

  const styleStr = String(style || 'normal').toLowerCase();

  return (
    {
      normal: FontSlant.Upright,
      italic: FontSlant.Italic,
      oblique: FontSlant.Oblique,
    }[styleStr] || FontSlant.Upright
  );
}

export default class FontManager {
  __workletClass = true;

  private fontProvider: SkTypefaceFontProvider;
  private defaultFontName: string;
  private registeredFamilies: Record<string, string> = {};
  // Instances never cross runtimes; each runtime builds its own, so these
  // caches are runtime-local.
  private familyMatchCache: Record<string, string> = {};
  private skFontCache: Record<string, SkFont> = {};
  private systemFontMgr: SkFontMgr | null | undefined;

  constructor(fontProvider: SkTypefaceFontProvider, defaultFontName: string) {
    this.fontProvider = fontProvider;
    this.defaultFontName = defaultFontName;

    const families: string[] = [];

    for (let i = 0; i < fontProvider.countFamilies(); i++) {
      families.push(fontProvider.getFamilyName(i));
    }

    if (!families.includes(defaultFontName)) {
      throw new Error(
        `Default font "${defaultFontName}" is not available in the font provider. Available fonts: ${families.join(
          ', '
        )}`
      );
    }

    for (const family of families) {
      const key = family.toLowerCase();

      if (this.registeredFamilies[key] == null) {
        this.registeredFamilies[key] = family;
      }
    }
  }

  private registeredFamily(family: string): string | undefined {
    return this.registeredFamilies[family.toLowerCase()];
  }

  private getFamiliesFromFont(font: string | FontInfo): string[] {
    if (typeof font === 'string') {
      return font.split(',').map((f) => f.trim());
    }

    return (font as FontInfo).family
      ? (font as FontInfo).family!.split(',').map((f) => f.trim())
      : [];
  }

  private matchFontFamilyName(font: string | FontInfo): string {
    if (!font) {
      return this.defaultFontName;
    }

    const cacheKey = typeof font === 'string' ? font : font.family ?? '';
    const cached = this.familyMatchCache[cacheKey];

    if (cached != null) {
      return cached;
    }

    const families = this.getFamiliesFromFont(font);
    let matched = this.defaultFontName;

    for (const family of families) {
      const registered = this.registeredFamily(family);

      if (registered != null) {
        matched = registered;
        break;
      }
    }

    this.familyMatchCache[cacheKey] = matched;
    return matched;
  }

  /** The OS font manager, or null where there is none to ask (CanvasKit on
   * the web gives an empty one). */
  private systemFonts(): SkFontMgr | null {
    if (this.systemFontMgr === undefined) {
      try {
        const fontMgr = Skia.FontMgr.System();
        this.systemFontMgr = fontMgr.countFamilies() > 0 ? fontMgr : null;
      } catch {
        this.systemFontMgr = null;
      }
    }

    return this.systemFontMgr;
  }

  /** A typeface from outside the provider, for a request the provider has
   * none of the families of: the system typeface for the first requested
   * family the OS knows, walking the list in order until a provider family is
   * reached — so a requested family the OS knows wins over a later provider
   * family; without system fonts, the built-in text face unless the provider
   * has a requested family; null otherwise. */
  private matchFallbackTypeface(
    font: string | FontInfo | undefined,
    style: { weight: FontWeight; slant: FontSlant; width: FontWidth }
  ): SkTypeface | null {
    if (!font || this.matchFontFamilyName(font) !== this.defaultFontName) {
      return null;
    }

    const families = this.getFamiliesFromFont(font);
    const systemFontMgr = this.systemFonts();

    if (!systemFontMgr) {
      return families.some((family) => this.registeredFamily(family) != null)
        ? null
        : builtInTextTypeface(style.weight);
    }

    for (const family of families) {
      if (this.registeredFamily(family) != null) {
        return null;
      }
      try {
        const typeface = systemFontMgr.matchFamilyStyle(family, style);
        if (typeface) {
          return typeface;
        }
      } catch {
        // The OS has no such family; try the next one.
      }
    }

    return null;
  }

  /** @internal */
  resolveFontDescriptor(
    font?: string | FontInfo,
    size?: string | number,
    weight?: string | number,
    style?: string
  ): ResolvedFont {
    return {
      family: this.matchFontFamilyName(font || ''),
      size: parseSize(
        typeof font === 'string' ? size : (font as FontInfo).size || size
      ),
      weight: parseWeight(weight),
      slant: parseSlant(style),
      width: FontWidth.Normal,
    };
  }

  createSkFont(
    font?: string | FontInfo,
    size?: string | number,
    weight?: string | number,
    style?: string
  ): SkFont {
    const {
      family,
      size: resolvedSize,
      weight: resolvedWeight,
      slant,
    } = this.resolveFontDescriptor(font, size, weight, style);

    const fontStyle = {
      weight: resolvedWeight,
      slant,
      width: FontWidth.Normal,
    };
    const requested = typeof font === 'string' ? font : font?.family ?? '';
    const cacheKey = `${requested}|${family} ${resolvedSize} ${resolvedWeight} ${slant}`;
    const cached = this.skFontCache[cacheKey];

    if (cached != null) {
      return cached;
    }

    const typeface =
      this.matchFallbackTypeface(font, fontStyle) ??
      this.fontProvider.matchFamilyStyle(family, fontStyle);

    if (!typeface) {
      throw new Error(
        `Failed to create SkFont. No matching typeface found for family "${family}" with weight "${FontWeight[resolvedWeight]}" and slant "${FontSlant[slant]}".`
      );
    }

    const skFont = Skia.Font(typeface, resolvedSize * PT_TO_PX); // Convert from points to pixels
    this.skFontCache[cacheKey] = skFont;
    return skFont;
  }
}
