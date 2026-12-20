import { useState } from 'react';
import { sk } from '../i18n/sk';
import { useController } from './context';
import { useStore } from './useStore';

/** On-screen replacement for AutoCAD's right-click menu (never depends on the pen side button). */
export function ContextMenu() {
  const c = useController();
  const [open, setOpen] = useState(false);
  const options = useStore(c.store, (s) => s.options);
  const active = useStore(c.store, (s) => s.activeToolId);
  const last = useStore(c.store, (s) => s.lastToolLabel);
  const canUndo = useStore(c.store, (s) => s.canUndo);
  const canRedo = useStore(c.store, (s) => s.canRedo);
  const run = (f: () => void) => () => {
    setOpen(false);
    f();
  };
  return (
    <span className="menu-anchor">
      <button className="cmd-btn" onClick={() => setOpen(!open)} aria-label={sk.menu.open} aria-expanded={open} data-action="menu">
        ⋯
      </button>
      {open && <button className="backdrop" aria-label={sk.ui.close} onClick={() => setOpen(false)} tabIndex={-1} />}
      {open && (
        <div className="popover menu" role="menu" aria-label={sk.menu.title}>
          <button className="menu-item primary" role="menuitem" onClick={run(() => c.submitCommandLine())} data-menu="enter">
            {sk.menu.enter}
          </button>
          <button className="menu-item" role="menuitem" onClick={run(() => c.escape())} data-menu="cancel">
            {sk.menu.cancel}
          </button>
          {options.length > 0 && <div className="popover-title">{sk.menu.options}</div>}
          {options.map((o) => (
            <button key={o.key} className="menu-item" role="menuitem" onClick={run(() => c.submitOption(o.key))} data-menu={`option-${o.key}`}>
              {o.label}
            </button>
          ))}
          <hr />
          <div className="popover-title">{sk.menu.drawing}</div>
          {!active && last && (
            <button className="menu-item" role="menuitem" onClick={run(() => c.repeatLastTool())} data-menu="repeat">
              {sk.menu.repeat(last)}
            </button>
          )}
          <button className="menu-item" role="menuitem" disabled={!canUndo} onClick={run(() => c.undo())} data-menu="undo">
            {sk.menu.undo}
          </button>
          <button className="menu-item" role="menuitem" disabled={!canRedo} onClick={run(() => c.redo())} data-menu="redo">
            {sk.menu.redo}
          </button>
          <button className="menu-item" role="menuitem" onClick={run(() => c.zoomExtents())} data-menu="zoom-extents">
            {sk.menu.zoomExtents}
          </button>
          <button className="menu-item" role="menuitem" onClick={run(() => c.setLayersOpen(true))} data-menu="layers">
            {sk.menu.layers}
          </button>
          <button className="menu-item" role="menuitem" onClick={run(() => c.openSample())} data-menu="open-sample">
            {sk.menu.openSample}
          </button>
        </div>
      )}
    </span>
  );
}
