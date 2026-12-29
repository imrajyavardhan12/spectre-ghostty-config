import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { act } from '@testing-library/react';
import { NumberInput } from './NumberInput';
import { getOptionById } from '@/data/ghostty-options';
import { forgetPreviewPlatform } from '@/lib/hooks/use-preview-platform';
import { useConfigStore } from '@/lib/store/config-store';
import type { NumberOption } from '@/lib/schema/types';

const option: NumberOption = {
  id: 'cursor-opacity',
  name: 'Cursor Opacity',
  description: 'Opacity of the cursor.',
  type: 'number',
  numberKind: 'float',
  floatBits: 64,
  default: 1,
  category: 'cursor',
  min: 0,
  max: 1,
  step: 0.05,
};

describe('NumberInput', () => {
  beforeEach(() => {
    act(() => {
      useConfigStore.getState().resetAll();
    });
  });

  afterEach(() => {
    localStorage.removeItem('spectre-preview-platform');
    forgetPreviewPlatform();
  });

  it('shows an inline warning when Ghostty will clamp an out-of-range value', () => {
    render(<NumberInput option={option} showSlider={false} />);

    fireEvent.change(screen.getByLabelText('Cursor Opacity'), {
      target: { value: '2' },
    });

    expect(useConfigStore.getState().config['cursor-opacity']).toBe(2);
    expect(screen.getByText('Ghostty will clamp values above 1 down to 1.')).toBeTruthy();
  });

  it('steps by the option step without float drift and stays inside the range', () => {
    render(<NumberInput option={option} showSlider={false} />);

    fireEvent.click(screen.getByRole('button', { name: 'Decrease Cursor Opacity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Cursor Opacity' }));
    expect(useConfigStore.getState().config['cursor-opacity']).toBe(0.9);

    fireEvent.click(screen.getByRole('button', { name: 'Increase Cursor Opacity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Increase Cursor Opacity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Increase Cursor Opacity' }));
    expect(useConfigStore.getState().config['cursor-opacity']).toBe(1);
  });

  it('does not turn an emptied field into zero, and shows the value again on blur', () => {
    render(<NumberInput option={option} showSlider={false} />);
    const input = screen.getByLabelText('Cursor Opacity') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(useConfigStore.getState().config).toEqual({});

    fireEvent.change(input, { target: { value: '0.5' } });
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input.value).toBe('0.5');
    expect(useConfigStore.getState().config['cursor-opacity']).toBe(0.5);
  });

  it('keeps every digit when a retyped number starts with the stored one', () => {
    act(() => useConfigStore.getState().setValue('window-width', 1));
    render(<NumberInput option={getOptionById('window-width') as NumberOption} />);
    const input = screen.getByLabelText('Initial Width') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: '1' } });
    expect(input.value).toBe('1');
    fireEvent.change(input, { target: { value: '12' } });
    expect(useConfigStore.getState().config['window-width']).toBe(12);
  });

  it('does not step an unset limit down to a real zero', () => {
    render(<NumberInput option={getOptionById('linux-cgroup-processes-limit') as NumberOption} />);

    fireEvent.click(screen.getByRole('button', { name: 'Decrease CGroup Process Limit' }));
    expect(useConfigStore.getState().config).toEqual({});

    fireEvent.click(screen.getByRole('button', { name: 'Increase CGroup Process Limit' }));
    expect(useConfigStore.getState().config).toEqual({ 'linux-cgroup-processes-limit': 1 });
  });

  it('leaves an option Ghostty has no default for unset, and tells zero from unset', () => {
    render(<NumberInput option={getOptionById('window-position-x') as NumberOption} />);
    const input = screen.getByLabelText('Window Position X') as HTMLInputElement;
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('Not set');

    fireEvent.change(input, { target: { value: '0' } });
    expect(useConfigStore.getState().config).toEqual({ 'window-position-x': 0 });

    fireEvent.change(input, { target: { value: '' } });
    expect(useConfigStore.getState().config).toEqual({});

    fireEvent.click(screen.getByRole('button', { name: 'Decrease Window Position X' }));
    expect(useConfigStore.getState().config).toEqual({ 'window-position-x': -1 });
  });

  it('keeps a number Ghostty would reject out of the config and says why', () => {
    render(<NumberInput option={getOptionById('window-width') as NumberOption} />);
    const input = screen.getByRole('spinbutton') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '100' } });
    fireEvent.change(input, { target: { value: '100.5' } });
    fireEvent.blur(input);
    expect(input.value).toBe('100.5');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Use a whole number from 0 to 4294967295.')).toBeTruthy();
    expect(useConfigStore.getState().config).toEqual({ 'window-width': 100 });

    // Stepping goes on from the stored number, and typing a valid one clears the error.
    fireEvent.click(screen.getByRole('button', { name: /^Increase/ }));
    expect(input.value).toBe('101');
    fireEvent.change(input, { target: { value: '-1' } });
    fireEvent.change(input, { target: { value: '80' } });
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(useConfigStore.getState().config).toEqual({ 'window-width': 80 });
  });

  it('steps no further than the number type Ghostty stores', () => {
    render(<NumberInput option={getOptionById('window-position-x') as NumberOption} />);
    const input = screen.getByRole('spinbutton');

    for (const [value, button] of [[32767, /^Increase/], [-32768, /^Decrease/]] as const) {
      fireEvent.change(input, { target: { value: String(value) } });
      fireEvent.click(screen.getByRole('button', { name: button }));
      expect(useConfigStore.getState().config).toEqual({ 'window-position-x': value });
    }
  });

  it('keeps the precision of a typed value when stepping', () => {
    render(<NumberInput option={option} showSlider={false} />);

    fireEvent.change(screen.getByLabelText('Cursor Opacity'), { target: { value: '0.234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Increase Cursor Opacity' }));
    expect(useConfigStore.getState().config['cursor-opacity']).toBe(0.284);
  });

  it("warns at Ghostty's own font size limits, not at the ends of the slider", () => {
    render(<NumberInput option={getOptionById('font-size') as NumberOption} />);
    const input = screen.getByLabelText('Font Size');

    fireEvent.change(input, { target: { value: '200' } });
    expect(useConfigStore.getState().config['font-size']).toBe(200);
    expect(screen.queryByRole('status')).toBeNull();
    const slider = screen.getByRole('slider');
    expect([slider.getAttribute('aria-valuemin'), slider.getAttribute('aria-valuemax')]).toEqual(['4', '128']);

    fireEvent.change(input, { target: { value: '300' } });
    expect(screen.getByRole('status').textContent).toBe('Ghostty will clamp values above 255 down to 255 when it reloads the config.');
  });

  it('starts from the default of the system under the preview', () => {
    localStorage.setItem('spectre-preview-platform', 'linux');
    forgetPreviewPlatform();
    const { unmount } = render(<NumberInput option={getOptionById('font-size') as NumberOption} showSlider={false} />);
    const input = screen.getByLabelText('Font Size') as HTMLInputElement;

    expect(input.value).toBe('12');
    // Showing it sets nothing.
    expect(useConfigStore.getState().config).toEqual({});
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Font Size' }));
    expect(useConfigStore.getState().config).toEqual({ 'font-size': 11.5 });
    unmount();

    localStorage.setItem('spectre-preview-platform', 'macos');
    forgetPreviewPlatform();
    act(() => useConfigStore.getState().resetAll());
    render(<NumberInput option={getOptionById('font-size') as NumberOption} />);
    expect((screen.getByLabelText('Font Size') as HTMLInputElement).value).toBe('13');
  });

  it("doesn't claim a limit Ghostty doesn't have", () => {
    render(<NumberInput option={getOptionById('quick-terminal-animation-duration') as NumberOption} />);

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '20' } });
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '-1' } });
    expect(screen.queryByRole('status')).toBeNull();
    const slider = screen.getByRole('slider');
    expect([slider.getAttribute('aria-valuemin'), slider.getAttribute('aria-valuemax')]).toEqual(['0', '10']);
  });
});
