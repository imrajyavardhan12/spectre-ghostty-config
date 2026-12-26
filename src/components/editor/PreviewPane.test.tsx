import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PreviewPane } from './PreviewPane';
import { useConfigStore } from '@/lib/store/config-store';

// The terminal needs WASM and a canvas; the pane only has to host it.
vi.mock('@/components/preview', () => ({
  GhosttyPreview: ({ onViewConfig }: { onViewConfig?: () => void }) => (
    <button onClick={onViewConfig}>mock preview</button>
  ),
}));

describe('PreviewPane', () => {
  beforeEach(() => {
    act(() => {
      useConfigStore.getState().resetAll();
    });
  });

  it('switches between the preview and the config, and counts modified settings', () => {
    const onTabChange = vi.fn();
    act(() => {
      useConfigStore.getState().setValue('font-size', 16);
    });
    render(<PreviewPane tab="preview" onTabChange={onTabChange} onCollapse={vi.fn()} />);

    expect(screen.getByRole('tab', { name: 'Preview' }).getAttribute('aria-selected')).toBe('true');
    expect(within(screen.getByRole('tab', { name: /^Config/ })).getByText('1')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /^Config/ }));
    expect(onTabChange).toHaveBeenCalledWith('config');
  });

  it('hands the preview a way to open the config', () => {
    const onTabChange = vi.fn();
    render(<PreviewPane tab="preview" onTabChange={onTabChange} onCollapse={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'mock preview' }));

    expect(onTabChange).toHaveBeenCalledWith('config');
  });

  it('puts Copy, Download and Share in the header on the config tab only', () => {
    const { rerender } = render(<PreviewPane tab="preview" onTabChange={vi.fn()} onCollapse={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Copy/ })).toBeNull();

    rerender(<PreviewPane tab="config" onTabChange={vi.fn()} onCollapse={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Copy/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
  });

  it('numbers the config lines and keeps the numbers out of the text', () => {
    act(() => {
      useConfigStore.getState().setValue('font-size', 16);
    });
    render(<PreviewPane tab="config" onTabChange={vi.fn()} onCollapse={vi.fn()} />);

    const pre = document.querySelector('pre')!;
    expect(pre.textContent).toContain('font-size = 16');
    expect(pre.querySelector('[aria-hidden="true"]')?.textContent).toBe('1');
  });

  it('updates the config when only the target version or the theme name changes', () => {
    const store = () => useConfigStore.getState();
    const target = store().targetVersion;
    act(() => store().loadConfig({ 'progress-style': false }));
    render(<PreviewPane tab="config" onTabChange={vi.fn()} onCollapse={vi.fn()} />);
    const pre = document.querySelector('pre')!;
    expect(pre.textContent).not.toContain('newer than');

    act(() => store().setTargetVersion('1.1.0'));
    expect(pre.textContent).toContain('requires Ghostty newer than 1.1.0: progress-style');
    act(() => store().setTargetVersion(target));
    expect(pre.textContent).not.toContain('newer than');

    act(() => store().setAppliedTheme('Dracula'));
    expect(pre.textContent).toContain('# Theme: Dracula');
  });

  it('scrolls the config sideways and by keyboard instead of clipping long lines', () => {
    act(() => {
      useConfigStore.getState().setValue('font-size', 16);
    });
    render(<PreviewPane tab="config" onTabChange={vi.fn()} onCollapse={vi.fn()} />);

    const region = screen.getByRole('region', { name: 'Generated config' });
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.className).toContain('overflow-auto');
  });

  it('collapses from the header', () => {
    const onCollapse = vi.fn();
    render(<PreviewPane tab="preview" onTabChange={vi.fn()} onCollapse={onCollapse} />);

    fireEvent.click(screen.getByRole('button', { name: 'Collapse preview pane' }));

    expect(onCollapse).toHaveBeenCalledTimes(1);
  });

  it('announces clipboard failures on Copy and Share in a status region and clears them on retry or tab switch', async () => {
    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    act(() => {
      useConfigStore.getState().setValue('font-size', 16);
    });
    const { rerender } = render(<PreviewPane tab="config" onTabChange={vi.fn()} onCollapse={vi.fn()} />);

    // The status region is always on the page, so wait for its text rather than for the element.
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Couldn.t copy to the clipboard/));
    expect(screen.queryByRole('button', { name: 'Copied!' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('button', { name: 'Copied!' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Config copied to the clipboard');

    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Couldn.t copy the share link/));
    expect(screen.queryByRole('button', { name: 'Link Copied!' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(await screen.findByRole('button', { name: 'Link Copied!' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Share link copied to the clipboard');

    // A prop-driven tab transition clears any visible clipboard error.
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Couldn.t copy to the clipboard/));
    rerender(<PreviewPane tab="preview" onTabChange={vi.fn()} onCollapse={vi.fn()} />);
    rerender(<PreviewPane tab="config" onTabChange={vi.fn()} onCollapse={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('ignores a clipboard write that settles after a newer one or after leaving the config tab', async () => {
    const settle: Array<{ resolve: () => void; reject: (error: Error) => void }> = [];
    const writeText = vi.fn(() => new Promise<void>((resolve, reject) => settle.push({ resolve, reject })));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    act(() => {
      useConfigStore.getState().setValue('font-size', 16);
    });
    const { rerender } = render(<PreviewPane tab="config" onTabChange={vi.fn()} onCollapse={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await act(async () => settle[1].resolve());
    await act(async () => settle[0].reject(new Error('denied')));

    expect(screen.getByRole('status')).toHaveTextContent('Share link copied to the clipboard');
    expect(screen.getByRole('button', { name: 'Link Copied!' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    rerender(<PreviewPane tab="preview" onTabChange={vi.fn()} onCollapse={vi.fn()} />);
    await act(async () => settle[2].reject(new Error('denied')));

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
