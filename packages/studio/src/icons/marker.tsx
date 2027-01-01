import React from 'react';

export const MARKER_SIZE = 15;

export const markerShapes = {
	point: {
		path: 'M1.5 0.5h12a1 1 0 0 1 1 1v6.2q0 1.4-1.15 2.25L7.5 14.3 1.65 9.95Q0.5 9.1 0.5 7.7V1.5a1 1 0 0 1 1-1Z',
		width: MARKER_SIZE,
		offset: MARKER_SIZE / 2,
	},
	start: {
		path: 'M7.5 0.5v13.8L1.65 9.95Q0.5 9.1 0.5 7.7V1.5a1 1 0 0 1 1-1Z',
		width: 8,
		offset: 7.5,
	},
	end: {
		path: 'M0.5 0.5h6a1 1 0 0 1 1 1v6.2q0 1.4-1.15 2.25L0.5 14.3Z',
		width: 8,
		offset: 0.5,
	},
};

export const MarkerIcon: React.FC<{
	readonly edge: keyof typeof markerShapes;
	readonly fill: string;
	readonly stroke: string;
}> = ({edge, fill, stroke}) => {
	const shape = markerShapes[edge];
	return (
		<svg
			aria-hidden
			width={shape.width}
			height={MARKER_SIZE}
			viewBox={`0 0 ${shape.width} ${MARKER_SIZE}`}
		>
			<path
				d={shape.path}
				fill={fill}
				stroke={stroke}
				strokeLinejoin="round"
				strokeWidth={1}
			/>
		</svg>
	);
};
