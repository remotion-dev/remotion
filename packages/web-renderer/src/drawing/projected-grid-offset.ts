import type {ProjectedOrigin} from './calculate-transforms';

// An opacity capture moves the origin by the inverse of the pending motion.
// Recover the enclosing plane's grid before applying any inherited CSS motion.
export const projectedGridOffset = (
	origin: ProjectedOrigin,
	inherited?: {x: number; y: number},
) => ({
	x: origin.x + (origin.pendingX ?? 0) + (inherited?.x ?? 0),
	y: origin.y + (origin.pendingY ?? 0) + (inherited?.y ?? 0),
});
