import type { LayerId } from './entities';

export interface Layer {
  readonly id: LayerId;
  readonly name: string;
  /** AutoCAD Color Index 1–255. */
  readonly color: number;
  readonly visible: boolean;
  readonly locked: boolean;
}

export const DEFAULT_LAYER_ID: LayerId = '0';

export const defaultLayer = (): Layer => ({ id: DEFAULT_LAYER_ID, name: '0', color: 7, visible: true, locked: false });
