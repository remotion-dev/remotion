import type React from 'react';
import {
	DIVIDER_BORDER,
	PRIMARY_BUTTON_BACKGROUND,
	WHITE,
} from '../../helpers/colors';
import {getMaxModalHeight, getMaxModalWidth} from '../ModalContainer';

export const outerModalStyle: React.CSSProperties = {
	width: getMaxModalWidth(800),
	height: getMaxModalHeight(490),
	overflow: 'hidden',
	display: 'flex',
	flexDirection: 'column',
};

export const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'row',
	alignItems: 'center',
	padding: '12px 16px',
	borderBottom: DIVIDER_BORDER,
};

export const optionsPanel: React.CSSProperties = {
	display: 'flex',
	flex: 1,
	minHeight: 0,
	minWidth: 0,
	overflowY: 'auto',
};

export const horizontalLayout: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'row',
	flex: 1,
	minHeight: 0,
	overflow: 'hidden',
};

export const leftSidebar: React.CSSProperties = {
	flexShrink: 0,
	display: 'flex',
	flexDirection: 'column',
	overflowY: 'auto',
	padding: 6,
};

export const horizontalTab: React.CSSProperties = {
	flex: 'none',
	width: 150,
	display: 'flex',
	flexDirection: 'row',
	alignItems: 'center',
	textAlign: 'left',
	fontSize: 14,
	fontWeight: 'normal',
	paddingLeft: 8,
	paddingTop: 6,
	paddingBottom: 6,
	borderRadius: 4,
};

export const iconContainer: React.CSSProperties = {
	width: 18,
	height: 18,
	marginRight: 8,
	color: 'inherit',
	display: 'inline-flex',
	justifyContent: 'center',
	alignItems: 'center',
};

export const icon: React.CSSProperties = {
	color: 'inherit',
	height: 18,
};

export const buttonStyle: React.CSSProperties = {
	backgroundColor: PRIMARY_BUTTON_BACKGROUND,
	color: WHITE,
};

export const flexer: React.CSSProperties = {
	flex: 1,
};
