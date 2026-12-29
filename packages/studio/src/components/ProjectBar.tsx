import React, {useCallback, useMemo, useRef, useState} from 'react';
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
	overflow: 'hidden',
	whiteSpace: 'nowrap',
	fontSize: 13,
	fontWeight: 'bold',
	color: LIGHT_TEXT,
};

const clippedProjectName: React.CSSProperties = {
	...projectName,
	...fadingLabelStyle,
};

const renderChevron = (color: string) => (
	<span style={{display: 'flex', flexShrink: 0, marginLeft: 4}}>
		<CaretDown color={color} />
	</span>
);

export const ProjectBar: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const nameRef = useRef<HTMLSpanElement>(null);
	const resizeObserver = useRef<ResizeObserver | null>(null);
	const [nameOverflows, setNameOverflows] = useState(false);

	const setNameRef = useCallback((element: HTMLSpanElement | null) => {
		resizeObserver.current?.disconnect();
		nameRef.current = element;
		if (!element) {
			return;
		}

		const update = () => {
			setNameOverflows(element.scrollWidth > element.clientWidth);
		};

		update();
		resizeObserver.current = new ResizeObserver(update);
		resizeObserver.current.observe(element);
	}, []);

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
						<span
							ref={setNameRef}
							style={nameOverflows ? clippedProjectName : projectName}
						>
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
