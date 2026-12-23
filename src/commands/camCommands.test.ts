import { describe, expect, it } from 'vitest';
import { EMPTY_CAM } from '../model/cam';
import { CadDocument } from '../model/document';
import { defaultLayer } from '../model/layer';
import { SetCam } from './camCommands';
import { LoadDocument } from './documentCommands';
import { UndoStack } from './undoStack';

describe('cam commands', () => {
  it('sets, undoes and redoes the CAM data and notifies listeners', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc);
    let changes = 0;
    doc.subscribe(() => changes++);
    st.execute(new SetCam({ ...EMPTY_CAM, tncVersion: 17 }));
    st.execute(new SetCam({ ...doc.cam, datum: { x: 1, y: 2 } }));
    expect(doc.cam).toEqual({ ...EMPTY_CAM, tncVersion: 17, datum: { x: 1, y: 2 } });
    st.undo();
    expect(doc.cam.datum).toBeNull();
    st.undo();
    expect(doc.cam).toBe(EMPTY_CAM);
    st.redo();
    expect(doc.cam.tncVersion).toBe(17);
    expect(changes).toBe(5);
  });
  it('opening another drawing replaces the CAM data; undo brings it back', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc);
    st.execute(new SetCam({ ...EMPTY_CAM, tncVersion: 17 }));
    st.execute(new LoadDocument({ layers: [defaultLayer()], entities: [], currentLayerId: '0', cam: EMPTY_CAM }));
    expect(doc.cam.tncVersion).toBeNull();
    st.undo();
    expect(doc.cam.tncVersion).toBe(17);
    expect(doc.snapshot().cam.tncVersion).toBe(17);
  });
});
