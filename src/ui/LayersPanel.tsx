import { useEffect, useState } from 'react';
import { sk } from '../i18n/sk';
import type { LayerId } from '../model/entities';
import { DEFAULT_LAYER_ID, type Layer } from '../model/layer';
import { aciToCss } from '../render/aci';
import { AciPicker } from './AciPicker';
import { useController } from './context';
import { icons } from './icons';
import { useStore } from './useStore';

/** Layer manager: current layer, ACI color, visibility, lock, rename, delete, new layer. */
export function LayersPanel() {
  const c = useController();
  const open = useStore(c.store, (s) => s.layersOpen);
  const layers = useStore(c.store, (s) => s.layers);
  const current = useStore(c.store, (s) => s.currentLayerId);
  const [colorFor, setColorFor] = useState<LayerId | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!open) return null;
  const colorLayer = layers.find((l) => l.id === colorFor);
  return (
    <>
      <div className="sheet layers-panel" role="dialog" aria-label={sk.layers.title} data-testid="layers-panel">
        <div className="sheet-header">
          <span className="sheet-title">{sk.layers.title}</span>
          <button
            className="chip"
            onClick={() => {
              c.addLayer();
              setError(null);
            }}
            data-action="new-layer"
          >
            + {sk.layers.newLayer}
          </button>
          <button className="chip" onClick={() => c.setLayersOpen(false)} data-action="close-layers">
            {sk.ui.close}
          </button>
        </div>
        {error && (
          <div className="sheet-error" role="alert">
            {error}
          </div>
        )}
        <ul className="layer-list">
          {layers.map((l) => (
            <LayerRow
              key={l.id}
              layer={l}
              current={l.id === current}
              onColor={() => setColorFor(l.id)}
              onError={setError}
            />
          ))}
        </ul>
      </div>
      {colorLayer && (
        <AciPicker
          value={colorLayer.color}
          onPick={(n) => {
            c.setLayerColor(colorLayer.id, n);
            setColorFor(null);
          }}
          onClose={() => setColorFor(null)}
        />
      )}
    </>
  );
}

function LayerRow({
  layer,
  current,
  onColor,
  onError,
}: {
  layer: Layer;
  current: boolean;
  onColor(): void;
  onError(msg: string | null): void;
}) {
  const c = useController();
  const [name, setName] = useState(layer.name);
  // Follow external changes (undo/redo of a rename).
  useEffect(() => setName(layer.name), [layer.name]);
  const isZero = layer.id === DEFAULT_LAYER_ID;
  const commitName = () => {
    if (name.trim() === layer.name) return;
    const err = c.renameLayer(layer.id, name);
    onError(err);
    if (err) setName(layer.name);
  };
  return (
    <li className={`layer-row${current ? ' current' : ''}`} data-layer={layer.name}>
      <label className="icon-btn" title={current ? sk.layers.isCurrent : sk.layers.current}>
        <input
          type="radio"
          name="current-layer"
          checked={current}
          onChange={() => c.setCurrentLayer(layer.id)}
          aria-label={sk.layers.current}
          data-action="current"
        />
      </label>
      <button
        className="icon-btn swatch-btn"
        onClick={onColor}
        title={sk.layers.color(layer.color)}
        aria-label={sk.layers.color(layer.color)}
        data-action="color"
      >
        <span className="swatch-dot" style={{ background: aciToCss(layer.color) }} />
      </button>
      {/* Enter submits the form (no raw key listeners outside src/input). */}
      <form
        className="layer-name-form"
        onSubmit={(e) => {
          e.preventDefault();
          (e.currentTarget.elements.namedItem('name') as HTMLInputElement | null)?.blur();
        }}
      >
        <input
          name="name"
          className="layer-name"
          value={name}
          disabled={isZero}
          aria-label={sk.layers.name}
          maxLength={64}
          enterKeyHint="done"
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          data-action="rename"
        />
      </form>
      <button
        className={`icon-btn${layer.visible ? '' : ' off'}`}
        onClick={() => c.toggleLayerVisible(layer.id)}
        title={layer.visible ? sk.layers.visible : sk.layers.hidden}
        aria-label={layer.visible ? sk.layers.visible : sk.layers.hidden}
        aria-pressed={!layer.visible}
        data-action="visible"
      >
        {layer.visible ? icons.eye : icons.eyeOff}
      </button>
      <button
        className={`icon-btn${layer.locked ? ' warn' : ''}`}
        onClick={() => c.toggleLayerLocked(layer.id)}
        title={layer.locked ? sk.layers.locked : sk.layers.unlocked}
        aria-label={layer.locked ? sk.layers.locked : sk.layers.unlocked}
        aria-pressed={layer.locked}
        data-action="lock"
      >
        {layer.locked ? icons.lock : icons.unlock}
      </button>
      <button
        className="icon-btn"
        onClick={() => onError(c.removeLayer(layer.id))}
        disabled={isZero}
        title={sk.layers.remove}
        aria-label={sk.layers.remove}
        data-action="remove"
      >
        {icons.erase}
      </button>
    </li>
  );
}
