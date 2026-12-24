import React, {useMemo, useRef} from 'react';
import {LIGHT_TEXT, WHITE_ALPHA_80} from '../helpers/colors';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {ClippedTextTooltip} from './ActionTooltip';
import {InspectorOpenInEditor} from './InspectorOpenInEditor';
import {EXPLORER_CONTENT_PADDING_LEFT} from './layout';

const row: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	gap: 4,
	fontSize: 13,
	color: WHITE_ALPHA_80,
	userSelect: 'none',
	WebkitUserSelect: 'none',
	whiteSpace: 'nowrap',
};

const sidebarRow: React.CSSProperties = {
	...row,
	gap: 0,
	flexShrink: 0,
	padding: `4px 4px 0 ${EXPLORER_CONTENT_PADDING_LEFT}`,
};

const nameContainer: React.CSSProperties = {
	alignItems: 'center',
	flex: 1,
	marginRight: 4,
	minWidth: 0,
};

const projectName: React.CSSProperties = {
	fontSize: 13,
	fontWeight: 'bold',
	color: LIGHT_TEXT,
	overflow: 'hidden',
	textOverflow: 'ellipsis',
};

const openInEditor: React.CSSProperties = {
	display: 'flex',
	flexShrink: 0,
	opacity: 0.8,
};

export const ProjectBar: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const experimentalLayout = getStudioExperimentalNewLayout();
	const nameRef = useRef<HTMLSpanElement>(null);
	const folderLocation = useMemo(() => {
		return {
			source: window.remotion_cwd,
			line: 1,
			column: 1,
		};
	}, []);

	return (
		<div
			role="group"
			style={experimentalLayout ? sidebarRow : row}
			aria-label={window.remotion_cwd}
		>
			{experimentalLayout ? (
				<ClippedTextTooltip
					overflowTarget={nameRef}
					triggerStyle={nameContainer}
					label={window.remotion_projectName}
					shortcut={null}
					delay={800}
					dismissOnClick
				>
					<span ref={nameRef} style={projectName}>
						{window.remotion_projectName}
					</span>
				</ClippedTextTooltip>
			) : (
				window.remotion_projectName
			)}
			<div style={openInEditor}>
				<InspectorOpenInEditor
					sourceTarget={null}
					menuTrigger={null}
					annotationName={null}
					location={folderLocation}
					locationType="folder"
					showTooltips
				/>
			</div>
			{children}
		</div>
	);
};
