import type { InputAction } from './actions';
import { KEY_MAPPING, TEXT_EDIT_KEYS } from './mapping';

export interface KeyLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

/** Where keyboard focus is: the command line, another form field, or elsewhere (canvas, body). */
export type KeyFocus = 'commandLine' | 'otherField' | 'none';

/**
 * Pure keyboard mapping. Returns the action for a key press, or null to let the browser handle it.
 * In the command line, normal typing is native; only Enter / Space / Esc and shortcuts become actions
 * (text-editing keys such as Delete stay native while the line contains text). typingText: a text for the drawing is typed, so Space is a character, not Enter.
 */
export function mapKey(e: KeyLike, focus: KeyFocus, commandLineEmpty = true, typingText = false): InputAction | null {
  if (focus === 'otherField') return null;
  if (focus === 'commandLine' && !commandLineEmpty && TEXT_EDIT_KEYS.includes(e.key)) return null;
  const ctrl = e.ctrlKey || e.metaKey;
  const id = ctrl ? `Ctrl+${e.shiftKey ? 'Shift+' : ''}${e.key.toLowerCase()}` : e.key;
  const command = typingText && id === ' ' ? undefined : KEY_MAPPING[id];
  if (command) return { type: 'command', command };
  if (focus === 'none' && e.key.length === 1 && !ctrl && !e.altKey) return { type: 'typeChar', char: e.key };
  return null;
}
