import { useState } from 'react';
import type { InputMode } from '../input/actions';
import { sk } from '../i18n/sk';
import { useController } from './context';
import { useStore } from './useStore';

export function SettingsMenu() {
  const c = useController();
  const [open, setOpen] = useState(false);
  const mode = useStore(c.store, (s) => s.inputMode);
  const modes: [InputMode, string][] = [
    ['pen', sk.settings.modePen],
    ['finger', sk.settings.modeFinger],
  ];
  return (
    <span className="split">
      <button className="toggle" onClick={() => setOpen(!open)} aria-label={sk.settings.open} aria-expanded={open} data-action="settings">
        ⚙
      </button>
      {open && (
        <div className="popover settings" role="dialog" aria-label={sk.settings.title}>
          <div className="popover-title">{sk.settings.inputMode}</div>
          {modes.map(([m, label]) => (
            <label key={m} className="check">
              <input type="radio" name="input-mode" checked={mode === m} onChange={() => c.setInputMode(m)} data-mode={m} />
              {label}
            </label>
          ))}
          <a className="link" href="pen-test/">
            {sk.settings.penTest}
          </a>
          <button className="chip" onClick={() => setOpen(false)}>
            {sk.ui.close}
          </button>
        </div>
      )}
    </span>
  );
}
