import type React from 'react';
import {selectableHoverStyle} from '../helpers/hoverable';
import {
	COMPACT_CONTROL_ROW_HEIGHT,
	SPACING_UNIT,
	WORKSPACE_CORNER_RADIUS,
} from './layout';

export const EXPLORER_ROW_HORIZONTAL_MARGIN = 5;

export const getExplorerRowStyle = (selected: boolean): React.CSSProperties => {
	return {
		fontSize: 13,
		display: 'flex',
		textDecoration: 'none',
		cursor: 'default',
		alignItems: 'center',
		marginBottom: 1,
		marginInline: EXPLORER_ROW_HORIZONTAL_MARGIN,
		appearance: 'none',
		border: 'none',
		borderRadius: WORKSPACE_CORNER_RADIUS,
		width: `calc(100% - ${2 * EXPLORER_ROW_HORIZONTAL_MARGIN}px)`,
		textAlign: 'left',
		height: COMPACT_CONTROL_ROW_HEIGHT,
		userSelect: 'none',
		WebkitUserSelect: 'none',
		...selectableHoverStyle(selected),
	};
};

export const getExplorerRowPadding = (level: number): React.CSSProperties => ({
	paddingTop: 5,
	paddingBottom: 5,
	paddingLeft: 7 + level * 11,
});

export const explorerRowIconStyle: React.CSSProperties = {
	width: 18,
	height: 18,
	flexShrink: 0,
	marginRight: SPACING_UNIT,
};

export const explorerRowLabelStyle: React.CSSProperties = {
	textAlign: 'left',
	textDecoration: 'none',
	fontSize: 13,
	flex: '1 1 0%',
	whiteSpace: 'nowrap',
	overflow: 'hidden',
	textOverflow: 'ellipsis',
};
