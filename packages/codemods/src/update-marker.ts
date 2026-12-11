import type {CodemodProject} from './codemod-project';
import {assertMarkers} from './get-markers';
import type {NodeReference} from './node-references';
import {updateNodeProps} from './update-node-props';

export type UpdateMarkerOptions<Project extends CodemodProject> = {
	project: Project;
	marker: NodeReference;
	from: number | undefined;
	durationInFrames: number | null | undefined;
	name: string | null | undefined;
	children: string | null | undefined;
	color: string | null | undefined;
	prettierConfigOverride: Record<string, unknown> | null;
};

export const updateMarker = <Project extends CodemodProject>({
	project,
	marker,
	from,
	durationInFrames,
	name,
	children,
	color,
	prettierConfigOverride,
}: UpdateMarkerOptions<Project>) => {
	if (
		from !== undefined &&
		(typeof from !== 'number' || !Number.isFinite(from))
	) {
		throw new Error('from must be a finite number');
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
		children !== undefined &&
		children !== null &&
		typeof children !== 'string'
	) {
		throw new Error('children must be a string or null');
	}

	if (
		color !== undefined &&
		color !== null &&
		(typeof color !== 'string' || color.trim() === '')
	) {
		throw new Error('color must be a non-empty string or null');
	}

	if (
		from === undefined &&
		durationInFrames === undefined &&
		name === undefined &&
		children === undefined &&
		color === undefined
	) {
		throw new Error(
			'Expected at least one of from, durationInFrames, name, children or color',
		);
	}

	assertMarkers({project, markers: [marker]});
	return updateNodeProps({
		project,
		node: marker,
		props: {
			...(from === undefined ? {} : {from}),
			...(durationInFrames === undefined
				? {}
				: {durationInFrames: durationInFrames ?? undefined}),
			...(name === undefined ? {} : {name: name ?? undefined}),
			...(children === undefined ? {} : {children: children ?? ''}),
			...(color === undefined ? {} : {color: color ?? undefined}),
		},
		prettierConfigOverride,
	});
};
