import { describe, expect, it } from 'vitest';
import { circleShape, lineShape, textShape } from '../geometry/shapes';
import { vec } from '../geometry/vec';
import { CadDocument } from './document';
import { makeEntity } from './entities';
import { entitiesInRect, entityAt, isEditable } from './query';

function doc() {
  const d = new CadDocument();
  d.putLayer({ id: 'L', name: 'Zamknutá', color: 1, visible: true, locked: true });
  d.putLayer({ id: 'H', name: 'Skrytá', color: 2, visible: false, locked: false });
  d.addEntity(makeEntity(lineShape(vec(0, 0), vec(10, 0)), 'a', '0'));
  d.addEntity(makeEntity(lineShape(vec(0, 1), vec(10, 1)), 'b', '0'));
  d.addEntity(makeEntity(circleShape(vec(50, 0), 5), 'locked', 'L'));
  d.addEntity(makeEntity(circleShape(vec(80, 0), 5), 'hidden', 'H'));
  return d;
}

describe('model queries', () => {
  it('entityAt picks the nearest entity within tolerance', () => {
    const d = doc();
    expect(entityAt(d, vec(5, 0.3), 1)?.id).toBe('a');
    expect(entityAt(d, vec(5, 0.7), 1)?.id).toBe('b');
    expect(entityAt(d, vec(5, 3), 1)).toBeNull();
  });
  it('a text is picked anywhere in its box, but a curve under the point wins', () => {
    const d = new CadDocument();
    d.addEntity(makeEntity(textShape(vec(0, 0), 20, 0, 'DIEL'), 't', '0'));
    d.addEntity(makeEntity(lineShape(vec(0, 10), vec(50, 10)), 'l', '0'));
    expect(entityAt(d, vec(10, 5), 1)?.id).toBe('t');
    expect(entityAt(d, vec(10, 10.5), 1)?.id).toBe('l');
    expect(entityAt(d, vec(10, 10.5), 1, (e) => e.kind === 'text')?.id).toBe('t');
  });
  it('locked and hidden layers are not selectable', () => {
    const d = doc();
    expect(entityAt(d, vec(55, 0), 1)).toBeNull();
    expect(entityAt(d, vec(85, 0), 1)).toBeNull();
    expect(isEditable(d, d.entity('locked')!)).toBe(false);
  });
  it('window vs crossing', () => {
    const d = doc();
    const r = { minX: -1, minY: -1, maxX: 5, maxY: 5 };
    expect(entitiesInRect(d, r, false)).toEqual([]);
    expect(entitiesInRect(d, r, true)).toEqual(['a', 'b']);
    expect(entitiesInRect(d, { minX: -100, minY: -100, maxX: 100, maxY: 100 }, false)).toEqual(['a', 'b']);
  });
});
