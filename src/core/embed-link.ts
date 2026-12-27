export const INK_SUFFIX = '.ink.svg';

export function isInkPath(path: string): boolean {
	return path.toLowerCase().endsWith(INK_SUFFIX);
}

/** The drawing embedded at a cursor position, or else the first one on that line. */
export function embedLinkAt(line: string, ch: number): string | null {
	const pattern = /!\[\[([^\]|#]+)[^\]]*\]\]|!\[[^\]]*\]\((?:<([^>]+)>|((?:[^()\s]|\([^()\s]*\))+))[^)]*\)/g;
	let first: string | null = null;
	for (const match of line.matchAll(pattern)) {
		const link = match[1] ?? decode(match[2] ?? match[3] ?? '');
		if (!link || !isInkPath(link)) continue;
		if (ch >= match.index && ch <= match.index + match[0].length) return link;
		first ??= link;
	}
	return first;
}

export function conflictPath(path: string, date: Date): string {
	return `${path.slice(0, -INK_SUFFIX.length)} (conflict ${timestamp(date)})${INK_SUFFIX}`;
}

/** YYYY-MM-DD HHmmss in local time. */
export function timestamp(date: Date): string {
	const two = (value: number) => String(value).padStart(2, '0');
	const day = [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-');
	return `${day} ${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}

function decode(link: string): string | null {
	try {
		return decodeURIComponent(link);
	} catch {
		return null;
	}
}
