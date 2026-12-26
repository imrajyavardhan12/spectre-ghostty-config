import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { KeybindInput } from './KeybindInput';
import { getOptionById } from '@/data/ghostty-options';
import { useConfigStore } from '@/lib/store/config-store';
import type { KeybindOption } from '@/lib/schema/types';

const option = getOptionById('keybind') as KeybindOption;
const store = () => useConfigStore.getState();

describe('KeybindInput', () => {
  beforeEach(() => {
    act(() => store().resetAll());
  });

  it('says in text why a trigger is invalid, and clears it once fixed', () => {
    render(<KeybindInput option={option} />);
    const trigger = screen.getByRole('textbox', { name: 'Keybind trigger' });

    fireEvent.change(trigger, { target: { value: 'ctrl + a' } });
    const error = screen.getByText(/Remove the spaces/);
    expect(trigger.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(trigger.getAttribute('aria-describedby')!)?.contains(error)).toBe(true);

    fireEvent.change(trigger, { target: { value: 'ctrl+a' } });
    expect(screen.queryByText(/Remove the spaces/)).toBeNull();
    expect(trigger.getAttribute('aria-invalid')).toBe('false');
    expect(trigger.hasAttribute('aria-describedby')).toBe(false);
  });

  it('says in text why a saved keybind is invalid', () => {
    act(() => store().setValue('keybind', ['ctrl+esc=new_tab']));
    render(<KeybindInput option={option} />);
    expect(screen.getByText(/Invalid key: "esc"/)).toBeTruthy();
  });

  it('shows the = key and its action for a keybind on it', () => {
    act(() => store().setValue('keybind', ['==new_tab']));
    render(<KeybindInput option={option} />);
    expect(screen.getByTitle('=')).toBeTruthy();
    expect(screen.getByText('new_tab')).toBeTruthy();
  });

  it.each([
    ['resize/ctrl+h', true],
    ['chain', true],
    ['ctrl+a>b', true],
    ['=', true],
    ['global:/', false],
    [' ctrl+a', false],
    ['global:chain', false],
  ])('the trigger %j: the error shown and the Add button agree', (key, valid) => {
    // The first example fills in both fields.
    render(<KeybindInput option={option} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show keybind examples' }));
    fireEvent.click(screen.getByText('Copy selection'));
    const trigger = screen.getByRole('textbox', { name: 'Keybind trigger' });

    fireEvent.change(trigger, { target: { value: key } });
    expect(trigger.getAttribute('aria-invalid')).toBe(String(!valid));
    expect(trigger.hasAttribute('aria-describedby')).toBe(!valid);
    expect((screen.getByRole('button', { name: 'Add keybind' }) as HTMLButtonElement).disabled).toBe(!valid);
  });
});
