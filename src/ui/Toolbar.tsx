import { sk } from '../i18n/sk';
import { TOOLS } from '../tools/registry';
import type { ToolDef } from '../tools/types';
import { useController } from './context';
import { icons } from './icons';
import { useStore } from './useStore';

const DRAW_TOOL_IDS = ['line', 'pline', 'rect', 'circle', 'arc'];
const MODIFY_TOOL_IDS = ['erase', 'move', 'copy', 'rotate', 'mirror', 'offset', 'trim', 'extend', 'fillet'];

const byIds = (ids: readonly string[]): ToolDef[] =>
  ids.map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolDef => t !== undefined);

/**
 * Two groups: drawing + view/undo, and modify tools. Portrait (~412 px): one row each;
 * landscape / desktop: both groups in one row.
 */
export function Toolbar() {
  const c = useController();
  const active = useStore(c.store, (s) => s.activeToolId);
  const canUndo = useStore(c.store, (s) => s.canUndo);
  const canRedo = useStore(c.store, (s) => s.canRedo);
  const layersOpen = useStore(c.store, (s) => s.layersOpen);
  const toolButton = (t: ToolDef) => (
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
  );
  return (
    <nav className="toolbar" aria-label={sk.ui.toolbar}>
      <div className="tool-group" role="group" aria-label={sk.toolbar.draw}>
        {byIds(DRAW_TOOL_IDS).map(toolButton)}
        <span className="sep" />
        <button
          className={`tool${layersOpen ? ' active' : ''}`}
          onClick={() => c.setLayersOpen(!layersOpen)}
          title={`${sk.tools.layers} (VRSTVA, LAYER, LA)`}
          data-tool="layers"
        >
          {icons.layers}
          <span>{sk.toolsShort.layers}</span>
        </button>
        <button className="tool" onClick={() => c.zoomExtents()} title={sk.tools.zoomExtents} data-tool="zoom-extents">
          {icons.zoomExtents}
          <span>{sk.toolsShort.zoomExtents}</span>
        </button>
        <button className="tool" onClick={() => c.undo()} disabled={!canUndo} title={`${sk.tools.undo} (Ctrl+Z)`} data-tool="undo">
          {icons.undo}
          <span>{sk.toolsShort.undo}</span>
        </button>
        <button className="tool" onClick={() => c.redo()} disabled={!canRedo} title={`${sk.tools.redo} (Ctrl+Y)`} data-tool="redo">
          {icons.redo}
          <span>{sk.toolsShort.redo}</span>
        </button>
      </div>
      <div className="tool-group" role="group" aria-label={sk.toolbar.modify}>
        {byIds(MODIFY_TOOL_IDS).map(toolButton)}
      </div>
    </nav>
  );
}
