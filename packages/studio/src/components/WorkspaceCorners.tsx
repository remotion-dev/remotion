import React from 'react';
import {TIMELINE_BACKGROUND_COLOR, TRANSPARENT} from '../helpers/colors';

const workspaceCornerRadius = 6;
const workspaceCorner: React.CSSProperties = {
	position: 'absolute',
	left: 0,
	zIndex: 1,
	width: workspaceCornerRadius,
	height: workspaceCornerRadius,
	pointerEvents: 'none',
};
const cornerColors = `${TRANSPARENT} ${workspaceCornerRadius - 0.5}px, ${TIMELINE_BACKGROUND_COLOR} ${workspaceCornerRadius}px`;
const topCorner: React.CSSProperties = {
	...workspaceCorner,
	top: 0,
	backgroundImage: `radial-gradient(circle at bottom right, ${cornerColors})`,
};
const bottomCorner: React.CSSProperties = {
	...workspaceCorner,
	bottom: 0,
	backgroundImage: `radial-gradient(circle at top right, ${cornerColors})`,
};

export const WorkspaceCorners: React.FC = () => (
	<>
		<span aria-hidden style={topCorner} />
		<span aria-hidden style={bottomCorner} />
	</>
);
