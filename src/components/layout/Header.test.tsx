import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Header } from './Header';
import { useConfigStore } from '@/lib/store/config-store';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe('Header export', () => {
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:spectre-config');
  const revokeObjectURL = vi.fn();
  const originalUrlMethods = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
  let downloadClick: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    downloadClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    act(() => {
      useConfigStore.getState().resetAll();
      useConfigStore.getState().setValue('font-size', 16);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.assign(URL, originalUrlMethods);
  });

  it('downloads the config on the click itself and keeps its URL alive while the save starts', async () => {
    render(<Header />);

    fireEvent.click(screen.getByRole('button', { name: 'Export config' }));

    expect(downloadClick).toHaveBeenCalledTimes(1);
    expect(await createObjectURL.mock.calls[0][0].text()).toContain('font-size = 16');
    expect(revokeObjectURL).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:spectre-config');
  });

  it('keeps the success tick for two seconds after the latest export', () => {
    render(<Header />);
    const exportButton = screen.getByRole('button', { name: 'Export config' });
    const tick = () => exportButton.querySelector('.lucide-check');

    fireEvent.click(exportButton);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    fireEvent.click(exportButton);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(tick()).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(tick()).not.toBeInTheDocument();
  });
});
