import type { MutableDocument } from '../model/document';
import type { Entity } from '../model/entities';
import type { DocCommand } from './command';

export class AddEntities implements DocCommand {
  constructor(
    private readonly entities: readonly Entity[],
    readonly label = 'add',
  ) {}
  do(doc: MutableDocument): void {
    for (const e of this.entities) doc.addEntity(e);
  }
  undo(doc: MutableDocument): void {
    for (const e of [...this.entities].reverse()) doc.removeEntity(e.id);
  }
}

export class RemoveEntities implements DocCommand {
  private removed: Entity[] = [];
  constructor(
    private readonly ids: readonly string[],
    readonly label = 'remove',
  ) {}
  do(doc: MutableDocument): void {
    this.removed = [];
    for (const id of this.ids) {
      const e = doc.removeEntity(id);
      if (e) this.removed.push(e);
    }
  }
  undo(doc: MutableDocument): void {
    for (const e of this.removed) doc.addEntity(e);
  }
}

/** Replaces a set of entities with another (e.g. trim: one entity → two pieces). */
export class ReplaceEntities implements DocCommand {
  constructor(
    private readonly before: readonly Entity[],
    private readonly after: readonly Entity[],
    readonly label = 'replace',
  ) {}
  do(doc: MutableDocument): void {
    for (const e of this.before) doc.removeEntity(e.id);
    for (const e of this.after) doc.addEntity(e);
  }
  undo(doc: MutableDocument): void {
    for (const e of this.after) doc.removeEntity(e.id);
    for (const e of this.before) doc.addEntity(e);
  }
}

/** Groups several commands into one undo step. */
export class CompositeCommand implements DocCommand {
  constructor(
    private readonly parts: readonly DocCommand[],
    readonly label = 'composite',
  ) {}
  do(doc: MutableDocument): void {
    for (const c of this.parts) c.do(doc);
  }
  undo(doc: MutableDocument): void {
    for (const c of [...this.parts].reverse()) c.undo(doc);
  }
}
