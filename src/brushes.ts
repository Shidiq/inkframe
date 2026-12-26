import type { Brush } from './core/ink-surface';
import { type Kind, isShape } from './core/shape';

interface Palette {
	/** `darkName` is for a colour that looks different on dark paper. */
	colors: { value: string; name: string; darkName?: string }[];
	sizes: number[];
}

const INKS = [
	{ value: '#000000', name: 'hitam', darkName: 'putih' },
	{ value: '#1d4ed8', name: 'biru' },
	{ value: '#c81e1e', name: 'merah' },
	{ value: '#15803d', name: 'hijau' },
];
const FONT_SIZES = [18, 26, 40];

export const PALETTES: Record<Kind, Palette> = {
	pen: {
		colors: INKS,
		sizes: [2, 3, 5],
	},
	highlighter: {
		colors: [
			{ value: '#facc15', name: 'kuning' },
			{ value: '#4ade80', name: 'hijau' },
			{ value: '#f472b6', name: 'merah muda' },
			{ value: '#38bdf8', name: 'biru' },
		],
		sizes: [12, 18, 26],
	},
	text: {
		colors: INKS,
		sizes: FONT_SIZES,
	},
	note: {
		colors: [
			{ value: '#fef08a', name: 'kuning' },
			{ value: '#bbf7d0', name: 'hijau' },
			{ value: '#fbcfe8', name: 'merah muda' },
			{ value: '#bfdbfe', name: 'biru' },
		],
		sizes: FONT_SIZES,
	},
};

/** The chosen tool, shared by every open drawing. Colour and size are remembered per tool. */
export class BrushChoice {
	tool: Brush['tool'] = 'pen';
	/** Whose palette the toolbar shows. */
	kind: Kind = 'pen';
	private chosen = {
		pen: { color: '#000000', size: 3 },
		highlighter: { color: '#facc15', size: 18 },
		text: { color: '#000000', size: 26 },
		note: { color: '#fef08a', size: 18 },
	};

	select(tool: Brush['tool']): void {
		this.tool = tool;
		if (tool !== 'eraser' && tool !== 'lasso') this.kind = isShape(tool) ? 'pen' : tool;
	}

	get color(): string {
		return this.chosen[this.kind].color;
	}

	get size(): number {
		return this.chosen[this.kind].size;
	}

	/** Picking a colour or size with the eraser or the lasso goes back to drawing. */
	change(change: { color?: string; size?: number }): void {
		Object.assign(this.chosen[this.kind], change);
		if (this.tool === 'eraser' || this.tool === 'lasso') this.tool = this.kind;
	}

	styleOf(kind: Kind): { color: string; size: number } {
		return this.chosen[kind];
	}

	get brush(): Brush {
		const { tool } = this;
		return tool === 'eraser' || tool === 'lasso' ? { tool } : { tool, ...this.chosen[isShape(tool) ? 'pen' : tool] };
	}
}
