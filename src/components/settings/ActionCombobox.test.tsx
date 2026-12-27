import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ActionCombobox } from './ActionCombobox';
import { KEYBIND_ACTIONS } from '@/lib/utils/keybind-validation';

const onChange = vi.fn<(value: string) => void>();

const picker = () => screen.getByRole('combobox', { name: /^Keybind action/ });
const search = () => screen.getByPlaceholderText('Search actions...');
/** The list item for an action or an option, found by the name it shows. */
const item = (name: string) => screen.getByText(name, { selector: '[cmdk-item], [cmdk-item] *' }).closest('[cmdk-item]') as HTMLElement;
const shownActions = () => Array.from(document.querySelectorAll('[cmdk-item]'), (el) => el.getAttribute('data-value'));

function openPicker(value = '') {
  render(<ActionCombobox value={value} onChange={onChange} />);
  fireEvent.click(picker());
}

describe('ActionCombobox', () => {
  beforeAll(() => {
    // jsdom has no layout, and cmdk scrolls the highlighted item into view.
    Element.prototype.scrollIntoView = () => {};
  });

  beforeEach(() => {
    onChange.mockReset();
  });

  it('shows and names the chosen action, or a placeholder without one', () => {
    const { rerender } = render(<ActionCombobox value="" onChange={onChange} placeholder="Pick one" />);
    expect(picker()).toHaveTextContent('Pick one');
    expect(picker()).toHaveAccessibleName('Keybind action: Pick one');

    rerender(<ActionCombobox value="goto_tab:3" onChange={onChange} placeholder="Pick one" />);
    expect(picker()).toHaveTextContent('goto_tab:3');
    expect(picker()).toHaveAccessibleName('Keybind action: goto_tab:3');
  });

  it('offers every action once', () => {
    openPicker();
    expect(shownActions().sort()).toEqual(KEYBIND_ACTIONS.map((a) => a.action).sort());
  });

  it('finds actions by name or description, and says when there are none', () => {
    openPicker();

    fireEvent.change(search(), { target: { value: 'RELOAD_config' } });
    expect(shownActions()).toEqual(['reload_config']);

    fireEvent.change(search(), { target: { value: 'quick terminal dropdown' } });
    expect(shownActions()).toEqual(['toggle_quick_terminal']);

    fireEvent.change(search(), { target: { value: 'no such action' } });
    expect(shownActions()).toEqual([]);
    expect(screen.getByText('No action found.')).toBeInTheDocument();
  });

  it('picks an action without a parameter and closes', () => {
    openPicker();
    fireEvent.click(item('reload_config'));

    expect(onChange.mock.calls).toEqual([['reload_config']]);
    expect(picker()).toHaveAttribute('aria-expanded', 'false');
  });

  it.each([
    ['plain', 'copy_to_clipboard:plain'],
    ['default', 'copy_to_clipboard'],
  ])('picks the %s option of an action whose parameter is optional', (option, expected) => {
    openPicker();
    fireEvent.click(item('copy_to_clipboard'));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(item(option));
    expect(onChange.mock.calls).toEqual([[expected]]);
    expect(picker()).toHaveAttribute('aria-expanded', 'false');
  });

  it('offers no default when the parameter is required', () => {
    openPicker();
    fireEvent.click(item('goto_split'));

    const options = KEYBIND_ACTIONS.find((a) => a.action === 'goto_split')!.paramOptions;
    expect(shownActions()).toEqual(options);
  });

  it.each(['the Add button', 'Enter'])('asks for a typed parameter and takes it with %s', (how) => {
    openPicker();
    fireEvent.click(item('goto_tab'));
    const input = screen.getByPlaceholderText('Enter value...');
    const add = screen.getByRole('button', { name: 'Add' });
    const submit = () => (how === 'Enter' ? fireEvent.keyDown(input, { key: 'Enter' }) : fireEvent.click(add));

    expect(add).toBeDisabled();
    submit();
    expect(onChange).not.toHaveBeenCalled();
    expect(picker()).toHaveAttribute('aria-expanded', 'true');

    fireEvent.change(input, { target: { value: '3' } });
    submit();
    expect(onChange.mock.calls).toEqual([['goto_tab:3']]);
    expect(picker()).toHaveAttribute('aria-expanded', 'false');
  });

  it('goes back to the list and forgets the typed parameter', () => {
    openPicker();
    fireEvent.click(item('goto_tab'));
    fireEvent.change(screen.getByPlaceholderText('Enter value...'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect(search()).toBeInTheDocument();

    fireEvent.click(item('scroll_to_row'));
    expect(screen.getByPlaceholderText('Enter value...')).toHaveValue('');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('starts from the full list again after being closed halfway', () => {
    openPicker('new_tab');
    fireEvent.change(search(), { target: { value: 'goto_tab' } });
    fireEvent.click(item('goto_tab'));
    fireEvent.keyDown(screen.getByPlaceholderText('Enter value...'), { key: 'Escape' });
    expect(picker()).toHaveAttribute('aria-expanded', 'false');
    expect(picker()).toHaveTextContent('new_tab');
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(picker());
    expect(search()).toHaveValue('');
    expect(shownActions()).toHaveLength(KEYBIND_ACTIONS.length);
  });

  it('checks the current action, and the current option inside it', () => {
    const checked = () =>
      Array.from(document.querySelectorAll('[cmdk-item]'))
        .filter((el) => el.querySelector('svg')?.classList.contains('opacity-100'))
        .map((el) => el.getAttribute('data-value'));

    openPicker('copy_to_clipboard:html');
    expect(checked()).toEqual(['copy_to_clipboard']);

    fireEvent.click(item('copy_to_clipboard'));
    expect(checked()).toEqual(['html']);
  });

  it('marks what an action needs and where it works', () => {
    openPicker();
    expect(within(item('copy_to_clipboard')).getByText('optional')).toBeInTheDocument();
    expect(within(item('goto_split')).getByText('options')).toBeInTheDocument();
    expect(within(item('goto_tab')).getByText('param')).toBeInTheDocument();
    expect(within(item('close_all_windows')).getByText('macos')).toBeInTheDocument();
  });
});
