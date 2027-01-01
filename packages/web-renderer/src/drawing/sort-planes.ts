export type ClipLine = {
	from: number[];
	to: number[];
	inside: number[];
};

export type Plane<T> = {
	item: T;
	polygon: number[][];
	clip: ClipLine[];
};

// Match Chromium’s single-precision coplanar threshold for projected planes.
const EPSILON = Math.fround(0.05);
const MIN_CLIP_LENGTH = 0.01;

export const splitPolygon = (polygon: number[][], distances: number[]) => {
	const front: number[][] = [];
	const back: number[][] = [];
	const crossings: number[][] = [];
	for (let i = 0; i < polygon.length; i++) {
		const next = (i + 1) % polygon.length;
		const distance = distances[i];
		const nextDistance = distances[next];
		if (distance >= 0) front.push(polygon[i]);
		if (distance <= 0) back.push(polygon[i]);
		if (distance === 0) crossings.push(polygon[i]);
		if (distance * nextDistance < 0) {
			const progress = distance / (distance - nextDistance);
			const crossing = polygon[i].map(
				(value, axis) => value + (polygon[next][axis] - value) * progress,
			);
			front.push(crossing);
			back.push(crossing);
			crossings.push(crossing);
		}
	}

	return {front, back, crossings};
};

const getEquation = (polygon: number[][]) => {
	const normal = [0, 0, 0];
	for (let i = 0; i < polygon.length; i++) {
		const [x, y, z] = polygon[i];
		const [nextX, nextY, nextZ] = polygon[(i + 1) % polygon.length];
		normal[0] += (y - nextY) * (z + nextZ);
		normal[1] += (z - nextZ) * (x + nextX);
		normal[2] += (x - nextX) * (y + nextY);
	}

	const length = Math.hypot(...normal);
	if (!(Math.abs(normal[2]) > length * 1e-6)) return null;
	const [a, b, c] = normal.map(
		(value) => value / (normal[2] > 0 ? length : -length),
	);
	return [
		a,
		b,
		c,
		-(a * polygon[0][0] + b * polygon[0][1] + c * polygon[0][2]),
	];
};

// Browsers paint the planes of a 3D rendering context back to front and split the ones that intersect.
// https://drafts.csswg.org/css-transforms-2/#3d-rendering-contexts
export const sortPlanes = <T>(planes: Plane<T>[]): Plane<T>[] => {
	if (planes.length < 2) return planes;
	let best: {distances: number[][]; splits: number} | null = null;
	for (const candidate of planes) {
		const equation = getEquation(candidate.polygon);
		if (!equation) continue;
		const distances: number[][] = [];
		let splits = 0;
		for (const {polygon} of planes) {
			const row = polygon.map(([x, y, z]) => {
				const distance =
					equation[0] * x + equation[1] * y + equation[2] * z + equation[3];
				return Math.abs(distance) <= EPSILON ? 0 : distance;
			});
			distances.push(row);
			if (row.some((value) => value > 0) && row.some((value) => value < 0)) {
				splits++;
				// Ties keep the earlier candidate, so this candidate cannot win.
				if (best && splits >= best.splits) break;
			}
		}

		if (!best || splits < best.splits) best = {distances, splits};
		if (splits === 0) break;
	}

	if (!best) return planes;
	const chosen = best;
	const back: Plane<T>[] = [];
	const same: Plane<T>[] = [];
	const front: Plane<T>[] = [];
	planes.forEach((plane, index) => {
		const distances = chosen.distances[index];
		const inFront = distances.some((value) => value > 0);
		const behind = distances.some((value) => value < 0);
		if (!inFront || !behind) {
			(inFront ? front : behind ? back : same).push(plane);
			return;
		}

		const split = splitPolygon(plane.polygon, distances);
		const from = split.crossings[0];
		const to = split.crossings[split.crossings.length - 1];
		for (const [side, polygon] of [
			[back, split.back],
			[front, split.front],
		] as const) {
			side.push({
				item: plane.item,
				polygon,
				clip:
					Math.hypot(to[0] - from[0], to[1] - from[1]) > MIN_CLIP_LENGTH
						? [
								...plane.clip,
								{
									from,
									to,
									inside: [0, 1].map(
										(axis) =>
											polygon.reduce((sum, point) => sum + point[axis], 0) /
											polygon.length,
									),
								},
							]
						: plane.clip,
			});
		}
	});

	return [...sortPlanes(back), ...same, ...sortPlanes(front)];
};
