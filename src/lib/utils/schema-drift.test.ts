import { describe, expect, it, vi } from 'vitest';
import {
  DOCS_ONLY_REFERENCE_ANCHORS,
  createGhosttySchemaDriftReport,
  extractGhosttyConfigSourceOptionIds,
  extractGhosttyReferenceAnchorIds,
  extractGhosttyReferenceReleases,
  findReferenceLag,
  findReferenceLead,
  formatGhosttySchemaDriftReport,
  isGhosttyReleased,
} from '@/lib/utils/schema-drift';

describe('Ghostty schema drift utilities', () => {
  it('extracts option and section anchors from Ghostty reference jumplink headers', () => {
    const html = `
      <div class="JumplinkHeader-module__hash__jumplinkHeader" id="font-family"><h2><code>font-family</code></h2></div>
      <div id="theme" class="JumplinkHeader-module__hash__jumplinkHeader"><h2><code>theme</code></h2></div>
      <div id="unrelated-navigation"></div>
      <div class="JumplinkHeader-module__hash__jumplinkHeader" id="chained-actions"><h2>Chained Actions</h2></div>
      <div class="JumplinkHeader-module__hash__jumplinkHeader" id="font-family"><h2><code>font-family</code></h2></div>
    `;

    expect(extractGhosttyReferenceAnchorIds(html)).toEqual([
      'font-family',
      'theme',
      'chained-actions',
    ]);
  });

  it('extracts public top-level option fields from Ghostty Config.zig source', () => {
    const source = `
/// Main config fields.
language: ?[:0]const u8 = null,
@"font-family": RepeatableString = .{},
background: Color = .{},
@"font-family": RepeatableString = .{},
@"_xdg-terminal-exec": bool = false,

pub const Nested = struct {
    nested_field: bool = false,
};
    indented_local: bool = false,
`;

    expect(extractGhosttyConfigSourceOptionIds(source)).toEqual([
      'language',
      'font-family',
      'background',
    ]);
  });

  it('reports local schema drift while ignoring documented non-option sections', () => {
    const report = createGhosttySchemaDriftReport({
      referenceAnchorIds: ['font-family', 'theme', 'key-tables', 'new-upstream-option'],
      localOptionIds: ['font-family', 'theme', 'local-only-option'],
      docsOnlyAnchorIds: DOCS_ONLY_REFERENCE_ANCHORS,
    });

    expect(report.referenceOptionIds).toEqual([
      'font-family',
      'theme',
      'new-upstream-option',
    ]);
    expect(report.docsOnlyAnchorIds).toEqual(['key-tables']);
    expect(report.missingLocalOptionIds).toEqual(['new-upstream-option']);
    expect(report.extraLocalOptionIds).toEqual(['local-only-option']);
    expect(report.ok).toBe(false);
  });

  it('passes when local option ids match the official reference after the docs-only allowlist', () => {
    const report = createGhosttySchemaDriftReport({
      referenceAnchorIds: ['font-family', 'theme', 'chained-actions', 'key-tables'],
      localOptionIds: ['theme', 'font-family'],
      docsOnlyAnchorIds: DOCS_ONLY_REFERENCE_ANCHORS,
    });

    expect(report.ok).toBe(true);
    expect(report.missingLocalOptionIds).toEqual([]);
    expect(report.extraLocalOptionIds).toEqual([]);
    expect(report.docsOnlyAnchorIds).toEqual(['chained-actions', 'key-tables']);
  });

  it('fails when the docs-only allowlist contains stale entries', () => {
    const report = createGhosttySchemaDriftReport({
      referenceAnchorIds: ['font-family', 'theme'],
      localOptionIds: ['font-family', 'theme'],
      docsOnlyAnchorIds: ['removed-docs-section'],
    });

    expect(report.ok).toBe(false);
    expect(report.staleDocsOnlyAnchorIds).toEqual(['removed-docs-section']);
  });

  it('resolves aliased reference anchor ids back to their real option id', () => {
    const report = createGhosttySchemaDriftReport({
      referenceAnchorIds: ['font-family', 'shell-integration-3', 'shell-integration-features'],
      localOptionIds: ['font-family', 'shell-integration', 'shell-integration-features'],
      docsOnlyAnchorIds: [],
      referenceAnchorIdAliases: { 'shell-integration-3': 'shell-integration' },
    });

    expect(report.ok).toBe(true);
    expect(report.referenceOptionIds).toEqual([
      'font-family',
      'shell-integration',
      'shell-integration-features',
    ]);
    expect(report.missingLocalOptionIds).toEqual([]);
    expect(report.extraLocalOptionIds).toEqual([]);
    expect(report.staleReferenceAnchorIdAliases).toEqual([]);
  });

  it('fails when the anchor id alias map contains stale entries', () => {
    const report = createGhosttySchemaDriftReport({
      referenceAnchorIds: ['font-family', 'shell-integration'],
      localOptionIds: ['font-family', 'shell-integration'],
      docsOnlyAnchorIds: [],
      referenceAnchorIdAliases: { 'shell-integration-3': 'shell-integration' },
    });

    expect(report.ok).toBe(false);
    expect(report.staleReferenceAnchorIdAliases).toEqual(['shell-integration-3']);
  });
});

// ghostty.org can lag behind a Ghostty release. That shows up as options Spectre has and the site doesn't
// (new in the release) and old names the site still lists (renamed in the release). It is not drift.
describe('findReferenceLag', () => {
  const localOptions = [
    { id: 'font-family' },
    { id: 'link-osc8', sinceVersion: '1.4.0' },
    { id: 'drag-handle', sinceVersion: '1.4.0' },
    { id: 'scrollback-limit-bytes', renamed: { from: 'scrollback-limit', in: '1.4.0' } },
    { id: 'quick-terminal-size', sinceVersion: '1.2.0' },
  ];
  const ids = localOptions.map((option) => option.id);
  const report = (referenceAnchorIds: string[], localOptionIds = ids) =>
    createGhosttySchemaDriftReport({ referenceAnchorIds, localOptionIds, docsOnlyAnchorIds: [], referenceAnchorIdAliases: {} });

  it('explains a site that has not published the stable release yet', () => {
    const lag = findReferenceLag(report(['font-family', 'scrollback-limit', 'quick-terminal-size']), localOptions, '1.4.0');

    expect(lag).toEqual({
      stableVersion: '1.4.0',
      newOptionIds: ['link-osc8', 'drag-handle', 'scrollback-limit-bytes'],
      oldNameIds: ['scrollback-limit'],
    });
  });

  it('still explains it once the stable target is a patch release of that line', () => {
    expect(findReferenceLag(report(['font-family', 'scrollback-limit', 'quick-terminal-size']), localOptions, '1.4.2')).not.toBeNull();
  });

  it('is null when the site matches', () => {
    expect(findReferenceLag(report(ids), localOptions, '1.4.0')).toBeNull();
  });

  it('is null when the site has published the release but lacks one of its options, which may have been removed', () => {
    expect(
      findReferenceLag(report(['font-family', 'link-osc8', 'scrollback-limit-bytes', 'quick-terminal-size']), localOptions, '1.4.0')
    ).toBeNull();
  });

  it('is null when the site lists a name a newer release took away without a rename', () => {
    expect(
      findReferenceLag(report(['font-family', 'scrollback-limit', 'removed-option', 'quick-terminal-size']), localOptions, '1.4.0')
    ).toBeNull();
  });

  it('is null when the site lacks an option older than the stable release, so it may have been removed', () => {
    expect(findReferenceLag(report(['scrollback-limit', 'link-osc8', 'drag-handle']), localOptions, '1.4.0')).toBeNull();
  });

  it('is null when the site lists an option Spectre does not have', () => {
    expect(
      findReferenceLag(report([...ids, 'scrollback-limit', 'brand-new-option']), localOptions, '1.4.0')
    ).toBeNull();
  });

  it('is null once the release the site lacks is no longer the stable line', () => {
    expect(findReferenceLag(report(['font-family', 'scrollback-limit', 'quick-terminal-size']), localOptions, '1.5.0')).toBeNull();
  });

  it('is null when the docs-only allowlist or an alias is stale, whatever else differs', () => {
    const stale = createGhosttySchemaDriftReport({
      referenceAnchorIds: ['font-family', 'scrollback-limit', 'quick-terminal-size'],
      localOptionIds: ids,
      docsOnlyAnchorIds: ['key-tables'],
      referenceAnchorIdAliases: {},
    });
    expect(findReferenceLag(stale, localOptions, '1.4.0')).toBeNull();
  });

  it('says in the report that a lagging site is not drift', () => {
    const lagging = report(['font-family', 'scrollback-limit', 'quick-terminal-size']);
    const text = formatGhosttySchemaDriftReport(lagging, findReferenceLag(lagging, localOptions, '1.4.0'));

    expect(text).toContain('Result: REFERENCE BEHIND GHOSTTY 1.4.0');
    expect(text).not.toContain('DRIFT DETECTED');
    expect(formatGhosttySchemaDriftReport(lagging)).toContain('Result: DRIFT DETECTED');
  });
});

describe('extractGhosttyReferenceReleases', () => {
  const heading = (id: string) => `<div class="JumplinkHeader-module__x__jumplinkHeader" id="${id}"><h2><code>${id}</code></h2><a href="#${id}"><svg><path d="M10 13"></path></svg></a></div>`;

  it('reads the release an option states in a paragraph of its own', () => {
    const html = `
      ${heading('font-family')}<p class="t">The font.</p>
      ${heading('window-close-tab-focus')}<p class="t">Which tab to focus.</p><p class="t">Available since: 1.5.0</p>
      ${heading('link-osc8')}<p>Available since: 1.4</p>
    `;

    expect(extractGhosttyReferenceReleases(html)).toEqual(
      new Map([
        ['window-close-tab-focus', '1.5.0'],
        ['link-osc8', '1.4.0'],
      ])
    );
  });

  it.each([
    ['Available since 1.5.0.', '1.5.0'],
    ['Available since Ghostty 1.5.0.', '1.5.0'],
    ['GTK only. Available since 1.5.0.', '1.5.0'],
    ['Available since: 1.5.1 on GTK, 1.5.0 on macOS.', '1.5.0'],
    ['Available since: <code>1.5.0</code>', '1.5.0'],
  ])('reads the wording Ghostty uses: %s', (note, release) => {
    expect(extractGhosttyReferenceReleases(`${heading('new-option')}<p>${note}</p>`).get('new-option')).toBe(release);
  });

  it('gives grouped options, whose text sits under the last heading, the same release', () => {
    const html = `
      ${heading('font-family')}<p>The font.</p>
      ${heading('new-foreground')}${heading('new-background')}<p>Colors.</p><p>Available since: 1.5.0</p>
    `;

    expect(extractGhosttyReferenceReleases(html)).toEqual(
      new Map([
        ['new-foreground', '1.5.0'],
        ['new-background', '1.5.0'],
      ])
    );
  });

  it.each(['<p>Text.</p>', '<ul><li>on</li></ul>', '<pre>example</pre>'])(
    'does not lend the next release to an option with text of its own: %s',
    (body) => {
      const html = `${heading('undated-option')}${body}${heading('new-option')}<p>Available since: 1.5.0</p>`;

      expect(extractGhosttyReferenceReleases(html)).toEqual(new Map([['new-option', '1.5.0']]));
    }
  );

  it('ignores a release stated for one value, which says nothing about the option', () => {
    const html = `
      ${heading('command')}<ul><li><p>direct</p></li></ul><p>Run it in a shell. (Available since: 1.5.0)</p>
      ${heading('window-decoration')}<p>Style.</p><ul><li><p>server</p><ul><li>GTK</li></ul><p>Available since: 1.5.0</p></li></ul>
      ${heading('key-tables')}<p>Key tables are available since Ghostty 1.5.0.</p>
    `;

    expect(extractGhosttyReferenceReleases(html)).toEqual(new Map());
  });
});

describe('isGhosttyReleased', () => {
  const answering = (status: number) => vi.fn(async () => new Response(null, { status }));

  it('looks for the release tag', async () => {
    const fetcher = answering(200);

    expect(await isGhosttyReleased('1.5.0', fetcher)).toBe(true);
    expect(fetcher).toHaveBeenCalledWith(
      'https://raw.githubusercontent.com/ghostty-org/ghostty/v1.5.0/src/config/Config.zig',
      expect.objectContaining({ method: 'HEAD' })
    );
    expect(await isGhosttyReleased('1.5.0', answering(404))).toBe(false);
  });

  it.each([429, 503])('treats a %i as an error, not as unreleased', async (status) => {
    await expect(isGhosttyReleased('1.5.0', answering(status))).rejects.toThrow(`v1.5.0: ${status}`);
  });
});

// ghostty.org can also follow Ghostty's main branch, so it lists options no release has yet.
describe('findReferenceLead', () => {
  const report = (referenceAnchorIds: string[], docsOnlyAnchorIds: string[] = []) =>
    createGhosttySchemaDriftReport({
      referenceAnchorIds,
      localOptionIds: ['font-family', 'theme'],
      docsOnlyAnchorIds,
      referenceAnchorIdAliases: {},
    });
  const ahead = report(['font-family', 'theme', 'window-close-tab-focus']);
  const stated = new Map([['window-close-tab-focus', '1.5.0']]);
  const unreleased = async () => false;

  it('explains an option that belongs to a release that is not out yet', async () => {
    expect(await findReferenceLead(ahead, stated, '1.4.0', unreleased)).toEqual({
      stableVersion: '1.4.0',
      options: [{ id: 'window-close-tab-focus', release: '1.5.0' }],
    });
  });

  it('is null once that release is out, so the check asks for the target to move', async () => {
    const isReleased = vi.fn(async (version: string) => version === '1.5.0');

    expect(await findReferenceLead(ahead, stated, '1.4.0', isReleased)).toBeNull();
    expect(isReleased).toHaveBeenCalledWith('1.5.0');
  });

  it('is null when one of several releases is out', async () => {
    const both = report(['font-family', 'theme', 'patch-option', 'window-close-tab-focus']);
    const releases = new Map([...stated, ['patch-option', '1.4.1']]);

    expect(await findReferenceLead(both, releases, '1.4.0', async (version) => version === '1.4.1')).toBeNull();
    expect((await findReferenceLead(both, releases, '1.4.0', unreleased))?.options).toHaveLength(2);
  });

  it('is null when an option states no release, or one the target should already have', async () => {
    expect(await findReferenceLead(ahead, new Map(), '1.4.0', unreleased)).toBeNull();
    expect(await findReferenceLead(ahead, new Map([['window-close-tab-focus', '1.4.0']]), '1.4.0', unreleased)).toBeNull();
    expect(await findReferenceLead(ahead, new Map([['window-close-tab-focus', '1.3.0']]), '1.4.0', unreleased)).toBeNull();
  });

  it('is null when the site also lacks an option Spectre has', async () => {
    expect(await findReferenceLead(report(['font-family', 'window-close-tab-focus']), stated, '1.4.0', unreleased)).toBeNull();
  });

  it('is null when the docs-only allowlist is stale, and when nothing differs', async () => {
    const stale = report(['font-family', 'theme', 'window-close-tab-focus'], ['key-tables']);

    expect(await findReferenceLead(stale, stated, '1.4.0', unreleased)).toBeNull();
    expect(await findReferenceLead(report(['font-family', 'theme']), stated, '1.4.0', unreleased)).toBeNull();
  });

  it('does not swallow a failed release lookup', async () => {
    const lookup = async () => {
      throw new Error('503');
    };

    await expect(findReferenceLead(ahead, stated, '1.4.0', lookup)).rejects.toThrow('503');
  });

  it('says in the report that a site ahead of the target is not drift', async () => {
    const text = formatGhosttySchemaDriftReport(ahead, null, await findReferenceLead(ahead, stated, '1.4.0', unreleased));

    expect(text).toContain('window-close-tab-focus (1.5.0)');
    expect(text).toContain('Result: REFERENCE AHEAD OF GHOSTTY 1.4.0');
    expect(text).not.toContain('DRIFT DETECTED');
  });
});
