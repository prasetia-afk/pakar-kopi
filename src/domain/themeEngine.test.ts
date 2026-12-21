import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THEME_MODE,
  DEFAULT_THEME_STYLE,
  THEME_STYLES,
  getThemeMetaColor,
  getThemeStyleDefinition,
  isValidThemeMode,
  isValidThemeStyle,
  resolveThemeMode,
  resolveThemeStyle,
} from './themeEngine';

test('THEME_STYLES defines 3 distinct themes each with complete light and dark palettes', () => {
  assert.equal(THEME_STYLES.length, 3);
  const ids = new Set(THEME_STYLES.map((t) => t.id));
  assert.deepEqual(ids, new Set(['emerald', 'roastery', 'atlas']));

  const lightPrimaries = new Set(THEME_STYLES.map((t) => t.light.primary));
  const darkCanvases = new Set(THEME_STYLES.map((t) => t.dark.canvas));
  const lightCanvases = new Set(THEME_STYLES.map((t) => t.light.canvas));
  assert.equal(lightPrimaries.size, 3, 'Each theme must have a unique light primary color');
  assert.equal(darkCanvases.size, 3, 'Each theme must have a unique dark canvas color');
  assert.equal(lightCanvases.size, 3, 'Each theme must have a unique light canvas color');

  for (const theme of THEME_STYLES) {
    assert.ok(theme.name.length >= 4);
    assert.ok(theme.tagline.length >= 10);
    assert.ok(theme.light.canvas !== theme.dark.canvas);
    assert.ok(theme.light.surface !== theme.dark.surface);
    assert.match(getThemeMetaColor(theme.id, 'light'), /^#[0-9A-Fa-f]{6}$/);
    assert.match(getThemeMetaColor(theme.id, 'dark'), /^#[0-9A-Fa-f]{6}$/);
  }
});

test('theme validators and resolvers sanitize unknown values safely', () => {
  assert.equal(isValidThemeStyle('emerald'), true);
  assert.equal(isValidThemeStyle('roastery'), true);
  assert.equal(isValidThemeStyle('atlas'), true);
  assert.equal(isValidThemeStyle('neon'), false);
  assert.equal(resolveThemeStyle('roastery'), 'roastery');
  assert.equal(resolveThemeStyle('invalid'), DEFAULT_THEME_STYLE);
  assert.equal(resolveThemeStyle(null), DEFAULT_THEME_STYLE);

  assert.equal(isValidThemeMode('light'), true);
  assert.equal(isValidThemeMode('dark'), true);
  assert.equal(isValidThemeMode('auto'), false);
  assert.equal(resolveThemeMode('dark'), 'dark');
  assert.equal(resolveThemeMode(undefined), DEFAULT_THEME_MODE);

  assert.equal(getThemeStyleDefinition('atlas').id, 'atlas');
  assert.equal(getThemeMetaColor('roastery', 'light'), '#5C2D16');
  assert.equal(getThemeMetaColor('atlas', 'dark'), '#081217');
});
