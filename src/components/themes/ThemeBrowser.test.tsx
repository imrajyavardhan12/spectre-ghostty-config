import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeBrowser } from './ThemeBrowser';
import { useConfigStore } from '@/lib/store/config-store';
import type { ThemeAppearance, ThemeCatalogEntry } from '@/lib/utils/theme-catalog';

const { loadThemesMock } = vi.hoisted(() => ({ loadThemesMock: vi.fn() }));

vi.mock('@/lib/utils/themes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils/themes')>()),
  loadThemes: loadThemesMock,
}));

function createTheme(name: string, appearance: ThemeAppearance = 'dark'): ThemeCatalogEntry {
  return {
    name,
    appearance,
    background: appearance === 'dark' ? '#111111' : '#eeeeee',
    foreground: '#888888',
    palette: Array(16).fill('#777777'),
  };
}

const themes = [
  createTheme('Aardvark Blue'),
  createTheme('Alabaster', 'light'),
  createTheme('Dracula'),
  createTheme('Nord'),
  createTheme('Nord Light', 'light'),
];

const shownNames = () => screen.queryAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);
const chooseFilter = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const search = (value: string) =>
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search themes' }), { target: { value } });

describe('ThemeBrowser', () => {
  beforeEach(() => {
    loadThemesMock.mockResolvedValue(themes);
    useConfigStore.getState().loadConfig({});
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('starts with the featured themes and counts them', async () => {
    render(
      <StrictMode>
        <ThemeBrowser />
      </StrictMode>
    );

    expect(await screen.findByText('2 of 5 themes')).toBeInTheDocument();
    expect(shownNames()).toEqual(['Dracula', 'Nord']);
  });

  it('filters by appearance, with featured themes first', async () => {
    render(<ThemeBrowser />);
    await screen.findByText('2 of 5 themes');

    chooseFilter('All');
    expect(shownNames()).toEqual(['Dracula', 'Nord', 'Aardvark Blue', 'Alabaster', 'Nord Light']);
    expect(screen.getByText('5 themes')).toBeInTheDocument();

    chooseFilter('Dark');
    expect(shownNames()).toEqual(['Dracula', 'Nord', 'Aardvark Blue']);

    chooseFilter('Light');
    expect(shownNames()).toEqual(['Alabaster', 'Nord Light']);
  });

  it('searches every theme while Featured is selected, and only the chosen appearance otherwise', async () => {
    render(<ThemeBrowser />);
    await screen.findByText('2 of 5 themes');

    search(' nord ');
    expect(shownNames()).toEqual(['Nord', 'Nord Light']);

    chooseFilter('Light');
    expect(shownNames()).toEqual(['Nord Light']);

    chooseFilter('Featured');
    search('   ');
    expect(shownNames()).toEqual(['Dracula', 'Nord']);
  });

  it('explains an empty search and clears it', async () => {
    render(<ThemeBrowser />);
    await screen.findByText('2 of 5 themes');

    search('zzz');
    expect(screen.getByText('No themes found')).toBeInTheDocument();
    expect(screen.getByText('Nothing matches “zzz”.')).toBeInTheDocument();

    chooseFilter('Dark');
    expect(screen.getByText('Nothing matches “zzz” in dark themes.')).toBeInTheDocument();

    // The field has its own clear control; the empty state's button comes last.
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear search' })[1]);
    expect(screen.getByRole('searchbox', { name: 'Search themes' })).toHaveValue('');
    expect(screen.getByRole('searchbox', { name: 'Search themes' })).toHaveFocus();
    expect(shownNames()).toEqual(['Dracula', 'Nord', 'Aardvark Blue']);
  });

  it('loads the themes again from Try again without reloading the page', async () => {
    loadThemesMock.mockRejectedValueOnce(new Error('offline'));

    render(<ThemeBrowser />);
    expect(await screen.findByText('Failed to load themes')).toBeInTheDocument();
    expect(screen.getByText('offline')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('2 of 5 themes')).toBeInTheDocument();
    expect(screen.queryByText('Failed to load themes')).not.toBeInTheDocument();
  });

  it('replaces the colors of the config, keeps its other settings, and tells the page', async () => {
    useConfigStore.getState().loadConfig({ 'font-size': 15, theme: 'Nord', 'cursor-color': '#ff0000' });
    const onApplied = vi.fn();
    render(<ThemeBrowser onApplied={onApplied} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Apply Dracula theme' }));

    const { config, appliedTheme } = useConfigStore.getState();
    expect(config).toEqual({
      'font-size': 15,
      background: '#111111',
      foreground: '#888888',
      palette: Array.from({ length: 16 }, (_, index) => `${index}=#777777`),
    });
    expect(appliedTheme).toBe('Dracula');
    expect(onApplied).toHaveBeenCalledWith(themes[2]);
    const results = document.getElementById('theme-results')!;
    expect(within(results).getByRole('button', { name: 'Applied Dracula theme' })).toBeInTheDocument();
  });
});
