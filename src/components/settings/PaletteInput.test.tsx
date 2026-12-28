import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { PaletteInput } from './PaletteInput';
import { getOptionById } from '@/data/ghostty-options';
import { useConfigStore } from '@/lib/store/config-store';
import type { PaletteOption } from '@/lib/schema/types';

const option = getOptionById('palette') as PaletteOption;

describe('PaletteInput', () => {
  beforeEach(() => {
    act(() => {
      useConfigStore.getState().resetAll();
    });
  });

  it('paints a swatch for every color form Ghostty reads, including those added in 1.4', () => {
    act(() => {
      useConfigStore.getState().setValue('palette', ['1=rgb:ff/00/00', '2=rgbi:0/1/0', '3=#0000ffff0000', '4=abcdef', '5=dark slate gray']);
    });
    const { container } = render(<PaletteInput option={option} />);
    const swatches = [...container.querySelectorAll('button')].map((button) => button.style.backgroundColor);

    expect(swatches).toEqual(expect.arrayContaining(['rgb(255, 0, 0)', 'rgb(0, 255, 0)', 'rgb(171, 205, 239)', 'rgb(47, 79, 79)']));
  });

  it("shows Ghostty's own colors where none is set", () => {
    const { container } = render(<PaletteInput option={option} />);
    const swatches = [...container.querySelectorAll('button')].map((button) => button.style.backgroundColor);

    expect(swatches).toHaveLength(16);
    expect(swatches.slice(0, 3)).toEqual(['rgb(29, 31, 33)', 'rgb(204, 102, 102)', 'rgb(181, 189, 104)']);
    expect(swatches[15]).toBe('rgb(234, 234, 234)');
  });

  it('stores a typed color only once Ghostty would read it, and says why until then', () => {
    render(<PaletteInput option={option} />);
    fireEvent.click(screen.getByRole('button', { name: 'Choose Red, color 1' }));
    const input = screen.getByLabelText('Red value') as HTMLInputElement;
    expect(input.placeholder).toBe('#cc6666');

    fireEvent.change(input, { target: { value: '#ff00' } });
    expect(input.value).toBe('#ff00');
    expect(useConfigStore.getState().config.palette).toBeUndefined();
    expect(screen.getByRole('alert').textContent).toContain('Not applied until fixed.');

    fireEvent.change(input, { target: { value: 'ff0000' } });
    expect(input.value).toBe('ff0000');
    expect(useConfigStore.getState().config.palette).toEqual(['1=#ff0000']);
    expect(screen.queryByRole('alert')).toBeNull();

    // A later mistake keeps the last good color, and leaving the field shows it again.
    fireEvent.change(input, { target: { value: 'ff000' } });
    expect(useConfigStore.getState().config.palette).toEqual(['1=#ff0000']);
    fireEvent.blur(input);
    expect(input.value).toBe('#ff0000');
  });

  it('goes back to the default when the text is cleared, and leaves other colors alone', () => {
    act(() => {
      useConfigStore.getState().setValue('palette', ['1=#ff0000', '200=#123456']);
    });
    render(<PaletteInput option={option} />);
    fireEvent.click(screen.getByRole('button', { name: 'Choose Red, color 1' }));
    const input = screen.getByLabelText('Red value') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(useConfigStore.getState().config.palette).toEqual(['200=#123456']);
  });

  it('replaces the typed text with a picked color', () => {
    render(<PaletteInput option={option} />);
    fireEvent.click(screen.getByRole('button', { name: 'Choose Bright White, color 15' }));
    const input = screen.getByLabelText('Bright White value') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '#12' } });
    fireEvent.change(screen.getByLabelText('Bright White picker'), { target: { value: '#abcdef' } });
    expect(input.value).toBe('#abcdef');
    expect(useConfigStore.getState().config.palette).toEqual(['15=#abcdef']);
  });
});
