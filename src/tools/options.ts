import { sk } from '../i18n/sk';
import type { PromptOption } from './types';

export const OPT_UNDO: PromptOption = { key: 'undo', label: sk.options.undo, aliases: ['U'] };
export const OPT_CLOSE: PromptOption = { key: 'close', label: sk.options.close, aliases: ['C'] };
export const OPT_DIAMETER: PromptOption = { key: 'diameter', label: sk.options.diameter, aliases: ['D'] };
export const OPT_CENTER: PromptOption = { key: 'center', label: sk.options.center, aliases: ['C', 'CE'] };
export const OPT_EXTENTS: PromptOption = { key: 'extents', label: sk.options.extents, aliases: ['E'] };
export const OPT_WINDOW: PromptOption = { key: 'window', label: sk.options.window, aliases: ['W'] };
export const OPT_THROUGH: PromptOption = { key: 'through', label: sk.options.through, aliases: ['T'] };
export const OPT_RADIUS: PromptOption = { key: 'radius', label: sk.options.radius, shortcut: 'R' };
export const OPT_POLYLINE: PromptOption = { key: 'polyline', label: sk.options.polyline, shortcut: 'P' };
export const OPT_YES: PromptOption = { key: 'yes', label: sk.options.yes, aliases: ['Y'] };
export const OPT_NO: PromptOption = { key: 'no', label: sk.options.no };
export const OPT_HORIZONTAL: PromptOption = { key: 'horizontal', label: sk.options.horizontal, shortcut: 'H' };
export const OPT_REFERENCE: PromptOption = { key: 'reference', label: sk.options.reference, shortcut: 'R' };
export const OPT_RECTANGULAR: PromptOption = { key: 'rectangular', label: sk.options.rectangular, aliases: ['R'] };
export const OPT_POLAR: PromptOption = { key: 'polar', label: sk.options.polar, aliases: ['P'] };
export const OPT_HEIGHT: PromptOption = { key: 'height', label: sk.options.height };
export const OPT_ANGLE: PromptOption = { key: 'angle', label: sk.options.angle };
export const OPT_TOLERANCE: PromptOption = { key: 'tolerance', label: sk.options.tolerance };
export const OPT_ALL: PromptOption = { key: 'all', label: sk.options.all, aliases: ['A'] };
export const OPT_VERTICAL: PromptOption = { key: 'vertical', label: sk.options.vertical, shortcut: 'V' };

/** Shortcut of an option: explicit, else its first letter (must be unique within one prompt). */
export const optionShortcut = (o: PromptOption): string => o.shortcut ?? o.label.charAt(0);
