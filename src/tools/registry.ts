import { normalizeName } from '../util/text';
import { arcTool, circleTool, lineTool, plineTool, rectTool } from './draw';
import { dimAlignedTool, dimDiameterTool, dimLinearTool, dimRadiusTool } from './dimension';
import { datumTool, drillTool, stockTool } from './cnc';
import { checkTool, contourTool, holesTool } from './contour';
import type { ToolDef } from './types';
import {
  arrayTool,
  copyTool,
  eraseTool,
  explodeTool,
  extendTool,
  filletTool,
  joinTool,
  mirrorTool,
  moveTool,
  offsetTool,
  rotateTool,
  scaleTool,
  trimTool,
} from './modify';
import { editTextTool, textTool } from './text';
import { zoomTool } from './view';

export const TOOLS: readonly ToolDef[] = [
  lineTool,
  plineTool,
  rectTool,
  circleTool,
  arcTool,
  textTool,
  zoomTool,
  eraseTool,
  moveTool,
  copyTool,
  rotateTool,
  mirrorTool,
  offsetTool,
  trimTool,
  extendTool,
  filletTool,
  scaleTool,
  arrayTool,
  explodeTool,
  joinTool,
  editTextTool,
  contourTool,
  holesTool,
  checkTool,
  dimLinearTool,
  dimAlignedTool,
  dimRadiusTool,
  dimDiameterTool,
  stockTool,
  datumTool,
  drillTool,
];

/** Instant (non-interactive) commands handled by the application controller. */
export type InstantCommand =
  | 'undo'
  | 'redo'
  | 'ortho'
  | 'osnap'
  | 'layers'
  | 'newDrawing'
  | 'open'
  | 'save'
  | 'dxfExport'
  | 'dxfImport'
  | 'camSetup'
  | 'camTools'
  | 'camOperations'
  | 'klartextExport';

export const INSTANT_COMMANDS: Readonly<Record<InstantCommand, readonly string[]>> = {
  undo: ['SPAT', 'UNDO', 'U'],
  redo: ['ZNOVU', 'REDO'],
  ortho: ['ORTO', 'ORTHO'],
  osnap: ['UCHOP', 'OSNAP', 'OS'],
  layers: ['VRSTVA', 'LAYER', 'LA'],
  newDrawing: ['NOVY', 'NEW'],
  open: ['OTVOR', 'OPEN'],
  save: ['ULOZ', 'SAVE'],
  dxfExport: ['DXFEXPORT', 'DXFOUT'],
  dxfImport: ['DXFIMPORT', 'DXFIN'],
  camSetup: ['PRIPRAVA', 'SETUP'],
  camTools: ['NASTROJE', 'TOOLS'],
  camOperations: ['OPERACIE', 'OPERATIONS'],
  klartextExport: ['EXPORTH', 'NCOUT'],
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
