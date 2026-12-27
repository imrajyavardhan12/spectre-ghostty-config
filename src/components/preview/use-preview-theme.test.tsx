import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { usePreviewTheme } from './use-preview-theme';
import type { ThemeCatalogEntry } from '@/lib/utils/theme-catalog';

const { loadThemesMock } = vi.hoisted(() => ({ loadThemesMock: vi.fn() }));

vi.mock('@/lib/utils/themes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils/themes')>()),
  loadThemes: loadThemesMock,
}));

const createTheme = (name: string, background: string): ThemeCatalogEntry => ({
  name,
  appearance: 'dark',
  background,
  foreground: '#ffffff',
  palette: Array(16).fill(''),
});

const renderTheme = (initial: unknown) =>
  renderHook(({ theme }) => usePreviewTheme(theme), { initialProps: { theme: initial } });

describe('usePreviewTheme', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    loadThemesMock.mockResolvedValue([createTheme('Dracula', '#111111'), createTheme('Nord', '#222222')]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('gives the colors of the theme, and of the next one without loading again', async () => {
    const { result, rerender } = renderTheme('Dracula');
    expect(result.current).toEqual({ themeConfig: null, themeName: 'Dracula', status: 'loading' });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.themeConfig).toEqual({ background: '#111111', foreground: '#ffffff' });

    rerender({ theme: 'light:"Dracula",dark:"Nord"' });
    expect(result.current).toMatchObject({ themeName: 'Nord', status: 'ready', themeConfig: { background: '#222222' } });
  });

  it('does not load the themes until one is set', () => {
    expect(renderTheme(undefined).result.current.status).toBe('none');
    expect(renderTheme('/home/me/mine').result.current.status).toBe('unreadable');
    expect(loadThemesMock).not.toHaveBeenCalled();
  });

  it('shows a name that differs only by case, and gives the built-in one', async () => {
    const { result } = renderTheme('dracula');
    await waitFor(() => expect(result.current.status).toBe('other-case'));
    expect(result.current).toMatchObject({ themeName: 'Dracula', themeConfig: { background: '#111111' } });
  });

  it('tells a theme Ghostty does not bundle from one that could not be loaded', async () => {
    const { result, rerender } = renderTheme('Mine');
    await waitFor(() => expect(result.current.status).toBe('unknown'));

    loadThemesMock.mockRejectedValueOnce(new Error('offline'));
    const failed = renderTheme('Nord');
    await waitFor(() => expect(failed.result.current.status).toBe('failed'));

    // Choosing another theme tries again, and says nothing until that load ends.
    failed.rerender({ theme: 'Dracula' });
    expect(failed.result.current.status).toBe('loading');
    await waitFor(() => expect(failed.result.current.status).toBe('ready'));

    rerender({ theme: undefined });
    expect(result.current.status).toBe('none');
  });
});
