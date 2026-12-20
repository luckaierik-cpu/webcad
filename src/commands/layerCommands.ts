import type { MutableDocument } from '../model/document';
import type { LayerId } from '../model/entities';
import type { Layer } from '../model/layer';
import type { DocCommand } from './command';

export class AddLayer implements DocCommand {
  constructor(
    private readonly layer: Layer,
    readonly label = 'add layer',
  ) {}
  do(doc: MutableDocument): void {
    doc.putLayer(this.layer);
  }
  undo(doc: MutableDocument): void {
    doc.removeLayer(this.layer.id);
  }
}

/** Changes layer properties (name, color, visibility, lock) as one undoable step. */
export class UpdateLayer implements DocCommand {
  constructor(
    private readonly before: Layer,
    private readonly after: Layer,
    readonly label = 'update layer',
  ) {}
  do(doc: MutableDocument): void {
    doc.putLayer(this.after);
  }
  undo(doc: MutableDocument): void {
    doc.putLayer(this.before);
  }
}

/** Removes an empty layer (validated by the caller); undo restores it at its original position. */
export class RemoveLayer implements DocCommand {
  private index = -1;
  constructor(
    private readonly layer: Layer,
    readonly label = 'remove layer',
  ) {}
  do(doc: MutableDocument): void {
    this.index = doc.layers().findIndex((l) => l.id === this.layer.id);
    doc.removeLayer(this.layer.id);
  }
  undo(doc: MutableDocument): void {
    doc.putLayer(this.layer, this.index);
  }
}

export class SetCurrentLayer implements DocCommand {
  private previous: LayerId | null = null;
  constructor(
    private readonly id: LayerId,
    readonly label = 'set current layer',
  ) {}
  do(doc: MutableDocument): void {
    this.previous = doc.currentLayerId;
    doc.setCurrentLayer(this.id);
  }
  undo(doc: MutableDocument): void {
    if (this.previous !== null) doc.setCurrentLayer(this.previous);
  }
}
