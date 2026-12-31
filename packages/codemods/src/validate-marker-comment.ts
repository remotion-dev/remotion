import type {SaveSequencePropSourceEdit} from '@remotion/studio-shared';
import {Internals, type SequencePropsSubscriptionKey} from 'remotion';
import {computeSequencePropsStatusFromContent} from './sequence-props';

export const validateMarkerComment = ({
	fileContents,
	nodePath,
	expected,
}: {
	fileContents: string;
	nodePath: SequencePropsSubscriptionKey;
	expected: Extract<SaveSequencePropSourceEdit, {type: 'marker-comment'}>;
}) => {
	const {props} = computeSequencePropsStatusFromContent({
		fileContents,
		includeSourceLocation: false,
		nodePath: nodePath.nodePath,
		componentIdentity: 'dev.remotion.remotion.Marker',
		keys: ['from', 'durationInFrames', 'name', 'color', 'children'],
		effects: [],
	});
	const {from, durationInFrames, name, color, children} =
		Internals.evaluateSourcePropStatuses(props, nodePath.videoConfigValues);
	if (
		children.status !== 'static' ||
		(children.codeValue ?? '') !== (expected.children ?? '') ||
		(from.status === 'static' && from.codeValue !== expected.from) ||
		(durationInFrames.status === 'static' &&
			(durationInFrames.codeValue ?? 1) !== expected.durationInFrames) ||
		(name.status === 'static' &&
			(name.codeValue ?? '') !== (expected.name ?? '')) ||
		(color.status === 'static' &&
			(color.codeValue ?? Internals.DEFAULT_MARKER_COLOR) !== expected.color)
	) {
		throw new Error('The marker changed before the comment could be saved.');
	}
};
