export interface Point {
	x: number;
	y: number;
}

export interface Size {
	width: number;
	height: number;
}

export interface Rect extends Point, Size {}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const lengthSquared = dx * dx + dy * dy;
	const t = lengthSquared === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared;
	const clamped = Math.min(1, Math.max(0, t));
	return Math.hypot(p.x - (a.x + clamped * dx), p.y - (a.y + clamped * dy));
}

export function segmentDistance(a: Point, b: Point, c: Point, d: Point): number {
	const side = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
	if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
	return Math.min(
		distanceToSegment(a, c, d),
		distanceToSegment(b, c, d),
		distanceToSegment(c, a, b),
		distanceToSegment(d, a, b),
	);
}

/** Ramer-Douglas-Peucker: drops points that lie within `tolerance` of the simplified line. */
export function simplify(points: Point[], tolerance: number): Point[] {
	const keep = new Set([0, points.length - 1]);
	const ranges: [number, number][] = [[0, points.length - 1]];
	for (let range = ranges.pop(); range; range = ranges.pop()) {
		const [start, end] = range;
		const a = points[start];
		const b = points[end];
		if (!a || !b) continue;
		let farthest = start;
		let distance = tolerance;
		for (let i = start + 1; i < end; i++) {
			const d = distanceToSegment(points[i] ?? a, a, b);
			if (d > distance) {
				distance = d;
				farthest = i;
			}
		}
		if (farthest !== start) {
			keep.add(farthest);
			ranges.push([start, farthest], [farthest, end]);
		}
	}
	return points.filter((_, i) => keep.has(i));
}
