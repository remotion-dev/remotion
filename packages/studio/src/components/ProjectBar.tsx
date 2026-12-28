import React, {useMemo, useRef} from 'react';
import {LIGHT_TEXT, WHITE_ALPHA_80} from '../helpers/colors';
import {CaretDown} from '../icons/caret';
import {ClippedTextTooltip} from './ActionTooltip';
import {InspectorOpenInEditor} from './InspectorOpenInEditor';
import {EXPLORER_CONTENT_PADDING_LEFT, fadingLabelStyle} from './layout';

const row: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	fontSize: 13,
	color: WHITE_ALPHA_80,
	userSelect: 'none',
	WebkitUserSelect: 'none',
	whiteSpace: 'nowrap',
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
	...fadingLabelStyle,
	fontSize: 13,
	fontWeight: 'bold',
	color: LIGHT_TEXT,
	paddingRight: 10,
};

const renderChevron = (color: string) => (
	<span style={{display: 'flex', flexShrink: 0, marginLeft: 2}}>
		<CaretDown color={color} />
	</span>
);

export const ProjectBar: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const nameRef = useRef<HTMLSpanElement>(null);
	const folderLocation = useMemo(() => {
		return {
			source: window.remotion_cwd,
			line: 1,
			column: 1,
		};
	}, []);

	return (
		<div role="group" style={row} aria-label={window.remotion_cwd}>
			<ClippedTextTooltip
				overflowTarget={nameRef}
				triggerStyle={nameContainer}
				label={window.remotion_projectName}
				shortcut={null}
				delay={800}
				dismissOnClick
			>
				<InspectorOpenInEditor
					sourceTarget={null}
					menuTrigger={{
						label: `Open ${window.remotion_projectName} in...`,
						renderIcon: renderChevron,
					}}
					label={
						<span ref={nameRef} style={projectName}>
							{window.remotion_projectName}
						</span>
					}
					annotationName={null}
					location={folderLocation}
					locationType="folder"
					showTooltips={false}
				/>
			</ClippedTextTooltip>
			{children}
		</div>
	);
};
