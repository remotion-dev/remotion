import type React from 'react';
import {LIGHT_TEXT, TRANSPARENT, WHITE_ALPHA_60} from '../../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	HOVER_GROUP_CLASS_NAME,
	HOVER_GROUP_REVEAL_CLASS_NAME,
	NO_HOVER_BACKGROUND_STYLE,
	hoverableStyle,
} from '../../helpers/hoverable';
import {getExplorerRowStyle} from '../explorer-row-style';
import {
	EXPLORER_CONTENT_PADDING_LEFT,
	fadingLabelStyle,
	SPACING_UNIT,
} from '../layout';

export const RENDER_QUEUE_ITEM_SELECTED_CLASSNAME =
	'__remotion_selected_classname';

const rowClassName = `${HOVERABLE_CLASS_NAME} ${HOVER_GROUP_CLASS_NAME}`;

export const getRenderQueueRowProps = (selected: boolean) => {
	return {
		className: selected
			? `${rowClassName} ${RENDER_QUEUE_ITEM_SELECTED_CLASSNAME}`
			: rowClassName,
		style: {
			...getExplorerRowStyle(selected),
			height: 'auto',
			padding: `12px 4px 10px ${EXPLORER_CONTENT_PADDING_LEFT}`,
			'--remotion-studio-render-subtitle': selected
				? LIGHT_TEXT
				: WHITE_ALPHA_60,
		} as React.CSSProperties,
	};
};

export const renderQueueActionGroupProps = {
	className: HOVER_GROUP_REVEAL_CLASS_NAME,
	style: {display: 'flex', alignItems: 'center', gap: SPACING_UNIT / 2},
};

export const renderQueueActionProps = {
	className: FOCUS_VISIBLE_ONLY_CLASS_NAME,
	style: NO_HOVER_BACKGROUND_STYLE,
};

export const renderQueueItemTextStyle: React.CSSProperties = {
	...fadingLabelStyle,
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
	minWidth: 0,
};

export const renderQueueItemTitleStyle: React.CSSProperties = {
	fontSize: 13,
	lineHeight: 1,
	color: 'inherit',
};

export const renderQueueItemSubtitleStyle: React.CSSProperties = {
	fontSize: 13,
	...hoverableStyle({
		idleBackground: TRANSPARENT,
		hoverBackground: TRANSPARENT,
		idleColor: 'var(--remotion-studio-render-subtitle)',
		hoverColor: LIGHT_TEXT,
	}),
	appearance: 'none',
	border: 'none',
	padding: 0,
	cursor: 'pointer',
	lineHeight: 1.2,
	textAlign: 'left',
	whiteSpace: 'nowrap',
};
