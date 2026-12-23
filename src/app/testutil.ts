import type { Mark } from '../geometry/mark';
import { vec } from '../geometry/vec';
import { UndoStack } from '../commands/undoStack';
import { CadDocument } from '../model/document';
import type { Entity, EntityId } from '../model/entities';
import type { InstantCommand } from '../tools/registry';
import { defaultToolVars } from '../tools/types';
import { parseProject } from '../io/project';
import sampleProject from './samples/ukazkovy-dielec.webcad.json?raw';
import { ToolRunner } from './toolRunner';

export const tick = () => new Promise((r) => setTimeout(r, 0));

/** A tool runner without UI: commands are scripted by typed lines and picks. */
export function setup() {
  const doc = new CadDocument();
  const undoStack = new UndoStack(doc);
  const messages: string[] = [];
  const instants: InstantCommand[] = [];
  const zooms: string[] = [];
  const vars = defaultToolVars();
  /** Selection set: tests put ids here to simulate picks / pre-selection. */
  const selection = { pre: [] as EntityId[], current: [] as EntityId[] };
  let highlighted: readonly EntityId[] = [];
  let marks: readonly Mark[] = [];
  const runner = new ToolRunner({
    doc,
    undoStack,
    view: { zoomExtents: () => zooms.push('extents'), zoomWindow: () => zooms.push('window'), openOperations: () => zooms.push('operations') },
    vars,
    message: (t) => messages.push(t),
    instant: (c) => instants.push(c),
    changed: () => {},
    takePreselection: () => {
      const p = selection.pre;
      selection.pre = [];
      return p;
    },
    currentSelection: () => selection.current,
    clearSelection: () => {
      selection.current = [];
    },
    setHighlight: (ids) => {
      highlighted = ids;
    },
    setMarks: (m) => {
      marks = m;
    },
    select: (ids) => {
      selection.pre = [...ids];
    },
  });
  /** Submits each input and lets the tool advance. */
  const type = async (...inputs: string[]) => {
    for (const i of inputs) {
      runner.submitText(i);
      await tick();
    }
  };
  const entities = () => [...doc.entities()] as Entity[];
  /** Picks an entity at a point for a pending entity prompt. */
  const pickEntity = async (id: EntityId, x: number, y: number) => {
    runner.submitEntity(id, vec(x, y));
    await tick();
  };
  return {
    doc,
    undoStack,
    runner,
    messages,
    instants,
    zooms,
    type,
    entities,
    vars,
    selection,
    pickEntity,
    highlighted: () => highlighted,
    marks: () => marks,
  };
}

/** Entities of the bundled sample part. */
export function sampleEntities(): readonly Entity[] {
  const r = parseProject(sampleProject);
  if (!r.ok) throw new Error('The sample project is not valid');
  return r.data.snapshot.entities;
}
