import { normalizeName } from '../util/text';
import { arcTool, circleTool, lineTool, plineTool, rectTool } from './draw';
import type { ToolDef } from './types';
import { zoomTool } from './view';

export const TOOLS: readonly ToolDef[] = [lineTool, plineTool, rectTool, circleTool, arcTool, zoomTool];

/** Instant (non-interactive) commands handled by the application controller. */
export type InstantCommand = 'undo' | 'redo' | 'ortho' | 'osnap';

export const INSTANT_COMMANDS: Readonly<Record<InstantCommand, readonly string[]>> = {
  undo: ['SPAT', 'UNDO', 'U'],
  redo: ['ZNOVU', 'REDO'],
  ortho: ['ORTO', 'ORTHO'],
  osnap: ['UCHOP', 'OSNAP', 'OS'],
};

export type CommandLookup = { kind: 'tool'; tool: ToolDef } | { kind: 'instant'; command: InstantCommand } | null;

export function lookupCommand(text: string): CommandLookup {
  const n = normalizeName(text);
  for (const tool of TOOLS) if (tool.names.includes(n)) return { kind: 'tool', tool };
  for (const [cmd, names] of Object.entries(INSTANT_COMMANDS) as [InstantCommand, readonly string[]][]) {
    if (names.includes(n)) return { kind: 'instant', command: cmd };
  }
  return null;
}
