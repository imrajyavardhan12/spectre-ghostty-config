#!/usr/bin/env bun

import compatibility from "../compatibility.json";
import { allOptions } from "../src/data/ghostty-options";
import {
  createGhosttySchemaDriftReport,
  extractGhosttyConfigSourceOptionIds,
  extractGhosttyReferenceAnchorIds,
  extractGhosttyReferenceReleases,
  findReferenceLag,
  findReferenceLead,
  formatGhosttySchemaDriftReport,
  GHOSTTY_CONFIG_REFERENCE_URL,
} from "../src/lib/utils/schema-drift";

const GHOSTTY_STABLE_CONFIG_SOURCE_URL =
  `https://raw.githubusercontent.com/ghostty-org/ghostty/${compatibility.ghostty.configCommit}/src/config/Config.zig`;
const taggedConfigSourceUrl = (tag: string) =>
  `https://raw.githubusercontent.com/ghostty-org/ghostty/${tag}/src/config/Config.zig`;
const USER_AGENT = "spectre-ghostty-config-schema-drift-check";

async function fetchText(
  url: string,
  accept: string,
  context: string
): Promise<string> {
  const response = await fetch(url, {
    headers: {
      Accept: accept,
      "User-Agent": USER_AGENT,
    },
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch ${context}: ${response.status} ${response.statusText}`
    );
  }

  return response.text();
}

/** Whether Ghostty has tagged this release. Anything but a clear yes or no is an error, not a "no". */
async function isGhosttyReleased(version: string): Promise<boolean> {
  const response = await fetch(taggedConfigSourceUrl(`v${version}`), {
    method: "HEAD",
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.ok) return true;
  if (response.status === 404) return false;
  throw new Error(
    `Failed to check for Ghostty tag v${version}: ${response.status} ${response.statusText}`
  );
}

function formatList(ids: string[]): string {
  return ids.length === 0 ? "  none" : ids.map((id) => `  - ${id}`).join("\n");
}

async function main() {
  const [referenceHtml, stableConfigSource, taggedConfigSource] =
    await Promise.all([
      fetchText(
        GHOSTTY_CONFIG_REFERENCE_URL,
        "text/html",
        "Ghostty config reference"
      ),
      fetchText(
        GHOSTTY_STABLE_CONFIG_SOURCE_URL,
        "text/plain",
        `Ghostty commit ${compatibility.ghostty.configCommit} Config.zig`
      ),
      fetchText(
        taggedConfigSourceUrl(compatibility.ghostty.tag),
        "text/plain",
        `Ghostty tag ${compatibility.ghostty.tag} Config.zig`
      ),
    ]);

  const localOptionIds = allOptions.map((option) => option.id);
  const referenceAnchorIds = extractGhosttyReferenceAnchorIds(referenceHtml);
  const stableSourceOptionIds = extractGhosttyConfigSourceOptionIds(
    stableConfigSource
  );

  if (referenceAnchorIds.length === 0) {
    throw new Error(
      "Ghostty config reference parsing returned no anchors. The upstream docs markup may have changed."
    );
  }
  if (stableSourceOptionIds.length === 0) {
    throw new Error(
      "Ghostty Config.zig parsing returned no public fields. The upstream source layout may have changed."
    );
  }

  const referenceReport = createGhosttySchemaDriftReport({
    referenceAnchorIds,
    localOptionIds,
  });
  const stableSourceReport = createGhosttySchemaDriftReport({
    referenceAnchorIds: stableSourceOptionIds,
    localOptionIds,
    docsOnlyAnchorIds: [],
    referenceAnchorIdAliases: {},
  });
  const manifestCountMatches =
    compatibility.ghostty.publicOptionCount === stableSourceOptionIds.length &&
    compatibility.ghostty.publicOptionCount === localOptionIds.length;
  const tagSourceMatchesCommit = taggedConfigSource === stableConfigSource;
  const stableSourceOk =
    stableSourceReport.ok && manifestCountMatches && tagSourceMatchesCommit;

  // ghostty.org can trail a release by weeks. When every difference is the stable release line the
  // site hasn't published yet, say so and warn instead of failing: the stable source check is the
  // authority, and a red job every week would hide the checks that run after this one.
  const stableVersion = compatibility.ghostty.stableVersion;
  const referenceLag = findReferenceLag(referenceReport, allOptions, stableVersion);

  // It can also run ahead: it follows Ghostty's main branch, so it lists options before their release.
  // Warn until that release is tagged, then fail, because the target has to move.
  const referenceLead = await findReferenceLead(
    referenceReport,
    extractGhosttyReferenceReleases(referenceHtml),
    stableVersion,
    isGhosttyReleased
  );

  console.log(formatGhosttySchemaDriftReport(referenceReport, referenceLag, referenceLead));
  console.log("");
  console.log("Ghostty stable source compatibility check");
  console.log(
    `Target: Ghostty ${compatibility.ghostty.stableVersion} (${compatibility.ghostty.tag})`
  );
  console.log(`Config commit: ${compatibility.ghostty.configCommit}`);
  console.log(
    `Tag source matches commit: ${tagSourceMatchesCommit ? "yes" : "no"}`
  );
  console.log(`Source option ids: ${stableSourceOptionIds.length}`);
  console.log(`Local option ids: ${localOptionIds.length}`);
  console.log(
    `Manifest option ids: ${compatibility.ghostty.publicOptionCount}`
  );
  console.log("");
  console.log("Missing local options:");
  console.log(formatList(stableSourceReport.missingLocalOptionIds));
  console.log("");
  console.log("Extra local options:");
  console.log(formatList(stableSourceReport.extraLocalOptionIds));
  console.log("");
  console.log(
    stableSourceOk
      ? "Result: STABLE SOURCE MATCH"
      : "Result: STABLE SOURCE DRIFT DETECTED"
  );

  if (referenceLag && process.env.GITHUB_ACTIONS === "true") {
    const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
    const oldNames = referenceLag.oldNameIds.length
      ? ` and still lists ${count(referenceLag.oldNameIds.length, "old name")} it replaced`
      : "";
    console.log(
      `::warning title=Ghostty reference behind ${stableVersion}::ghostty.org lacks the ${count(referenceLag.newOptionIds.length, "option")} Ghostty ${stableVersion} added or renamed${oldNames}. Not drift: the site hasn't published that release yet.`
    );
  }

  if (referenceLead && process.env.GITHUB_ACTIONS === "true") {
    const names = referenceLead.options.map(({ id, release }) => `${id} (${release})`).join(", ");
    console.log(
      `::warning title=Ghostty reference ahead of ${stableVersion}::ghostty.org lists options from a release that isn't out yet: ${names}. Not drift until that release is tagged.`
    );
  }

  if ((!referenceReport.ok && !referenceLag && !referenceLead) || !stableSourceOk) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
