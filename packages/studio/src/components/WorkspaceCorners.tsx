import React from 'react';
import {TIMELINE_BACKGROUND_COLOR, TRANSPARENT} from '../helpers/colors';
import {WORKSPACE_CORNER_RADIUS} from './layout';

const workspaceCorner: React.CSSProperties = {
	position: 'absolute',
	left: 0,
	zIndex: 1,
	width: WORKSPACE_CORNER_RADIUS,
	height: WORKSPACE_CORNER_RADIUS,
	pointerEvents: 'none',
};
const cornerColors = `${TRANSPARENT} ${WORKSPACE_CORNER_RADIUS - 0.5}px, ${TIMELINE_BACKGROUND_COLOR} ${WORKSPACE_CORNER_RADIUS}px`;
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
