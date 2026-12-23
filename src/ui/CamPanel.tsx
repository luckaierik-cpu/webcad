import { useEffect, useState } from 'react';
import { TNC_VERSIONS, TOOL_NUMBER_MAX } from '../cam/tnc';
import { sk } from '../i18n/sk';
import type { CamTool } from '../model/cam';
import { datumTool, stockTool } from '../tools/cnc';
import type { ToolDef } from '../tools/types';
import { CamExport } from './CamExport';
import { CamOperations } from './CamOperations';
import { useController } from './context';
import { icons } from './icons';
import { NumField, type NumRule } from './NumField';
import { useStore } from './useStore';

const ANY: NumRule = () => null;
const POSITIVE: NumRule = (v) => (v > 0 ? null : sk.cam.rulePositive);
const TOOL_NUMBER: NumRule = (v) =>
  Number.isInteger(v) && v >= 1 && v <= TOOL_NUMBER_MAX ? null : sk.cam.ruleToolNumber(TOOL_NUMBER_MAX);

export type OnInvalid = (label: string, rule: string) => void;

/** Bottom sheet with the data of the CNC program: setup, tools, operations or what the export reported. */
export function CamPanel() {
  const c = useController();
  const panel = useStore(c.store, (s) => s.camPanel);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [panel]);
  if (!panel) return null;
  const title = { setup: sk.cam.setupTitle, tools: sk.cam.toolsTitle, operations: sk.cam.operationsTitle, export: sk.cam.exportTitle }[panel];
  const onInvalid: OnInvalid = (label, rule) => setError(sk.cam.invalid(label, rule));
  return (
    <div className="sheet cam-panel" role="dialog" aria-label={title} data-testid="cam-panel" data-panel={panel}>
      <div className="sheet-header">
        <span className="sheet-title">{title}</span>
        {panel === 'tools' && (
          <button className="chip" onClick={() => c.addCamTool()} data-action="new-tool">
            + {sk.cam.newTool}
          </button>
        )}
        <button className="chip" onClick={() => c.setCamPanel(null)} data-action="close-cam">
          {sk.ui.close}
        </button>
      </div>
      {error && (
        <div className="sheet-error" role="alert">
          {error}
        </div>
      )}
      {/* The next change clears the message about a refused value. */}
      <div className="cam-body" onFocus={() => setError(null)}>
        {panel === 'setup' && <Setup onInvalid={onInvalid} />}
        {panel === 'tools' && <Tools onInvalid={onInvalid} />}
        {panel === 'export' && <CamExport />}
        {panel === 'operations' && <CamOperations onInvalid={onInvalid} />}
      </div>
    </div>
  );
}

function Setup({ onInvalid }: { onInvalid: OnInvalid }) {
  const c = useController();
  const cam = useStore(c.store, (s) => s.cam);
  const place = (tool: ToolDef, label: string, value: string | null) => (
    <div className="cam-field" data-row={tool.id}>
      <span className="cam-label">{label}</span>
      <button className="chip" onClick={() => c.startTool(tool)} data-action={`set-${tool.id}`}>
        {value === null ? sk.cam.enter : sk.cam.change}
      </button>
      <span className="cam-value">{value ?? sk.cam.notSet}</span>
    </div>
  );
  return (
    <>
      <div className="cam-field">
        <span className="cam-label">{sk.cam.tncVersion}</span>
        <select
          className="cam-input"
          value={cam.tncVersion ?? ''}
          onChange={(e) => c.setTncVersion(e.target.value === '' ? null : Number(e.target.value))}
          aria-label={sk.cam.tncVersion}
          data-field="tncVersion"
        >
          <option value="">{sk.cam.notSet}</option>
          {TNC_VERSIONS.map((v) => (
            <option key={v} value={v}>
              {sk.cam.tncVersionOption(v)}
            </option>
          ))}
        </select>
        <span className="cam-value">{sk.cam.tncVersionHint}</span>
      </div>
      {place(datumTool, sk.cam.datum, cam.datum && sk.cam.datumValue(cam.datum))}
      {place(stockTool, sk.cam.stock, cam.stock && sk.cam.stockValue(cam.stock))}
      <div className="cam-field">
        <span className="cam-label">{sk.cam.safeZ}</span>
        <NumField value={cam.safeZ} label={sk.cam.safeZ} rule={ANY} signed field="safeZ" onCommit={(v) => c.setSafeZ(v)} onInvalid={onInvalid} />
        <span className="cam-value">{sk.cam.safeZHint}</span>
      </div>
    </>
  );
}

const TOOL_FIELDS: readonly { key: 'number' | 'radius' | 'speed' | 'feed'; label: string; rule: NumRule }[] = [
  { key: 'number', label: sk.cam.toolNumber, rule: TOOL_NUMBER },
  { key: 'radius', label: sk.cam.toolRadius, rule: POSITIVE },
  { key: 'speed', label: sk.cam.toolSpeed, rule: POSITIVE },
  { key: 'feed', label: sk.cam.toolFeed, rule: POSITIVE },
];

function Tools({ onInvalid }: { onInvalid: OnInvalid }) {
  const c = useController();
  const tools = useStore(c.store, (s) => s.cam.tools);
  if (!tools.length) return <p className="cam-value">{sk.cam.noTools}</p>;
  const row = (t: CamTool) => (
    <tr key={t.id} data-cam-tool={t.id}>
      {TOOL_FIELDS.map((f) => (
        <td key={f.key}>
          <NumField
            value={t[f.key]}
            label={f.label}
            rule={f.rule}
            field={f.key}
            onCommit={(v) => c.updateCamTool({ ...t, [f.key]: v })}
            onInvalid={onInvalid}
          />
        </td>
      ))}
      <td>
        <button className="icon-btn" onClick={() => c.removeCamTool(t.id)} title={sk.cam.removeTool} aria-label={sk.cam.removeTool} data-action="remove-tool">
          {icons.erase}
        </button>
      </td>
    </tr>
  );
  return (
    <table className="cam-tools">
      <thead>
        <tr>
          {TOOL_FIELDS.map((f) => (
            <th key={f.key}>{f.label}</th>
          ))}
          <th />
        </tr>
      </thead>
      <tbody>{tools.map(row)}</tbody>
    </table>
  );
}
