import React from 'react';
import {DIVIDER_BORDER} from '../helpers/colors';
import {staticSectionTitle} from './InspectorPanel/styles';
import {EXPLORER_CONTENT_PADDING_LEFT} from './layout';

const header: React.CSSProperties = {
	padding: '4px 4px 4px 8px',
	borderBottom: DIVIDER_BORDER,
	display: 'flex',
	alignItems: 'center',
	gap: 4,
};

const sectionHeader: React.CSSProperties = {
	...header,
	paddingLeft: EXPLORER_CONTENT_PADDING_LEFT,
};

export const ExplorerPanelHeader: React.FC<{
	readonly title: string | null;
	readonly actions: React.ReactNode;
}> = ({title, actions}) => (
	<div style={title === null ? header : sectionHeader}>
		{title === null ? null : <h2 style={staticSectionTitle}>{title}</h2>}
		{actions}
	</div>
);
