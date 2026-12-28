import type React from 'react';
import {
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
	WHITE_ALPHA_06,
} from '../helpers/colors';
import {hoverableStyle} from '../helpers/hoverable';
import {COMPACT_CONTROL_ROW_HEIGHT, SPACING_UNIT} from './layout';

export const getExplorerRowStyle = (
	selected: boolean,
): React.CSSProperties => ({
	fontSize: 13,
	display: 'flex',
	textDecoration: 'none',
	cursor: 'default',
	alignItems: 'center',
	marginBottom: 1,
	marginLeft: 4,
	appearance: 'none',
	border: 'none',
	borderRadius: 4,
	width: 'calc(100% - 4px)',
	textAlign: 'left',
	height: COMPACT_CONTROL_ROW_HEIGHT,
	userSelect: 'none',
	WebkitUserSelect: 'none',
	...hoverableStyle({
		idleBackground: selected ? WHITE_ALPHA_06 : TRANSPARENT,
		hoverBackground: WHITE_ALPHA_06,
		idleColor: selected ? WHITE : LIGHT_TEXT,
		hoverColor: WHITE,
	}),
});

export const getExplorerRowPadding = (level: number): React.CSSProperties => ({
	paddingTop: 5,
	paddingBottom: 5,
	paddingLeft: 12 + level * 11,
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
