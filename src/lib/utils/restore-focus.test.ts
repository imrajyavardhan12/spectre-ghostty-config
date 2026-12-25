import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isRestoringFocus, restoreFocus } from './restore-focus';

const byId = (id: string) => document.getElementById(id)!;

describe('restoreFocus', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="opener"></button>
      <button id="other" data-focus-fallback="preview"></button>
      <button id="disabled" data-focus-fallback="search" disabled></button>
      <button id="search" data-focus-fallback="search"></button>`;
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('focuses the target when it is still there', () => {
    restoreFocus(byId('opener'), 'search');
    expect(document.activeElement).toBe(byId('opener'));
  });

  it('uses the first matching fallback that can take focus when the target is gone', () => {
    const opener = byId('opener');
    opener.remove();
    restoreFocus(opener, 'search');
    expect(document.activeElement).toBe(byId('search'));
  });

  it('uses the fallback when there was no target, or nothing had focus', () => {
    restoreFocus(null, 'preview');
    expect(document.activeElement).toBe(byId('other'));
    restoreFocus(document.body, 'search');
    expect(document.activeElement).toBe(byId('search'));
  });

  it('says it is restoring only while it moves focus', () => {
    let during = false;
    byId('opener').addEventListener('focus', () => {
      during = isRestoringFocus();
    });
    restoreFocus(byId('opener'), 'search');
    expect(during).toBe(true);
    expect(isRestoringFocus()).toBe(false);
  });
});
