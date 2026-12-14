import {expect, test} from 'bun:test';
import type {CanUpdateSequencePropSource, TSequence} from 'remotion';
import {Internals} from 'remotion';
import type {SequenceNodePathInfo} from '../get-timeline-sequence-sort-key';
import {
	getEditorSequenceActions,
	isCascadingSequence,
	isTimelineSequenceDurationDraggable,
	isTimelineSequenceLeftEdgeDraggable,
} from '../sequence-actions';

const makeSequence = ({
	type,
	componentIdentity,
	isInsideSeries,
}: {
	readonly type: TSequence['type'];
	readonly componentIdentity: string | null;
	readonly isInsideSeries: boolean;
}): TSequence =>
	({
		type,
		from: 0,
		trimBefore: null,
		duration: 78,
		id: 'sequence',
		displayName: 'sequence',
		documentationLink: null,
		parent: null,
		showInTimeline: true,
		timelineOrder: null,
		loopDisplay: undefined,
		getStack: () => null,
		premountDisplay: null,
		postmountDisplay: null,
		controls: {
			schema: Internals.baseSchema,
			overrideId: 'override',
			supportsEffects: true,
			componentIdentity,
			componentName: '<Sequence>',
		},
		marker: null,
		refForOutline: null,
		isInsideSeries,
		effects: [],
		effectRuntimeValues: null,
		sequencePlaybackRate: 1,
		frozenFrame: null,
		startMediaFrom: 0,
	}) as unknown as TSequence;

const plainSequence = makeSequence({
	type: 'sequence',
	componentIdentity: null,
	isInsideSeries: false,
});
const seriesSequence = makeSequence({
	type: 'sequence',
	componentIdentity: 'dev.remotion.remotion.Series.Sequence',
	isInsideSeries: true,
});
const transitionSeriesSequence = makeSequence({
	type: 'sequence',
	componentIdentity: 'dev.remotion.transitions.TransitionSeries.Sequence',
	isInsideSeries: true,
});
const sequenceInsideSeries = makeSequence({
	type: 'sequence',
	componentIdentity: null,
	isInsideSeries: true,
});
const loopedSequence = {
	...plainSequence,
	loopDisplay: {
		numberOfTimes: 3,
		durationInFrames: 20,
		startOffset: 0,
	},
} as TSequence;
const trackSequence = {
	...plainSequence,
	timelineTrack: {role: 'track'},
} as TSequence;
const sequenceWithoutControls = {...plainSequence, controls: null} as TSequence;

const nodePathInfo: SequenceNodePathInfo = {
	sequenceSubscriptionKey: {
		absolutePath: '/project/src/Comp.tsx',
		nodePath: ['body', 0],
		sequenceKeys: ['from', 'durationInFrames'],
		effectKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys: [],
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
};

const staticStatus: CanUpdateSequencePropSource = {
	status: 'static',
	keyframeDisplayOffsetAdjustment: null,
	codeValue: 0,
};
const computedStatus: CanUpdateSequencePropSource = {status: 'computed'};
const allStatic = {
	from: staticStatus,
	durationInFrames: staticStatus,
	trimBefore: staticStatus,
};

test('Cascading sequences can be trimmed at both edges', () => {
	for (const sequence of [seriesSequence, transitionSeriesSequence]) {
		expect(isCascadingSequence(sequence)).toBe(true);
		expect(isTimelineSequenceDurationDraggable(sequence)).toBe(true);
		expect(isTimelineSequenceLeftEdgeDraggable(sequence)).toBe(true);
	}

	expect(isCascadingSequence(plainSequence)).toBe(false);
});

test('Media can be trimmed and loops and tracks cannot', () => {
	for (const type of ['audio', 'video', 'image'] as const) {
		const media = makeSequence({
			type,
			componentIdentity: null,
			isInsideSeries: false,
		});
		expect(isTimelineSequenceDurationDraggable(media)).toBe(true);
		expect(isTimelineSequenceLeftEdgeDraggable(media)).toBe(true);
	}

	expect(isTimelineSequenceDurationDraggable(loopedSequence)).toBe(false);
	expect(isTimelineSequenceDurationDraggable(trackSequence)).toBe(false);
	expect(isTimelineSequenceLeftEdgeDraggable(trackSequence)).toBe(false);
	expect(isTimelineSequenceDurationDraggable(sequenceInsideSeries)).toBe(false);
	expect(isTimelineSequenceLeftEdgeDraggable(sequenceInsideSeries)).toBe(false);
});

test('A linked sequence with static props allows every action', () => {
	expect(
		getEditorSequenceActions({
			track: {sequence: plainSequence, nodePathInfo},
			propStatuses: allStatic,
		}),
	).toEqual({
		canMove: true,
		canTrimStart: true,
		canTrimEnd: true,
		canDuplicate: true,
		canDelete: true,
		canReorder: true,
	});
});

test('Unknown prop statuses only block moving and trimming', () => {
	expect(
		getEditorSequenceActions({
			track: {sequence: plainSequence, nodePathInfo},
			propStatuses: null,
		}),
	).toEqual({
		canMove: false,
		canTrimStart: false,
		canTrimEnd: false,
		canDuplicate: true,
		canDelete: true,
		canReorder: true,
	});
});

test('A sequence that is not linked to source code allows nothing', () => {
	expect(
		getEditorSequenceActions({
			track: {sequence: plainSequence, nodePathInfo: null},
			propStatuses: allStatic,
		}),
	).toEqual({
		canMove: false,
		canTrimStart: false,
		canTrimEnd: false,
		canDuplicate: false,
		canDelete: false,
		canReorder: false,
	});
});

test('Each computed prop blocks the actions that change it', () => {
	const getActions = (
		propStatuses: Record<string, CanUpdateSequencePropSource>,
	) =>
		getEditorSequenceActions({
			track: {sequence: plainSequence, nodePathInfo},
			propStatuses,
		});

	const computedFrom = getActions({...allStatic, from: computedStatus});
	expect(computedFrom.canMove).toBe(false);
	expect(computedFrom.canTrimStart).toBe(false);
	expect(computedFrom.canTrimEnd).toBe(true);

	const computedDuration = getActions({
		...allStatic,
		durationInFrames: computedStatus,
	});
	expect(computedDuration.canMove).toBe(true);
	expect(computedDuration.canTrimStart).toBe(false);
	expect(computedDuration.canTrimEnd).toBe(false);

	const computedTrimBefore = getActions({
		...allStatic,
		trimBefore: computedStatus,
	});
	expect(computedTrimBefore.canMove).toBe(true);
	expect(computedTrimBefore.canTrimStart).toBe(false);
	expect(computedTrimBefore.canTrimEnd).toBe(true);
});

test('Cascading sequences trim their start without a static from', () => {
	for (const sequence of [seriesSequence, transitionSeriesSequence]) {
		const actions = getEditorSequenceActions({
			track: {sequence, nodePathInfo},
			propStatuses: {
				durationInFrames: staticStatus,
				trimBefore: staticStatus,
			},
		});
		expect(actions.canMove).toBe(false);
		expect(actions.canTrimStart).toBe(true);
		expect(actions.canTrimEnd).toBe(true);
	}
});

test('Plain layers inside a series cannot be moved or trimmed', () => {
	const actions = getEditorSequenceActions({
		track: {sequence: sequenceInsideSeries, nodePathInfo},
		propStatuses: allStatic,
	});
	expect(actions.canMove).toBe(false);
	expect(actions.canTrimStart).toBe(false);
	expect(actions.canTrimEnd).toBe(false);
	expect(actions.canDelete).toBe(true);
});

test('Tracks and loops restrict moving and trimming', () => {
	const track = getEditorSequenceActions({
		track: {sequence: trackSequence, nodePathInfo},
		propStatuses: allStatic,
	});
	expect(track.canMove).toBe(false);
	expect(track.canTrimStart).toBe(false);
	expect(track.canTrimEnd).toBe(false);

	const loop = getEditorSequenceActions({
		track: {sequence: loopedSequence, nodePathInfo},
		propStatuses: allStatic,
	});
	expect(loop.canMove).toBe(true);
	expect(loop.canTrimStart).toBe(true);
	expect(loop.canTrimEnd).toBe(false);
});

test('A sequence without controls cannot be edited', () => {
	expect(
		getEditorSequenceActions({
			track: {sequence: sequenceWithoutControls, nodePathInfo},
			propStatuses: allStatic,
		}),
	).toEqual({
		canMove: false,
		canTrimStart: false,
		canTrimEnd: false,
		canDuplicate: false,
		canDelete: false,
		canReorder: true,
	});
});

test('Layers from one repeated JSX element cannot be duplicated or reordered', () => {
	const actions = getEditorSequenceActions({
		track: {
			sequence: plainSequence,
			nodePathInfo: {...nodePathInfo, numberOfSequencesWithThisNodePath: 3},
		},
		propStatuses: allStatic,
	});
	expect(actions.canDuplicate).toBe(false);
	expect(actions.canReorder).toBe(false);
	expect(actions.canDelete).toBe(true);
	expect(actions.canMove).toBe(true);
});
