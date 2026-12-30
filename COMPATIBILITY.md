# Spectre and Ghostty compatibility

Spectre treats Ghostty—not Spectre's UI, preview, or local schema—as the final authority for configuration behavior. This document defines what the project means when it says a Spectre release is compatible with Ghostty.

## Current compatibility snapshot

| Spectre release line | Verified Ghostty stable release | Public config option IDs | Last verified |
| --- | --- | ---: | --- |
| `0.10.x` | [`1.4.0`](https://ghostty.org/docs/install/release-notes/1-4-0) | 213 | 2026-12-30 |

The machine-readable source for this row is [`compatibility.json`](compatibility.json). The stable schema is pinned to Ghostty's immutable [`v1.4.0` Config.zig snapshot](https://github.com/ghostty-org/ghostty/blob/v1.4.0/src/config/Config.zig). Spectre's 213 local option IDs match that stable source snapshot. The [official configuration reference](https://ghostty.org/docs/config/reference) follows Ghostty's development branch. On the verification date it listed all 213, plus `window-close-tab-focus` from the unreleased 1.5.0, so the tagged source is the authority for this release.

**This is a stable target, not a blanket minimum-version claim.** A config using only older options may work with an older Ghostty release. The editor's Ghostty version selector (persisted, defaulting to the stable target above) marks options newer than the selected release, can hide them from navigation and search, and exports and shared links warn about them explicitly instead of failing silently.

## What is covered

| Surface | Compatibility commitment |
| --- | --- |
| Option names | Every public option field in the pinned stable `Config.zig` is represented in Spectre. The scheduled/manual schema-drift workflow also checks the live official reference for added or removed option IDs. |
| Option metadata | Types, defaults, repeatability, platform notes, valid values, and `sinceVersion` metadata are reviewed against official docs and source. Option-ID parity is automated; accepted values are compared with Ghostty on samples of every type; other metadata is reviewed by hand. |
| Import | Spectre parses Ghostty's `key = value` format into its structured model, including repeatable known values. For an unknown key, Spectre retains only its last value as a normalized string. Repeated unknown values, comments, ordering, and original quoting are not preserved. This is best-effort forward compatibility, not a lossless parser. |
| Export | Spectre emits every value the user set, in Ghostty's text format, including values equal to Ghostty's default; options nobody set are left out. The header names Spectre's schema target and warns when unknown options are present; it does not certify those options for the target release. Ghostty remains the runtime validator, especially for filesystem paths, installed fonts, platform-specific behavior, commands, shaders, and values whose validity depends on the host system. |
| Share URLs | New links include a sanitized, human-readable path slug plus the compressed config payload. The slug is descriptive only; the validated payload remains authoritative. Legacy query-only links remain supported, and share routes are marked `noindex`. Shared payloads accept only options known to the current Spectre schema, so share URLs are not a lossless transport for future or nightly Ghostty options. Links with a usable configuration or theme show an amber notice counting settings skipped by validation; only real Ghostty option names are displayed, and other keys are counted, never shown. |
| Default keybinds | Keybind rows note which of Ghostty's default keybinds they change on macOS and Linux. The default tables are generated from the pinned stable `Config.zig` (`Keybinds.init`, evaluated per platform) into `src/data/ghostty-default-keybinds.ts`. Windows and other platforms are not modeled. |
| Built-in theme names | `src/data/ghostty-builtin-themes.ts` lists the themes bundled with the pinned release (the `iterm2_themes` dependency in its `build.zig.zon`). Curated presets may only reference these names. |
| Themes | Applying a theme on the themes page writes its colors as Ghostty color and palette options. The page and the preview read `public/ghostty-themes.json`, generated together with the names above, so they show the themes and colors of the pinned release. |
| Browser preview | The preview is a focused visual aid, not a native Ghostty runtime. See [Preview scope](#preview-scope). |

## Preview scope

Spectre currently uses [`ghostty-web@0.4.0`](https://github.com/coder/ghostty-web/tree/v0.4.0) (`v0.4.0`), whose Ghostty submodule points to a separate [Ghostty source snapshot](https://github.com/ghostty-org/ghostty/commit/5714ed07a1012573261b7b7e3ed2add9c1504496). That preview engine is versioned independently from Ghostty's stable desktop release.

[libghostty-vt 1.0.0](https://mitchellh.com/writing/libghostty-1-0) shipped on 2026-11-06 with a stable C ABI and official WebAssembly builds. `ghostty-web@0.4.0` bundles a pre-1.0 build with a different API, so the preview stays on `ghostty-web` until it releases a version built on libghostty-vt 1.0.

The browser preview shows these settings, which the editor marks "In preview". Any other setting says "Not in preview" once you change it.

- font family and font size, with Ghostty's own JetBrains Mono as the default and the backup
- the fonts of bold, italic and bold italic text, whether `font-style-*` turns one of them off, whether Ghostty makes up a style a font lacks, `font-feature`, `font-codepoint-map`, and ligatures, with `font-shaping-break`
- foreground, background, cursor, selection, search and bold colors, and all 256 palette colors, set directly or by a built-in `theme`
- the extended palette Ghostty generates with `palette-generate` and `palette-harmonious`
- opacity of the background, of cells with a background of their own, of the cursor and of faint text, and minimum contrast
- cursor style and cursor blinking
- a background image, with its opacity, position, fit and repeating, and the blur behind a see-through window, with the glass of macOS
- the `adjust-*` settings except `adjust-icon-height`: the width and height of a cell, the baseline, the position and thickness of underlines, strikethroughs and overlines, the thickness of box lines, and the thickness and height of the cursor
- window padding, how it is balanced and which color it has
- the window's decorations, title, subtitle, title font and theme, the colors of its title bar with the `ghostty` theme, and the title bar styles of macOS and of GTK, with the macOS window buttons and folder icon
- with a second tab: whether GTK shows the tab bar, where it is, how wide its tabs are and which side their close button is on
- with a split: the line between the two, and how the one that isn't in use is dimmed
- the scrollbar, the macOS drag handle when it always shows, and the label with a new size

Ghostty's engine decides what is in each cell, and Spectre draws the cells, following the colors, sizes and shapes in Ghostty's own renderer. Some mappings are still approximate. For example, the cursor blinks unless `cursor-style-blink` is off, or unset on a device that asks for reduced motion. A see-through window has a sample desktop behind it, not yours. How strong a blur looks on macOS, and the colors of its glass, are matched to screenshots of Ghostty on macOS 27 with the Liquid Glass slider at its default. The glass doesn't bend light at its edges, though. On Linux only some desktops blur at all, and how much differs. A page can't open files on your computer, so a sample picture of 360 by 240 pixels stands in for `background-image`, also when Ghostty wouldn't find or read the file. As in Ghostty, it doesn't show with the glass of macOS. Colors you don't set use Ghostty's defaults. Firefox ignores font features on a canvas, so of `font-feature` the preview only shows there that `calt` or `liga` is off, by leaving out their ligatures. One that a font makes with both counts as one of `calt`. `minimum-contrast` is worked out in sRGB, while Ghostty uses Display P3 on macOS, so a color very close to the limit can go the other way. A browser doesn't say where a font puts its underline and strikethrough, so they are drawn where JetBrains Mono has them, and `adjust-*` changes start from there. With three or more `adjust-*` settings, Ghostty may apply percentages in another order, which can move a line a little. A style with a name, such as `font-style = Medium`, isn't previewed: a browser can't always tell whether a font has it. Of the `font-style` settings, only `false` is, for bold, italic and bold italic text. Styles a font lacks are slanted or thickened by the browser, which can look a little different. The preview's copy of JetBrains Mono, from Google Fonts, has ligatures but no alternate characters such as `zero` or `ss01`. Ligatures that would reach over a space aren't drawn, and neither are any in a font that isn't monospaced. In a browser that hides canvas pixels from pages, such as Tor Browser, there are no ligatures, `font-synthetic-style` can't turn off a style that the browser makes up, a font without a bold or italic style isn't passed over as Ghostty does, and a `font-codepoint-map` font with Chinese, Japanese or Korean characters can be drawn at another size. Blocks and box lines are always drawn as shapes, also when `font-codepoint-map` gives them a font. A font's line gap, which few monospaced fonts have, isn't added to the row height. Text, padding and the default font size follow the system chosen under the preview, at a display scale of 100% on Linux. Font sizes under 4 are previewed as 4, and sizes over 255 as 255.

The window is drawn to look like Ghostty's, with the sizes and colors of macOS 27 and of libadwaita. Nothing in it can be used. It is always in front and not maximized. It has one tab and one terminal, unless you turn on Tabs or Split under the preview. The split is always below. Ghostty shows the scrollbar while you scroll, and the preview while you point at the terminal, as if there were more text above. The label with the size also shows when you change a setting for it, which it doesn't in Ghostty. The glass of the tabs on macOS is close, not the same, and their ⌘ numbers don't follow your keybinds. The folder beside the title is there on macOS because Ghostty shows it once your shell reports the folder it is in, also in the default title bar, although its documentation says only the native one has it. On Linux it is the window of a GNOME desktop: the title bar that another desktop draws for `window-decoration = server` looks different on each, so the preview has a plain one. A browser says whether your system is dark, but not whether you asked for light or have no preference, so a light system counts as no preference there. Icons and the fonts of the system are close, not the same. `window-padding-color = extend` and `extend-always` look alike in the sample. `macos-window-shadow` and `window-colorspace` aren't previewed.

It does **not** claim pixel-for-pixel parity with native Ghostty. In particular, it does not reproduce compositor behavior, platform integrations, shell integration, clipboard policy, keybindings, commands, notifications, quick terminal behavior, custom shaders, installed-font availability, or every renderer-specific setting.

Always validate a final exported config with the Ghostty version and platform where it will run.

## Version behavior

### Ghostty 1.4.0

This is the verified stable target for Spectre `0.10.x`. Option IDs are checked against the immutable release source. Ghostty 1.4.0 adds 11 options and renames one, and it changes how three existing settings behave. Spectre handles them like this:

- **`scrollback-limit` is now `scrollback-limit-bytes`.** Ghostty still accepts the old key. Imports, share links and saved settings are read as the new key, and an export for a target before 1.4 writes the old key. The default rose from 10 MB to 50 MB.
- **`copy-on-select`** takes `none`, `primary`, `clipboard` and `both`. `true` and `false` are still accepted but superseded, and `clipboard` no longer also fills the selection clipboard. Ghostty's default is `primary` on Linux and `none` elsewhere (it was `true` on macOS and Linux in 1.3), so Spectre's default is "Ghostty default", which exports nothing, and every explicit choice is exported.
- **`window-padding-balance`** is now an enum (`false`, `true`, `equal`); `equal` needs 1.4. Saved settings and older share links that hold a boolean are read as the matching value.
- **Values newer than the target** are labelled with their release in the editor, left out when newer options are hidden, and named in the export warning, the same as newer options.
- **Default keybinds** are regenerated from v1.4.0. On Linux, `ctrl+shift+page_up` and `ctrl+shift+page_down` now move the tab, and `jump_to_prompt` moved to `ctrl+shift+arrow_up` and `ctrl+shift+arrow_down`. Keybind actions `move_tab_to_new_window`, `prompt_window_title`, `set_window_title` and `open_config:new_window` are recognized.
- **Built-in themes** gain 356 names; for an older target they are marked "Needs 1.4", and the export warning names any in use.
- **Colors** accept every form Ghostty 1.4.0 reads: `#rgb`, `#rrggbb`, 9 and 12 digit hex, bare `rgb` and `rrggbb`, `rgb:RR/GG/BB` (1 to 4 hex digits per channel), `rgbi:` fractions, and X11 names. In the editor only spaces and tabs around a color are ignored, as in Ghostty; an import still trims the whole line first. The forms added in 1.4.0 (`rgb:`, `rgbi:` and the longer hex) are named in the export warning for an older target. The preview, swatches, palette buttons and theme cards show them as `#rrggbb`. `bold-color` takes the same forms, or `bright`, and is checked and covered by the export warning too.
- **`vt-window-resize-allowed` and `vt-xt-checksum-report`** are treated as sensitive when turned on, because they let a program move the window or read the screen back.

Known limits: default values and default keybind notes describe 1.4.0 even when an older target is selected. Spectre cannot represent the word `unlimited` for the two byte limits; an import says so instead of calling it a bad number, and does the same for `inf`, `nan` and hexadecimal in decimal options. `command-palette-entry = clear` and `~` expansion in `theme` paths are new in 1.4.0 and are not flagged for an older target, and a share link's banner counts newer options but not newer values.

### Ghostty 1.3.1

Ghostty 1.3.1 introduced [`progress-style`](https://ghostty.org/docs/install/release-notes/1-3-1), which Spectre marks at the patch-level version where it first appears.

### Older Ghostty releases

Pick the installed release in the editor's Ghostty version selector (sidebar on desktop, category bar on mobile). Options it does not support are badged with their introducing release, can be hidden from navigation, search, and option lists with visible counts, and exports name them in a warning comment. Shared links flag them against the viewer's selected target. Filtering is advisory: it never deletes settings. Availability metadata (`sinceVersion`, absent meaning the 1.0 baseline) is audited against upstream `Config.zig` history; see `scripts/audit-ghostty-version-availability.ts`.

### Newer stable or nightly builds

Existing options usually continue to work, but compatibility is unverified until Spectre advances its stable target. For an unknown option, a local import/export can retain and re-emit only the last normalized value on a best-effort basis, with an explicit warning in generated output. The option will not gain an editor control or pass through a share URL until Spectre's schema is updated.

## How compatibility is verified

`bun run schema:check` performs two independent checks:

1. compares local option IDs with the moving official Ghostty config reference, catching upstream additions and removals;
2. verifies that the declared release tag and immutable commit contain the same `Config.zig`, then compares its public option IDs with the local schema.

The website can trail a Ghostty release by weeks. When the site lacks exactly the options the stable release line added or renamed, and otherwise lists only old names that line replaced, the first check reports `REFERENCE BEHIND GHOSTTY <version>` and passes with a warning. It can also run ahead, because it follows Ghostty's main branch. When the only differences are options the site dates to a release newer than the target that Ghostty hasn't tagged yet, the first check reports `REFERENCE AHEAD OF GHOSTTY <version>` and passes with a warning; once that release is tagged it fails, because the target has to move. Any other difference, such as an older option missing from the site or an option Spectre lacks that states no release, still fails. The second check is the authority for the stable target and always fails on a mismatch.

`bun run keybinds:defaults --check` re-generates the default keybind tables from the pinned `Config.zig` and fails if the committed tables differ; the evaluator rejects any construct it does not recognize instead of guessing. Run `bun run keybinds:defaults` to regenerate after changing the pinned commit.

`bun run themes:builtin --check` does the same for the built-in theme names, and `bun run colors:x11 --check` for the X11 color names and values in `rgb.txt`.

`bun run values:ghostty` checks values. It reads every option's type from the pinned `Config.zig`, has an installed Ghostty judge a set of sample values for each type, and records the answers in `src/data/ghostty-value-verdicts.json`. A unit test compares them with what Spectre's import accepts. The samples where the two still differ are listed in `src/data/ghostty-value-mismatches.txt`, and the test fails when that list grows or holds one that has been fixed. A type without samples stops the script, so a new Ghostty release can't add one unnoticed. Only the pinned release may answer, unless `--any-build` is passed; `GHOSTTY_BIN` picks the executable, and the file names the build that answered. The current answers come from a 1.4.1 development build, after comparing the code that reads values with 1.4.0. The two differ on one kind of sample: 1.4.0 still accepts a `command` that is empty after `shell:` or `direct:`, which Spectre rejects. With no Ghostty, or with a build other than the release and the one that answered, `--check` only confirms that the options, types and samples are current.

The weekly [Ghostty Schema Drift workflow](.github/workflows/schema-drift.yml) runs all five commands, each one even when an earlier one fails. Full compatibility updates also require maintainers to:

1. review Ghostty release notes and source changes;
2. update option types, defaults, values, platform restrictions, and availability metadata where needed;
3. add focused import, export, validation, sharing, or preview tests for changed behavior;
4. run lint, typecheck, unit tests, production build, schema checks, and browser tests;
5. update `compatibility.json`, this document, and `CHANGELOG.md` in the same pull request.

A passing option-ID check does not replace metadata or behavioral review.

## Reporting a mismatch

First confirm the behavior with the current stable Ghostty release. If Spectre accepts, rejects, imports, exports, or previews a value differently from Ghostty, open a focused [issue](https://github.com/imrajyavardhan12/spectre-ghostty-config/issues) containing:

- Spectre and Ghostty versions
- operating system and desktop environment where relevant
- the smallest config snippet that reproduces the mismatch
- Ghostty's warning/error output or a link to the authoritative upstream documentation

For general Ghostty behavior or installation support, use the channels listed in [SUPPORT.md](SUPPORT.md).
