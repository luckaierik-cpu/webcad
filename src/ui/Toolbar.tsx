import { sk } from '../i18n/sk';
import { TOOLS } from '../tools/registry';
import { useController } from './context';
import { icons } from './icons';
import { useStore } from './useStore';

const DRAW_TOOL_IDS = ['line', 'pline', 'rect', 'circle', 'arc'];

export function Toolbar() {
  const c = useController();
  const active = useStore(c.store, (s) => s.activeToolId);
  const canUndo = useStore(c.store, (s) => s.canUndo);
  const canRedo = useStore(c.store, (s) => s.canRedo);
  return (
    <nav className="toolbar" aria-label={sk.ui.toolbar}>
      {TOOLS.filter((t) => DRAW_TOOL_IDS.includes(t.id)).map((t) => (
        <button
          key={t.id}
          className={`tool${active === t.id ? ' active' : ''}`}
          onClick={() => c.startTool(t)}
          title={`${t.label} (${t.names.join(', ')})`}
          data-tool={t.id}
        >
          {icons[t.id]}
          <span>{sk.toolsShort[t.id as keyof typeof sk.toolsShort]}</span>
        </button>
      ))}
      <span className="sep" />
      <button className="tool" onClick={() => c.undo()} disabled={!canUndo} title={`${sk.tools.undo} (Ctrl+Z)`} data-tool="undo">
        {icons.undo}
        <span>{sk.toolsShort.undo}</span>
      </button>
      <button className="tool" onClick={() => c.redo()} disabled={!canRedo} title={`${sk.tools.redo} (Ctrl+Y)`} data-tool="redo">
        {icons.redo}
        <span>{sk.toolsShort.redo}</span>
      </button>
      <button className="tool" onClick={() => c.zoomExtents()} title={sk.tools.zoomExtents} data-tool="zoom-extents">
        {icons.zoomExtents}
        <span>{sk.toolsShort.zoomExtents}</span>
      </button>
    </nav>
  );
}
