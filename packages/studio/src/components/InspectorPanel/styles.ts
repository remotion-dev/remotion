import type React from 'react';
import {
	DIVIDER_COLOR,
	BACKGROUND,
	LIGHT_TEXT,
	WARNING_COLOR,
	WHITE,
	WHITE_ALPHA_40,
} from '../../helpers/colors';
import {NO_HOVER_BACKGROUND_STYLE} from '../../helpers/hoverable';
import {fixLinkStyle} from '../fix-link-style';
import {
	INSPECTOR_CONTROL_PADDING,
	INSPECTOR_PANEL_HORIZONTAL_PADDING,
} from '../InspectorPanelLayout';
import {COMPACT_CONTROL_ROW_HEIGHT} from '../layout';

export const container: React.CSSProperties = {
	backgroundColor: BACKGROUND,
	color: WHITE,
	display: 'flex',
	flex: 1,
	flexDirection: 'column',
	height: '100%',
	minHeight: 0,
};

export const scrollableContainer: React.CSSProperties = {
	...container,
	overflowX: 'hidden',
	overflowY: 'auto',
};

export const compositionDefaultPropsSection: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
};

export const inspectorOverviewSection: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
};

export const sequenceHeaderDivider: React.CSSProperties = {
	backgroundColor: DIVIDER_COLOR,
	flexShrink: 0,
	height: 1,
	margin: '4px 0',
};

export const sectionHeader: React.CSSProperties = {
	color: WHITE_ALPHA_40,
	fontFamily: 'sans-serif',
	fontSize: 12,
	fontWeight: 'bold',
	lineHeight: '24px',
	padding: `4px ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px`,
	userSelect: 'none',
	WebkitUserSelect: 'none',
};

export const inspectorSectionBody: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	minWidth: 0,
	paddingBottom: 8,
};

export const sectionTitle: React.CSSProperties = {
	display: 'block',
	flex: 1,
	fontFamily: 'Arial, Helvetica, sans-serif',
	fontSize: 12,
	fontWeight: 'bold',
	lineHeight: '16px',
	margin: 0,
	minWidth: 0,
	overflow: 'hidden',
	padding: '4px 0',
	textAlign: 'left',
	textOverflow: 'ellipsis',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	whiteSpace: 'nowrap',
};

export const staticSectionTitle: React.CSSProperties = {
	...sectionTitle,
	color: WHITE_ALPHA_40,
};

export const sectionHeaderRow: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	gap: 8,
	justifyContent: 'space-between',
	minWidth: 0,
};

export const sectionHeaderActionStyle: React.CSSProperties = {
	...NO_HOVER_BACKGROUND_STYLE,
	cursor: 'default',
	marginRight: -INSPECTOR_CONTROL_PADDING,
};

export const sectionHeaderActionIcon: React.CSSProperties = {
	flexShrink: 0,
	height: 12,
	width: 12,
};

export const sectionHeaderEnd: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	flexShrink: 0,
};

const defaultPropsPadding = `0 ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px 8px`;

const computedDefaultPropsText: React.CSSProperties = {
	fontFamily: 'sans-serif',
	fontSize: 12,
	lineHeight: 1.5,
};

export const computedDefaultPropsRow: React.CSSProperties = {
	marginTop: 8,
	padding: defaultPropsPadding,
	display: 'flex',
	alignItems: 'center',
	gap: 6,
};

export const computedDefaultPropsIcon: React.CSSProperties = {
	width: 10,
	height: 10,
	flexShrink: 0,
	fill: WARNING_COLOR,
};

export const computedDefaultPropsLabel: React.CSSProperties = {
	...computedDefaultPropsText,
	color: LIGHT_TEXT,
	flex: 1,
};

export const computedDefaultPropsFix: React.CSSProperties = {
	...computedDefaultPropsText,
	...fixLinkStyle,
};

export const defaultPropsWarningMessages: React.CSSProperties = {
	padding: defaultPropsPadding,
	display: 'flex',
	flexDirection: 'column',
	gap: 8,
};

export const selectedContainer: React.CSSProperties = {
	backgroundColor: BACKGROUND,
	flex: 1,
	minHeight: 0,
	overflowX: 'hidden',
	overflowY: 'auto',
};

export const centeredMessage: React.CSSProperties = {
	alignItems: 'center',
	color: LIGHT_TEXT,
	display: 'flex',
	flex: 1,
	fontSize: 14,
	justifyContent: 'center',
	padding: 24,
	textAlign: 'center',
};

export const detailsContainer: React.CSSProperties = {
	padding: `0 ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px`,
};

export const detailsWithInlineAction: React.CSSProperties = {
	paddingBottom: INSPECTOR_PANEL_HORIZONTAL_PADDING,
};

export const inspectorQuickActionsSection: React.CSSProperties = {
	padding: '0 0 4px',
};

export const detailsBeforeInlineAction: React.CSSProperties = {
	padding: `0 ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px`,
};

export const detailRow: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	gap: 12,
	justifyContent: 'space-between',
	minHeight: COMPACT_CONTROL_ROW_HEIGHT,
};

export const detailLabel: React.CSSProperties = {
	color: LIGHT_TEXT,
	fontFamily: 'sans-serif',
	fontSize: 13,
	lineHeight: '20px',
	minWidth: 0,
	overflow: 'hidden',
	textOverflow: 'ellipsis',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	whiteSpace: 'nowrap',
};

export const detailValue: React.CSSProperties = {
	color: WHITE,
	fontFamily: 'sans-serif',
	fontSize: 13,
	fontVariantNumeric: 'tabular-nums',
	lineHeight: '20px',
	minWidth: 0,
	textAlign: 'right',
	wordBreak: 'break-word',
};

export const keyframeEditorRow: React.CSSProperties = {
	padding: '10px 0',
};

export const keyframeEditorValue: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	flexShrink: 0,
	justifyContent: 'flex-end',
	minHeight: 22,
	minWidth: 0,
};
