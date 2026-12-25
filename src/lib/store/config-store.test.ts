import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useConfigStore } from '@/lib/store/config-store';
import { useHistoryStore } from '@/lib/store/history-store';
import { GHOSTTY_COMPATIBILITY_VERSION } from '@/lib/compatibility';
import { parseGhosttyConfig } from '@/lib/utils/config-import';
import { SPECTRE_VERSION } from '@/lib/version';
import { act } from '@testing-library/react';

// Helper to run hooks inside a test
function getStoreState() {
  return useConfigStore.getState();
}

function applyConfigImport(configString: string) {
  useConfigStore.getState().applyImportedCandidate(
    parseGhosttyConfig(configString)
  );
}

describe('config-store', () => {
  beforeEach(() => {
    // Reset store before each test
    act(() => {
      useConfigStore.getState().resetAll();
    });
  });

  afterEach(() => {
    act(() => {
      useConfigStore.getState().resetAll();
    });
  });

  describe('setValue', () => {
    it('should set a string value', () => {
      act(() => {
        useConfigStore.getState().setValue('font-family', 'JetBrains Mono');
      });

      const state = getStoreState();
      expect(state.config['font-family']).toBe('JetBrains Mono');
    });

    it('should set a number value', () => {
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
      });

      const state = getStoreState();
      expect(state.config['font-size']).toBe(16);
    });

    it('should set a boolean value', () => {
      act(() => {
        useConfigStore.getState().setValue('mouse-hide-while-typing', true);
      });

      const state = getStoreState();
      expect(state.config['mouse-hide-while-typing']).toBe(true);
    });

    it('should keep a value set by hand to the default until it is reset', () => {
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
        useConfigStore.getState().setValue('font-size', 13);
        useConfigStore.getState().setValue('mouse-hide-while-typing', true);
        useConfigStore.getState().setValue('mouse-hide-while-typing', false);
      });
      expect(getStoreState().config).toEqual({ 'font-size': 13, 'mouse-hide-while-typing': false });

      act(() => {
        useConfigStore.getState().resetValue('font-size');
        useConfigStore.getState().resetValue('mouse-hide-while-typing');
      });
      expect(getStoreState().config).toEqual({});
    });

    it('should not set an option when the picked value is the default already shown', () => {
      const { past } = useHistoryStore.getState();
      act(() => {
        useConfigStore.getState().setValue('macos-icon', 'official');
        useConfigStore.getState().setValue('macos-icon-frame', 'aluminum');
        useConfigStore.getState().setValue('window-decoration', 'auto');
        useConfigStore.getState().setValue('window-width', 0);
      });
      expect(getStoreState().config).toEqual({});
      expect(useHistoryStore.getState().past).toBe(past);
    });

    it('should set the shown value when the default varies', () => {
      // Leaving these out gives 12 on Linux, 1 on a trackpad and 10 MB before Ghostty 1.4.
      act(() => {
        useConfigStore.getState().setValue('font-size', 13);
        useConfigStore.getState().setValue('mouse-scroll-multiplier', 3);
        useConfigStore.getState().setValue('scrollback-limit-bytes', 50000000);
      });
      expect(getStoreState().config).toEqual({
        'font-size': 13,
        'mouse-scroll-multiplier': 3,
        'scrollback-limit-bytes': 50000000,
      });
    });

    it('should normalize legacy positional palette values', () => {
      act(() => {
        useConfigStore.getState().setValue('palette', ['#000000', '#ff0000']);
      });

      const state = getStoreState();
      expect(state.config['palette']).toEqual(['0=#000000', '1=#ff0000']);
    });

    it('should remove array values if set to an empty default array', () => {
      act(() => {
        useConfigStore.getState().setValue('keybind', ['ctrl+shift+t=new_tab']);
        useConfigStore.getState().setValue('keybind', []);
      });

      const state = getStoreState();
      expect(state.config['keybind']).toBeUndefined();
    });

    it('should clear applied theme when a theme color value changes', () => {
      act(() => {
        useConfigStore.getState().loadConfig({ background: '#000000' }, 'Dracula');
        useConfigStore.getState().setValue('foreground', '#ffffff');
      });

      const state = getStoreState();
      expect(state.appliedTheme).toBeNull();
      expect(state.config.foreground).toBe('#ffffff');
    });

    it('should keep applied theme when a non-theme value changes', () => {
      act(() => {
        useConfigStore.getState().loadConfig({ background: '#000000' }, 'Dracula');
        useConfigStore.getState().setValue('font-size', 16);
      });

      const state = getStoreState();
      expect(state.appliedTheme).toBe('Dracula');
      expect(state.config['font-size']).toBe(16);
    });
  });

  describe('resetValue', () => {
    it('should remove a value from config', () => {
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
      });

      act(() => {
        useConfigStore.getState().resetValue('font-size');
      });

      const state = getStoreState();
      expect(state.config['font-size']).toBeUndefined();
    });
  });

  describe('resetAll', () => {
    it('should clear all config values', () => {
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
        useConfigStore.getState().setValue('font-family', 'JetBrains Mono');
      });

      act(() => {
        useConfigStore.getState().resetAll();
      });

      const state = getStoreState();
      expect(state.config).toEqual({});
    });
  });

  describe('getValue', () => {
    it('should return custom value if set', () => {
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
      });

      const value = useConfigStore.getState().getValue('font-size');
      expect(value).toBe(16);
    });

    it('should return default value if not set', () => {
      const value = useConfigStore.getState().getValue('font-size');
      expect(value).toBe(13); // default
    });
  });

  describe('isModified', () => {
    it('should return true if value is modified', () => {
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
      });

      const modified = useConfigStore.getState().isModified('font-size');
      expect(modified).toBe(true);
    });

    it('should return false if value is default', () => {
      const modified = useConfigStore.getState().isModified('font-size');
      expect(modified).toBe(false);
    });
  });

  describe('applyImportedCandidate', () => {
    it('stores reviewed candidates in a null-prototype dictionary and drops unsafe keys', () => {
      const candidate = JSON.parse(
        '{"__proto__":{"polluted":true},"constructor":"bad","prototype":"bad","future-option":"safe"}'
      );

      act(() => {
        useConfigStore.getState().applyImportedCandidate(candidate);
      });

      const stored = getStoreState().config;
      expect(stored).toEqual({ 'future-option': 'safe' });
      expect(Object.getPrototypeOf(stored)).toBeNull();
      expect(Object.hasOwn(stored, '__proto__')).toBe(false);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });

    it('keeps imported config dictionaries prototype-free after resets', () => {
      act(() => {
        useConfigStore.getState().applyImportedCandidate({
          'font-size': 16,
          'future-option': 'safe',
        });
        useConfigStore.getState().resetValue('font-size');
      });

      expect(getStoreState().config).toEqual({ 'future-option': 'safe' });
      expect(Object.getPrototypeOf(getStoreState().config)).toBeNull();

      act(() => {
        useConfigStore.getState().resetAll();
      });
      expect(Object.getPrototypeOf(getStoreState().config)).toBeNull();
    });

    it('atomically replaces config, clears theme metadata, and clones arrays', () => {
      const candidate = {
        'font-size': 16,
        'font-family': ['JetBrains Mono', 'Symbols Nerd Font'],
      };

      act(() => {
        useConfigStore.getState().loadConfig({ background: '#000000' }, 'Dracula');
        useConfigStore.getState().applyImportedCandidate(candidate);
      });

      candidate['font-family'].push('Later Mutation');
      const state = getStoreState();
      expect(state.config).toEqual({
        'font-size': 16,
        'font-family': ['JetBrains Mono', 'Symbols Nerd Font'],
      });
      expect(state.appliedTheme).toBeNull();
    });
  });

  describe('persistence safety', () => {
    it('normalizes persisted config before hydrating the store', async () => {
      localStorage.setItem(
        'spectre-config',
        '{"state":{"config":{"__proto__":{"polluted":true},"constructor":"bad","future-option":"safe"},"appliedTheme":"Dracula"},"version":0}'
      );

      await act(async () => {
        await useConfigStore.persist.rehydrate();
      });

      const state = getStoreState();
      expect(state.config).toEqual({ 'future-option': 'safe' });
      expect(Object.getPrototypeOf(state.config)).toBeNull();
      expect(Object.hasOwn(state.config, '__proto__')).toBe(false);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(state.appliedTheme).toBe('Dracula');
    });
  });

  describe('reviewed import candidates', () => {
    it('should clear applied theme when importing a config string', () => {
      act(() => {
        useConfigStore.getState().loadConfig({ background: '#000000' }, 'Dracula');
        applyConfigImport('font-size = 16');
      });

      const state = getStoreState();
      expect(state.appliedTheme).toBeNull();
      expect(state.config['font-size']).toBe(16);
    });

    it('should parse a simple config string', () => {
      const configString = `
font-size = 16
font-family = "JetBrains Mono"
cursor-style-blink = true
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config['font-size']).toBe(16);
      expect(state.config['font-family']).toBe('JetBrains Mono');
      expect(state.config['cursor-style-blink']).toBe('true'); // enum type stores as string
    });

    it('should handle keybind values', () => {
      const configString = `
keybind = ctrl+shift+c=copy_to_clipboard
keybind = ctrl+shift+v=paste_from_clipboard
keybind = ctrl+shift+e=text:FOO=bar
keybind = clear
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config['keybind']).toEqual([
        'ctrl+shift+c=copy_to_clipboard',
        'ctrl+shift+v=paste_from_clipboard',
        'ctrl+shift+e=text:FOO=bar',
        'clear',
      ]);

      const output = useConfigStore.getState().exportConfig();
      expect(output).toContain('keybind = ctrl+shift+e=text:FOO=bar');
      expect(output).toContain('keybind = clear');
    });

    it('should round-trip quoted strings with spaces and equals signs', () => {
      const configString = `
title = "Spectre = Ghostty Config"
command = "zsh -lc echo=hello"
unknown-option = "raw = value with spaces"
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config['title']).toBe('Spectre = Ghostty Config');
      expect(state.config['command']).toBe('zsh -lc echo=hello');
      expect(state.config['unknown-option']).toBe('raw = value with spaces');

      const output = useConfigStore.getState().exportConfig();
      expect(output).toContain('title = "Spectre = Ghostty Config"');
      expect(output).toContain('command = "zsh -lc echo=hello"');
      expect(output).toContain('unknown-option = "raw = value with spaces"');
    });

    it('should round-trip repeatable string options', () => {
      const configString = `
font-family = JetBrains Mono
font-family = Symbols Nerd Font
env = PATH=/usr/local/bin
env = EDITOR=nvim
config-file = ?local
config-file = /etc/ghostty/config
custom-shader = shaders/crt.glsl
custom-shader = shaders/glow.glsl
gtk-custom-css = gtk/base.css
gtk-custom-css = gtk/overrides.css
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config['font-family']).toEqual([
        'JetBrains Mono',
        'Symbols Nerd Font',
      ]);
      expect(state.config['env']).toEqual([
        'PATH=/usr/local/bin',
        'EDITOR=nvim',
      ]);
      expect(state.config['config-file']).toEqual([
        '?local',
        '/etc/ghostty/config',
      ]);
      expect(state.config['custom-shader']).toEqual([
        'shaders/crt.glsl',
        'shaders/glow.glsl',
      ]);
      expect(state.config['gtk-custom-css']).toEqual([
        'gtk/base.css',
        'gtk/overrides.css',
      ]);

      const output = useConfigStore.getState().exportConfig();
      expect(output).toContain('font-family = "JetBrains Mono"');
      expect(output).toContain('font-family = "Symbols Nerd Font"');
      expect(output).toContain('env = PATH=/usr/local/bin');
      expect(output).toContain('env = EDITOR=nvim');
      expect(output).toContain('config-file = ?local');
      expect(output).toContain('config-file = /etc/ghostty/config');
      expect(output).toContain('custom-shader = shaders/crt.glsl');
      expect(output).toContain('custom-shader = shaders/glow.glsl');
      expect(output).toContain('gtk-custom-css = gtk/base.css');
      expect(output).toContain('gtk-custom-css = gtk/overrides.css');
    });

    it('should apply and export only effective repeatable values in per-key order', () => {
      const configString = `
font-family = Primary
font-family = Fallback One
env = BEFORE=1
env = ""
env = AFTER=2
config-file = before
config-file = """"
config-file =
config-file = ?after
font-family = Fallback Two
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config['font-family']).toEqual([
        'Primary',
        'Fallback One',
        'Fallback Two',
      ]);
      expect(state.config['env']).toBe('AFTER=2');
      expect(state.config['config-file']).toBe('?after');

      const lines = state.exportConfig().split('\n');
      expect(lines.filter((line) => line.startsWith('font-family ='))).toEqual([
        'font-family = Primary',
        'font-family = "Fallback One"',
        'font-family = "Fallback Two"',
      ]);
      expect(lines.filter((line) => line.startsWith('env ='))).toEqual([
        'env = AFTER=2',
      ]);
      expect(lines.filter((line) => line.startsWith('config-file ='))).toEqual([
        'config-file = ?after',
      ]);
    });

    it('should preserve Ghostty path optional marker semantics', () => {
      const configString = `
config-file = first
config-file = """"
config-file = second
config-file =
config-file = after-reset
gtk-custom-css = ""?required.css""
gtk-custom-css = ?optional.css
custom-shader = first.glsl
custom-shader = """"
custom-shader = second.glsl
custom-shader = reset
custom-shader = ignore
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config['config-file']).toBe('after-reset');
      expect(state.config['gtk-custom-css']).toEqual([
        '"?required.css"',
        '?optional.css',
      ]);
      expect(state.config['custom-shader']).toEqual([
        'first.glsl',
        'second.glsl',
        'reset',
        'ignore',
      ]);

      const output = useConfigStore.getState().exportConfig();
      expect(output).not.toContain('config-file = first');
      expect(output).not.toContain('config-file = second');
      expect(output).toContain('config-file = after-reset');
      expect(output).toContain('gtk-custom-css = ""?required.css""');
      expect(output).toContain('gtk-custom-css = ?optional.css');
      expect(output).toContain('custom-shader = first.glsl');
      expect(output).toContain('custom-shader = second.glsl');
      expect(output).toContain('custom-shader = reset');
      expect(output).toContain('custom-shader = ignore');
      expect(output).not.toContain('custom-shader = ""');
    });

    it('should handle indexed palette values', () => {
      const configString = `
palette = 0=#000000
palette = 1=ff0000
palette = 0b10=red
palette = 0o10=#111111
palette = 0xF=ffffff
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config['palette']).toEqual([
        '0=#000000',
        '1=#ff0000',
        '2=red',
        '8=#111111',
        '15=#ffffff',
      ]);

      const output = useConfigStore.getState().exportConfig();
      expect(output).toContain('palette = 2=red');
      expect(output).toContain('palette = 8=#111111');
      expect(output).toContain('palette = 15=#ffffff');
    });

    it('should skip comments and empty lines', () => {
      const configString = `
# This is a comment
font-size = 16

# Another comment
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config['font-size']).toBe(16);
    });

    it('should treat empty known values as resets to Ghostty defaults', () => {
      const configString = `
font-size = 18
font-size =
cursor-style = bar
cursor-style =
font-family = JetBrains Mono
font-family =
keybind = ctrl+shift+t=new_tab
keybind =
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config).not.toHaveProperty('font-size');
      expect(state.config).not.toHaveProperty('cursor-style');
      expect(state.config).not.toHaveProperty('font-family');
      expect(state.config).not.toHaveProperty('keybind');

      const output = useConfigStore.getState().exportConfig();
      expect(output).not.toContain('font-size');
      expect(output).not.toContain('cursor-style');
      expect(output).not.toContain('font-family');
      expect(output).not.toContain('keybind');
    });

    it('should keep imported known values that match Ghostty defaults', () => {
      const configString = `
font-size = 13
desktop-notifications = true
cursor-style = block
font-synthetic-style = bold,italic,bold-italic
unknown-option = true
`;

      act(() => {
        applyConfigImport(configString);
      });

      const state = getStoreState();
      expect(state.config).toEqual({
        'font-size': 13,
        'desktop-notifications': true,
        'cursor-style': 'block',
        'font-synthetic-style': 'bold,italic,bold-italic',
        'unknown-option': 'true',
      });

      const output = useConfigStore.getState().exportConfig();
      expect(output).toContain('font-size = 13');
      expect(output).toContain('desktop-notifications = true');
      expect(output).toContain('cursor-style = block');
      expect(output).toContain('font-synthetic-style = bold,italic,bold-italic');
      expect(output).toContain('unknown-option = true');
      expect(output).toContain(
        '# Warning: contains 1 option outside this schema target; validate with your Ghostty build.'
      );
    });
  });

  describe('exportConfig', () => {
    it('should export config as ghostty format', () => {
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
        useConfigStore.getState().setValue('font-family', 'JetBrains Mono');
      });

      const output = useConfigStore.getState().exportConfig();

      expect(output).toContain('font-size = 16');
      expect(output).toContain('font-family = "JetBrains Mono"');
      expect(output).toContain(`# Generated by Spectre v${SPECTRE_VERSION}`);
      expect(output).toContain(
        `# Spectre schema target: Ghostty ${GHOSTTY_COMPATIBILITY_VERSION}`
      );
      expect(output).not.toContain('outside this schema target');
    });

    it('should export nothing for options nobody set', () => {
      const settings = getStoreState().exportConfig().split('\n').filter((line) => line && !line.startsWith('#'));
      expect(settings).toEqual([]);
    });

    it('should include theme comment if set', () => {
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
        useConfigStore.getState().setAppliedTheme('Tokyo Night');
      });

      const output = useConfigStore.getState().exportConfig();
      expect(output).toContain('# Theme: Tokyo Night');
    });

    it('should export palette values using Ghostty index=color syntax', () => {
      act(() => {
        useConfigStore.getState().setValue('palette', ['0=#000000', '1=#ff0000']);
      });

      const output = useConfigStore.getState().exportConfig();
      expect(output).toContain('palette = 0=#000000');
      expect(output).toContain('palette = 1=#ff0000');
    });

    it('should normalize legacy positional palette values during export', () => {
      act(() => {
        useConfigStore.getState().setValue('palette', ['#000000', '#ff0000']);
      });

      const output = useConfigStore.getState().exportConfig();
      expect(output).toContain('palette = 0=#000000');
      expect(output).toContain('palette = 1=#ff0000');
      expect(output).not.toContain('palette = #000000');
    });
  });

  describe('loadConfig', () => {
    it('should load a config object', () => {
      const config = {
        'font-size': 16,
        'font-family': 'JetBrains Mono',
      };

      act(() => {
        useConfigStore.getState().loadConfig(config);
      });

      const state = getStoreState();
      expect(state.config['font-size']).toBe(16);
      expect(state.config['font-family']).toBe('JetBrains Mono');
    });

    it('should set applied theme when provided', () => {
      const config = { 'font-size': 16 };

      act(() => {
        useConfigStore.getState().loadConfig(config, 'Dracula');
      });

      const state = getStoreState();
      expect(state.appliedTheme).toBe('Dracula');
    });
  });

  describe('setAppliedTheme', () => {
    it('should set the applied theme name', () => {
      act(() => {
        useConfigStore.getState().setAppliedTheme('Nord');
      });

      const state = getStoreState();
      expect(state.appliedTheme).toBe('Nord');
    });

    it('should clear applied theme when set to null', () => {
      act(() => {
        useConfigStore.getState().setAppliedTheme('Nord');
      });

      act(() => {
        useConfigStore.getState().setAppliedTheme(null);
      });

      const state = getStoreState();
      expect(state.appliedTheme).toBeNull();
    });
  });

  describe('getDiff', () => {
    it('should return only modified values', () => {
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
      });

      const diff = useConfigStore.getState().getDiff();
      expect(diff).toEqual({ 'font-size': 16 });
    });
  });

  describe('history wiring', () => {
    const resetHistoryAndConfig = () => {
      act(() => {
        useConfigStore.getState().resetAll();
        useHistoryStore.getState().clear();
      });
    };

    it('should undo and redo a value change', () => {
      resetHistoryAndConfig();
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
      });
      expect(getStoreState().config).toEqual({ 'font-size': 16 });

      act(() => {
        useConfigStore.getState().undo();
      });
      expect(getStoreState().config).toEqual({});

      act(() => {
        useConfigStore.getState().redo();
      });
      expect(getStoreState().config).toEqual({ 'font-size': 16 });
    });

    it('should recover resetValue and resetAll with one undo', () => {
      resetHistoryAndConfig();
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
        useConfigStore.getState().setValue('background', '#000000');
      });
      act(() => {
        useConfigStore.getState().resetValue('background');
      });
      expect(getStoreState().config).toEqual({ 'font-size': 16 });

      act(() => {
        useConfigStore.getState().undo();
      });
      expect(getStoreState().config).toEqual({ 'font-size': 16, background: '#000000' });

      act(() => {
        useConfigStore.getState().resetAll();
      });
      expect(getStoreState().config).toEqual({});
      act(() => {
        useConfigStore.getState().undo();
      });
      expect(getStoreState().config).toEqual({ 'font-size': 16, background: '#000000' });
    });

    it('should recover import replacement and config loads', () => {
      resetHistoryAndConfig();
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
      });
      applyConfigImport('font-size = 18\n');
      expect(getStoreState().config['font-size']).toBe(18);
      act(() => {
        useConfigStore.getState().undo();
      });
      expect(getStoreState().config).toEqual({ 'font-size': 16 });

      act(() => {
        useConfigStore.getState().loadConfig({ 'font-size': 20 }, 'Dracula');
      });
      act(() => {
        useConfigStore.getState().undo();
      });
      expect(getStoreState().config).toEqual({ 'font-size': 16 });
    });

    it('should restore the theme name along with the values it came with', () => {
      resetHistoryAndConfig();
      const store = () => useConfigStore.getState();
      act(() => {
        store().loadConfig({ background: '#111111' }, 'Dracula');
        store().loadConfig({ background: '#222222' }, 'Nord');
        store().setValue('background', '#333333');
      });
      expect(store().appliedTheme).toBeNull();

      const seen: Array<[unknown, string | null]> = [];
      const step = (move: 'undo' | 'redo') => {
        act(() => store()[move]());
        seen.push([store().config.background, store().appliedTheme]);
      };
      step('undo');
      expect(store().exportConfig()).toContain('# Theme: Nord');
      step('undo');
      step('undo');
      expect(store().exportConfig()).not.toContain('# Theme:');
      step('redo');
      step('redo');
      step('redo');
      expect(seen).toEqual([
        ['#222222', 'Nord'],
        ['#111111', 'Dracula'],
        [undefined, null],
        ['#111111', 'Dracula'],
        ['#222222', 'Nord'],
        ['#333333', null],
      ]);
    });

    it('should bring the theme name back after a reset or an import', () => {
      const store = () => useConfigStore.getState();
      for (const change of [
        () => store().resetAll(),
        () => store().resetValue('background'),
        () => store().resetValues(['background']),
        () => store().applyImportedCandidate({ 'font-size': 18 }),
      ]) {
        resetHistoryAndConfig();
        act(() => store().loadConfig({ background: '#111111' }, 'Dracula'));
        act(change);
        expect(store().appliedTheme).toBeNull();
        act(() => store().undo());
        expect(store().appliedTheme).toBe('Dracula');
      }
    });

    it('should not record undo and redo applications themselves', () => {
      resetHistoryAndConfig();
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
      });
      const announcements = useHistoryStore.getState().past.length;
      act(() => {
        useConfigStore.getState().undo();
        useConfigStore.getState().redo();
      });
      expect(useHistoryStore.getState().past.length).toBe(announcements);
      expect(useHistoryStore.getState().future.length).toBe(0);
    });

    it('should invalidate redo on a new edit', () => {
      resetHistoryAndConfig();
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
        useConfigStore.getState().undo();
        useConfigStore.getState().setValue('font-size', 18);
        useConfigStore.getState().redo();
      });
      expect(getStoreState().config).toEqual({ 'font-size': 18 });
    });

    it('should not record no-op mutations or discard redo', () => {
      resetHistoryAndConfig();
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
        useConfigStore.getState().setValue('background', '#000000');
        useConfigStore.getState().undo();
      });
      const { past, future } = useHistoryStore.getState();
      expect(past).toHaveLength(1);
      expect(future).toHaveLength(1);

      act(() => {
        const state = useConfigStore.getState();
        state.setValue('font-size', 16);
        state.resetValue('cursor-style');
        state.loadConfig({ 'font-size': 16 });
        state.applyImportedCandidate({ 'font-size': 16, 'copy-on-select': '' });
      });

      expect(getStoreState().config).toEqual({ 'font-size': 16 });
      expect(useHistoryStore.getState().past).toBe(past);
      expect(useHistoryStore.getState().future).toBe(future);
    });

    it('should not record resetAll on an unmodified config', () => {
      resetHistoryAndConfig();
      act(() => {
        useConfigStore.getState().setAppliedTheme('Dracula');
        useConfigStore.getState().resetAll();
      });
      expect(useHistoryStore.getState().past).toHaveLength(0);
      expect(getStoreState().appliedTheme).toBeNull();
    });

    it('should still record a burst that changes a value', () => {
      resetHistoryAndConfig();
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
        useConfigStore.getState().setValue('font-size', 16);
        useConfigStore.getState().setValue('font-size', 17);
      });
      expect(useHistoryStore.getState().past).toHaveLength(1);
      act(() => {
        useConfigStore.getState().undo();
      });
      expect(getStoreState().config).toEqual({});
    });
  });

  describe('targetVersion', () => {
    it('should default to the compatibility stable version', () => {
      expect(getStoreState().targetVersion).toBe(GHOSTTY_COMPATIBILITY_VERSION);
    });

    it('should accept known releases and ignore anything else', () => {
      act(() => {
        useConfigStore.getState().setTargetVersion('1.1.0');
      });
      expect(getStoreState().targetVersion).toBe('1.1.0');

      act(() => {
        useConfigStore.getState().setTargetVersion('9.9.9');
      });
      expect(getStoreState().targetVersion).toBe('1.1.0');

      act(() => {
        useConfigStore.getState().setTargetVersion(GHOSTTY_COMPATIBILITY_VERSION);
      });
    });

    it('should survive config edits, imports, and resets untouched', () => {
      act(() => {
        useConfigStore.getState().setTargetVersion('1.2.0');
      });
      act(() => {
        useConfigStore.getState().setValue('font-size', 16);
      });
      expect(getStoreState().targetVersion).toBe('1.2.0');

      applyConfigImport('font-size = 18\n');
      expect(getStoreState().targetVersion).toBe('1.2.0');

      act(() => {
        useConfigStore.getState().resetAll();
      });
      expect(getStoreState().targetVersion).toBe('1.2.0');
      expect(getStoreState().config).toEqual({});

      act(() => {
        useConfigStore.getState().setTargetVersion(GHOSTTY_COMPATIBILITY_VERSION);
      });
    });

    it('should toggle and persist the hide-unsupported preference', () => {
      expect(getStoreState().hideUnsupported).toBe(false);
      act(() => {
        useConfigStore.getState().setHideUnsupported(true);
      });
      expect(getStoreState().hideUnsupported).toBe(true);
      act(() => {
        useConfigStore.getState().setHideUnsupported(false);
      });
      expect(getStoreState().hideUnsupported).toBe(false);
    });

    it('should export with the target version applied', () => {
      act(() => {
        useConfigStore.getState().setTargetVersion('1.1.0');
        useConfigStore.getState().setValue('background-image', '/tmp/bg.png');
      });
      expect(useConfigStore.getState().exportConfig()).toContain(
        '# Warning: 1 option requires Ghostty newer than 1.1.0: background-image.'
      );
      act(() => {
        useConfigStore.getState().setTargetVersion(GHOSTTY_COMPATIBILITY_VERSION);
      });
    });

    it('should finish hydrating on a first visit with nothing in storage', async () => {
      const merge = useConfigStore.persist.getOptions().merge!;
      // zustand passes undefined when storage holds no state yet.
      const fresh = merge(undefined, getStoreState());
      expect(fresh.config).toEqual({});
      expect(fresh.targetVersion).toBe(GHOSTTY_COMPATIBILITY_VERSION);
      expect(fresh.hideUnsupported).toBe(false);

      localStorage.removeItem('spectre-config');
      await useConfigStore.persist.rehydrate();
      expect(useConfigStore.persist.hasHydrated()).toBe(true);
    });

    it('should coerce invalid persisted view preferences to defaults on merge', () => {
      const merge = useConfigStore.persist.getOptions().merge!;
      const current = getStoreState();

      const valid = merge(
        { config: {}, appliedTheme: null, targetVersion: '1.2.0' },
        current
      );
      expect(valid.targetVersion).toBe('1.2.0');

      const invalid = merge(
        { config: {}, appliedTheme: null, targetVersion: '9.9.9' },
        current
      );
      expect(invalid.targetVersion).toBe(GHOSTTY_COMPATIBILITY_VERSION);

      const missing = merge({ config: {}, appliedTheme: null }, current);
      expect(missing.targetVersion).toBe(GHOSTTY_COMPATIBILITY_VERSION);

      const hidden = merge(
        { config: {}, appliedTheme: null, targetVersion: '1.2.0', hideUnsupported: true },
        current
      );
      expect(hidden.hideUnsupported).toBe(true);

      const coerced = merge(
        { config: {}, appliedTheme: null, hideUnsupported: 'yes' },
        current
      );
      expect(coerced.hideUnsupported).toBe(false);
    });
  });
});

describe('resetValues', () => {
  beforeEach(() => {
    act(() => {
      useConfigStore.getState().resetAll();
      useHistoryStore.getState().clear();
    });
  });

  it('removes only the given keys as one undo step', () => {
    act(() => {
      useConfigStore.getState().setValue('font-size', 16);
      useConfigStore.getState().setValue('cursor-style', 'bar');
      useConfigStore.getState().setValue('window-padding-x', '12');
      useHistoryStore.getState().clear();
      useConfigStore.getState().resetValues(['font-size', 'cursor-style']);
    });

    expect(useConfigStore.getState().config).toEqual({ 'window-padding-x': '12' });
    expect(useHistoryStore.getState().past).toHaveLength(1);

    act(() => {
      useConfigStore.getState().undo();
    });
    expect(useConfigStore.getState().config).toMatchObject({
      'font-size': 16,
      'cursor-style': 'bar',
      'window-padding-x': '12',
    });
  });

  it('records nothing when none of the keys are set', () => {
    act(() => {
      useConfigStore.getState().setValue('font-size', 16);
      useHistoryStore.getState().clear();
      useConfigStore.getState().resetValues(['cursor-style']);
    });

    expect(useHistoryStore.getState().past).toHaveLength(0);
    expect(useConfigStore.getState().config).toEqual({ 'font-size': 16 });
  });

  it('forgets the applied theme when a theme key is reset', () => {
    act(() => {
      useConfigStore.getState().loadConfig({ theme: 'Rose Pine', 'font-size': 16 }, 'Rose Pine');
      useConfigStore.getState().resetValues(['theme']);
    });

    expect(useConfigStore.getState().appliedTheme).toBeNull();
    expect(useConfigStore.getState().config).toEqual({ 'font-size': 16 });
  });
});

describe('resetValues result', () => {
  it('reports whether anything was reset', () => {
    act(() => {
      useConfigStore.getState().resetAll();
      useConfigStore.getState().setValue('font-size', 16);
    });

    expect(useConfigStore.getState().resetValues(['cursor-style'])).toBe(false);
    expect(useConfigStore.getState().resetValues(['font-size'])).toBe(true);
  });
});
