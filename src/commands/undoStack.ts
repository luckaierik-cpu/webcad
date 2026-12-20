import type { MutableDocument } from '../model/document';
import type { DocCommand } from './command';

export class UndoStack {
  private done: DocCommand[] = [];
  private undone: DocCommand[] = [];
  private listeners = new Set<() => void>();

  constructor(
    private readonly doc: MutableDocument,
    private readonly limit = 200,
  ) {}

  execute(cmd: DocCommand): void {
    cmd.do(this.doc);
    this.done.push(cmd);
    if (this.done.length > this.limit) this.done.shift();
    this.undone = [];
    this.emit();
  }

  /** Returns the undone command, or null if nothing to undo. */
  undo(): DocCommand | null {
    const cmd = this.done.pop();
    if (!cmd) return null;
    cmd.undo(this.doc);
    this.undone.push(cmd);
    this.emit();
    return cmd;
  }

  redo(): DocCommand | null {
    const cmd = this.undone.pop();
    if (!cmd) return null;
    cmd.do(this.doc);
    this.done.push(cmd);
    this.emit();
    return cmd;
  }

  /** The most recently executed command (top of the undo stack). */
  peek(): DocCommand | undefined {
    return this.done[this.done.length - 1];
  }

  get canUndo(): boolean {
    return this.done.length > 0;
  }
  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  clear(): void {
    this.done = [];
    this.undone = [];
    this.emit();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }
}
