# Spectre Roadmap

Spectre's goal is to be the most trustworthy and approachable way to create a Ghostty configuration. This roadmap communicates direction rather than fixed delivery dates.

## Product principles

1. **Ghostty is the source of truth.** Generated configuration must match upstream behavior.
2. **Trust before breadth.** Import, export, sharing, and preview behavior must be safe and reversible.
3. **Fast visual feedback.** Configuration changes should be understandable without trial-and-error editing.
4. **Accessible everywhere.** Core workflows should work with keyboards, assistive technology, and mobile screens.
5. **Welcoming maintenance.** Contributors should be able to understand, test, and review changes confidently.

## Now — keep it correct and dependable

- Keep the option schema, default keybinds, themes and color names synchronized with Ghostty's stable releases, and the [compatibility policy](COMPATIBILITY.md) current.
- Compare the rest of the preview with Ghostty itself, and correct what differs: splits, the scrollbar and the size label on macOS, and everything on Linux.
- Continue auditing accessibility beyond automated checks.
- Keep the critical paths covered by browser tests: import, edit, preview, export and share.

## Next — best-in-class editing experience

- Improve onboarding for users importing their first configuration.
- Make validation messages more actionable and source-linked.
- Warn about settings that don't apply on the platform a configuration is for.
- Make themes easier to compare.

## Later — deeper Ghostty workflows

- Configuration history that survives closing the page. Undo keeps the last 50 steps until then.
- Configuration comparisons.
- More curated presets, reviewed by the community. [docs/PRESETS.md](docs/PRESETS.md) has the rules.
- Installable PWA support where it improves real workflows.
- Move the preview to libghostty-vt 1.0, which shipped on 2026-11-06 with a stable C ABI, once `ghostty-web` releases a build on it. `ghostty-web` 0.4.0 bundles a pre-1.0 build whose API differs, so the 1.0 WASM is not a drop-in replacement.

## Done

Earlier versions of this roadmap listed these. The [changelog](CHANGELOG.md) has the details.

- A Ghostty version selector that marks, hides and warns about newer options
- Curated presets, with rules that tests enforce
- Checks for keybind conflicts and changed default keybinds
- Undo and redo, also after an import or a reset
- A search palette, a new editor layout and mobile navigation
- Every theme built into Ghostty, served by Spectre itself
- A retry when the preview's engine fails to load, while editing goes on
- A preview of the whole Ghostty window, with more than 80 settings
- Guides for contributing, security and support

## How priorities are chosen

Work is prioritized by:

1. correctness, security, or data-loss risk
2. upstream Ghostty compatibility
3. impact on common user workflows
4. accessibility and reliability
5. contributor readiness and maintenance cost
6. community demand with a clear problem statement

Propose changes through [GitHub Discussions](https://github.com/imrajyavardhan12/spectre-ghostty-config/discussions) or a focused issue. Accepted ideas may move between sections as upstream Ghostty and community needs evolve.
