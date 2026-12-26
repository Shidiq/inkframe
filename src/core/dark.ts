import type { Layer } from './shape';

/** Dark counterpart of the rules on the paper. */
export const DARK_RULE_COLOR = '#404040';
/** Lightness of dark-theme ink: enough contrast for colours, short of glaring for black. */
const MIN_LIGHTNESS = 0.7;
const MAX_LIGHTNESS = 0.92;

const known = new Map<string, string>();

/** Ink on dark paper: the same hue, but light. Highlighter, notes and images look alike on both. */
export function shownColor(kind: Layer, color: string, dark: boolean): string {
	if (!dark || (kind !== 'pen' && kind !== 'text')) return color;
	let shown = known.get(color);
	if (shown === undefined) known.set(color, shown = lighten(color));
	return shown;
}

function lighten(color: string): string {
	const rgb = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255);
	const [max, min] = [Math.max(...rgb), Math.min(...rgb)];
	const lightness = (max + min) / 2;
	const next = Math.min(MAX_LIGHTNESS, Math.max(MIN_LIGHTNESS, 1 - lightness));
	// Spread of the channels around the lightness, which keeps hue and saturation in HSL.
	const spread = max === min ? 0 : (1 - Math.abs(2 * next - 1)) / (1 - Math.abs(2 * lightness - 1));
	return `#${rgb.map((value) => Math.round((next + (value - lightness) * spread) * 255).toString(16).padStart(2, '0')).join('')}`;
}
