import type {CodemodProject} from './codemod-project';
import {assertMarkers} from './get-markers';
import type {NodeReference} from './node-references';
import {updateNodeProps} from './update-node-props';

export type UpdateMarkerOptions<Project extends CodemodProject> = {
	project: Project;
	marker: NodeReference;
	frame?: number;
	durationInFrames?: number | null;
	name?: string | null;
	color?: string | null;
	prettierConfigOverride?: Record<string, unknown> | null;
};

export const updateMarker = <Project extends CodemodProject>({
	project,
	marker,
	frame,
	durationInFrames,
	name,
	color,
	prettierConfigOverride,
}: UpdateMarkerOptions<Project>) => {
	if (
		frame !== undefined &&
		(typeof frame !== 'number' || !Number.isFinite(frame))
	) {
		throw new Error('frame must be a finite number');
	}

	if (
		durationInFrames !== undefined &&
		durationInFrames !== null &&
		(!Number.isInteger(durationInFrames) || durationInFrames < 1)
	) {
		throw new Error('durationInFrames must be a positive integer or null');
	}

	if (name !== undefined && name !== null && typeof name !== 'string') {
		throw new Error('name must be a string or null');
	}

	if (
		color !== undefined &&
		color !== null &&
		(typeof color !== 'string' || color.trim() === '')
	) {
		throw new Error('color must be a non-empty string or null');
	}

	if (
		frame === undefined &&
		durationInFrames === undefined &&
		name === undefined &&
		color === undefined
	) {
		throw new Error(
			'Expected at least one of frame, durationInFrames, name or color',
		);
	}

	assertMarkers({project, markers: [marker]});
	return updateNodeProps({
		project,
		node: marker,
		props: {
			...(frame === undefined ? {} : {frame}),
			...(durationInFrames === undefined
				? {}
				: {durationInFrames: durationInFrames ?? undefined}),
			...(name === undefined ? {} : {name: name ?? undefined}),
			...(color === undefined ? {} : {color: color ?? undefined}),
		},
		prettierConfigOverride,
	});
};
