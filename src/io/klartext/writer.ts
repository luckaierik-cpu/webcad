import { CYCLES, cycleFields, usesFeed, type CycleField } from '../../cam/cycles';
import { holePositions } from '../../cam/drill';
import type { CamData, CamTool, DrillOperation } from '../../model/cam';
import { plainNumber, programText, signedNumber } from './format';

/** The export is blocked before a value is missing (src/cam/checks); nothing is ever made up here. */
function need<T>(v: T | null | undefined, what: string): T {
  if (v === null || v === undefined) throw new Error(`Missing ${what}`);
  return v;
}

/** Width of "Q201=-20" before the comment, as in the manual. */
const Q_WIDTH = 14;

function cycleDef(op: DrillOperation, tool: CamTool, version: number): string {
  const value = (f: CycleField): number => {
    if (f.source === 'fixed') return f.value;
    if (f.source === 'feed') return need(tool.feed, 'feed');
    return need(op.q[f.q], f.q);
  };
  const lines = cycleFields(op.cycle, version).map((f) => `${`${f.q}=${signedNumber(value(f))}`.padEnd(Q_WIDTH)};${f.comment}`);
  return [`CYCL DEF ${op.cycle} ${CYCLES[op.cycle].name}`, ...lines].join(' ~\n');
}

/**
 * Drilling program for the TNC 640. Every operation retracts to the clearance height, defines its cycle
 * and calls the hole positions as a subprogram; operations on the same holes share one LBL. The cycle
 * is called at each position by M99.
 */
export function writeKlartext(name: string, cam: CamData): string {
  const version = need(cam.tncVersion, 'software version');
  const stock = need(cam.stock, 'stock');
  const datum = need(cam.datum, 'datum');
  const safeZ = signedNumber(need(cam.safeZ, 'clearance height'));
  const point = (x: number, y: number) => `X${signedNumber(x)} Y${signedNumber(y)}`;

  const blocks = [
    `BEGIN PGM ${name} MM`,
    `BLK FORM 0.1 Z ${point(stock.min.x - datum.x, stock.min.y - datum.y)} Z${signedNumber(stock.min.z)}`,
    `BLK FORM 0.2 ${point(stock.max.x - datum.x, stock.max.y - datum.y)} Z${signedNumber(stock.max.z)}`,
  ];
  /** Positions of each subprogram; index + 1 = label number. */
  const labels: string[] = [];
  let current: CamTool | null = null;
  for (const op of cam.operations) {
    const tool = need(cam.tools.find((t) => t.id === op.toolId), 'tool');
    if (tool !== current) {
      const feed = tool.feed === null && !usesFeed(op.cycle) ? '' : ` F${plainNumber(need(tool.feed, 'feed'))}`;
      blocks.push(`TOOL CALL ${need(tool.number, 'tool number')} Z S${plainNumber(need(tool.speed, 'speed'))}${feed}`);
      current = tool;
    }
    if (!op.holes.length) throw new Error('Missing holes');
    const positions = holePositions(op, datum)
      .map((p) => `L ${point(p.x, p.y)} R0 FMAX M99`)
      .join('\n');
    if (!labels.includes(positions)) labels.push(positions);
    // M13 = spindle on clockwise + coolant on, M3 = spindle on clockwise only.
    blocks.push(`L Z${safeZ} R0 FMAX ${need(op.coolant, 'coolant') ? 'M13' : 'M3'}`);
    blocks.push(cycleDef(op, tool, version));
    blocks.push(`CALL LBL ${labels.indexOf(positions) + 1}`);
    blocks.push(`L Z${safeZ} R0 FMAX${op.coolant ? ' M9' : ''}`);
  }
  if (!labels.length) throw new Error('Missing operations');
  blocks.push('M30');
  labels.forEach((positions, i) => blocks.push(`LBL ${i + 1}`, ...positions.split('\n'), 'LBL 0'));
  blocks.push(`END PGM ${name} MM`);
  return programText(blocks);
}
