import {addElement, type AddElementTarget} from './add-element';
import {createElement} from './codemod-element';
import type {CodemodProject} from './codemod-project';
import type {CodemodInsertionResult} from './node-references';

export type AddMarkerOptions<Project extends CodemodProject> = {
	project: Project;
	frame: number;
	name?: string | null;
	color?: string | null;
	target: Exclude<AddElementTarget, {type: 'track'}>;
	prettierConfigOverride?: Record<string, unknown> | null;
};

export const addMarker = <Project extends CodemodProject>({
	project,
	frame,
	name = null,
	color = null,
	target,
	prettierConfigOverride = null,
}: AddMarkerOptions<Project>): CodemodInsertionResult => {
	if (typeof frame !== 'number' || !Number.isFinite(frame)) {
		throw new Error('frame must be a finite number');
	}

	if (name !== null && typeof name !== 'string') {
		throw new Error('name must be a string or null');
	}

	if (color !== null && (typeof color !== 'string' || color.trim() === '')) {
		throw new Error('color must be a non-empty string or null');
	}

	return addElement({
		project,
		target,
		prettierConfigOverride,
		element: createElement({
			component: 'Marker',
			importPath: 'remotion',
			props: {
				frame,
				...(name === null ? {} : {name}),
				...(color === null ? {} : {color}),
			},
		}),
	});
};
