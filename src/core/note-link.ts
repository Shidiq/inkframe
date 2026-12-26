/** The first [[link]] in a text, without its display name, or null. */
export function noteLinkIn(text: string): string | null {
	const link = /\[\[([^[\]|\n]+)(?:\|[^[\]\n]*)?\]\]/.exec(text)?.[1]?.trim();
	return link || null;
}
