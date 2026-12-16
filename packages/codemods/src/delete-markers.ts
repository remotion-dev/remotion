import type {CodemodProject} from './codemod-project';
import {deleteNodes} from './delete-nodes';
import {assertMarkers} from './get-markers';
import type {NodeReference} from './node-references';

export type DeleteMarkersOptions<Project extends CodemodProject> = {
	project: Project;
	markers: NodeReference[];
};

export const deleteMarkers = <Project extends CodemodProject>({
	project,
	markers,
}: DeleteMarkersOptions<Project>) => {
	assertMarkers({project, markers});
	return deleteNodes({project, nodes: markers});
};
