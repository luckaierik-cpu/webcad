import type { MutableDocument } from '../model/document';

/** An atomic, reversible change of the document. The only way to modify a document. */
export interface DocCommand {
  readonly label: string;
  do(doc: MutableDocument): void;
  undo(doc: MutableDocument): void;
}
