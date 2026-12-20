import type { DocumentSnapshot, MutableDocument } from '../model/document';
import type { DocCommand } from './command';

/** Replaces the whole drawing (open, new, DXF import); undo restores the previous drawing. */
export class LoadDocument implements DocCommand {
  private before: DocumentSnapshot | null = null;
  constructor(
    private readonly content: DocumentSnapshot,
    readonly label = 'load',
  ) {}
  do(doc: MutableDocument): void {
    this.before = doc.snapshot();
    doc.replaceContent(this.content);
  }
  undo(doc: MutableDocument): void {
    if (this.before) doc.replaceContent(this.before);
  }
}
