import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ImportReviewDialog } from './ImportReviewDialog';
import { analyzeGhosttyConfig } from '@/lib/utils/config-import-analysis';

function expectImportedInstruction(key: string, text: string) {
  expect(screen.getByRole('link', { name: key }).closest('li')).toHaveTextContent(text);
}

function expectImportIssue(text: string | RegExp) {
  expect(screen.getByRole('list', { name: 'Import issues' })).toHaveTextContent(text);
}

describe('ImportReviewDialog', () => {
  it('shows valid imported instructions before confirmation', async () => {
    const analysis = analyzeGhosttyConfig(`
font-size = 16
font-family = "JetBrains Mono"
cursor-style = bar
`);
    const onConfirm = vi.fn();

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={96}
        currentSettingCount={2}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={onConfirm}
      />
    );

    expect(
      screen.getByRole('heading', { name: 'Review import' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/2 current settings will be replaced\./)
    ).toBeInTheDocument();
    // The dialog announces what it will replace, not only that nothing changes yet.
    expect(screen.getByRole('dialog', { name: 'Review import' })).toHaveAccessibleDescription(
      /Nothing changes until you confirm\..*2 current settings will be replaced/
    );
    expectImportedInstruction('font-size', 'font-size = 16');
    expectImportedInstruction('font-family', 'font-family = JetBrains Mono');
    expectImportedInstruction('cursor-style', 'cursor-style = bar');

    const cancel = screen.getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancel).toHaveFocus());

    fireEvent.click(screen.getByRole('button', { name: 'Replace with 3 settings' }));
    expect(onConfirm).toHaveBeenCalledWith(analysis.candidateConfig);
  });

  it('labels unknown instructions as unverified and links to published sources', () => {
    const analysis = analyzeGhosttyConfig(`
font-size = 16
future-option = "raw = value"
mouse-hide-while-typing = maybe
`);

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={48}
        currentSettingCount={0}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    const knownSource = screen.getByRole('link', { name: 'font-size' });
    expect(knownSource).toHaveAttribute(
      'href',
      'https://ghostty.org/docs/config/reference#font-size'
    );
    expect(knownSource).toHaveAttribute('target', '_blank');
    expect(knownSource).toHaveAttribute('rel', 'noopener noreferrer');
    expect(knownSource).toHaveAccessibleDescription('Opens in a new tab.');

    const unknownSource = screen.getByRole('link', { name: 'future-option' });
    expect(unknownSource).toHaveAttribute(
      'href',
      'https://ghostty.org/docs/config/reference'
    );
    expect(unknownSource).toHaveAttribute('target', '_blank');
    expect(unknownSource).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('Unverified')).toBeInTheDocument();

    const knownIssueSource = screen.getByRole('link', {
      name: 'Ghostty reference for mouse-hide-while-typing',
    });
    expect(knownIssueSource).toHaveAttribute(
      'href',
      'https://ghostty.org/docs/config/reference#mouse-hide-while-typing'
    );
    expect(knownIssueSource).toHaveAttribute('target', '_blank');
    expect(knownIssueSource).toHaveAttribute('rel', 'noopener noreferrer');

    const unknownIssueSource = screen.getByRole('link', {
      name: 'Ghostty reference for future-option',
    });
    expect(unknownIssueSource).toHaveAttribute(
      'href',
      'https://ghostty.org/docs/config/reference'
    );
    expect(unknownIssueSource).toHaveAttribute('target', '_blank');
    expect(unknownIssueSource).toHaveAttribute('rel', 'noopener noreferrer');

    const compatibilityPolicy = screen.getByRole('link', {
      name: 'Spectre compatibility policy',
    });
    expect(compatibilityPolicy).toHaveAttribute(
      'href',
      'https://github.com/imrajyavardhan12/spectre-ghostty-config/blob/main/COMPATIBILITY.md'
    );
    expect(compatibilityPolicy).toHaveAttribute('target', '_blank');
    expect(compatibilityPolicy).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('shows related source lines for repeated unknown options', () => {
    const analysis = analyzeGhosttyConfig(`
future-option = first
future-option = second
future-option = third
`);

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={72}
        currentSettingCount={0}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(screen.queryByText('future-option = first')).not.toBeInTheDocument();
    expect(screen.queryByText('future-option = second')).not.toBeInTheDocument();
    expectImportedInstruction('future-option', 'future-option = third');
    expectImportIssue(/Line 4.*Related lines: 2, 3\./);
  });

  it('shows effective order while keeping overridden, cleared, and ignored source values inspectable', () => {
    const analysis = analyzeGhosttyConfig(`font-size = 14
font-size = 16
font-family = First
font-family = Second
font-family =
font-family = After
config-file = first
config-file = """"
config-file =`);

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={160}
        currentSettingCount={0}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(screen.getByText('8 accepted instructions')).toBeInTheDocument();
    expect(screen.getByText('4 effective instructions')).toBeInTheDocument();

    const instructions = screen.getByRole('list', {
      name: 'Imported instructions',
    });
    expect(instructions).toHaveTextContent('Line 2 font-size = 16');
    expect(instructions).toHaveTextContent(
      'Line 5 font-family = (reset to default)'
    );
    expect(instructions).toHaveTextContent('Line 6 font-family = After');
    expect(instructions).toHaveTextContent(
      'Line 9 config-file = (reset to default)'
    );
    expect(instructions).not.toHaveTextContent('font-size = 14');
    expect(instructions).not.toHaveTextContent('font-family = First');
    expect(instructions).not.toHaveTextContent('font-family = Second');
    expect(within(instructions).getAllByRole('link', { name: 'font-family' })).toHaveLength(2);
    expect(
      screen.getByText(
        'Repeatable values keep their order within each option. Export may regroup different option keys.'
      )
    ).toBeInTheDocument();

    const issues = screen.getByRole('list', { name: 'Import issues' });
    expect(issues).toHaveTextContent(/Line 1.*Source value: 14/);
    expect(issues).toHaveTextContent(/Line 3.*Source value: First/);
    expect(issues).toHaveTextContent(/Line 4.*Source value: Second/);
    expect(issues).toHaveTextContent(/Line 7.*Source value: first/);
    expect(issues).toHaveTextContent(/Line 8.*Source value: """"/);
  });

  it('reviews normalized palettes and ordered keybinds while exposing invalid lines', () => {
    const analysis = analyzeGhosttyConfig(`palette = 0=ffffff
palette = red
keybind = clear
keybind = ctrl+/=new_tab
keybind = ctrl+ctrl+c=new_tab
config-file = ?optional`);

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={128}
        currentSettingCount={0}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    const instructions = screen.getByRole('list', {
      name: 'Imported instructions',
    });
    expect(instructions).toHaveTextContent('palette = 0=#ffffff');
    expect(instructions).toHaveTextContent('keybind = clear');
    expect(instructions).toHaveTextContent('keybind = ctrl+/=new_tab');
    expect(instructions).not.toHaveTextContent('palette = red');
    expect(instructions).not.toHaveTextContent('ctrl+ctrl+c=new_tab');
    expectImportIssue(/Line 2.*Use Ghostty palette syntax N=COLOR/);
    expectImportIssue(/Line 5.*Duplicate modifier/);
    expect(
      screen.getByRole('button', {
        name: 'Replace with 3 settings and skip 2 lines',
      })
    ).toBeEnabled();
  });

  it('discloses that included config files were not read', () => {
    const analysis = analyzeGhosttyConfig(`font-size = 16
config-file = ?optional
config-file = ""?required""`);

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={96}
        currentSettingCount={0}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(
      screen.getByRole('note', { name: 'Included config files were not read' })
    ).toHaveTextContent(
      "Spectre did not read referenced config files. Counts cover only the selected file, not Ghostty's final effective configuration after includes."
    );
    expect(
      screen.getAllByRole('link', { name: 'config-file' })
    ).toHaveLength(2);
    expectImportIssue(/Line 2.*Ghostty may load it.*Source value: \?optional/);
    expectImportIssue(/Line 3.*Ghostty may load it.*Source value: ""\?required""/);
  });

  it('shows invalid known values and explicit partial-import action copy', () => {
    const analysis = analyzeGhosttyConfig(`
font-size = 16
mouse-hide-while-typing = maybe
`);
    const onConfirm = vi.fn();

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={48}
        currentSettingCount={2}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={onConfirm}
      />
    );

    expectImportedInstruction('font-size', 'font-size = 16');
    expectImportIssue(/Line 3.*Use 1, 0, t, T, f, F, true, or false\./);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Replace with 1 setting and skip 1 line',
      })
    );
    expect(onConfirm).toHaveBeenCalledWith({ 'font-size': 16 });
  });

  it('shows clamp warnings without counting retained values as skipped', () => {
    const analysis = analyzeGhosttyConfig('cursor-opacity = 2');

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={18}
        currentSettingCount={0}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expectImportIssue(
      'Warning · Line 1 · cursor-opacity: Ghostty will clamp values above 1 down to 1.'
    );
    expect(
      screen.getByRole('button', { name: 'Replace with 1 setting' })
    ).toBeEnabled();
    expect(screen.queryByText(/skipped line/)).not.toBeInTheDocument();
  });

  it('uses explicit defaults-only action copy for a meaningful empty result', () => {
    const analysis = analyzeGhosttyConfig('font-size =\ncursor-style =\n');

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={32}
        currentSettingCount={2}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(
      screen.getByRole('button', { name: 'Replace current config with defaults' })
    ).toBeEnabled();
    expectImportedInstruction(
      'cursor-style',
      'cursor-style = (reset to default)'
    );
  });

  it('warns when the imported config runs programs or changes security settings', () => {
    const analysis = analyzeGhosttyConfig(`
font-size = 16
command = /bin/zsh -l
clipboard-read = allow
`);

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={64}
        currentSettingCount={1}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    const warning = screen.getByRole('region', {
      name: 'This config can run programs or change security settings',
    });
    expect(warning).toHaveTextContent('command = /bin/zsh -l');
    expect(warning).toHaveTextContent('clipboard-read = allow');
    expect(warning).not.toHaveTextContent('font-size');
    // Focus starts on Cancel, past the notice, so the dialog announces it on open.
    expect(screen.getByRole('dialog', { name: 'Review import' })).toHaveAccessibleDescription(
      /confirm\. This config can run programs or change security settings .*will be replaced/
    );
  });

  it('uses the security-only heading when no program options are set', () => {
    const analysis = analyzeGhosttyConfig('clipboard-paste-protection = false');

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={34}
        currentSettingCount={0}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    const warning = screen.getByRole('region', {
      name: 'This config changes security settings',
    });
    expect(warning).toHaveTextContent('clipboard-paste-protection = false');
  });

  it('truncates long sensitive values and hides the notice for safe or reset configs', () => {
    const longValue = `/usr/bin/env ${'a'.repeat(200)}`;
    const longAnalysis = analyzeGhosttyConfig(`command = ${longValue}`);
    const { rerender } = render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={256}
        currentSettingCount={0}
        analysis={longAnalysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    const warning = screen.getByRole('region', {
      name: 'This config can run programs or change security settings',
    });
    expect(warning).toHaveTextContent(`command = ${longValue.slice(0, 160)}… (53 more characters)`);
    expect(warning).not.toHaveTextContent(longValue);

    const resetAnalysis = analyzeGhosttyConfig('command = /bin/zsh\ncommand =\nfont-size = 16');
    rerender(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={48}
        currentSettingCount={0}
        analysis={resetAnalysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(
      screen.queryByRole('region', {
        name: /security settings/,
      })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('dialog', { name: 'Review import' })
    ).not.toHaveAccessibleDescription(/security settings/);
  });

  it('writes out characters that would reorder a value on screen', () => {
    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={64}
        currentSettingCount={0}
        analysis={analyzeGhosttyConfig('command = /bin/a\u202eb\nfont-size = 1\u202e6')}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    const dialog = screen.getByRole('dialog', { name: 'Review import' });
    expect(screen.getByRole('region', { name: /can run programs/ })).toHaveTextContent('command = /bin/a\\u{202e}b');
    expectImportedInstruction('command', 'command = /bin/a\\u{202e}b');
    expect(dialog).toHaveTextContent('1\\u{202e}6');
    expect(dialog.textContent).not.toContain('\u202e');
  });

  it('keeps values with right-to-left letters in the order of the file', () => {
    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={64}
        currentSettingCount={0}
        analysis={analyzeGhosttyConfig('command = א; ls\nfont-size = א1')}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    // The notice and the instruction list.
    const values = screen.getAllByText('א; ls');
    expect(values).toHaveLength(2);
    for (const value of [...values, screen.getByText('א1')]) expect(value.closest('bdi')).toHaveAttribute('dir', 'ltr');
  });

  it('disables replacement when no meaningful instruction exists', () => {
    const analysis = analyzeGhosttyConfig('# comment only\nnot an instruction\n');

    render(
      <ImportReviewDialog
        open
        fileName="config"
        fileSize={34}
        currentSettingCount={2}
        analysis={analysis}
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />
    );

    expect(
      screen.getByRole('button', { name: 'Nothing usable to apply' })
    ).toBeDisabled();
  });
});
