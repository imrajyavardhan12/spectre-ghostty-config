import { describe, it, expect } from 'vitest';
import {
  validateTrigger,
  validateTriggerSequence,
  validateAction,
  validateKeybind,
  validateKeybindFields,
  validateImportedKeybind,
  KEYBIND_ACTIONS,
  getActionSuggestions,
  KEYBIND_EXAMPLES,
} from '@/lib/utils/keybind-validation';

describe('keybind-validation', () => {
  describe('validateTrigger', () => {
    it('should validate simple key triggers', () => {
      const result = validateTrigger('ctrl+c');
      expect(result.valid).toBe(true);
      expect(result.modifiers).toContain('ctrl');
      expect(result.key).toBe('c');
    });

    it('should validate single key without modifiers', () => {
      const result = validateTrigger('a');
      expect(result.valid).toBe(true);
      expect(result.key).toBe('a');
      expect(result.modifiers).toHaveLength(0);
    });

    it('should validate function keys', () => {
      const result = validateTrigger('f11');
      expect(result.valid).toBe(true);
      expect(result.key).toBe('f11');
    });

    it('should validate arrow keys', () => {
      const result = validateTrigger('up');
      expect(result.valid).toBe(true);
      expect(result.key).toBe('up');
    });

    it('should reject duplicate modifiers', () => {
      const result = validateTrigger('ctrl+ctrl+c');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Duplicate modifier');
    });

    it('should reject trigger without key', () => {
      const result = validateTrigger('ctrl+shift');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('No key specified');
    });

    it('should reject invalid key', () => {
      const result = validateTrigger('ctrl+notARealKey');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Invalid key');
    });

    it('should normalize modifier aliases', () => {
      const result = validateTrigger('control+shift+c');
      expect(result.valid).toBe(true);
      expect(result.modifiers).toContain('ctrl');
      expect(result.modifiers).toContain('shift');
    });

    it('should handle super alias', () => {
      const result = validateTrigger('cmd+shift+c');
      expect(result.valid).toBe(true);
      expect(result.modifiers).toContain('super');
    });

    it('should normalize alias option to alt', () => {
      const result = validateTrigger('alt+c');
      expect(result.valid).toBe(true);
      expect(result.modifiers).toContain('alt');
    });

    it('should reject duplicate modifiers (alt + option aliases)', () => {
      const result = validateTrigger('alt+option+c');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Duplicate modifier');
    });

    it('should validate with prefixes', () => {
      const result = validateTrigger('all:ctrl+c');
      expect(result.valid).toBe(true);
      expect(result.prefixes).toContain('all');
      expect(result.modifiers).toContain('ctrl');
    });

    it('should reject invalid prefix', () => {
      const result = validateTrigger('invalid:ctrl+c');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Invalid prefix');
    });

    it('should reject empty trigger', () => {
      const result = validateTrigger('');
      expect(result.valid).toBe(false);
    });

    it('should validate special keys like backspace', () => {
      const result = validateTrigger('backspace');
      expect(result.valid).toBe(true);
      expect(result.key).toBe('backspace');
    });

    it('should validate escape', () => {
      const result = validateTrigger('escape');
      expect(result.valid).toBe(true);
      expect(result.key).toBe('escape');
    });
  });

  describe('validateTriggerSequence', () => {
    it('should validate simple sequence', () => {
      const result = validateTriggerSequence('ctrl+x>2');
      expect(result.valid).toBe(true);
      expect(result.sequences).toHaveLength(2);
    });

    it('should validate single trigger', () => {
      const result = validateTriggerSequence('ctrl+c');
      expect(result.valid).toBe(true);
      expect(result.sequences).toHaveLength(1);
    });

    it('should reject invalid trigger in sequence', () => {
      const result = validateTriggerSequence('ctrl+x>invalid');
      expect(result.valid).toBe(false);
    });

    it('should validate sequence with repeat count', () => {
      // ctrl+a>3 means "ctrl+a pressed 3 times in sequence"
      const result = validateTriggerSequence('ctrl+a>3');
      expect(result.valid).toBe(true);
      // Each > split creates a sequence entry
      expect(result.sequences.length).toBeGreaterThanOrEqual(1);
    });

    it('should reject empty sequence', () => {
      const result = validateTriggerSequence('');
      expect(result.valid).toBe(false);
    });
  });

  describe('validateAction', () => {
    it('should validate copy_to_clipboard with param', () => {
      // copy_to_clipboard requires a param per the validation logic
      const result = validateAction('copy_to_clipboard:mixed');
      expect(result.valid).toBe(true);
      expect(result.action).toBe('copy_to_clipboard');
    });

    it('should validate copy_to_clipboard without optional param', () => {
      const result = validateAction('copy_to_clipboard');
      expect(result.valid).toBe(true);
      expect(result.action).toBe('copy_to_clipboard');
    });

    it('should validate action with param', () => {
      const result = validateAction('increase_font_size:1');
      expect(result.valid).toBe(true);
      expect(result.action).toBe('increase_font_size');
      expect(result.param).toBe('1');
    });

    it('should reject unknown action', () => {
      const result = validateAction('not_a_real_action');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('Unknown action');
    });

    it('should require param for actions that need it', () => {
      const result = validateAction('increase_font_size');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('requires a parameter');
    });

    it('should reject empty action', () => {
      const result = validateAction('');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('cannot be empty');
    });

    it('should reject miscased action names like Ghostty does', () => {
      // Ghostty v1.3.1 Binding.zig Action.parse matches names exactly.
      const result = validateAction('COPY_TO_CLIPBOARD:mixed');
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Action names are case-sensitive: use "copy_to_clipboard"');
    });

    it('should allow paste_from_clipboard without param', () => {
      const result = validateAction('paste_from_clipboard');
      expect(result.valid).toBe(true);
    });

    it('should validate close_tab without optional param', () => {
      const result = validateAction('close_tab');
      expect(result.valid).toBe(true);
      expect(result.action).toBe('close_tab');
    });
  });

  describe('validateKeybind', () => {
    it('should validate full keybind with param action', () => {
      // Use a keybind that has valid action with param
      const result = validateKeybind('ctrl+plus=increase_font_size:1');
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should validate keybind with no param action', () => {
      // Use new_tab which doesn't require a param
      const result = validateKeybind('ctrl+shift+t=new_tab');
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should validate keybind with optional param action omitted', () => {
      const result = validateKeybind('ctrl+shift+c=copy_to_clipboard');
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject keybind without equals', () => {
      const result = validateKeybind('ctrl+c copy_to_clipboard');
      expect(result.valid).toBe(false);
      expect(result.errors[0]).toContain('Invalid format');
    });

    it('should reject empty keybind', () => {
      const result = validateKeybind('');
      expect(result.valid).toBe(false);
    });

    it('should collect all errors', () => {
      const result = validateKeybind('ctrl+ctrl+c=not_an_action');
      expect(result.valid).toBe(false);
      // Should have error for duplicate modifier and unknown action
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('should include warnings for deprecated actions', () => {
      const result = validateKeybind('ctrl+k=close_all_windows');
      // This action triggers a warning
      expect(result.warnings.length).toBeGreaterThan(0);
    });

    it('should validate sequence trigger', () => {
      // Validate that trigger sequences work correctly
      const triggerSeqResult = validateTriggerSequence('g>2');
      expect(triggerSeqResult.valid).toBe(true);
      expect(triggerSeqResult.sequences.length).toBeGreaterThan(0);
      
      // The keybind function should work for simple triggers
      const result = validateKeybind('ctrl+g=new_window');
      expect(result.valid).toBe(true);
    });

    it('should validate global prefix', () => {
      // Use a simple keybind that doesn't use ctrl+c (which requires param)
      const result = validateKeybind('global:ctrl+shift+n=new_window');
      expect(result.valid).toBe(true);
    });

    it('should allow Ghostty special keybind reset values', () => {
      const result = validateKeybind('clear');
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should validate Ghostty chained actions', () => {
      const result = validateKeybind('chain=goto_split:left');
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should reject prefixed chained actions', () => {
      const result = validateKeybind('global:chain=goto_split:left');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Chained actions cannot have prefixes');
    });

    it('should validate key table bindings', () => {
      const result = validateKeybind('resize/ctrl+h=resize_split:left,10');
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should validate prefixed key table bindings', () => {
      const result = validateKeybind('copy-mode/global:ctrl+a=new_window');
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should validate key sequences within key tables', () => {
      const result = validateKeybind('copy-mode/ctrl+a>ctrl+b=new_window');
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should validate key table clears', () => {
      const result = validateKeybind('resize/');
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should preserve slash key triggers instead of treating them as key tables', () => {
      const result = validateKeybind('ctrl+/=new_tab');
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should reject chain entries prefixed with a key table', () => {
      const result = validateKeybind('resize/chain=goto_split:left');
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Chained actions cannot be prefixed with a key table');
    });
  });

  describe('validateImportedKeybind', () => {
    it('accepts future-compatible action names with valid keybind structure', () => {
      const result = validateImportedKeybind(
        'ctrl+shift+x=future_action:argument'
      );

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([
        'Action "future_action" is not in Spectre\'s Ghostty target. Ghostty runtime support is unverified.',
      ]);
    });

    it('accepts equals-key triggers and empty string actions from Ghostty syntax', () => {
      for (const keybind of [
        'ctrl+==new_tab',
        '==text:=hello',
        'ctrl+==text:',
        'ctrl++=new_tab',
        'global:+=new_tab',
      ]) {
        expect(validateImportedKeybind(keybind).valid, keybind).toBe(true);
      }
    });

    it('rejects malformed future actions and known actions missing required parameters', () => {
      expect(validateImportedKeybind('ctrl+x=future action').valid).toBe(false);
      expect(validateImportedKeybind('ctrl+x=text').valid).toBe(false);
    });

    it('rejects invalid known parameters, empty sequence parts, and duplicate flags', () => {
      for (const keybind of [
        'ctrl+x=goto_split:banana',
        'ctrl+x=new_tab:garbage',
        'ctrl+x>>c=new_tab',
        'global:global:ctrl+a=new_tab',
        'global::ctrl+a=new_tab',
        ':ctrl+a=new_tab',
        'global:=new_tab',
        'global:ctrl+a>ctrl+b=new_tab',
        'all:ctrl+a>ctrl+b=new_tab',
      ]) {
        expect(validateImportedKeybind(keybind).valid, keybind).toBe(false);
      }
    });
  });

  describe('KEYBIND_ACTIONS', () => {
    it('should have all expected categories', () => {
      const categories = new Set(KEYBIND_ACTIONS.map(a => a.category));
      expect(categories.has('basic')).toBe(true);
      expect(categories.has('clipboard')).toBe(true);
      expect(categories.has('font')).toBe(true);
      expect(categories.has('window')).toBe(true);
    });

    it('should have copy_to_clipboard with param options', () => {
      const action = KEYBIND_ACTIONS.find(a => a.action === 'copy_to_clipboard');
      expect(action).toBeDefined();
      expect(action?.hasParam).toBe(true);
      expect(action?.paramOptions).toContain('plain');
      expect(action?.paramOptions).not.toContain('text');
      expect(action?.paramOptions).toContain('html');
    });

    it('should include confirmed key table actions', () => {
      expect(KEYBIND_ACTIONS.some(a => a.action === 'activate_key_table')).toBe(true);
      expect(KEYBIND_ACTIONS.some(a => a.action === 'activate_key_table_once')).toBe(true);
      expect(KEYBIND_ACTIONS.some(a => a.action === 'deactivate_key_table')).toBe(true);
      expect(KEYBIND_ACTIONS.some(a => a.action === 'deactivate_all_key_tables')).toBe(true);
    });
  });

  describe('getActionSuggestions', () => {
    it('should return matching actions', () => {
      const suggestions = getActionSuggestions('copy');
      expect(suggestions.length).toBeGreaterThan(0);
      expect(suggestions.some(a => a.action === 'copy_to_clipboard')).toBe(true);
    });

    it('should be case insensitive', () => {
      const suggestions = getActionSuggestions('COPY');
      expect(suggestions.length).toBeGreaterThan(0);
    });

    it('should return empty for no matches', () => {
      const suggestions = getActionSuggestions('xyznonexistent');
      expect(suggestions).toHaveLength(0);
    });
  });

  describe('KEYBIND_EXAMPLES', () => {
    it('should have expected examples', () => {
      expect(KEYBIND_EXAMPLES.length).toBeGreaterThan(0);
      expect(KEYBIND_EXAMPLES[0].trigger).toBeDefined();
      expect(KEYBIND_EXAMPLES[0].action).toBeDefined();
    });

    it('all examples should have valid triggers', () => {
      for (const example of KEYBIND_EXAMPLES) {
        const triggerResult = validateTrigger(example.trigger);
        expect(triggerResult.valid).toBe(true);
      }
    });

    it('all examples should have valid actions', () => {
      for (const example of KEYBIND_EXAMPLES) {
        const actionResult = validateAction(example.action);
        expect(actionResult.valid).toBe(true);
      }
    });
  });
});

describe('keybind case sensitivity (Ghostty Trigger.parse)', () => {
  it.each([
    ['Ctrl+a=new_tab', 'Modifiers are case-sensitive: use "ctrl"'],
    ['CTRL+SHIFT+t=new_tab', 'Modifiers are case-sensitive: use "ctrl"'],
    ['Global:ctrl+a=new_tab', 'Prefixes are case-sensitive: use "global"'],
    ['ctrl+keya=new_tab', 'Invalid key: "keya"'],
    ['ctrl+Up=new_tab', 'Invalid key: "Up" (key names are case-sensitive: use "up")'],
    ['ctrl+a=New_Tab', 'Action names are case-sensitive: use "new_tab"'],
  ])('rejects %s', (keybind, error) => {
    const result = validateKeybind(keybind);
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toContain(error);
  });

  it.each([
    'ctrl+A=new_tab',
    'ctrl+key_a=new_tab',
    'ctrl+KeyA=new_tab',
    'ctrl+Digit1=new_tab',
    'ctrl+ArrowUp=new_tab',
    'ctrl+Enter=new_tab',
    'ctrl+PageUp=new_tab',
    'ctrl+F5=new_tab',
    'ctrl+enter=new_tab',
    'ctrl+ENTER=new_tab',
    'ctrl+ö=new_tab',
    'super+shift+t=new_tab',
  ])('accepts %s', (keybind) => {
    expect(validateKeybind(keybind)).toEqual({ valid: true, errors: [], warnings: [] });
  });
});

describe('keybind errors say what to change', () => {
  it.each([
    ['ctrl + a=new_tab', 'Remove the spaces: Ghostty reads them as part of the key name'],
    ['ctrl+a = new_tab', 'Remove the spaces: Ghostty reads them as part of the key name'],
    ['ctrl+a= new_tab', 'Remove the spaces around the action'],
    ['physical:a=new_tab', 'Use a physical key name, such as key_a'],
    ['ctrl+esc=new_tab', 'Invalid key: "esc". Use "escape"'],
    ['ctrl+Return=new_tab', 'Invalid key: "Return". Use "enter"'],
    ['ctrl+a>unconsumed:b=new_tab', 'The "unconsumed:" prefix must come first'],
    ['ctrl+a=goto_tab:-1', 'must be a whole number, 0 or more'],
    ['ctrl+a=scroll_page_lines:99999', 'must be a whole number from -32768 to 32767'],
    ['ctrl+a=set_font_size:big', 'must be a number'],
    ['ctrl+a=resize_split:up', 'must be a direction and a number of pixels, such as up,10'],
    ['ctrl+a=cursor_key:normal', "Ghostty can't read cursor_key from a config"],
  ])('%s', (keybind, error) => {
    expect(validateKeybind(keybind).errors.join(' ')).toContain(error);
  });

  it('names the part of a sequence, but only in a sequence', () => {
    expect(validateKeybind('ctrl+a>ctrl+esc=new_tab').errors[0]).toMatch(/^Sequence part 2: Invalid key/);
    expect(validateKeybind('ctrl+esc=new_tab').errors[0]).toMatch(/^Invalid key/);
  });

  it.each(['escape', 'enter', 'page_up', 'page_down', 'equal', 'backquote', 'audio_volume_mute', 'media_track_next', 'media_track_previous'])(
    'suggests a key Ghostty has: %s',
    (key) => expect(validateKeybind(`ctrl+${key}=new_tab`).valid).toBe(true)
  );
});

describe('Ghostty 1.4.0 actions', () => {
  it.each([
    'move_tab_to_new_window',
    'prompt_window_title',
    'set_window_title:Build logs',
    'set_window_title:',
    'open_config',
    'open_config:os_open',
    'open_config:new_window',
  ])('accepts %s', (action) => {
    expect(validateAction(action).valid).toBe(true);
  });

  it('rejects a parameter open_config does not take', () => {
    expect(validateAction('open_config:somewhere').valid).toBe(false);
  });

  it('rejects a parameter on an action that takes none', () => {
    expect(validateAction('move_tab_to_new_window:1').valid).toBe(false);
  });
});

describe('validateKeybindFields', () => {
  it.each([
    ['', '', [], []],
    ['ctrl+a', '', [], []],
    ['resize/ctrl+h', 'new_tab', [], []],
    ['chain', 'new_tab', [], []],
    ['=', 'new_tab', [], []],
    ['ctrl+a', 'resize_split:up', [], [expect.stringContaining('a direction and a number of pixels')]],
    ['ctrl+a', '=new_tab', [], ['Unknown action: "=new_tab"']],
    ['ctrl+a=new_tab', 'new_tab', [expect.stringContaining('Enter only the keys here')], []],
    ['ctrl+a=text:hello', 'new_tab', [expect.stringContaining('Enter only the keys here')], []],
  ])('trigger %j, action %j', (trigger, action, triggerErrors, actionErrors) => {
    expect(validateKeybindFields(trigger, action)).toEqual({ triggerErrors, actionErrors });
  });

  it('allows exactly the fields that make a valid keybind', () => {
    const triggers = ['ctrl+a', ' ctrl+a', 'ctrl+ ', 'a=', '=', '+', 'ctrl', 'global:/', 'chain', 'all:chain', 'x/a', 'x/', 'a>b', 'a>', 'esc'];
    const actions = ['new_tab', 'new_tab ', ' new_tab', 'text:a=b', 'text:', 'goto_tab:x', 'nope'];
    for (const trigger of triggers) {
      for (const action of actions) {
        const { triggerErrors, actionErrors } = validateKeybindFields(trigger, action);
        const keybind = `${trigger}=${action}`;
        expect([keybind, triggerErrors.length + actionErrors.length === 0]).toEqual([keybind, validateKeybind(keybind).valid]);
      }
    }
  });
});
