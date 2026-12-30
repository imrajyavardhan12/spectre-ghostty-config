/**
 * A font where "=>" is a single glyph, two characters wide, from the feature `liga` or `calt`. Many fonts for code have such
 * ligatures, but the one on this site doesn't, and test machines have none of the others. Every character is a box.
 */

const u16 = (...values: number[]) => values.flatMap((value) => [(value >> 8) & 255, value & 255]);
const u32 = (...values: number[]) => values.flatMap((value) => u16(value >>> 16, value & 0xffff));
const tag = (text: string) => [...text].map((character) => character.charCodeAt(0));

const EM = 1000;
const ADVANCE = 600;
const ASCENT = 800;
const DESCENT = 200;
/** Glyph 0 is for missing characters, 1 to 95 are printable ASCII, and the last is the ligature. */
const LIGATURE = 96;
const GLYPHS = 97;
const glyphOf = (character: string) => character.charCodeAt(0) - 31;
const advanceOf = (glyph: number) => (glyph === LIGATURE ? 2 * ADVANCE : ADVANCE);

function createBox(glyph: number): number[] {
  // Each a little different, so that a wrong one shows.
  const [left, top, right] = [50, 300 + glyph * 4, advanceOf(glyph) - 50];
  // One outline with four points, all on the curve, as steps from the one before.
  return [
    ...u16(1, left, 0, right, top, 3, 0), 1, 1, 1, 1,
    ...u16(left, 0, right - left, 0), ...u16(0, top, 0, -top), 0, 0,
  ];
}

function checksum(bytes: number[]): number {
  let sum = 0;
  for (let index = 0; index < bytes.length; index += 4) {
    sum = (sum + bytes[index] * 2 ** 24 + bytes[index + 1] * 2 ** 16 + bytes[index + 2] * 2 ** 8 + bytes[index + 3]) % 2 ** 32;
  }
  return sum;
}

/** The bytes of a TrueType file. */
export function createLigatureFont(feature: "liga" | "calt" = "liga"): number[] {
  const glyphs = Array.from({ length: GLYPHS }, (_, glyph) => createBox(glyph));
  const widths = glyphs.map((_, glyph) => advanceOf(glyph));
  const offsets = [0];
  for (const glyph of glyphs) offsets.push(offsets[offsets.length - 1] + glyph.length);

  const segments = [
    ...u16(4, 32, 0, 4, 4, 1, 0),
    ...u16(126, 0xffff), ...u16(0), ...u16(32, 0xffff), ...u16(-31, 1), ...u16(0, 0),
  ];
  const ligatures = [...u16(1, 18, 1, 8), ...u16(1, 4), ...u16(LIGATURE, 2, glyphOf(">")), ...u16(1, 1, glyphOf("="))];
  const scripts = [...u16(1), ...tag("DFLT"), ...u16(8), ...u16(4, 0), ...u16(0, 0xffff, 1, 0)];
  const features = [...u16(1), ...tag(feature), ...u16(8), ...u16(0, 1, 0)];
  const lookups = [...u16(1, 4), ...u16(4, 0, 1, 8), ...ligatures];
  const names = [[1, "Ligature Test"], [2, "Regular"], [4, "Ligature Test"], [6, "LigatureTest"]] as const;
  const texts = names.map(([, text]) => [...text].flatMap((character) => u16(character.charCodeAt(0))));
  const nameRecords = names.flatMap(([id], index) =>
    u16(3, 1, 0x409, id, texts[index].length, texts.slice(0, index).flat().length)
  );

  const tables: [string, number[]][] = [
    ["GSUB", [...u16(1, 0, 10, 10 + scripts.length, 10 + scripts.length + features.length), ...scripts, ...features, ...lookups]],
    ["OS/2", [
      ...u16(4, ADVANCE, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0), ...Array<number>(10).fill(0),
      ...u32(1, 0, 0, 0), ...tag("TEST"), ...u16(0x40, 32, 126, ASCENT, -DESCENT, 0, ASCENT, DESCENT),
      ...u32(1, 0), ...u16(500, 700, 0, 32, 2),
    ]],
    ["cmap", [...u16(0, 1, 3, 1), ...u32(12), ...segments]],
    ["glyf", glyphs.flat()],
    ["head", [
      ...u32(0x10000, 0x10000, 0, 0x5f0f3cf5), ...u16(0, EM), ...u32(0, 0, 0, 0),
      ...u16(0, 0, 2 * ADVANCE, ASCENT, 0, 8, 2, 1, 0),
    ]],
    ["hhea", [...u32(0x10000), ...u16(ASCENT, -DESCENT, 0, 2 * ADVANCE, 50, 50, 2 * ADVANCE - 50, 1, 0, 0, 0, 0, 0, 0, 0, GLYPHS)]],
    ["hmtx", widths.flatMap((width) => u16(width, 50))],
    ["loca", u32(...offsets)],
    ["maxp", [...u32(0x10000), ...u16(GLYPHS, 4, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)]],
    ["name", [...u16(0, names.length, 6 + nameRecords.length), ...nameRecords, ...texts.flat()]],
    ["post", [...u32(0x30000, 0), ...u16(-100, 50), ...u32(1, 0, 0, 0, 0)]],
  ];

  const header = [...u32(0x10000), ...u16(tables.length, 128, 3, 16 * tables.length - 128)];
  const body: number[] = [];
  for (const [name, bytes] of tables) {
    const padded = [...bytes, ...Array<number>((4 - (bytes.length % 4)) % 4).fill(0)];
    header.push(...tag(name), ...u32(checksum(padded), 12 + 16 * tables.length + body.length, bytes.length));
    body.push(...padded);
  }
  return [...header, ...body];
}
