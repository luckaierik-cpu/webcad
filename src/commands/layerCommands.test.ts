import { describe, expect, it } from 'vitest';
import { CadDocument } from '../model/document';
import { AddLayer, RemoveLayer, SetCurrentLayer, UpdateLayer } from './layerCommands';
import { UndoStack } from './undoStack';

const layer = { id: 'l1', name: 'Osi', color: 1, visible: true, locked: false };

describe('layer commands', () => {
  it('add, update, set current, remove – all undoable', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc);
    st.execute(new AddLayer(layer));
    st.execute(new AddLayer({ ...layer, id: 'l2', name: 'Kóty' }));
    st.execute(new UpdateLayer(layer, { ...layer, color: 5, locked: true }));
    expect(doc.layer('l1')).toMatchObject({ color: 5, locked: true });
    st.execute(new SetCurrentLayer('l1'));
    expect(doc.currentLayerId).toBe('l1');
    st.undo();
    expect(doc.currentLayerId).toBe('0');
    st.undo();
    expect(doc.layer('l1')).toEqual(layer);
    st.execute(new RemoveLayer(layer));
    expect(doc.layer('l1')).toBeUndefined();
    st.undo();
    // Restored at its original position (between '0' and 'l2').
    expect(doc.layers().map((l) => l.id)).toEqual(['0', 'l1', 'l2']);
  });
});
