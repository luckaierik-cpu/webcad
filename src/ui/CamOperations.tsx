import { useState } from 'react';
import { cycleFields, paramProblem, usesFeed } from '../cam/cycles';
import { holeSizes } from '../cam/drill';
import { sk } from '../i18n/sk';
import type { CamTool, CycleParam, Operation } from '../model/cam';
import type { OnInvalid } from './CamPanel';
import { useController } from './context';
import { icons } from './icons';
import { NumField } from './NumField';
import { useStore } from './useStore';

/** Parameters for which a minus sign makes sense. */
const SIGNED: ReadonlySet<CycleParam> = new Set<CycleParam>(['Q201', 'Q203', 'Q239']);

const shown = (v: number | null) => (v === null ? sk.cam.unknownValue : String(v));
const toolName = (t: CamTool) => sk.cam.toolOption(shown(t.number), shown(t.radius), shown(t.speed), shown(t.feed));

/** Operations in the order of machining; one is open with its values. A new operation comes open. */
export function CamOperations({ onInvalid }: { onInvalid: OnInvalid }) {
  const c = useController();
  const cam = useStore(c.store, (s) => s.cam);
  const changed = useStore(c.store, (s) => s.changedOperations);
  const [openId, setOpenId] = useState(cam.operations[cam.operations.length - 1]?.id ?? null);
  if (!cam.operations.length) return <p className="cam-value">{sk.cam.noOperations}</p>;
  return cam.operations.map((op, i) => (
    <section key={op.id} className={`cam-op${op.id === openId ? ' open' : ''}`} data-operation={op.id}>
      <div className="cam-op-head">
        <button
          className="cam-op-title"
          onClick={() => setOpenId(op.id === openId ? null : op.id)}
          aria-expanded={op.id === openId}
          data-action="toggle-operation"
        >
          {sk.cam.operationName(i + 1, sk.cam.cycles[op.cycle], op.cycle, sk.cam.holes(holeSizes(op.holes)))}
        </button>
        <button className="icon-btn" disabled={i === 0} onClick={() => c.moveCamOperation(op.id, -1)} title={sk.cam.moveUp} aria-label={sk.cam.moveUp} data-action="operation-up">
          {icons.up}
        </button>
        <button
          className="icon-btn"
          disabled={i === cam.operations.length - 1}
          onClick={() => c.moveCamOperation(op.id, 1)}
          title={sk.cam.moveDown}
          aria-label={sk.cam.moveDown}
          data-action="operation-down"
        >
          {icons.down}
        </button>
        <button className="icon-btn" onClick={() => c.removeCamOperation(op.id)} title={sk.cam.removeOperation} aria-label={sk.cam.removeOperation} data-action="remove-operation">
          {icons.erase}
        </button>
      </div>
      {changed.has(op.id) && (
        <div className="cam-field cam-changed" role="alert">
          <span className="cam-label">{sk.cam.changed(changed.get(op.id)!)}</span>
          <button className="chip" onClick={() => c.refreshCamOperation(op)} data-action="refresh-operation">
            {sk.cam.refresh}
          </button>
        </div>
      )}
      {op.id === openId && <Values op={op} onInvalid={onInvalid} />}
    </section>
  ));
}

function Values({ op, onInvalid }: { op: Operation; onInvalid: OnInvalid }) {
  const c = useController();
  const cam = useStore(c.store, (s) => s.cam);
  const setParam = (q: CycleParam, v: number | null) => {
    const { [q]: _old, ...rest } = op.q;
    c.updateCamOperation({ ...op, q: v === null ? rest : { ...rest, [q]: v } });
  };
  const choice = (field: string, label: string, value: string, options: readonly (readonly [string, string])[], onChange: (v: string) => void) => (
    <div className="cam-field" key={field}>
      <span className="cam-label">{label}</span>
      <select className="cam-input" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} data-field={field}>
        <option value="">{sk.cam.notSet}</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <>
      {choice('tool', sk.cam.tool, op.toolId ?? '', cam.tools.map((t) => [t.id, toolName(t)]), (v) => c.updateCamOperation({ ...op, toolId: v || null }))}
      {choice('coolant', sk.cam.coolant, op.coolant === null ? '' : op.coolant ? '1' : '0', [['1', sk.cam.coolantOn], ['0', sk.cam.coolantOff]], (v) =>
        c.updateCamOperation({ ...op, coolant: v === '' ? null : v === '1' }),
      )}
      {cycleFields(op.cycle, cam.tncVersion).map((f) => {
        if (f.source !== 'user') return null;
        const label = `${f.q} ${sk.cam.params[f.q]}`;
        const value = op.q[f.q] ?? null;
        if (f.q === 'Q395') {
          return choice(f.q, label, value === null ? '' : String(value), [['0', sk.cam.depthToTip], ['1', sk.cam.depthToEdge]], (v) => setParam(f.q, v === '' ? null : Number(v)));
        }
        return (
          <div className="cam-field" key={f.q}>
            <span className="cam-label">{label}</span>
            <NumField
              value={value}
              label={label}
              rule={(v) => {
                const p = paramProblem(f.q, v);
                return p && sk.cam.rules[p];
              }}
              signed={SIGNED.has(f.q)}
              field={f.q}
              onCommit={(v) => setParam(f.q, v)}
              onInvalid={onInvalid}
            />
          </div>
        );
      })}
      <div className="cam-field">
        <span className="cam-value">{usesFeed(op.cycle) ? sk.cam.feedNote : sk.cam.tapNote}</span>
      </div>
    </>
  );
}
