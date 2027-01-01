import type React from 'react';
import {LIGHT_TEXT, TRANSPARENT, WHITE} from '../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../helpers/hoverable';

export const fixLinkClassName = `${FOCUS_VISIBLE_ONLY_CLASS_NAME} ${HOVERABLE_CLASS_NAME}`;

export const fixLinkStyle: React.CSSProperties = {
	...hoverableStyle({
		idleBackground: TRANSPARENT,
		hoverBackground: TRANSPARENT,
		idleColor: LIGHT_TEXT,
		hoverColor: WHITE,
	}),
	display: 'inline-block',
	flexShrink: 0,
	fontStyle: 'normal',
	fontWeight: 600,
	textAlign: 'center',
	textDecoration: 'none',
	appearance: 'none',
	background: 'none',
	border: 'none',
	cursor: 'default',
	padding: 0,
};
