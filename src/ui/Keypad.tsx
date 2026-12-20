import type { RefObject } from 'react';
import { sk } from '../i18n/sk';
import { useController } from './context';
import { useStore } from './useStore';

const KEYS = ['7', '8', '9', '⌫', '4', '5', '6', '@', '1', '2', '3', '<', '-', '0', '.', ','];

/** Compact on-screen keypad for coordinate entry on touch devices (Android numeric keyboards lack @ and <). */
export function Keypad({ inputRef }: { inputRef: RefObject<HTMLInputElement | null> }) {
  const c = useController();
  const visible = useStore(c.store, (s) => s.keypadVisible);
  const systemKeyboard = useStore(c.store, (s) => s.systemKeyboard);
  if (!visible) return null;
  const press = (k: string) => {
    const t = c.store.get().commandText;
    c.setCommandText(k === '⌫' ? t.slice(0, -1) : t + k);
  };
  return (
    <div className="keypad" data-testid="keypad">
      {KEYS.map((k) => (
        <button
          key={k}
          className={`key${/\d/.test(k) ? ' digit' : ''}`}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => press(k)}
          aria-label={k === '⌫' ? sk.ui.backspace : k}
          data-key={k}
        >
          {k}
        </button>
      ))}
      <button className="key" onClick={() => c.escape()} data-key="esc">
        {sk.ui.esc}
      </button>
      <button
        className={`key${systemKeyboard ? ' on' : ''}`}
        onClick={() => {
          c.setSystemKeyboard(!systemKeyboard);
          // Focus after React switched inputMode so the system keyboard opens.
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
        data-key="abc"
      >
        {sk.status.systemKeyboard}
      </button>
      <button className="key enter" onClick={() => c.submitCommandLine()} data-key="enter">
        {sk.ui.enter}
      </button>
    </div>
  );
}
