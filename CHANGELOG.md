# Changelog

All notable changes to Spectre will be documented in this file.

Spectre tracks two versions:

- **Spectre app version** from `package.json`.
- **Ghostty compatibility target** recorded in `compatibility.json` and documented in `COMPATIBILITY.md`.

Ghostty configuration changes should be traceable to the official Ghostty docs or source code.

## Unreleased

### Fixed

- In Firefox, the preview leaves out ligatures when `font-feature` turns off `calt` or `liga`. It used to draw them anyway, because Firefox ignores the font features of a canvas. Other features still don't show there, and the note beside the setting says so.
- What you type or choose while a page is still loading is kept. On a slow connection, the settings, the theme search and the version chips on the landing page lost it once the page's scripts arrived. A value you saved before still wins over text typed before it showed.

## [0.10.1] - 2026-12-30

### Security

- Next.js is updated to 16.5.3, for the vulnerabilities published for the earlier versions.

### Fixed

- The preview's macOS window now looks like Ghostty's own, compared side by side on macOS 27:
  - `background-blur` was more than twice as strong as in Ghostty, and the glass was too light and too blurred.
  - The folder beside the title, which `macos-titlebar-proxy-icon` hides, only showed in a native title bar. Ghostty has it in the default one too.
  - The title is dimmer, the tabs have macOS's glass and the button that adds one, and the window's buttons have its shading.
  - The scrollbar is a little brighter on a dark background and stays clear of the window's round corner, and the drag handle is a pixel lower.
- `font-size`, `quit-after-last-window-closed` and `quick-terminal-autohide` show the default of the system chosen under the preview. They always showed the one of macOS, so on Linux the first step down from the font size made the text bigger.
- The preview works in a browser that refuses to let pages read canvas pixels. It used to say that it couldn't start.
- An export for Ghostty 1.2 or older names the two glass values of `background-blur`, which those releases can't read, with the other values that are too new.

### Changed

- `background-blur` suggests macOS's two kinds of glass, `macos-glass-regular` and `macos-glass-clear`. You had to know their names before.
- The icon in the browser tab and on an iPhone or iPad home screen is the green ghost from the app. It was an older purple one.

## [0.10.0] - 2026-12-29

### Added

- The preview shows the window around the terminal, as Ghostty draws it on macOS or on Linux with GNOME. A switch under the preview chooses between the two, and the browser remembers it.
- The preview shows 17 more settings: `window-padding-x`, `window-padding-y`, `window-padding-balance`, `window-padding-color`, `window-theme`, `window-decoration`, `window-titlebar-background`, `window-titlebar-foreground`, `window-title-font-family`, `window-subtitle`, `title`, `macos-titlebar-style`, `macos-titlebar-proxy-icon`, `macos-window-buttons`, `gtk-titlebar`, `gtk-titlebar-style` and `gtk-toolbar-style`.
- Two switches under the preview add a second tab and a split to its window. The browser remembers them.
- The preview shows 12 settings for tabs, splits, the scrollbar and the size label: `window-show-tab-bar`, `gtk-tabs-location`, `gtk-tabs-inverted`, `gtk-wide-tabs`, `unfocused-split-opacity`, `unfocused-split-fill`, `split-divider-color`, `drag-handle`, `scrollbar`, `resize-overlay`, `resize-overlay-position` and `resize-overlay-duration`.
- The preview shows `background-image` with its opacity, position, fit and repeating, on a sample picture, and `background-blur`, with macOS's glass. A see-through window has a sample desktop behind it.
- The preview's sample ends with a status bar, which shows what `window-padding-color` does.

### Changed

- The title in the preview's window has the color Ghostty gives it, also where that is hard to read against the background. The size of the terminal in rows and columns moved from the title bar to the line under the preview.
- On a narrow screen, the preview's sample leaves out the logo before the details beside it.

### Fixed

- The preview draws text and padding at the size Ghostty has on Linux, where a point is a third larger, and starts from its default font size there, 12. It used the sizes of macOS everywhere.
- A `font-family` such as `monospace` or `serif` is previewed as Ghostty's own font for macOS, where Ghostty finds no font by that name. On Linux it still stands for a font of the system.
- `scrollbar` is no longer marked as a macOS setting. Ghostty has it on Linux too.

## [0.9.0] - 2026-12-28

### Added

- The preview shows 12 more settings: `cursor-text`, `cursor-opacity`, `bold-color`, `faint-opacity`, `minimum-contrast`, `background-opacity-cells`, the four search colors, `palette-generate` and `palette-harmonious`. It also shows colors 16 to 255 of `palette`, and the hollow block cursor.
- The preview shows 12 `adjust-*` settings: the width and height of a cell, the baseline, the position and thickness of underlines, strikethroughs and overlines, the thickness of box lines, and the thickness and height of the cursor.
- The preview shows 10 font settings: the family of bold, italic and bold italic text, whether `font-style-*` turns one of them off, `font-synthetic-style`, `font-feature`, `font-codepoint-map` and `font-shaping-break`. It also draws ligatures, as Ghostty does.
- The preview's sample has bold italic text, ligatures, an overline, the extended palette, search matches, text on a background color, and text under the cursor.

### Changed

- Spectre draws the preview's terminal itself. Ghostty's engine still works out every character and color. Rows are sized the way Ghostty sizes them, blocks and lines join up without gaps, and an edit shows at once instead of after a pause. When the sample doesn't fit, it leaves lines out, the palette last, instead of scrolling. Text in the preview can no longer be selected, which used to replace what was on the clipboard.

### Fixed

- The preview draws with JetBrains Mono, Ghostty's own font, when no font is set, and falls back to it for a font that isn't installed. It used the browser's default monospace font, often Courier.
- `cell-foreground` and `cell-background` take the colors of each cell in the preview, not the window's.
- The palette editor shows Ghostty's own colors where none is set. It showed another palette, with `#cc0000` as red instead of `#cc6666`.
- Italic text in the preview uses JetBrains Mono's own italics instead of slanted regular text.
- An empty `font-family` value drops the fonts before it in the preview, as it does in Ghostty.
- A `font-family` whose name CSS reserves, such as `default`, no longer keeps the preview from using its fonts.
- The palette editor stores a typed color only once it is one Ghostty reads, and says why until then. It saved half-typed colors such as `#ff00`. Clearing the text goes back to the default color. Colors saved or shared that way are dropped, as Ghostty skips them.
- The palette editor's buttons and fields have names for screen readers.
- The font size warning gives Ghostty's own limits, 1 and 255, instead of 4 and 128, and says that they apply when Ghostty reloads the config. `quick-terminal-animation-duration` no longer warns below 0 and above 10, because Ghostty has no such limits.

## [0.8.0] - 2026-12-27

### Added

- The keybind action picker lists the search actions, `scroll_to_row`, `toggle_readonly`, `prompt_tab_title`, `set_tab_title` and `set_surface_title`. Imports no longer call them unverified.
- Settings the preview can show are marked "In preview" in the editor, and any other setting says "Not in preview" once you change it.
- The preview's sample text includes selected text, so the selection colors show without selecting any.

### Changed

- The themes page and the preview load Ghostty's built-in themes from one file that Spectre serves itself, instead of fetching the list and each theme from GitHub. All 819 themes are there at once, so there is no "Load all themes" step, GitHub's rate limit can't break the page, and a search or filter covers every theme straight away. The page lists the themes of the Ghostty release Spectre targets, not ones added to the collection since.
- The Content-Security-Policy allows only Spectre's own site. GitHub's hosts, the Vercel hosts, `blob:` scripts and workers, and `data:` fonts are gone, because nothing uses them now.

### Fixed

- Featured on the themes page shows all twelve themes. Five of them had names that aren't in the collection, so they never appeared. The landing page and the `theme` field also suggested `Tokyo Night`, which Ghostty calls `TokyoNight`.
- The preview shows a light and dark pair with quoted names (`light:"Dracula",dark:"Nord"`), and the export warning checks the themes in one. The preview also shows a theme whose name differs only by case (`dracula`) and gives Ghostty's own spelling, and says when a theme isn't one of Ghostty's built-in ones, instead of that it couldn't be loaded.
- `window-padding-x` and `window-padding-y` are checked for one whole number or two separated by a comma on import, in share links and in the editor, which shows an inline error. Their descriptions now say points instead of "pixels or percentage", which Ghostty doesn't accept. A saved value Ghostty can't read, such as `10%`, is cleared when it loads and skipped in a share link; Ghostty was already using its own default for it. Padding from an older preset, which Spectre stored as a number, still loads, and a share link that holds one no longer skips it.
- Keybinds are checked the way Ghostty reads them. Imports no longer drop valid ones, such as `close_tab:other`, `new_split` without a direction, `copy_to_clipboard:plain`, `write_screen_file:copy,html`, `catch_all`, and keys like `copy`, `browser_back`, `kp_1` and `numpad_page_up`. Ones Ghostty rejects now show an error instead of passing: key names it doesn't have (`esc`, `return`, `pageup`), spaces around `+` and `=`, and parameters it can't read, such as `goto_tab:-1` or `resize_split:up`.
- The action picker no longer offers `copy_to_clipboard:text`, `cursor_key`, or `set_window_title` without a title, which Ghostty rejects. A saved or shared `copy_to_clipboard:text` becomes `copy_to_clipboard:plain`.
- The keybind action picker works with the keyboard after you choose an action that takes a parameter. The arrow keys now move through its options, a typed value goes into the field, and Enter presses Back and Add. Before, Enter on Back picked an option instead. Screen readers now hear which action is chosen, and the picker fits on a phone instead of running off its right edge.
- A share link keeps a keybind on the `=` key (`==new_tab`), and the editor shows its key and action correctly.
- The keybind editor shows what is wrong as text under the keybind, not only in a tooltip, and suggests the right key name for ones such as `esc`. A keybind with a key, spacing or parameter Ghostty rejects no longer counts as overriding another one.
- Text settings are checked the way Ghostty reads them, on import, in share links and in the editor, which says what to use instead: the `adjust-*` settings, `font-variation`, `quick-terminal-size`, `background-blur`, `bold-color`, `theme` pairs, `key-remap`, `env`, `input`, codepoint maps, command palette entries, and lists of flags such as `shell-integration-features`. Spectre used to accept any text there, and Ghostty rejected the line. A saved value Ghostty can't read is cleared when it loads and skipped in a share link. In a setting that takes several lines, a bad line stays, and the editor marks it.
- A command palette entry can't leave out the parameter of an action such as `copy_to_clipboard` or `close_tab`, as a keybind can, and Spectre now says so.
- A duration can't have a space between its number and unit (`5 s`). Saved and shared ones lose the space.
- A number too large for Ghostty, which reads it as infinity, and a `mouse-scroll-multiplier` with separate values are reported as valid but not supported by Spectre, instead of invalid, in every form Ghostty reads.
- `link` no longer suggests a value, because Ghostty can't read the option yet.
- The preview's cursor blinks when `cursor-style-blink` isn't set, as Ghostty's does. It stays steady on a device that asks for reduced motion.
- The title and size at the top of the preview are readable whatever the theme's colors. They were too faint in 340 of the 819 built-in themes, including most light ones.

### Security

- The security notice now flags a command palette entry that types a command when there is a space around the action's name (`action:text :`). Ghostty accepts the space, and the notice used to miss it. An entry that types a command with `cursor_key` is flagged too. The editor and imports reject that action, because it can crash Ghostty.

## [0.7.3] - 2026-12-25

### Added

- Import review warns when a config runs programs or changes security settings, and lists those values before you confirm, as the shared-config page already did.
- The security notice, in the import review and on the shared-config page, also covers keybinds and command palette entries that type a command into the terminal, `enquiry-response`, `clipboard-codepoint-map` entries that could put a command into copied text, themes loaded from a file, `macos-shortcuts = allow`, and `macos-auto-secure-input = false`. Each entry says what it does. `clipboard-write = allow` is no longer listed, because it is Ghostty's default.
- The security notice, the shared-config listing and the import review write out invisible characters that change text direction, so a value can't read as something else. A long value says how many characters are not shown.
- `title-report = true` is listed as a security setting in the import review and on the shared-config page, because it lets a program read the window title back as input. Ghostty turns it off by default.
- `confirm-close-surface = always`, the two other non-native `fullscreen` modes, and `macos-icon = custom` can be chosen in the editor. Imports used to reject them.

### Changed

- A setting you choose stays in your config until you reset it, even when it matches Ghostty's default. Defaults change between Ghostty releases and differ between macOS and Linux, so an explicit choice is now always exported and shared. The editor counts these settings as "configured" instead of "modified".

### Security

- Next.js is updated to 16.4.6, and `sharp` and `postcss` with it, for the vulnerabilities published for the earlier versions.

### Fixed

- A dialog or side sheet reopened right after closing it no longer comes back under its own dark overlay, where a click closed it instead of reaching it.
- Dialogs, side sheets, menus and tooltips open and close without moving when your system asks for reduced motion. Loading spinners and page scrolling respect it too.
- Closing the search palette or the editor's preview sheet puts keyboard focus back where it was. Choosing an option in the palette moves focus to that option. Docking or collapsing the preview pane keeps focus with it.
- The search shortcut does nothing while another dialog is open, instead of opening the palette on top of it.
- `background-opacity` fades only the background in the preview. It used to fade the text too, which Ghostty keeps at full strength.
- With no colors set, the preview shows Ghostty's own default colors. It used to show Tokyo Night's.
- The preview no longer restarts when you change a setting it doesn't show, such as a keybind.
- The preview draws black text as black instead of light gray, and understands `cell-foreground` and `cell-background` for the cursor and selection.
- The editor's config pane updates when you change the target Ghostty version, instead of showing the old version's warnings until the next edit.
- Undo and redo restore the name of the applied theme along with its colors, so the `# Theme:` line in the exported file and in a share link matches them.
- A value in double quotes that also holds a Unicode line separator keeps its quotes on export.
- Settings no longer vanish from an import, export or share link because Spectre had the wrong Ghostty default. `clipboard-write = ask` was dropped, which left Ghostty allowing every clipboard write. Also affected: `title-report = true`, `custom-shader-animation = false`, `window-position-x` and `window-position-y` at 0, `macos-option-as-alt = false`, `auto-update = off`, `auto-update-channel = stable`, `alpha-blending = native`, and the Linux cgroup limits at 0. A setting dropped by an earlier version can't be recovered: import your config again, or set it again.
- Options Ghostty leaves unset say so instead of showing a made-up default, and defaults that depend on the platform name each one (font size is 13 on macOS and 12 elsewhere).
- Clearing a number field no longer sets it to 0.
- Imports accept more of what Ghostty accepts: older spellings such as `window-decoration = false`, `gtk-single-instance = desktop` and `macos-dock-drop-behavior = window`, `1` and `0` for `cursor-style-blink`, and numbers written like `1_000`.
- The editor refuses more values that Ghostty rejects: fractions and out-of-range numbers in whole-number options, and a stray backslash in `selection-word-chars`. Settings and share links from an earlier version are corrected when they load; a number the option can't hold, such as -1 for a byte limit, goes back to Ghostty's default, which Ghostty was already using.
- `gtk-tabs-location` offers Left and Right only for a Ghostty target before 1.2, which removed them. Imports and exports that still use them say so.
- A value that starts or ends with a tab, or is wrapped in double quotes, is quoted on export so Ghostty reads it unchanged.
- `window-save-state = default` is exported as written instead of as an empty line, and the default shown for `selection-word-chars` is one Ghostty accepts.
- The weekly Ghostty drift check no longer fails when ghostty.org lists an option from a Ghostty release that isn't out yet (`window-close-tab-focus`, due in 1.5.0). It warns and names the option, then fails once that release is tagged, when Spectre's target has to move.
- In development, saving a preview file no longer leaves the terminal preview blank until a reload. The preview now creates its terminal again whenever React re-runs its effects while keeping its state.
- Copy and Share in the editor's config pane say so when the browser refuses the clipboard, instead of doing nothing. Copy points to the text below to select by hand, and a slow copy that finishes late no longer overwrites the result of a newer one, there or on the shared-config page.
- Export in the header and Download on the shared-config page keep the file available while the save starts, as the config pane's Download already did; some mobile browsers could cancel it. Export also starts at once instead of after a short delay.

## [0.7.2] - 2026-12-01

### Fixed

- X11 color names are painted with the value Ghostty gives them. Swatches, the preview window, palette entries, the icon preview and theme cards used to hand the name to CSS, which shows nothing for names it lacks (`dark slate gray`, `gray50`, `light goldenrod`) and a different color for names it defines differently (`green`, `gray`, `maroon`, `purple`). The color picker now opens on a named color's value instead of black. The names and values are generated from Ghostty's `rgb.txt` at the pinned release (`bun run colors:x11`).
- The weekly Ghostty drift check no longer fails while ghostty.org hasn't published the stable release's new and renamed options yet; it warns and names them instead. Any other difference still fails, and the keybind, theme and X11 color checks now run even when an earlier check fails, so one failure can't hide the others.

## [0.7.1] - 2026-11-01

### Added

- Color values accept the forms Ghostty 1.4.0 added: `rgb:RR/GG/BB`, `rgbi:` fractions, and 9 and 12 digit hex such as `#fff000fff`. They work in color options, palette entries, imports and share links, show in swatches and the preview, and an export for an older Ghostty names them in its warning.

### Changed

- In the editor, only spaces and tabs around a color are ignored, as in Ghostty; a form feed or a no-break space makes it invalid instead of being silently trimmed. An import still trims every kind of whitespace around a whole line. Color names are matched with ASCII case folding, so a name written with a Kelvin sign is no longer accepted, and a list of icon colors rejects an entry made only of spaces (`red, ,blue`), as Ghostty does.

## [0.7.0] - 2026-10-29

### Added

- Ghostty 1.4.0 is the new stable target, with all 213 of its options. New: `scrollback-limit-lines`, `scrollback-compression`, `vt-window-resize-allowed`, `vt-xt-checksum-report`, `vt-xt-checksum-extension`, `link-osc8`, `middle-click-action`, `clipboard-write-limit-bytes`, `drag-handle`, `gtk-tabs-inverted` and `gtk-horizontal-tab-scroll`. The keybind actions `move_tab_to_new_window`, `prompt_window_title`, `set_window_title` and `open_config:new_window` are recognized.
- `scrollback-limit-lines` is checked for a whole number or `unlimited` on import, in share links and in the editor, which shows an inline error.
- The 356 built-in themes Ghostty 1.4.0 added appear in the theme picker. For an older target they are marked "Needs 1.4", left out when newer options are hidden, and named in the export warning.
- Values newer than the target Ghostty version are handled like newer options: labelled with their release in the editor, left out when newer options are hidden, and named in the export warning (for example `copy-on-select = both` on a 1.3 target).

### Changed

- `scrollback-limit` is now `scrollback-limit-bytes`, as in Ghostty 1.4.0, and its default is 50 MB. Configs, share links and saved settings that use the old key are read as the new one, and an export for a target before 1.4 still writes `scrollback-limit`. A value equal to 50 MB is kept and exported, since Ghostty 1.3 defaults to 10 MB.
- `copy-on-select` offers Ghostty default, None, Primary, Clipboard and Both, and exports every explicit choice, because Ghostty's default now depends on the platform (Primary on Linux, None elsewhere; it was `true` before). `true` and `false` stay valid, and show when a saved config uses them. Clipboard no longer also fills the selection clipboard, as in Ghostty 1.4.0.
- `window-padding-balance` is a choice of Off, On and Equal instead of a switch. Saved settings and older share links that hold a boolean keep working.
- The default keybind notes follow Ghostty 1.4.0: on Linux `ctrl+shift+page_up` and `ctrl+shift+page_down` move the tab and `jump_to_prompt` is on `ctrl+shift+arrow_up` and `ctrl+shift+arrow_down`.
- Turning on `vt-window-resize-allowed` or `vt-xt-checksum-report` is flagged in the import review and on shared links, as other settings that weaken what a program can do are.
- Settings whose choice labels didn't fit a segmented control (Extend Always, After First, When Unfocused, Background, Transparent, Auto Download, Raised Border) are shown as a select instead of being cut off.
- The Developer preset no longer sets a 50 MB scrollback, which is now Ghostty's default, and Server & Logs sets `scrollback-limit-bytes`.

## [0.6.1] - 2026-10-27

### Fixed

- The terminal preview no longer wraps its sample on narrow phones. Below 41 columns (a 360 px phone is 37) it shows a compact layout with the logo above the title, and it switches layouts if the pane is resized across that width.
- The search palette footer says how many of Ghostty's options can be searched ("200 of 202 options") instead of a count that disagreed with the header.

## [0.6.0] - 2026-10-25

### Changed

- Redesigned the whole app around a new set of design tokens and JetBrains Mono. Config lines, keys and font inputs now render in mono (the mono font variable pointed at a font that was never loaded, so they fell back to Inter). Buttons, inputs, switches, selects and badges follow the new component sheet, with a 2 px focus ring.
- Editor: a labeled header with a search field, modified count, undo and redo, Presets, Themes, Import and Export, and an overflow menu (docs, source, reset all). Tablets move Presets, Themes and Import into the menu, and phones get icon-only controls. The sidebar stays pinned with its own scroll, plus the version card.
- Options are grouped. Long categories show a jump bar with one chip per group (with a change dot), the highlighted chip follows as you scroll, and each group is a card of rows.
- Rows put the control beside the label when there is room and show the default after the description. Enums with 2 to 4 short choices are a segmented control, switches say On or Off, number inputs get −/+ steppers, and the reset button is visible whenever an option is modified instead of only on hover.
- The `theme` option has a searchable list of Ghostty's built-in themes, a typed custom value (`light:Dracula,dark:Nord`) and a link to the themes page. The custom macOS app icon builder now sits inside the App Icon row instead of a nested sheet.
- Color inputs open a picker (native color input, presets, Use default) beside a text field and keep what you type while it is valid. Suggestion chips are pills that show which are chosen, and validation errors say the value is not applied until fixed.
- The preview pane has Preview and Config tabs with Copy, Download and Share in the header, a config view with line numbers, the terminal's real grid size in the title bar, and a status line (Live, Loading, Unavailable). Loading and failure states are drawn on the app surface rather than the terminal colors, and a failure offers Retry and View config.
- The Preview and Config buttons are one floating pill. Phones get a bottom bar (Preview, Config, Export) that opens the pane in a bottom sheet, and tablets open it as a side drawer. The floating, minimizable preview window is gone.
- Search is a command palette (⌘K or Ctrl+K). Every word must match, exact key and name matches rank first, an empty query suggests options, and picking a result switches category, scrolls to the row and highlights it. It also runs Export, Import, Open presets and Browse themes. It is full screen on phones.
- Presets open in a centered dialog with search and All, Starter, Workflow and Aesthetic filters instead of a side sheet. Import review shows summary chips and red, amber and grey issue callouts.
- The themes page, share page, 404 and error pages share a new header and a terminal-style layout. Shared configs show numbered lines with "Runs a program" and "Needs 1.x" chips on the affected lines. The error page offers Try again and, when an error ID exists, a prefilled GitHub report link.
- The landing page is redesigned: a two-column hero with a mock of the editor that cycles five sample themes (pausing on hover, focus and reduced motion), four feature rows with small interactive demos (font size, keybind conflicts, version targeting, undo and share), a closing call to action listing the real presets, and a one-row footer with a styled Buy me a coffee button.
- The Content-Security-Policy no longer allows remote images (`img-src` is `'self' data:`), since the footer image that needed `cdn.buymeacoffee.com` is gone.

### Added

- Reset all asks for confirmation and lists every setting it will remove. The "N modified" chip in a category header resets just that category. Both show an Undo toast.
- Undo toasts for resets, imports ("Imported N settings · M lines skipped") and applied presets.

### Fixed

- The modified count and reset buttons now show on a first visit. Before, the first change threw while merging the empty saved state, so they only appeared after a reload.
- Suggestion chips on single-value options no longer build comma lists (`background-blur` could become `20,false`). Only the six flag-list options accept several chips, and removing the last flag chip resets the option.
- The global fade-in on `<main>` now stops under `prefers-reduced-motion`.
- "Try again" on the themes page re-fetches the theme list instead of reloading the page, and a whitespace-only search no longer counts as a search.
- Copy config on a shared link reports a clipboard failure instead of failing silently.

## [0.5.0] - 2026-10-16

### Changed

- Rewrote the landing page around what Spectre does today: the hero is a mock of the editor that cycles sample themes, followed by plain feature rows for the live preview, keybind conflict detection, version targeting (with selectable version chips), and undo, import review and share links. It adds a staggered intro, pointer tilt with glare, scroll reveals and typed terminal lines. "Buy me a coffee" moved to the footer.
- Updated dependencies: the Radix UI group (tooltip stays on 1.2), lucide-react, Playwright 1.64 (with `playwright-core` now an explicit dev dependency so it always matches `@axe-core/playwright`), axe-core 4.13, Vitest 5.0.3, Testing Library, and `@types/react`.
- Calmer settings column: empty repeatable options show just their input (no "No values configured" box), the repeatable hint appears only once values exist, the font-preview notice is a single quiet line instead of a banner, and Font Size now follows Font Family instead of the three style-specific font families.
- Preset cards now show exactly which Ghostty lines a preset writes, required fonts, and platforms, with an explicit Apply button instead of applying on any click.
- Rewrote the built-in presets so each one sets only values that differ from Ghostty's defaults, uses built-in Ghostty themes (including automatic light/dark pairs) instead of partial hand-copied colors, declares required fonts, and keeps Ghostty's default keybinds. New presets include tmux-style Leader Keys, Rosé Pine, and Catppuccin; per-terminal scrollback is now sized conservatively.

### Added

- The terminal preview now renders Ghostty's `theme` option, including `light:…,dark:…` pairs that follow your system appearance, with your explicit colors layered on top as in Ghostty. The exported config keeps the `theme` line instead of copied colors.
- On screens 1280 px and wider, the editor docks the live Ghostty preview and the generated config in a pane beside the settings. One click collapses it to the previous floating layout, and the choice is remembered.
- A CI quality gate for presets (valid values, no default-equal values, conflict-free keybinds, themes bundled with the target Ghostty release, declared fonts and platforms), and a generated list of Ghostty 1.3.1's built-in theme names, checked weekly for drift.

- Keybind rows now note which of Ghostty's default keybinds they replace, take over with a sequence, unbind, or clear, per platform (macOS and Linux). The defaults are generated from Ghostty 1.3.1's `Keybinds.init` source and checked weekly for drift.
- The keybind editor now flags rows that have no effect in Ghostty and names the row responsible: a later duplicate trigger, a key sequence that takes over the trigger, a sequence whose prefix is rebound, `unbind`, `keybind = clear`, or a key table reset. Resolution follows Ghostty 1.3's rules, including prefix-insensitive triggers, modifier aliases, case-folded characters, and 1.1.x key names.

### Fixed

- The intro, fade and scale animations now respect `prefers-reduced-motion` (they ignored it before), including the landing page's pulsing glow and cursor, and an end-to-end check now fails if the landing page animates for someone who prefers reduced motion.
- Share links now show an amber notice with the count of settings skipped by validation, naming up to three real Ghostty options, instead of silently omitting them. Keys that aren't Ghostty options are only counted, so a crafted link can't put its own text in the notice. Thanks to @pramitsingh0 for the first outside contribution.
- Opening the terminal preview no longer logs Content Security Policy errors: the preview loads Ghostty's WASM directly from the bundled file instead of first trying a blocked `data:` URL.
- Keybind notes no longer claim a row replaces a Ghostty default when it only omits the action's default parameter (`copy_to_clipboard` means `copy_to_clipboard:mixed`). The defaults (`copy_to_clipboard`, `new_split`, `close_tab`) are generated from Ghostty 1.3.1's `Binding.zig`.
- Presets are reachable on phones from a Presets chip at the start of the category bar (the header button is hidden on narrow screens).
- The terminal preview no longer takes keyboard focus when it refreshes. Previously, pausing while typing a setting with the preview open sent the rest of your typing into the preview.
- UI polish: the landing badge and release-notes link now follow the targeted Ghostty release (it still said 1.3.0), the hero sample uses a real built-in theme name, theme counts no longer claim "200+", the landing page no longer scrolls sideways on phones, the theme browser is centered on wide screens, the editor header spans the full width, and the floating Preview/View Config buttons no longer cover the last items on the page.
- Applying a preset is now a single undo step; previously one Undo left an empty config instead of the settings you had before.
- Keybind validation now matches Ghostty's case-sensitive parsing, so miscased modifiers, prefixes, key names, and actions (`Ctrl+a`, `ctrl+ENTER`, `ctrl+a=New_Tab`) are flagged with the correct spelling instead of being exported and rejected by Ghostty.
- Kept editor option cards within the viewport on narrow screens, where wide content such as the keybind editor was clipped.

## [0.4.0] - 2026-09-26

### Added

- Share links that set options which run programs (`command`, `initial-command`, `input`, `env`, `config-file`) or relax clipboard protections now show a security notice listing those values before you copy, download, or open the config.
- Added local undo and redo across editor mutations, with header buttons, keyboard shortcuts, and recovery from destructive actions.
- Added a Ghostty target-version selector to the editor sidebar, persisted across reloads, so filtering and warnings can follow the release installed where a config will run.
- Exported configs now name options that need a Ghostty release newer than the selected target instead of failing silently on older installations.
- Opening a share link flags payload options newer than the viewer's Ghostty target without dropping them.
- Marked editor options newer than the Ghostty target with an explicit requires-newer badge, and added a persisted hide-newer toggle that filters navigation, search, and option lists with visible counts.
- Added Playwright browser tests for the landing-to-editor path, import/export, config sharing, mobile navigation, preview recovery, theme-service recovery, and automated WCAG A/AA checks.
- Added focused unit coverage for theme loading concurrency, prioritization, and cancellation.
- Added focused unit coverage for Ghostty preview lifecycle and supersession races.
- Added a versioned Spectre ↔ Ghostty compatibility policy and machine-readable stable-source snapshot.
- Added sanitized, human-readable slugs to new share URLs while preserving legacy query-only links and keeping shared configurations out of search indexes.

### Changed

- Load the Ghostty terminal preview engine only when the preview opens, cutting first-load JavaScript on the editor by about 35% and on the theme browser by about 40%.
- Bounded, de-duplicated, and cancellable theme loading, with the latest search prioritized ahead of stale queued work.
- Kept canceled theme requests inside the six-request concurrency budget until they settle, with retry controls for individual download failures.
- Expanded the schema drift check to verify both the live Ghostty reference and the pinned stable `Config.zig` source snapshot.
- Generated config headers now identify Spectre's Ghostty schema target and warn when imported options fall outside it.
- Config file imports now open a review step before atomically replacing the current editor state.
- Import review now supports explicit partial replacement when known values are invalid.
- Unknown imported options are retained as visibly unverified strings, while unsafe or non-Ghostty-style option names are rejected before apply.
- Import review now preserves source order within repeatable options, explains scalar winners and reset-cleared values, and applies Ghostty's file-level quote normalization and path marker behavior.
- Structured imports now validate Ghostty palette and keybind syntax, retain future-compatible keybind actions as runtime-unverified, and disclose that referenced `config-file` paths are not read by Spectre.
- Browser imports now reject oversized, pathological, binary, and unreadable files locally, and stale asynchronous selections can no longer publish the wrong review or error.
- Switched Dependabot to its Bun ecosystem so dependency updates include the committed `bun.lock` file.
- Declared the repository's Bun package-manager version in `package.json` for consistent local and CI tooling.
- Removed the unusable Prettier script; formatter adoption will be handled separately from functional changes.
- Added contributor, security, support, conduct, roadmap, issue, pull request, ownership, and funding documentation for a clearer open-source workflow.
- Added Chromium end-to-end tests to the required CI verification job.

### Fixed

- Share links now drop values containing control characters, and exports omit any value with a line break (with a warning comment) so a value can never become extra config lines.
- Undo history no longer records actions that change nothing, so re-selecting a value or resetting an unmodified option keeps the redo stack intact.
- Prevented stale Ghostty preview initialization from attaching a terminal after the preview closes or a newer configuration replaces it, including cleanup of resources created by invalidated requests.
- Added accessible names and status announcements to preview controls, loading, and failures.
- Kept mobile navigation and minimize/restore controls accurately named in every responsive and preview state.
- Added accessible names and state announcements to the theme browser.
- Kept the theme browser header within the viewport on small screens.
- Corrected [`progress-style`](https://ghostty.org/docs/install/release-notes/1-3-1) availability metadata to Ghostty 1.3.1, where the option was introduced.
- Removed a stale Ghostty documentation anchor alias that caused the weekly schema drift check to fail after upstream restored the canonical `shell-integration` anchor.
- Added accessible names to editor actions, option reset controls, documentation links, and sliders.
- Prevented the editor's mobile category strip from widening the page beyond the viewport.
- Preserved Ghostty's extensionless `config` filename when downloading from editor and shared-config views.
- Rejected invalid imported booleans, numbers, enums, colors, and durations with line-level diagnostics instead of silently coercing them.
- Gave import-review error diagnostics a contrast-safe red so they meet WCAG AA on dialog surfaces in both themes.
- Kept the editor header within the viewport on 320-pixel screens and made long imported values wrap inside the review dialog instead of overflowing it.
- Retuned the `--destructive` token in both themes so error text meets WCAG AA contrast, and gave the color-swatch picker, empty select triggers, and keybind add/remove/help/action controls accessible names.
- Used inverted severity colors for keybind errors and warnings shown inside tooltips, whose surfaces invert with the theme.

## [0.3.0] - 2026-07-03

### Added

- Added a repeatable text input for Ghostty string options that can be specified multiple times, such as `font-family`, `env`, `config-file`, `custom-shader`, and `gtk-custom-css`.
- Added source-backed inline validation diagnostics for Ghostty color, duration, and number settings.
- Added a Ghostty schema drift check script and weekly workflow that compare local option IDs against the official config reference.
- Added a `src/lib/security/` module that builds a strict Content Security Policy and a full security header set, with separate dev and prod variants.
- Added a runtime shape validator for shared configuration URLs that drops unknown option keys, coerces values to their schema type, rejects prototype-pollution payloads, and bounds payload size.
- Added unit tests covering the new CSP, headers, and shared-config validators.
- Added support for Ghostty keybind chains (`chain=<action>`), key tables (`resize/ctrl+h=resize_split:left,10`), key table clears (`resize/`), and slash-key triggers (`ctrl+/=new_tab`), plus the `activate_key_table_once` and `deactivate_all_key_tables` actions.

### Changed

- Updated Next.js, React, Vitest, Tailwind, Zustand, and related tooling dependencies.
- Updated CI checkout actions to `actions/checkout@v5`.
- Added dependency overrides for vulnerable transitive packages and removed unused `copy-webpack-plugin`.
- Shared configuration pages now preview/export the shared config without overwriting the user's persisted editor state; the config is only loaded when the user opens it in the editor.
- `next.config.ts` now applies a strict set of security headers to every route: `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, and `Cross-Origin-Embedder-Policy` (prod only).
- `decodeConfig` now normalises share payloads to a known shape (no prototype chain, no unknown keys, no non-primitive values); a missing theme is now `null` everywhere instead of `undefined`.
- `fetchThemeList` and `fetchTheme` now assert a textual `content-type` and stream the response with a 256 KB byte cap to prevent hostile or compromised upstreams from streaming arbitrary content into the parser.
- Shared configuration keybind validation is now intentionally coarse for `trigger=action` entries so older or future-compatible bindings are not dropped from share links.

### Fixed

- Accepted Ghostty color values that use short hex, hex without `#`, or named X11 colors in color inputs.
- Cleared stale applied-theme metadata when importing configs or editing theme-derived color values.
- Ignored generated coverage output in ESLint and replaced the landing page coffee button image with `next/image`.
- Mapped repeatable `font-family` values to a browser CSS fallback stack in the terminal preview, falling back to `monospace` for empty values.
- Preserved Ghostty key table clear entries (`keybind = resize/`) when encoding and decoding shared configuration URLs.

## [0.2.0] - 2026-06-04

### Added

- Added product versioning with a runtime `SPECTRE_VERSION` constant synced to `package.json`.
- Added app version display in the UI and exported Ghostty config header.
- Added GitHub Actions CI for typecheck, lint, tests, and production build.
- Added preset schema validation tests to catch unknown Ghostty options and type mismatches.
- Added preset keybind validation coverage.
- Added shared palette utilities and tests for Ghostty `N=COLOR` syntax.
- Documented Ghostty docs/source as the project source of truth.

### Fixed

- Fixed preset config keys that used the non-existent `scrollback-lines` option; presets now use Ghostty's official `scrollback-limit` option.
- Fixed preset value types for string and enum options such as window padding, cursor blink, and copy-on-select.
- Corrected `scrollback-limit` schema description to describe bytes, matching the official Ghostty config reference.
- Fixed keybind validation for optional-parameter actions such as `copy_to_clipboard` and `close_tab`.
- Fixed manual palette editing/export/preview consistency by normalizing palette entries to Ghostty `index=color` syntax.
- Preserved backwards compatibility for previously persisted positional palette arrays.
- Hardened config import/export roundtrips for quoted strings with spaces or `=`, repeatable strings, repeatable paths, palettes, keybinds, unknown options, default values, and empty-value resets.
- Added Ghostty `keybind = clear` validation support.
- Corrected repeatable path schema coverage for `custom-shader` and `gtk-custom-css`.
- Preserved Ghostty path optional marker semantics for values such as `?optional.css` and `"?required.css"`.

### Changed

- Exported config headers now include the Spectre app version.
- Updated README setup instructions to use Bun.
- Updated README tech stack versions for Next.js 16, Tailwind CSS 4, and Zustand 5.
