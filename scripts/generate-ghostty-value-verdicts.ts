#!/usr/bin/env bun
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import compatibility from "../compatibility.json";
import { allOptions } from "../src/data/ghostty-options";
import committed from "../src/data/ghostty-value-verdicts.json";
import { SCHEMA_DRIFT_USER_AGENT } from "../src/lib/utils/schema-drift";
import { ACTION_PARAMETER_SAMPLES, enumSamples, flagSamples, KEY_NEAR_MISSES, offeredValues, PALETTE_PARAMETER_SAMPLES, TYPE_SAMPLES } from "./ghostty-value-samples";

/**
 * Records which sample values Ghostty accepts for each type in its Config.zig. `ghostty-value-verdicts.test.ts`
 * compares Spectre with these answers, so CI needs no Ghostty. With `--check`, fails if the committed file is out
 * of date; without a Ghostty to ask, that covers the options, their types and the samples, but not the answers.
 *
 * Only the pinned release may answer. `--any-build` lets another build do it, after comparing the code that reads
 * values in both; the file names the build that answered.
 */

const GHOSTTY = process.env.GHOSTTY_BIN ?? "/Applications/Ghostty.app/Contents/MacOS/ghostty";
const OUTPUT = new URL("../src/data/ghostty-value-verdicts.json", import.meta.url);
const check = process.argv.includes("--check");
const anyBuild = process.argv.includes("--any-build");
// A GHOSTTY_BIN that can't run is an error, never a reason to skip Ghostty. An empty one means there is none.
const hasGhostty = process.env.GHOSTTY_BIN ? true : GHOSTTY !== "" && existsSync(GHOSTTY);
const commit = compatibility.ghostty.configCommit;

async function source(path: string): Promise<string> {
  const url = `https://raw.githubusercontent.com/ghostty-org/ghostty/${commit}/${path}`;
  const response = await fetch(url, { headers: { "User-Agent": SCHEMA_DRIFT_USER_AGENT }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Failed to fetch ${path}: ${response.status}`);
  return response.text();
}

/** Zig types that only wrap or rename another, for sampling. */
const ALIASES: Record<string, string> = { "[:0]const u8": "[]const u8" };
/** Named types Config.zig imports: where each is declared, and under which name. */
const IMPORTED: Record<string, [string, string]> = {
  "terminal.CursorStyle": ["src/terminal/cursor.zig", "Style"],
  "inputpkg.OptionAsAlt": ["src/input/config.zig", "OptionAsAlt"],
  "build_config.ReleaseChannel": ["src/build/Config.zig", "ReleaseChannel"],
  WindowPaddingBalance: ["src/renderer/size.zig", "PaddingBalance"],
};

/** The values of an enum, or the flags of a packed struct of booleans. */
function declaration(text: string, type: string): { kind: "enum" | "flags"; tags: string[] } | null {
  const start = new RegExp(`^(?:pub )?const ${type} = (enum(?:\\([^)]*\\))?|packed struct(?:\\([^)]*\\))?|union\\(enum\\)) \\{$`, "m").exec(text);
  if (!start) {
    const names = new RegExp(`^(?:pub )?const ${type} = lib\\.Enum\\([^{]*\\{([^}]*)\\}`, "m").exec(text)?.[1].replaceAll(/\/\/.*/g, "");
    return names ? { kind: "enum", tags: [...names.matchAll(/"([^"]+)"/g)].map((match) => match[1]) } : null;
  }
  const tags: string[] = [];
  for (const line of text.slice(start.index + start[0].length + 1).split("\n")) {
    if (line === "};") break;
    const member = /^ {4}(?:@"([^"]+)"|([a-z_][a-z0-9_]*))(?:: [^=]+)?(?: = .+)?,$/.exec(line);
    if (member) tags.push(member[1] ?? member[2]);
  }
  return { kind: start[1].startsWith("packed") ? "flags" : "enum", tags };
}

const config = await source("src/config/Config.zig");
const types = new Map<string, string>();
for (const line of config.split("\n")) {
  const field = /^(?:@"([a-z0-9-]+)"|([a-z][a-z0-9-]*)): (.+?)(?: =.*|,)$/.exec(line);
  if (field) types.set(field[1] ?? field[2], field[3].replace(/^\?/, "").replace(/^Limit\(.*\)$/, "Limit"));
}
const missing = allOptions.filter((option) => !types.has(option.id)).map((option) => option.id);
if (missing.length || types.size !== allOptions.length) throw new Error(`Options don't match Config.zig: ${missing.join(", ") || types.size}`);

const byType = new Map<string, string[]>();
for (const [id, type] of types) byType.set(type, [...(byType.get(type) ?? []), id]);

/** Every action in Ghostty's source, alone and with each parameter that has a name. */
function actionSamples(binding: string, parameterSamples: Record<string, string[]>): string[] {
  const body = /^pub const Action = union\(enum\) \{$([\s\S]*?)^\};$/m.exec(binding)?.[1];
  if (!body) throw new Error("Couldn't find the keybind actions in Binding.zig.");
  // Ghostty's list ends where the types and functions of the union start.
  const fields = body.split(/^ {4}pub (?:const|fn) /m)[0].split("\n").filter((line) => /^ {4}[^\s/]/.test(line));
  const ghostty = fields.flatMap((line) => {
    const [, action, type] = /^ {4}([a-z_]+)(?:: ([^,]+))?,$/.exec(line) ?? [];
    if (!action) throw new Error(`Couldn't read this keybind action in Binding.zig: ${line.trim()}`);
    const samples = parameterSamples[type ?? ""];
    if (samples) return [action, ...samples.map((parameter) => `${action}:${parameter}`)];
    const names = type && new RegExp(`^ {4}pub const ${type} = enum \\{$([\\s\\S]*?)^ {4}\\};$`, "m").exec(body)?.[1];
    return [action, ...[...(names || "").matchAll(/^ {8}([a-z_]+),/gm)].map((match) => `${action}:${match[1]}`)];
  });
  if (ghostty.length < 90) throw new Error(`Only found ${ghostty.length} keybind actions in Binding.zig.`);
  return ghostty;
}

/** Every key name Ghostty reads, in its own spelling, as a W3C code, and in the old spellings it still takes. */
function keySamples(binding: string, key: string): string[] {
  const names = declaration(key, "Key")?.tags.filter((tag) => tag !== "unidentified") ?? [];
  const w3c = names.map((tag) => tag.replaceAll(/(?:^|_)(.)/g, (_, letter: string) => letter.toUpperCase()));
  const old = /^ *const backwards_compatible_keys = [\s\S]*?^ *\}\);$/m.exec(binding)?.[0].matchAll(/\.\{ "([^"]+)", Key/g);
  const oldNames = [...(old ?? [])].map((match) => match[1]);
  if (names.length < 100 || oldNames.length < 100) throw new Error("Couldn't read the key names in key.zig and Binding.zig.");
  return [...names, ...w3c, ...oldNames, ...KEY_NEAR_MISSES].map((name) => `ctrl+${name}=new_tab`);
}
const binding = await source("src/input/Binding.zig");
const keybindSamples = [...actionSamples(binding, ACTION_PARAMETER_SAMPLES).map((action) => `ctrl+a=${action}`), ...keySamples(binding, await source("src/input/key.zig"))];
// Ghostty panics on cursor_key in a palette entry, which would lose every answer.
const paletteSamples = actionSamples(binding, PALETTE_PARAMETER_SAMPLES)
  .filter((action) => !action.startsWith("cursor_key"))
  .map((action) => `title:a,action:"${action}"`);

const samples = new Map<string, string[]>();
for (const [type, ids] of byType) {
  let list = TYPE_SAMPLES[ALIASES[type] ?? type];
  if (!list) {
    const [path, declared] = IMPORTED[type] ?? [null, type];
    const found = declaration(path ? await source(path) : config, declared);
    if (!found?.tags.length) throw new Error(`No samples for Ghostty type ${type}. Add them to ghostty-value-samples.ts.`);
    list = found.kind === "flags" ? flagSamples(found.tags) : enumSamples(found.tags);
  }
  if (type === "Keybinds") list = [...list, ...keybindSamples];
  if (type === "RepeatableCommand") list = [...list, ...paletteSamples];
  samples.set(type, [...new Set([...list, ...ids.flatMap(offeredValues)])]);
}

function askGhostty() {
  const lines = [...types].flatMap(([id, type]) => samples.get(type)!.map((value) => ({ type, value, text: `${id} = ${value}` })));
  // Ghostty must reject the first and last line, or its output wasn't read right and every answer is worthless.
  const canary = "spectre-canary = 1";
  // Ghostty leaves the line numbers out of its errors once it loads a theme. The last theme counts, so name a missing one.
  const missingTheme = "theme = spectre-canary";
  const directory = mkdtempSync(join(realpathSync(tmpdir()), "spectre-verdicts-"));
  const file = join(directory, "samples.ghostty");
  writeFileSync(file, [canary, ...lines.map((line) => line.text), canary, missingTheme, ""].join("\n"));
  const run = spawnSync(GHOSTTY, ["+validate-config", `--config-file=${file}`], { encoding: "utf8", maxBuffer: 1 << 26 });
  rmSync(directory, { recursive: true });
  if (run.error) throw run.error;

  const rejected = new Set<number>();
  for (const line of `${run.stdout}\n${run.stderr}`.split("\n")) {
    if (line.startsWith(`${file}:`)) rejected.add(parseInt(line.slice(file.length + 1), 10));
  }
  if (!rejected.has(1) || !rejected.has(lines.length + 2)) {
    throw new Error("Couldn't read Ghostty's output: it didn't reject the canary lines.");
  }

  const verdicts = new Map<string, Map<string, boolean>>([...samples.keys()].map((type) => [type, new Map()]));
  lines.forEach(({ type, value, text }, index) => {
    const accepted = !rejected.has(index + 2);
    const known = verdicts.get(type)!;
    if (known.has(value) && known.get(value) !== accepted) throw new Error(`Options of type ${type} disagree: ${text}`);
    known.set(value, accepted);
  });
  return Object.fromEntries(
    [...verdicts].map(([type, values]) => {
      const pick = (wanted: boolean) => [...values].filter(([, accepted]) => accepted === wanted).map(([value]) => value);
      return [type, { options: byType.get(type)!, accepted: pick(true), rejected: pick(false) }];
    })
  );
}

const target = { version: compatibility.ghostty.stableVersion, commit };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const release = `Ghostty ${target.version}`;
const outdated = "Ghostty's answers are out of date. Run `bun run values:ghostty` (see COMPATIBILITY.md).";

const build = hasGhostty ? execFileSync(GHOSTTY, ["+version"], { encoding: "utf8" }).split("\n")[0] : null;
const mayAnswer = build !== null && (anyBuild || build === release || (check && build === committed.readBy));

if (mayAnswer) {
  const answers = askGhostty();
  if (!check) writeFileSync(OUTPUT, `${JSON.stringify({ target, readBy: build, types: answers }, null, 1)}\n`);
  else if (!same(committed.target, target) || !same(committed.types, answers)) throw new Error(outdated);
  console.log(`${[...samples.values()].flat().length} samples of ${samples.size} types ${check ? "match" : "read by"} ${build}.`);
} else if (check) {
  const shape = (entries: [string, string[], string[]][]) => entries.map(([type, options, values]) => [type, options, [...values].sort()]);
  const expected = shape([...samples].map(([type, values]) => [type, byType.get(type)!, values]));
  const actual = shape(Object.entries(committed.types).map(([type, entry]) => [type, entry.options, [...entry.accepted, ...entry.rejected]]));
  if (!same(committed.target, target) || !same(actual, expected)) throw new Error(outdated);
  const reason = build ? `This is ${build}` : "Ghostty isn't installed here";
  console.log(`Options, types and samples match ${target.version}. ${reason}, so the answers weren't checked again.`);
} else {
  throw new Error(`${build ? `This is ${build}` : "There is no Ghostty here"}. Set GHOSTTY_BIN to ${release}, or pass --any-build (see COMPATIBILITY.md).`);
}
