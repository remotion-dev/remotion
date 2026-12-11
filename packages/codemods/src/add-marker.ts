import {addElement, type AddElementTarget} from './add-element';
import type {CodemodProject} from './codemod-project';
import {createMarkerElement} from './insertable-element';
import type {CodemodInsertionResult} from './node-references';

export type AddMarkerOptions<Project extends CodemodProject> = {
	project: Project;
	frame: number;
	durationInFrames?: number;
	name?: string | null;
	children?: string | null;
	color?: string | null;
	target: Exclude<AddElementTarget, {type: 'track'}>;
	prettierConfigOverride?: Record<string, unknown> | null;
};

export const addMarker = <Project extends CodemodProject>({
	project,
	frame,
	durationInFrames = 1,
	name = null,
	children = null,
	color = null,
	target,
	prettierConfigOverride = null,
}: AddMarkerOptions<Project>): CodemodInsertionResult =>
	addElement({
		project,
		target,
		prettierConfigOverride,
		element: createMarkerElement({
			frame,
			durationInFrames,
			name,
			children,
			color,
		}),
	});
