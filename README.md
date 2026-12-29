<div align="center">
  <img src="docs/icon.svg" width="96" height="96" alt="" />
  <h1>Spectre</h1>
  <p><strong>A visual configuration generator for the <a href="https://ghostty.org">Ghostty</a> terminal.</strong><br />
  Change settings, see them in a live preview, and export a config file that Ghostty can read.</p>
  <p>
    <a href="https://spectre-ghostty-config.vercel.app"><strong>Open Spectre</strong></a> •
    <a href="#features">Features</a> •
    <a href="#using-spectre">Using Spectre</a> •
    <a href="#ghostty-compatibility">Compatibility</a> •
    <a href="#development">Development</a> •
    <a href="#contributing">Contributing</a>
  </p>
  <p>
    <a href="https://github.com/imrajyavardhan12/spectre-ghostty-config/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/imrajyavardhan12/spectre-ghostty-config/actions/workflows/ci.yml/badge.svg" /></a>
    <a href="https://github.com/imrajyavardhan12/spectre-ghostty-config/releases"><img alt="GitHub release" src="https://img.shields.io/github/v/release/imrajyavardhan12/spectre-ghostty-config" /></a>
    <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/github/license/imrajyavardhan12/spectre-ghostty-config" /></a>
  </p>
</div>

![The Spectre editor, with font settings on the left and a preview of the Ghostty window on the right](screenshots/editor-preview.png)

## Features

**Edit**

- **Every Ghostty setting.** All 213 public configuration option IDs of the current stable release, sorted into 13 categories, with search.
- **Themes.** Browse the themes built into Ghostty and apply one with a click.
- **Presets.** Start from a small, curated config and change it from there.
- **Colors and keybinds.** Pick colors and edit the palette visually. Build keyboard shortcuts, and see which of Ghostty's defaults they change.

**Preview**

- **More than 80 settings, live.** Fonts, colors, cursor, padding, title bar, tabs, splits, background image and blur, drawn as Ghostty shows them on macOS or on Linux.
- **Ghostty's own engine.** The terminal in the preview runs on Ghostty's code, through [ghostty-web](https://github.com/coder/ghostty-web). See [what the preview covers](COMPATIBILITY.md#preview-scope).

**Import, export and share**

- **Safe import.** Check every line of your current config before it replaces anything.
- **Clean export.** Copy or download a config with only the settings you set.
- **Share links.** Send a config as a link.

| Landing page | Theme browser |
| --- | --- |
| ![The Spectre landing page](screenshots/landing.png) | ![The theme browser](screenshots/themes.png) |

## Using Spectre

1. Open [spectre-ghostty-config.vercel.app](https://spectre-ghostty-config.vercel.app). You don't need an account, and your settings are saved in your browser.
2. Import your current config, pick a preset or a theme, or start from Ghostty's defaults.
3. Change settings and watch the preview.
4. Export the config, and save it where Ghostty [looks for its config file](https://ghostty.org/docs/config).

### Import a config

Choose **Import** in the editor's header. Spectre reads the file in your browser and lists what it found, line by line. Nothing is replaced until you confirm.

- Lines with invalid values are skipped, and Spectre says why. It never changes a value silently.
- Options Spectre doesn't know are kept and marked **Unverified**. Unsafe option names are rejected.
- `config-file` lines are listed, but the files they name aren't read.
- A file can have up to 1 MiB, 10,000 lines and 65,536 characters per line.

### Use an older Ghostty

Pick your release in the Ghostty version selector: in the sidebar on desktop, in the category bar on mobile. Spectre then marks the options your release doesn't have, and can hide them. If you export one anyway, a comment in the file says so. Share links are checked against your release too.

### Undo a change

Use the buttons in the header, or `Ctrl/⌘+Z` to undo and `Ctrl/⌘+Shift+Z` or `Ctrl+Y` to redo. Undo also brings back your settings after an import or **Reset all settings**. Spectre remembers the last 50 steps until you close or reload the page.

## Ghostty compatibility

Spectre `0.10.x` currently targets [Ghostty 1.4.0](https://ghostty.org/docs/install/release-notes/1-4-0). Ghostty itself is the source of truth: option names, defaults and valid values follow its [config reference](https://ghostty.org/docs/config/reference), [documentation](https://ghostty.org/docs) and [source code](https://github.com/ghostty-org/ghostty), and automated checks report when they drift apart.

The [compatibility policy](COMPATIBILITY.md) says exactly what is covered, how versions are handled, and where the preview differs from Ghostty.

## Development

You need [Git](https://git-scm.com/) and [Bun](https://bun.sh/).

```bash
git clone https://github.com/imrajyavardhan12/spectre-ghostty-config.git
cd spectre-ghostty-config
bun install
bun run dev        # http://localhost:3000
```

For a production build, run `bun run build` and then `bun run start`. [CONTRIBUTING.md](CONTRIBUTING.md#useful-commands) lists the commands for tests and other checks.

Spectre is built with [Next.js 16](https://nextjs.org/), [TypeScript](https://www.typescriptlang.org/), [Tailwind CSS 4](https://tailwindcss.com/), [shadcn/ui](https://ui.shadcn.com/), [Zustand 5](https://zustand.docs.pmnd.rs/) and [Lucide](https://lucide.dev/) icons, and tested with [Vitest](https://vitest.dev/) and [Playwright](https://playwright.dev/).

## Contributing

Contributions are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains the setup, the checks and how pull requests work.

- **Find something to do:** [`good first issue`](https://github.com/imrajyavardhan12/spectre-ghostty-config/labels/good%20first%20issue), [`help wanted`](https://github.com/imrajyavardhan12/spectre-ghostty-config/labels/help%20wanted) or the [roadmap](ROADMAP.md).
- **Propose a preset:** [docs/PRESETS.md](docs/PRESETS.md) has the rules.
- **Ask a question or share an idea:** [GitHub Discussions](https://github.com/imrajyavardhan12/spectre-ghostty-config/discussions).
- **Get help or report a bug:** [SUPPORT.md](SUPPORT.md) says where.
- **Report a vulnerability:** privately, as [SECURITY.md](SECURITY.md) describes. Please don't open a public issue.

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Acknowledgements

- [Mitchell Hashimoto](https://github.com/mitchellh) and the contributors to [Ghostty](https://github.com/ghostty-org/ghostty), for the terminal and libghostty
- [Coder](https://github.com/coder), for [ghostty-web](https://github.com/coder/ghostty-web), the engine behind the preview
- [iTerm2-Color-Schemes](https://github.com/mbadolato/iTerm2-Color-Schemes), for the themes
- [zerebos/ghostty-config](https://github.com/zerebos/ghostty-config), the inspiration for this project

## Star history

<a href="https://star-history.com/#imrajyavardhan12/spectre-ghostty-config">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=imrajyavardhan12/spectre-ghostty-config&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=imrajyavardhan12/spectre-ghostty-config&type=Date" />
    <img alt="Star history chart" src="https://api.star-history.com/svg?repos=imrajyavardhan12/spectre-ghostty-config&type=Date" />
  </picture>
</a>

## License

[MIT](LICENSE)
