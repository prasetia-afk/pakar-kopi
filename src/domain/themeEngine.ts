export type ThemeMode = 'light' | 'dark';
export type ThemeStyleId = 'emerald' | 'roastery' | 'atlas';

export interface ThemePalettePreview {
  canvas: string;
  surface: string;
  primary: string;
  accent: string;
  border: string;
  ink: string;
}

export interface ThemeStyleDefinition {
  id: ThemeStyleId;
  name: string;
  shortName: string;
  tagline: string;
  densityLabel: string;
  typographyLabel: string;
  light: ThemePalettePreview;
  dark: ThemePalettePreview;
}

export const THEME_MODE_STORAGE_KEY = 'bpk_theme_v1';
export const THEME_STYLE_STORAGE_KEY = 'bpk_theme_style_v1';

export const DEFAULT_THEME_MODE: ThemeMode = 'light';
export const DEFAULT_THEME_STYLE: ThemeStyleId = 'emerald';

export const THEME_STYLES: readonly ThemeStyleDefinition[] = [
  {
    id: 'emerald',
    name: 'Kebun Nusantara',
    shortName: 'Nusantara',
    tagline: 'Botani segar & lapang khas kebun kopi dataran tinggi.',
    densityLabel: 'Seimbang',
    typographyLabel: 'Jakarta Sans',
    light: {
      canvas: '#FAFAF7',
      surface: '#FFFFFF',
      primary: '#1B4332',
      accent: '#2D6A4F',
      border: '#E2E8F0',
      ink: '#0F172A',
    },
    dark: {
      canvas: '#0B1117',
      surface: '#0F172A',
      primary: '#34D399',
      accent: '#10B981',
      border: '#1E293B',
      ink: '#F1F5F9',
    },
  },
  {
    id: 'roastery',
    name: 'Sangrai Klasik',
    shortName: 'Sangrai',
    tagline: 'Editorial hangat bernuansa kertas perkamen & tembaga sangrai.',
    densityLabel: 'Ringkas Elegan',
    typographyLabel: 'Fraunces Serif',
    light: {
      canvas: '#F5EFE6',
      surface: '#FFFDF8',
      primary: '#5C2D16',
      accent: '#A0522D',
      border: '#DED2C0',
      ink: '#241812',
    },
    dark: {
      canvas: '#140F0C',
      surface: '#1E1612',
      primary: '#E0A16A',
      accent: '#C47A40',
      border: '#342720',
      ink: '#F5ECE2',
    },
  },
  {
    id: 'atlas',
    name: 'Atlas Lab',
    shortName: 'Atlas Lab',
    tagline: 'Stasiun riset presisi dengan grid mikro & ruang super padat.',
    densityLabel: 'Padat Riset',
    typographyLabel: 'Space Grotesk',
    light: {
      canvas: '#EEF3F6',
      surface: '#FFFFFF',
      primary: '#0C4A5E',
      accent: '#0284C7',
      border: '#CBD5E1',
      ink: '#0B1924',
    },
    dark: {
      canvas: '#081217',
      surface: '#0F1E26',
      primary: '#38BDF8',
      accent: '#22D3EE',
      border: '#1E3440',
      ink: '#E6F2F8',
    },
  },
] as const;

export function isValidThemeStyle(value: unknown): value is ThemeStyleId {
  return value === 'emerald' || value === 'roastery' || value === 'atlas';
}

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

export function resolveThemeStyle(raw: unknown): ThemeStyleId {
  return isValidThemeStyle(raw) ? raw : DEFAULT_THEME_STYLE;
}

export function resolveThemeMode(raw: unknown): ThemeMode {
  return isValidThemeMode(raw) ? raw : DEFAULT_THEME_MODE;
}

export function getThemeStyleDefinition(id: ThemeStyleId): ThemeStyleDefinition {
  return THEME_STYLES.find((t) => t.id === id) || THEME_STYLES[0];
}

export function getThemeMetaColor(style: ThemeStyleId, mode: ThemeMode): string {
  const def = getThemeStyleDefinition(style);
  return mode === 'dark' ? def.dark.canvas : def.light.primary;
}

export function applyThemeToDocument(style: ThemeStyleId, mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', mode === 'dark');
  root.dataset.theme = mode;
  root.dataset.themeStyle = style;
  root.style.colorScheme = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', getThemeMetaColor(style, mode));
  }
}
