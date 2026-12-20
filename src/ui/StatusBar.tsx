import { useState } from 'react';
import { sk } from '../i18n/sk';
import { SNAP_KINDS } from '../snap/osnap';
import { useController } from './context';
import { SettingsMenu } from './SettingsMenu';
import { useStore } from './useStore';

const fmt = (n: number) => n.toFixed(2);

export function StatusBar() {
  const c = useController();
  const cursor = useStore(c.store, (s) => s.cursorWorld);
  const ortho = useStore(c.store, (s) => s.ortho);
  const snap = useStore(c.store, (s) => s.snapEnabled);
  const modes = useStore(c.store, (s) => s.snapModes);
  const keypad = useStore(c.store, (s) => s.keypadVisible);
  const [menu, setMenu] = useState(false);
  return (
    <footer className="statusbar">
      <span className="coords" data-testid="coords">
        {cursor ? `${fmt(cursor.x)}, ${fmt(cursor.y)}` : '–'}
      </span>
      <span className="spacer" />
      <button className={`toggle${ortho ? ' on' : ''}`} onClick={() => c.toggleOrtho()} title="F8" data-toggle="ortho">
        {sk.status.ortho}
      </button>
      <span className="split">
        <button className={`toggle${snap ? ' on' : ''}`} onClick={() => c.toggleSnap()} title="F3" data-toggle="osnap">
          {sk.status.osnap}
        </button>
        <button className="toggle caret" onClick={() => setMenu(!menu)} aria-label={sk.status.snapModes} aria-expanded={menu}>
          ▾
        </button>
        {menu && (
          <div className="popover" role="menu">
            <div className="popover-title">{sk.status.snapModes}</div>
            {SNAP_KINDS.map((k) => (
              <label key={k} className="check">
                <input type="checkbox" checked={modes[k]} onChange={(e) => c.setSnapMode(k, e.target.checked)} />
                {sk.snap[k]}
              </label>
            ))}
            <button className="chip" onClick={() => setMenu(false)}>
              {sk.ui.close}
            </button>
          </div>
        )}
      </span>
      <button
        className={`toggle${keypad ? ' on' : ''}`}
        onClick={() => c.toggleKeypad()}
        aria-label={sk.status.keypad}
        title={sk.status.keypad}
        data-toggle="keypad"
      >
        ⌨
      </button>
      <SettingsMenu />
    </footer>
  );
}
