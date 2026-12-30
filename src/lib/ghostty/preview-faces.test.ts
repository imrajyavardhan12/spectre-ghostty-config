import { describe, expect, it } from 'vitest';
import { createFaceFinder, parseFontFeature, resolvePreviewFonts, type FaceStyle, type FontProbe } from './preview-faces';

const DEFAULTS = '"liga" 1, "clig" 1, "calt" 1';
const OWN = '"JetBrains Mono"';

/** The styles each font has, as on a Mac. "Symbols" only has a star, "Han" CJK characters too. */
const FONTS: Record<string, string[]> = {
  '"Menlo"': ['bold', 'italic', 'italic bold'],
  '"Monaco"': [],
  '"PT Mono"': ['bold'],
  '"Helvetica Neue"': ['bold', 'italic', 'italic bold'],
  '"Symbols"': [],
  '"Han"': [],
};
const css = ({ slant, weight }: FaceStyle) => [slant, weight].filter(Boolean).join(' ');
const probe: FontProbe = {
  hasCharacter: (family, character) => family in FONTS && (family === '"Symbols"') === (character === '★') && character !== '@',
  hasStyle: (family, style) => css(style) === '' || FONTS[family].includes(css(style)),
  measure: (family) => ({
    ascent: 1, descent: 0.3, width: 0.6, isMonospaced: true, asciiHeight: 1,
    xHeight: family === OWN ? 0.55 : 0.5,
    ideographWidth: family === '"Han"' ? 1 : null,
  }),
};

/** Which font a character comes from, and how. "~" marks a style the browser makes up. */
function find(config: Record<string, unknown>, kind: string, text = 'A') {
  const face = createFaceFinder(resolvePreviewFonts(config), probe).find({
    text, bold: kind.startsWith('bold'), italic: kind.endsWith('italic'),
  });
  return `${face.canSynthesize && face.family !== OWN ? '~' : ''}${css(face.style)} ${face.family.replaceAll('"', '')}`.trim();
}
const KINDS = ['regular', 'bold', 'italic', 'bold-italic'];

// Ghostty's `+show-face` gives the same fonts for these configs, where it can tell.
describe('createFaceFinder', () => {
  it.each([
    ["Ghostty's own font when nothing is set", {}, ['JetBrains Mono', 'bold JetBrains Mono', 'italic JetBrains Mono', 'italic bold JetBrains Mono']],
    ['a font for every style it has', { 'font-family': ['Menlo'] }, ['Menlo', 'bold Menlo', 'italic Menlo', 'italic bold Menlo']],
    ['made-up styles for one without them', { 'font-family': ['Monaco'] }, ['Monaco', '~bold Monaco', '~italic Monaco', '~italic bold Monaco']],
    ["Ghostty's own font for one that isn't there", { 'font-family': ['Nope'] }, ['JetBrains Mono', 'bold JetBrains Mono', 'italic JetBrains Mono', 'italic bold JetBrains Mono']],
    ['the same font whatever name a style has', { 'font-family': ['Menlo'], 'font-style': 'Light', 'font-style-bold': 'Heavy' }, ['Menlo', 'bold Menlo', 'italic Menlo', 'italic bold Menlo']],
    ['a family of its own for a style', { 'font-family': ['Menlo'], 'font-family-bold': ['PT Mono'] }, ['Menlo', 'bold PT Mono', 'italic Menlo', 'italic bold Menlo']],
    ['the regular font for a style whose own family lacks it', { 'font-family': ['Menlo'], 'font-family-bold': ['Monaco'] }, ['Menlo', '~bold Menlo', 'italic Menlo', 'italic bold Menlo']],
    ['only the style with a family of its own', { 'font-family-bold': ['Menlo'] }, ['JetBrains Mono', 'bold Menlo', 'italic JetBrains Mono', 'italic bold JetBrains Mono']],
    ['slanted bold for a missing bold italic', { 'font-family': ['PT Mono'] }, ['PT Mono', 'bold PT Mono', '~italic PT Mono', '~italic bold PT Mono']],
    ['regular text for styles that may not be made up', { 'font-family': ['PT Mono'], 'font-synthetic-style': 'false' }, ['PT Mono', 'bold PT Mono', 'PT Mono', 'PT Mono']],
    ['regular text for styles that are off', { 'font-family': ['Menlo'], 'font-style-bold': 'false', 'font-style-italic': false }, ['Menlo', 'Menlo', 'Menlo', 'italic bold Menlo']],
  ])('picks %s', (_, config, faces) => {
    expect(KINDS.map((kind) => find(config, kind))).toEqual(faces);
  });

  it("takes a character a font lacks from Ghostty's own, in its usual style", () => {
    const config = { 'font-family': ['Helvetica Neue'], 'font-family-italic': ['Menlo'] };

    expect(KINDS.map((kind) => find(config, kind, '@'))).toEqual([
      'JetBrains Mono', 'bold JetBrains Mono', 'italic JetBrains Mono', 'italic bold JetBrains Mono',
    ]);
  });

  it('takes mapped characters from their font in its regular style, if it has them', () => {
    const config = { 'font-codepoint-map': ['U+0041-U+005A=Menlo', 'U+0042=', 'U+0043=Nope', 'U+0044=Monaco'] };

    expect([...'ABCDa'].map((text) => find(config, 'bold', text))).toEqual([
      // Only the last entry for a character counts, even one that leads nowhere.
      'Menlo', 'bold JetBrains Mono', 'bold JetBrains Mono', 'Monaco', 'bold JetBrains Mono',
    ]);
  });

  it('draws backup fonts as big as the main one looks', () => {
    const scale = (config: Record<string, unknown>, text: string) =>
      createFaceFinder(resolvePreviewFonts(config), probe).find({ text, bold: false, italic: false }).scale;

    expect(scale({ 'font-family': ['Menlo'] }, 'A')).toBe(1);
    expect(scale({ 'font-family': ['Menlo'] }, '@')).toBeCloseTo(0.5 / 0.55);
    expect(scale({ 'font-codepoint-map': ['U+0041=Menlo'] }, 'A')).toBeCloseTo(0.55 / 0.5);
    // By the width of CJK characters where the backup has them: as wide as the text is tall, or two cells.
    expect(scale({ 'font-codepoint-map': ['U+0041=Han'] }, 'A')).toBe(1);
  });

  it('keeps a font whose styles the browser hides, and lets the browser make up what it lacks', () => {
    const hiding: FontProbe = { ...probe, hasStyle: (_, style) => css(style) === '' || null };
    const fonts = resolvePreviewFonts({ 'font-family': ['Monaco'], 'font-family-bold': ['PT Mono'] });
    const bold = createFaceFinder(fonts, hiding).find({ text: 'A', bold: true, italic: false });
    const italic = createFaceFinder(fonts, hiding).find({ text: 'A', bold: false, italic: true });

    expect(bold).toMatchObject({ family: '"PT Mono"', style: { weight: 'bold' }, canSynthesize: true });
    expect(italic).toMatchObject({ family: '"Monaco"', style: { slant: 'italic' }, canSynthesize: true });
  });

  it('gives the same object for the same font', () => {
    const { find: findFace } = createFaceFinder(resolvePreviewFonts({ 'font-family': ['Menlo'] }), probe);
    const regular = { bold: false, italic: false };

    expect(findFace({ text: 'a', ...regular })).toBe(findFace({ text: 'b', ...regular }));
  });
});

describe('resolvePreviewFonts', () => {
  it('starts a list over at an empty value, as Ghostty does', () => {
    expect(resolvePreviewFonts({ 'font-family': ['Menlo', '', 'Monaco'] }).kinds.regular.families).toEqual(['"Monaco"']);
    expect(resolvePreviewFonts({ 'font-feature': ['-calt', '', 'zero'] }).features).toBe(`${DEFAULTS}, "zero" 1`);
  });

  it.each([
    [undefined, [true, true, true]],
    ['', [true, true, true]],
    ['true', [true, true, true]],
    ['false', [false, false, false]],
    [false, [false, false, false]],
    ['no-bold', [false, true, true]],
    ['no-bold, no-italic', [false, false, true]],
    ['no-bold-italic', [true, true, false]],
    ['italic', [true, true, true]],
    ['no-bold,bold', [true, true, true]],
  ])('allows made-up styles for font-synthetic-style %j', (value, expected) => {
    const { bold, italic, 'bold-italic': boldItalic } = resolvePreviewFonts({ 'font-synthetic-style': value }).kinds;

    expect([bold, italic, boldItalic].map(({ canSynthesize }) => canSynthesize)).toEqual(expected);
  });

  it('keeps features in order after the ones that are on by default, without those it ignores', () => {
    expect(resolvePreviewFonts({ 'font-feature': ['-calt, ss01=2', 'toolong', '-liga'] }).features).toBe(
      `${DEFAULTS}, "calt" 0, "ss01" 2, "liga" 0`
    );
    // Either would make CSS drop the whole list.
    expect(resolvePreviewFonts({ 'font-feature': ['a\\bc', 'ab\u0001c'] }).features).toBe(`${DEFAULTS}, "a\\\\bc" 1`);
  });

  it.each([
    [[], [true, true]],
    [['-calt'], [false, true]],
    [['ss01, liga=0'], [true, false]],
    [['-calt, -liga'], [false, false]],
    [['-calt', 'calt'], [true, true]],
    [['-calt', ''], [true, true]],
  ])('knows which ligatures are on with the features %j', (features, [calt, liga]) => {
    expect(resolvePreviewFonts({ 'font-feature': features }).ligatures).toEqual({ calt, liga });
  });

  it('puts the last codepoint mapping first, and leaves out what Ghostty rejects', () => {
    const { mappings } = resolvePreviewFonts({
      'font-codepoint-map': ['U+0041 - U+005A,U+0030=Fira Code', 'A=Menlo', 'U+0041=', 'U+0041 = Menlo'],
    });

    expect(mappings).toEqual([
      { ranges: [[0x41, 0x41]], family: '"Menlo"' },
      { ranges: [[0x41, 0x41]], family: null },
      { ranges: [[0x41, 0x5a], [0x30, 0x30]], family: '"Fira Code"' },
    ]);
  });

  it('keeps ligatures under the cursor when asked', () => {
    const breaks = (value: unknown) => resolvePreviewFonts({ 'font-shaping-break': value }).breaksAtCursor;

    expect(['', 'cursor', 'true', 'no-cursor', 'false'].map(breaks)).toEqual([true, true, true, false, false]);
  });
});

// The cases of Ghostty's own test, `Feature.fromString`.
describe('parseFontFeature', () => {
  it.each([
    ...['kern', 'kern on', '+kern', '"kern" = 1', '  kern ', 'kern ON '].map((text) => [text, { tag: 'kern', value: 1 }] as const),
    ...['kern off', "-'kern'", '"kern" = 0', 'kern    off', "-'kern' "].map((text) => [text, { tag: 'kern', value: 0 }] as const),
    ...['aalt=2', "'aalt' 2", "'aalt'\t2"].map((text) => [text, { tag: 'aalt', value: 2 }] as const),
    ...['aalt=2x', 'toolong', 'sht', '-kern 1', '-kern on', 'aalt=o', 'aalt=ofn', '', ' ', '-abc', '  ab', 'aalt=2 ', 'aalt=4294967296'].map(
      (text) => [text, null] as const
    ),
  ])('reads %j', (text, feature) => {
    expect(parseFontFeature(text)).toEqual(feature);
  });
});
