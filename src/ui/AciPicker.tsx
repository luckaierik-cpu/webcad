import { sk } from '../i18n/sk';
import { aciToCss } from '../render/aci';

const STANDARD = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const GRAYS = [250, 251, 252, 253, 254, 255];
const ALL = Array.from({ length: 240 }, (_, i) => i + 10);

interface Props {
  readonly value: number;
  onPick(aci: number): void;
  onClose(): void;
}

/** AutoCAD Color Index picker (only ACI colors survive a DXF R12 round trip). */
export function AciPicker({ value, onPick, onClose }: Props) {
  const swatch = (n: number) => (
    <button
      key={n}
      className={`swatch${n === value ? ' current' : ''}`}
      style={{ background: aciToCss(n) }}
      onClick={() => onPick(n)}
      title={sk.layers.color(n)}
      aria-label={sk.layers.color(n)}
      data-aci={n}
    />
  );
  return (
    <div className="aci-picker" role="dialog" aria-label={sk.layers.pickColor}>
      <div className="sheet-header">
        <span className="sheet-title">{sk.layers.pickColor}</span>
        <button className="chip" onClick={onClose}>
          {sk.ui.close}
        </button>
      </div>
      <div className="aci-section">{sk.layers.standardColors}</div>
      <div className="swatches">{STANDARD.map(swatch)}</div>
      <div className="aci-section">{sk.layers.grays}</div>
      <div className="swatches">{GRAYS.map(swatch)}</div>
      <div className="aci-section">{sk.layers.allColors}</div>
      <div className="swatches">{ALL.map(swatch)}</div>
    </div>
  );
}
