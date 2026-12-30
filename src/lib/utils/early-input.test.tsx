import { act, useState } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NOTE_EARLY_INPUT, takeEarlyInput } from './early-input';

/** The page of a config, whose size is 13 unless it is set. The output is what React knows, and no size is a step to one. */
function Page({ shownSize = '13' }: { shownSize?: string }) {
  const [text, setText] = useState('');
  const [typedSize, setSize] = useState<string | null>(null);
  const [version, setVersion] = useState('1.4');
  const size = typedSize ?? shownSize;
  return (
    <>
      <output>{[text, size, version].join(' | ')}</output>
      <input id="text" value={text} onChange={(event) => setText(event.target.value)} />
      <input id="size" type="number" value={size} onChange={(event) => setSize(event.target.value)} onBlur={() => typedSize === '' && setSize(null)} />
      {['1.3', '1.4'].map((value) => (
        <input key={value} id={value} type="radio" name="version" checked={version === value} onChange={() => setVersion(value)} />
      ))}
    </>
  );
}

const known = () => document.querySelector('output')!.textContent;
const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(id), value);
  field(id).dispatchEvent(new Event('input', { bubbles: true }));
};

describe('takeEarlyInput', () => {
  let root: Root;
  /** React takes over the page the server sent. */
  const start = async () => {
    root = await act(() => hydrateRoot(document.getElementById('page')!, <Page />));
  };
  /** React draws the page again, with the config by now, and learns what was typed. */
  const load = async (saved = {}, shownSize?: string) => {
    const replay = takeEarlyInput();
    await act(() => root.render(<Page shownSize={shownSize} />));
    expect([field('text').value, field('size').value]).toEqual(['', shownSize ?? '13']);
    await act(() => replay(saved));
  };

  beforeEach(() => {
    document.body.innerHTML = `<div id="page">${renderToString(<Page />)}</div>`;
    // As the browser does with the script in the page.
    new Function(NOTE_EARLY_INPUT)();
  });
  afterEach(async () => {
    await act(() => root.unmount());
    delete window.takeEarlyFields;
  });

  it('keeps what was typed before React started', async () => {
    type('text', 'Fir');
    type('text', 'Fira Code');
    type('size', '16');
    await start();
    expect(known()).toBe(' | 13 | 1.4');

    await load();
    expect(known()).toBe('Fira Code | 16 | 1.4');
    expect([field('text').value, field('size').value]).toEqual(['Fira Code', '16']);
  });

  it('works too when nothing was drawn again since', async () => {
    type('text', 'Fira Code');
    await start();
    await act(() => takeEarlyInput()({}));

    expect(known()).toBe('Fira Code | 13 | 1.4');
  });

  it.each([
    ['gives way to a saved value nobody saw', { size: 20 }, '20', ' | 20 | 1.4'],
    ['changes a saved value that was there to see', { size: 13 }, '13', ' | 16 | 1.4'],
    ['changes a default, also where it is another one', {}, '12', ' | 16 | 1.4'],
  ])('%s', async (_, saved, shownSize, expected) => {
    type('size', '16');
    await start();
    await load(saved, shownSize);

    expect(known()).toBe(expected);
    expect(field('size').value).toBe(expected.split(' | ')[1]);
  });

  it('leaves a field as it is drawn when the text was put back', async () => {
    type('size', '16');
    type('size', '13');
    await start();
    await load({}, '12');

    expect(known()).toBe(' | 12 | 1.4');
    expect(field('size').value).toBe('12');
  });

  it('adds to a list that has saved values', async () => {
    type('text', 'Fira Code');
    await start();
    // The field for another one of them is empty, whatever is in the list.
    await load({ text: ['Menlo'] });

    expect(known()).toBe('Fira Code | 13 | 1.4');
  });

  it('tells a field that it was left', async () => {
    type('size', '');
    await start();
    await load();
    expect(known()).toBe(' | 13 | 1.4');
  });

  it('keeps the field in use, with the caret where it was', async () => {
    field('text').focus();
    type('text', 'Fira Cde');
    field('text').setSelectionRange(6, 7);
    await start();
    await load();

    expect(document.activeElement).toBe(field('text'));
    expect([field('text').selectionStart, field('text').selectionEnd]).toEqual([6, 7]);
  });

  it('picks the choice that was clicked last', async () => {
    field('1.3').click();
    field('1.4').click();
    field('1.3').click();
    await start();
    await load();

    expect(known()).toBe(' | 13 | 1.3');
    expect(field('1.3').checked).toBe(true);
  });

  it('ignores text the browser put back by itself, and what is typed later', async () => {
    field('text').value = 'from another page';
    await start();
    await act(() => takeEarlyInput()({}));
    expect(known()).toBe(' | 13 | 1.4');

    await act(() => type('text', 'now'));
    await act(() => takeEarlyInput()({}));
    expect(known()).toBe('now | 13 | 1.4');
  });
});
