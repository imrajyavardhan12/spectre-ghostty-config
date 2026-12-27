import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeInput } from './ThemeInput';
import { getOptionById } from '@/data/ghostty-options';
import { useConfigStore } from '@/lib/store/config-store';
import type { StringOption } from '@/lib/schema/types';
import { GHOSTTY_BUILTIN_THEMES_ADDED_IN } from '@/data/ghostty-builtin-themes';
import { GHOSTTY_COMPATIBILITY_VERSION } from '@/lib/compatibility';

const option = getOptionById('theme') as StringOption;

function openList() {
  fireEvent.click(screen.getByRole('combobox', { name: /Color Theme/ }));
}

describe('ThemeInput', () => {
  beforeAll(() => {
    // cmdk scrolls the highlighted item into view; jsdom doesn't implement it.
    Element.prototype.scrollIntoView = () => {};
  });

  beforeEach(() => {
    act(() => {
      useConfigStore.getState().resetAll();
      // resetAll leaves the target version and the hide toggle alone.
      useConfigStore.getState().setTargetVersion(GHOSTTY_COMPATIBILITY_VERSION);
      useConfigStore.getState().setHideUnsupported(false);
    });
  });

  it('shows the default and links to the full theme browser', () => {
    render(<ThemeInput option={option} />);

    expect(screen.getByRole('combobox', { name: /Color Theme/ }).textContent).toContain(
      'None (Ghostty default)'
    );
    expect(screen.getByRole('link', { name: /Browse all themes/ }).getAttribute('href')).toBe('/themes');
  });

  it('sets a built-in theme and clears it with None', () => {
    render(<ThemeInput option={option} />);

    openList();
    fireEvent.click(screen.getByRole('option', { name: 'Dracula' }));
    expect(useConfigStore.getState().config.theme).toBe('Dracula');
    expect(screen.getByRole('combobox', { name: /Color Theme/ }).textContent).toContain('Dracula');

    openList();
    fireEvent.click(screen.getByRole('option', { name: 'None (Ghostty default)' }));
    expect(useConfigStore.getState().config.theme).toBeUndefined();
  });

  it('starts the next search empty after a pick', () => {
    render(<ThemeInput option={option} />);

    openList();
    fireEvent.change(screen.getByPlaceholderText('Search themes...'), { target: { value: 'dracu' } });
    fireEvent.click(screen.getByRole('option', { name: 'Dracula' }));

    openList();
    expect((screen.getByPlaceholderText('Search themes...') as HTMLInputElement).value).toBe('');
  });

  it('does not offer a wrong-case built-in name as a custom value', () => {
    render(<ThemeInput option={option} />);

    openList();
    fireEvent.change(screen.getByPlaceholderText('Search themes...'), { target: { value: 'dracula' } });

    expect(screen.queryByRole('option', { name: /^Use / })).toBeNull();
    expect(screen.getByRole('option', { name: 'Dracula' })).toBeTruthy();
  });

  it('accepts a custom value such as a light/dark pair', () => {
    render(<ThemeInput option={option} />);

    openList();
    fireEvent.change(screen.getByPlaceholderText('Search themes...'), {
      target: { value: 'light:Dracula,dark:Nord' },
    });
    fireEvent.click(screen.getByRole('option', { name: /Use light:Dracula,dark:Nord/ }));

    expect(useConfigStore.getState().config.theme).toBe('light:Dracula,dark:Nord');
  });

  it('flags themes a newer Ghostty added when an older release is targeted, and leaves them out when hiding', () => {
    const added = Object.keys(GHOSTTY_BUILTIN_THEMES_ADDED_IN)[0];
    act(() => {
      useConfigStore.getState().setTargetVersion('1.3.1');
    });
    render(<ThemeInput option={option} />);

    openList();
    expect(screen.getByRole('option', { name: new RegExp(`^${added}`) }).textContent).toContain('Needs 1.4');
    expect(screen.getByRole('option', { name: 'Dracula' }).textContent).not.toContain('Needs');

    act(() => {
      useConfigStore.getState().setHideUnsupported(true);
    });
    expect(screen.queryByRole('option', { name: new RegExp(`^${added}`) })).toBeNull();
    expect(screen.getByRole('option', { name: 'Dracula' })).toBeTruthy();
  });

  it('shows no version flag on the stable target', () => {
    const added = Object.keys(GHOSTTY_BUILTIN_THEMES_ADDED_IN)[0];
    render(<ThemeInput option={option} />);

    openList();
    expect(screen.getByRole('option', { name: new RegExp(`^${added}`) }).textContent).not.toContain('Needs');
  });

  it('explains a light and dark pair instead of offering half of one', () => {
    render(<ThemeInput option={option} />);
    openList();
    const search = screen.getByPlaceholderText('Search themes...');

    fireEvent.change(search, { target: { value: 'light:Dracula' } });
    expect(screen.getByText(/use light:First Theme,dark:Second Theme/)).toBeTruthy();
    expect(screen.queryByRole('option', { name: /^Use/ })).toBeNull();

    fireEvent.change(search, { target: { value: 'light:Dracula,dark:Nord' } });
    fireEvent.click(screen.getByRole('option', { name: /^Use/ }));
    expect(useConfigStore.getState().config.theme).toBe('light:Dracula,dark:Nord');
  });
});
