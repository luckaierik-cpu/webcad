import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CamPanelId } from '../app/controller';
import { sk } from '../i18n/sk';
import type { InstantCommand } from '../tools/registry';
import { RIBBON_FIXED, RIBBON_TABS, type RibbonFixedId } from '../tools/ribbon';
import { TOOLS } from '../tools/registry';
import { useController } from './context';
import { icons } from './icons';
import { moreColumns, planRibbon } from './ribbonLayout';
import { useStore } from './useStore';

/** Landscape phone: the ribbon becomes a vertical bar on the left (same rule as the CSS grid). */
const VERTICAL_QUERY = '(orientation: landscape) and (max-height: 600px)';

/** Command that opens each CNC panel; its button is lit while the panel is open. */
const CAM_PANELS: Readonly<Record<CamPanelId, InstantCommand>> = { setup: 'camSetup', tools: 'camTools', operations: 'camOperations', export: 'klartextExport' };

/** Current ribbon orientation and its length along the main axis (width or height), in px. */
function useRibbonSize(ref: React.RefObject<HTMLElement | null>): { vertical: boolean; size: number } {
  const [vertical, setVertical] = useState(() => window.matchMedia(VERTICAL_QUERY).matches);
  const [size, setSize] = useState(0);
  useEffect(() => {
    const mq = window.matchMedia(VERTICAL_QUERY);
    const onMq = () => setVertical(mq.matches);
    mq.addEventListener('change', onMq);
    return () => mq.removeEventListener('change', onMq);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize(vertical ? el.clientHeight : el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, vertical]);
  return { vertical, size };
}

/**
 * AutoCAD-style ribbon: tabs (Kresliť | Upraviť | Kóty | Súbor | CNC), the fixed buttons beside them while
 * they fit (the ··· menu always has them), and one row of buttons of the active tab. What fits is
 * computed from the current window size; buttons that do not fit behind "···" in the row.
 * Landscape phone: the same ribbon as a vertical bar on the left.
 */
export function Ribbon() {
  const c = useController();
  const ref = useRef<HTMLElement>(null);
  const { vertical, size } = useRibbonSize(ref);
  const tab = useStore(c.store, (s) => s.ribbonTab);
  const active = useStore(c.store, (s) => s.activeToolId);
  const canUndo = useStore(c.store, (s) => s.canUndo);
  const canRedo = useStore(c.store, (s) => s.canRedo);
  const layersOpen = useStore(c.store, (s) => s.layersOpen);
  const camPanel = useStore(c.store, (s) => s.camPanel);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [tab, vertical, size]);

  const items = RIBBON_TABS.find((t) => t.id === tab)!.items;
  const plan = planRibbon(size, vertical, RIBBON_TABS.length, RIBBON_FIXED.length, items.length);

  const itemButton = (id: string): ReactNode => {
    const tool = TOOLS.find((t) => t.id === id);
    const title = tool ? `${tool.label} (${tool.names.join(', ')})` : sk.tools[id as keyof typeof sk.tools];
    return (
      <button
        key={id}
        className={`tool${active === id || (camPanel && CAM_PANELS[camPanel] === id) ? ' active' : ''}`}
        onClick={() => {
          setMore(false);
          if (tool) c.startTool(tool);
          else c.instant(id as InstantCommand);
        }}
        title={title}
        data-tool={id}
      >
        {icons[id]}
        <span>{sk.toolsShort[id as keyof typeof sk.toolsShort]}</span>
      </button>
    );
  };

  const fixedButton = (id: RibbonFixedId): ReactNode => {
    switch (id) {
      case 'undo':
        return fixed(id, () => c.undo(), !canUndo, `${sk.tools.undo} (Ctrl+Z)`, false, icons.undo, sk.toolsShort.undo);
      case 'redo':
        return fixed(id, () => c.redo(), !canRedo, `${sk.tools.redo} (Ctrl+Y)`, false, icons.redo, sk.toolsShort.redo);
      case 'layers':
        return fixed(id, () => c.setLayersOpen(!layersOpen), false, `${sk.tools.layers} (VRSTVA, LAYER, LA)`, layersOpen, icons.layers, sk.toolsShort.layers);
      case 'zoom-extents':
        return fixed(id, () => c.zoomExtents(), false, sk.tools.zoomExtents, false, icons.zoomExtents, sk.toolsShort.zoomExtents);
    }
  };
  const fixed = (id: string, onClick: () => void, disabled: boolean, title: string, on: boolean, icon: ReactNode, label: string) => (
    <button key={id} className={`tool fixed${on ? ' active' : ''}`} onClick={onClick} disabled={disabled} title={title} data-tool={id}>
      {icon}
      <span>{label}</span>
    </button>
  );

  const shown = items.slice(0, plan.toolsShown);
  const hidden = items.slice(plan.toolsShown);
  return (
    <nav ref={ref} className={`ribbon${vertical ? ' vertical' : ''}`} aria-label={sk.ui.toolbar}>
      <div className="ribbon-main">
        <div className="ribbon-tabs" role="tablist" aria-label={sk.ribbon.tabs}>
          {RIBBON_TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={t.id === tab}
              className={`ribbon-tab${t.id === tab ? ' selected' : ''}`}
              onClick={() => c.setRibbonTab(t.id)}
              data-tab={t.id}
            >
              {sk.ribbon[t.id]}
            </button>
          ))}
        </div>
        <div className="ribbon-fixed">{RIBBON_FIXED.slice(0, plan.fixedShown).map(fixedButton)}</div>
      </div>
      <div className="ribbon-tools" role="tabpanel">
        {shown.map(itemButton)}
        {hidden.length > 0 && (
          <button
            className={`tool more${more ? ' active' : ''}`}
            onClick={() => setMore(!more)}
            aria-expanded={more}
            aria-label={sk.ribbon.more}
            title={sk.ribbon.more}
            data-ribbon="more"
          >
            <span className="dots">⋯</span>
          </button>
        )}
      </div>
      {more && hidden.length > 0 && (
        <>
          <button className="backdrop" aria-label={sk.ui.close} onClick={() => setMore(false)} tabIndex={-1} />
          <div
            className="ribbon-more"
            role="menu"
            aria-label={sk.ribbon.more}
            style={vertical ? { gridTemplateColumns: `repeat(${moreColumns(size, hidden.length)}, auto)` } : undefined}
          >
            {hidden.map(itemButton)}
          </div>
        </>
      )}
    </nav>
  );
}
