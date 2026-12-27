import { readFileSync } from 'node:fs';
import { Ghostty } from 'ghostty-web';
import { vi } from 'vitest';

/** The engine the site serves, for tests that check what Ghostty itself makes of some text. */
export async function loadEngine(): Promise<Ghostty> {
  const wasm = readFileSync('public/ghostty-vt.wasm');
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(wasm));
  try {
    return await Ghostty.load('/ghostty-vt.wasm');
  } finally {
    fetchSpy.mockRestore();
  }
}
