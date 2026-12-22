import { describe, expect, it } from 'vitest';
import { mapKey, type KeyLike } from './keys';

const k = (key: string, mods: Partial<KeyLike> = {}): KeyLike => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

describe('mapKey', () => {
  it('function keys and shortcuts', () => {
    expect(mapKey(k('F8'), 'none')).toEqual({ type: 'command', command: 'toggleOrtho' });
    expect(mapKey(k('F3'), 'commandLine')).toEqual({ type: 'command', command: 'toggleSnap' });
    expect(mapKey(k('z', { ctrlKey: true }), 'none')).toEqual({ type: 'command', command: 'undo' });
    expect(mapKey(k('Z', { metaKey: true, shiftKey: true }), 'none')).toEqual({ type: 'command', command: 'redo' });
  });
  it('Enter, Space and Esc work in the command line and elsewhere', () => {
    for (const f of ['none', 'commandLine'] as const) {
      expect(mapKey(k('Enter'), f)).toEqual({ type: 'command', command: 'enter' });
      expect(mapKey(k(' '), f)).toEqual({ type: 'command', command: 'enter' });
      expect(mapKey(k('Escape'), f)).toEqual({ type: 'command', command: 'escape' });
    }
  });
  it('typing outside the command line is redirected; inside it is native', () => {
    expect(mapKey(k('l'), 'none')).toEqual({ type: 'typeChar', char: 'l' });
    expect(mapKey(k('l'), 'commandLine')).toBeNull();
    expect(mapKey(k('Backspace'), 'commandLine')).toBeNull();
  });
  it('Delete erases the selection unless the command line contains text', () => {
    expect(mapKey(k('Delete'), 'none')).toEqual({ type: 'command', command: 'erase' });
    expect(mapKey(k('Delete'), 'commandLine', true)).toEqual({ type: 'command', command: 'erase' });
    expect(mapKey(k('Delete'), 'commandLine', false)).toBeNull();
  });
  it('space is a character while a text is being typed', () => {
    expect(mapKey(k(' '), 'commandLine', false, true)).toBeNull();
    expect(mapKey(k(' '), 'commandLine', true, true)).toBeNull();
    expect(mapKey(k(' '), 'none', true, true)).toEqual({ type: 'typeChar', char: ' ' });
    expect(mapKey(k('Enter'), 'commandLine', false, true)).toEqual({ type: 'command', command: 'enter' });
  });
  it('other form fields are left alone', () => {
    expect(mapKey(k('Enter'), 'otherField')).toBeNull();
    expect(mapKey(k('F8'), 'otherField')).toBeNull();
  });
});
