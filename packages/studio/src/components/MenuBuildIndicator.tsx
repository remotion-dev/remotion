import React, {useEffect, useMemo, useState} from 'react';
import {LIGHT_TEXT, WHITE_ALPHA_80} from '../helpers/colors';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {InspectorOpenInEditor} from './InspectorOpenInEditor';
import {Spacing} from './layout';
import {Spinner} from './Spinner';

const experimentalProject: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	gap: 4,
	flexShrink: 0,
};

const cwd: React.CSSProperties = {
	fontSize: 13,
	color: WHITE_ALPHA_80,
	display: 'flex',
	alignItems: 'center',
	justifyContent: 'center',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	whiteSpace: 'nowrap',
};

const spinnerSize = 14;

const spinner: React.CSSProperties = {
	opacity: 0.8,
	position: 'relative',
	width: spinnerSize,
};

const openInEditor: React.CSSProperties = {
	display: 'flex',
	opacity: 0.8,
};

const noSpinner: React.CSSProperties = {
	position: 'relative',
	width: spinnerSize,
};

export const MenuBuildIndicator: React.FC<{
	readonly mobileLayout: boolean;
}> = ({mobileLayout}) => {
	const [isBuilding, setIsBuilding] = useState(false);
	const folderLocation = useMemo(() => {
		return {
			source: window.remotion_cwd,
			line: 1,
			column: 1,
		};
	}, []);

	useEffect(() => {
		window.remotion_isBuilding = () => {
			setIsBuilding(true);
		};

		window.remotion_finishedBuilding = () => {
			setIsBuilding(false);
		};

		return () => {
			window.remotion_isBuilding = undefined;
			window.remotion_finishedBuilding = undefined;
		};
	}, []);

	const editorButton = (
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
	);

	if (getStudioExperimentalNewLayout()) {
		return (
			<div
				role="group"
				style={experimentalProject}
				aria-label={window.remotion_cwd}
			>
				{editorButton}
				{isBuilding ? (
					<div style={spinner}>
						<Spinner duration={0.5} size={spinnerSize} color={LIGHT_TEXT} />
					</div>
				) : null}
			</div>
		);
	}

	return (
		<div role="group" style={cwd} aria-label={window.remotion_cwd}>
			<Spacing x={mobileLayout ? 1 : 2} />
			{window.remotion_projectName}
			<Spacing x={0.5} />
			{editorButton}
			{mobileLayout ? null : <Spacing x={0.5} />}
			{mobileLayout ? (
				isBuilding ? (
					<>
						<Spacing x={0.5} />
						<div style={spinner}>
							<Spinner duration={0.5} size={spinnerSize} color={LIGHT_TEXT} />
						</div>
					</>
				) : null
			) : isBuilding ? (
				<div style={spinner}>
					<Spinner duration={0.5} size={spinnerSize} color={LIGHT_TEXT} />
				</div>
			) : (
				<div style={noSpinner} />
			)}
		</div>
	);
};
