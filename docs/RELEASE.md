# Release Checklist

Spectre uses GitHub Releases and git tags. The app is private in `package.json`; releases are product snapshots, not npm publishes.

## Versioning

- Patch (`v0.2.1`): fixes only.
- Minor (`v0.3.0`): user-visible features, reliability work, or Ghostty compatibility updates.
- Major (`v1.0.0`): stable public contract for config generation, import/export, share links, and Ghostty compatibility.

Track Ghostty compatibility separately from the Spectre app version.

## Before tagging

1. Confirm schema/config changes against the source-of-truth order:
   - Ghostty Config Reference: https://ghostty.org/docs/config/reference
   - Ghostty Official Docs: https://ghostty.org/docs
   - Ghostty source: https://github.com/ghostty-org/ghostty
2. Run the full verification suite:

   ```bash
   bun run typecheck
   bun run lint
   bun run test -- --run
   bun run build
   bunx playwright install chromium # first run only
   bun run test:e2e
   ```

3. Run `bun audit --prod`, which leaves out most development tools. Update what it reports, or say in the release PR why it can wait.
4. Update `CHANGELOG.md`.
5. Bump `package.json` version and `src/lib/version.ts` together. For a new minor or major line, also update `spectreReleaseLine` (and `verifiedOn`, after re-running `bun run schema:check`) in `compatibility.json`, plus the matching rows in `COMPATIBILITY.md` and `README.md`. `src/lib/compatibility.test.ts` fails until they agree.
6. Run the version sync test (`src/lib/version.test.ts`) as part of the full test suite.
7. Commit the release change:

   ```bash
   git add package.json bun.lock src/lib/version.ts CHANGELOG.md compatibility.json COMPATIBILITY.md README.md
   git commit -m "chore: release vX.Y.Z"
   ```

8. Tag and push:

   ```bash
   git tag vX.Y.Z
   git push origin main --tags
   ```

9. Draft a GitHub Release using the changelog notes.
