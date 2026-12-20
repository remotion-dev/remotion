import type {CanUpdateSequencePropStatusEasing} from 'remotion';
import type {CodemodProject} from './codemod-project';
import {getNodeProps, type NodeProps} from './get-node-props';
import type {NodeReference} from './node-references';
import {JsxElementIdentityMismatchError} from './sequence-props/jsx-component-identity';
import {transitionComponentIdentity} from './sequence-props/linear-timing-options';
import {updateNodeProps} from './update-node-props';

export type GetTransitionTimingOptions = {
	project: CodemodProject;
	node: NodeReference;
};

export type TransitionTiming = {
	durationInFrames: NodeProps['props'][string];
	easing: NodeProps['props'][string];
};

export const getTransitionTiming = ({
	project,
	node,
}: GetTransitionTimingOptions): TransitionTiming => {
	try {
		const {props} = getNodeProps({
			project,
			node,
			keys: ['durationInFrames', 'easing'],
			componentIdentity: transitionComponentIdentity,
		});
		return {durationInFrames: props.durationInFrames, easing: props.easing};
	} catch (err) {
		if (err instanceof JsxElementIdentityMismatchError) {
			throw new Error(
				'Could not find a <TransitionSeries.Transition> at the node path',
			);
		}

		throw err;
	}
};

export type UpdateTransitionTimingOptions<Project extends CodemodProject> = {
	project: Project;
	node: NodeReference;
	durationInFrames: number | undefined;
	easing: CanUpdateSequencePropStatusEasing | undefined;
	prettierConfigOverride: Record<string, unknown> | null;
};

export const updateTransitionTiming = <Project extends CodemodProject>({
	project,
	node,
	durationInFrames,
	easing,
	prettierConfigOverride,
}: UpdateTransitionTimingOptions<Project>) => {
	if (durationInFrames === undefined && easing === undefined) {
		throw new Error('Expected at least one of durationInFrames or easing');
	}

	// Throws unless the node is a <TransitionSeries.Transition>; updateNodeProps() alone would accept any element.
	getTransitionTiming({project, node});
	// updateNodeProps() validates the values and rejects computed options.
	return updateNodeProps({
		project,
		node,
		props: {
			...(durationInFrames === undefined ? {} : {durationInFrames}),
			...(easing === undefined ? {} : {easing}),
		},
		prettierConfigOverride,
	});
};
