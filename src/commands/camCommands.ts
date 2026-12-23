import type { CamData } from '../model/cam';
import type { MutableDocument } from '../model/document';
import type { DocCommand } from './command';

/** Replaces the CAM data (stock, datum, tools, operations…) as one undoable step. */
export class SetCam implements DocCommand {
  private before: CamData | null = null;
  constructor(
    private readonly after: CamData,
    readonly label = 'set cam',
  ) {}
  do(doc: MutableDocument): void {
    this.before = doc.cam;
    doc.setCam(this.after);
  }
  undo(doc: MutableDocument): void {
    if (this.before) doc.setCam(this.before);
  }
}
