import type React from 'react';
import {
	BACKGROUND,
	BLUE,
	LIGHT_TEXT,
	SHADOW_BLACK_ALPHA_50_TOWARDS_BOTTOM,
	SHADOW_BLACK_ALPHA_50_TOWARDS_TOP,
} from '../../helpers/colors';
import {WORKSPACE_CORNER_RADIUS} from '../layout';

export const MENU_PADDING = 4;
export const MENU_BORDER_WIDTH = 1;
export const MENU_ITEM_INSET = MENU_PADDING + MENU_BORDER_WIDTH;
export const SUBMENU_LEFT_INSET = -MENU_PADDING;

export const menuItemStyle: React.CSSProperties = {
	marginInline: MENU_PADDING,
	padding: MENU_PADDING,
	borderRadius: WORKSPACE_CORNER_RADIUS,
};

export const menuItemLeftSpace: React.CSSProperties = {
	width: 20,
	marginLeft: -2,
	display: 'inline-flex',
	justifyContent: 'center',
	alignItems: 'center',
};

export const MAX_MENU_WIDTH = 400;
export const MAX_MOBILE_MENU_WIDTH = 300;

const menuContainer: React.CSSProperties = {
	backgroundColor: BACKGROUND,
	borderRadius: WORKSPACE_CORNER_RADIUS + MENU_ITEM_INSET,
	position: 'fixed',
	color: LIGHT_TEXT,
	userSelect: 'none',
	WebkitUserSelect: 'none',
};

export const SHADOW_TOWARDS_BOTTOM = SHADOW_BLACK_ALPHA_50_TOWARDS_BOTTOM;
export const SHADOW_TOWARDS_TOP = SHADOW_BLACK_ALPHA_50_TOWARDS_TOP;

export const menuContainerTowardsBottom: React.CSSProperties = {
	...menuContainer,
	boxShadow: SHADOW_TOWARDS_BOTTOM,
};

export const menuContainerTowardsTop: React.CSSProperties = {
	...menuContainer,
	boxShadow: SHADOW_TOWARDS_TOP,
};

export const fullScreenOverlay: React.CSSProperties = {
	position: 'fixed',
	top: 0,
	left: 0,
	right: 0,
	bottom: 0,
};

export const outerPortal: React.CSSProperties = {
	position: 'fixed',
};

export const inlineCodeSnippet: React.CSSProperties = {
	fontSize: 14,
	color: BLUE,
	fontFamily: 'monospace',
};
