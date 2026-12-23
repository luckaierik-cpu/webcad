import { describe, expect, it } from 'vitest';
import { lineShape } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import { CadDocument } from '../model/document';
import { makeEntity } from '../model/entities';
import { defaultLayer } from '../model/layer';
import { AddEntities } from './entityCommands';
import { LoadDocument } from './documentCommands';
import { UndoStack } from './undoStack';
import { EMPTY_CAM } from '../model/cam';

const line = (id: string, layerId = '0') => makeEntity(lineShape(vec(0, 0), vec(1, 0)), id, layerId);

describe('LoadDocument', () => {
  it('replaces the drawing and undo restores it', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc);
    st.execute(new AddEntities([line(doc.allocId())]));
    const osi = { id: 'l7', name: 'Osi', color: 1, visible: true, locked: false };
    st.execute(new LoadDocument({ layers: [defaultLayer(), osi], entities: [line('e5', 'l7')], currentLayerId: 'l7', cam: EMPTY_CAM }));
    expect([...doc.entities()].map((e) => e.id)).toEqual(['e5']);
    expect(doc.currentLayerId).toBe('l7');
    st.undo();
    expect([...doc.entities()].map((e) => e.id)).toEqual(['e1']);
    expect(doc.layers().map((l) => l.id)).toEqual(['0']);
    expect(doc.currentLayerId).toBe('0');
    st.redo();
    expect(doc.layer('l7')?.name).toBe('Osi');
  });

  it('new ids never collide with loaded ones', () => {
    const doc = new CadDocument();
    const st = new UndoStack(doc);
    st.execute(
      new LoadDocument({
        layers: [defaultLayer(), { id: 'lz', name: 'A', color: 2, visible: true, locked: false }],
        entities: [line('e10'), line('custom-id')],
        currentLayerId: '0',
        cam: EMPTY_CAM,
      }),
    );
    expect(doc.allocId()).toBe(`e${(parseInt('10', 36) + 1).toString(36)}`);
    expect(doc.allocLayerId()).toBe(`l${(35 + 1).toString(36)}`);
  });

  it('rejects content without layer 0 or with an unknown current layer', () => {
    const doc = new CadDocument();
    expect(() => doc.replaceContent({ layers: [], entities: [], currentLayerId: '0', cam: EMPTY_CAM })).toThrow();
    expect(() => doc.replaceContent({ layers: [defaultLayer()], entities: [], currentLayerId: 'x', cam: EMPTY_CAM })).toThrow();
  });
});
