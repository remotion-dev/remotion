import type React from 'react';
import {box, grid, horizontalSplit, preserve3d} from './preserve-3d';

// Vary both the direction and fractional raster extent of translucent planes.
// A 128px plane needs four pixels of clearance on each side. The shear
// changes only depth, so the projected footprint stays inside the cell.
const shearCases: Record<string, React.ReactNode> = {};
for (const [i, slope] of [0.02, 0.1, 0.25, 0.3, 0.5, 0.75, 1, 1.2].entries()) {
	for (const horizontal of [true, false]) {
		const size = i % 2 ? 128 : 100;
		shearCases[String(slope) + horizontal] = (
			<div style={preserve3d}>
				<div
					style={box('rgba(0, 0, 255, 0.5)', {
						left: 4,
						top: 4,
						width: size,
						height: size,
						transform: `matrix3d(1,0,${horizontal ? slope : 0},0,0,1,${horizontal ? 0 : slope},0,0,0,1,0,0,0,250,1)`,
					})}
				/>
			</div>
		);
	}
}

export const depthEdges = {
	...grid(shearCases, 4, 136, null),
	id: 'depth-edges',
} as const;

// Exercise both sides of the pixel-center tie and the subpixel snapping boundary.
const splitCases: Record<string, React.ReactNode> = {};
for (const d of [
	0.45, 0.48, 0.49, 0.492, 0.493, 0.495, 0.497, 0.499, 0.5, 0.501, 0.503, 0.505,
	0.507, 0.51, 0.52, 0.55,
])
	splitCases[String(d)] = horizontalSplit(d);
export const splitEdges = {
	...grid(splitCases, 4, 136, null),
	id: 'split-edges',
} as const;
