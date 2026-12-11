import type {CodemodProject} from './codemod-project';
import {getNodeProps} from './get-node-props';
import {getNodes} from './get-nodes';
import {findProjectFile} from './internals';
import type {NodeReference} from './node-references';

export type CodemodMarker = NodeReference & {
	frame: number | null;
	durationInFrames: number | null;
	name: string | null;
	children: string | null;
	color: string | null;
	location: {line: number; column: number} | null;
};

export type GetMarkersOptions = {
	project: CodemodProject;
	filePath: string;
};

const getMarkerNodes = ({project, filePath}: GetMarkersOptions) =>
	getNodes({project, filePath}).filter(
		(node) => node.componentIdentity === 'dev.remotion.remotion.Marker',
	);

export const assertMarkers = ({
	project,
	markers,
}: {
	project: CodemodProject;
	markers: readonly NodeReference[];
}) => {
	const markerPathsByFile = new Map<string, Set<string>>();
	for (const marker of markers) {
		const filePath = findProjectFile({project, filePath: marker.filePath});
		const markerPaths =
			markerPathsByFile.get(filePath) ??
			new Set(
				getMarkerNodes({project, filePath}).map((node) =>
					JSON.stringify(node.nodePath),
				),
			);
		markerPathsByFile.set(filePath, markerPaths);
		if (!markerPaths.has(JSON.stringify(marker.nodePath))) {
			throw new Error('Could not find a <Marker> at the node path');
		}
	}
};

export const getMarkers = ({
	project,
	filePath,
}: GetMarkersOptions): CodemodMarker[] => {
	return getMarkerNodes({project, filePath}).map((node) => {
		const {props} = getNodeProps({
			project,
			node,
			keys: ['frame', 'durationInFrames', 'name', 'children', 'color'],
		});
		const [frame, duration, name, children, color] = [
			props.frame,
			props.durationInFrames,
			props.name,
			props.children,
			props.color,
		].map((prop) => (prop?.status === 'static' ? prop.codeValue : null));
		return {
			filePath: node.filePath,
			nodePath: node.nodePath,
			frame: typeof frame === 'number' ? frame : null,
			durationInFrames:
				duration === undefined
					? 1
					: typeof duration === 'number'
						? duration
						: null,
			name: typeof name === 'string' ? name : null,
			children:
				typeof children === 'string' && children !== '' ? children : null,
			color: typeof color === 'string' ? color : null,
			location: node.location,
		};
	});
};
