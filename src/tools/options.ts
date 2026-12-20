import { sk } from '../i18n/sk';
import type { PromptOption } from './types';

export const OPT_UNDO: PromptOption = { key: 'undo', label: sk.options.undo, aliases: ['U'] };
export const OPT_CLOSE: PromptOption = { key: 'close', label: sk.options.close, aliases: ['C'] };
export const OPT_DIAMETER: PromptOption = { key: 'diameter', label: sk.options.diameter, aliases: ['D'] };
export const OPT_CENTER: PromptOption = { key: 'center', label: sk.options.center, aliases: ['C', 'CE'] };
export const OPT_EXTENTS: PromptOption = { key: 'extents', label: sk.options.extents, aliases: ['E'] };
export const OPT_WINDOW: PromptOption = { key: 'window', label: sk.options.window, aliases: ['W'] };

/** Shortcut of an option = its first letter (labels within one prompt must start differently). */
export const optionShortcut = (o: PromptOption): string => o.label.charAt(0);
