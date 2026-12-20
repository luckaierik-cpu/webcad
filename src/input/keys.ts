import type { InputAction } from './actions';
import { KEY_MAPPING } from './mapping';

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
 * In the command line, normal typing is native; only Enter / Space / Esc and shortcuts become actions.
 */
export function mapKey(e: KeyLike, focus: KeyFocus): InputAction | null {
  if (focus === 'otherField') return null;
  const ctrl = e.ctrlKey || e.metaKey;
  const id = ctrl ? `Ctrl+${e.shiftKey ? 'Shift+' : ''}${e.key.toLowerCase()}` : e.key;
  const command = KEY_MAPPING[id];
  if (command) return { type: 'command', command };
  if (focus === 'none' && e.key.length === 1 && !ctrl && !e.altKey) return { type: 'typeChar', char: e.key };
  return null;
}
