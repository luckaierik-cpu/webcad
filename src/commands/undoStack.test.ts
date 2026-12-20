import { describe, expect, it } from 'vitest';
import { lineShape } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import { CadDocument } from '../model/document';
import { makeEntity } from '../model/entities';
import { AddEntities, CompositeCommand, RemoveEntities, ReplaceEntities } from './entityCommands';
import { UndoStack } from './undoStack';

const line = (doc: CadDocument, x: number) => makeEntity(lineShape(vec(x, 0), vec(x, 10)), doc.allocId(), '0');

describe('UndoStack with entity commands', () => {
  it('add / undo / redo', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc);
    st.execute(new AddEntities([line(doc, 0), line(doc, 1)]));
    expect(doc.entityCount()).toBe(2);
    st.undo();
    expect(doc.entityCount()).toBe(0);
    expect(st.canRedo).toBe(true);
    st.redo();
    expect(doc.entityCount()).toBe(2);
  });
  it('new command clears redo', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc);
    st.execute(new AddEntities([line(doc, 0)]));
    st.undo();
    st.execute(new AddEntities([line(doc, 1)]));
    expect(st.canRedo).toBe(false);
    expect(st.redo()).toBeNull();
  });
  it('remove restores the same entity objects', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc);
    const a = line(doc, 0);
    st.execute(new AddEntities([a]));
    st.execute(new RemoveEntities([a.id]));
    expect(doc.entity(a.id)).toBeUndefined();
    st.undo();
    expect(doc.entity(a.id)).toBe(a);
  });
  it('replace and composite', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc);
    const a = line(doc, 0);
    const b = line(doc, 1);
    const c = line(doc, 2);
    st.execute(new AddEntities([a]));
    st.execute(new CompositeCommand([new ReplaceEntities([a], [b]), new AddEntities([c])]));
    expect([...doc.entities()].map((e) => e.id).sort()).toEqual([b.id, c.id].sort());
    st.undo();
    expect([...doc.entities()].map((e) => e.id)).toEqual([a.id]);
  });
  it('respects the limit', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc, 3);
    for (let i = 0; i < 5; i++) st.execute(new AddEntities([line(doc, i)]));
    let n = 0;
    while (st.undo()) n++;
    expect(n).toBe(3);
    expect(doc.entityCount()).toBe(2);
  });
  it('undo on empty stack returns null', () => {
    expect(new UndoStack(new CadDocument()).undo()).toBeNull();
  });
  it('revision increments on changes', () => {
    const doc = new CadDocument();
    const r0 = doc.revision;
    new UndoStack(doc).execute(new AddEntities([line(doc, 0)]));
    expect(doc.revision).toBeGreaterThan(r0);
  });
});
