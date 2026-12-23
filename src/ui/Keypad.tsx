import { sk } from '../i18n/sk';
import { useController } from './context';
import { useStore } from './useStore';

/** 5 × 4 layout: digits left, coordinate symbols and actions right (Android numeric keyboards lack @ and <). */
const ROWS: readonly (readonly string[])[] = [
  ['7', '8', '9', '@', '⌫'],
  ['4', '5', '6', '<', 'esc'],
  ['1', '2', '3', ',', 'abc'],
  ['-', '0', '.', 'enter'],
];

export function Keypad() {
  const c = useController();
  const visible = useStore(c.store, (s) => s.keypadVisible);
  const systemKeyboard = useStore(c.store, (s) => s.systemKeyboard);
  // The fields of the CNC panels use the system keyboard; without the keypad the panel gets its room.
  const camPanel = useStore(c.store, (s) => s.camPanel);
  if (!visible || camPanel) return null;
  const press = (k: string) => {
    if (k === 'esc') return c.escape();
    if (k === 'enter') return c.submitCommandLine();
    if (k === 'abc') {
      c.setSystemKeyboard(!systemKeyboard);
      // Focus after React switched inputMode so the system keyboard opens.
      setTimeout(() => c.focusCommandLine(), 0);
      return;
    }
    const t = c.store.get().commandText;
    c.setCommandText(k === '⌫' ? t.slice(0, -1) : t + k);
  };
  const label = (k: string) =>
    k === 'esc' ? sk.ui.esc : k === 'enter' ? sk.ui.enter : k === 'abc' ? sk.status.systemKeyboard : k;
  return (
    <div className="keypad" data-testid="keypad">
      {ROWS.flat().map((k) => (
        <button
          key={k}
          className={`key${/\d/.test(k) ? ' digit' : ''}${k === 'enter' ? ' enter' : ''}${k === 'abc' && systemKeyboard ? ' on' : ''}`}
          onClick={() => press(k)}
          aria-label={k === '⌫' ? sk.ui.backspace : label(k)}
          data-key={k}
        >
          {label(k)}
        </button>
      ))}
    </div>
  );
}
