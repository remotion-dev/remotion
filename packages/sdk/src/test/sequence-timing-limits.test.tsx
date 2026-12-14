import {afterEach, expect, test} from 'bun:test';
import {Player} from '@remotion/player';
import {cleanup, render, waitFor} from '@testing-library/react';
import type {SequencePropsSubscriptionKey, TSequence} from 'remotion';
import {Internals, Sequence} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {
	Canvas,
	createEditorController,
	getEditorSequenceTimingLimits,
} from '../index';

afterEach(() => {
	cleanup();
});

const makeSequence = ({
	id,
	parent,
	from,
	duration,
	runtimeValues,
}: {
	id: string;
	parent: string | null;
	from: number;
	duration: number;
	runtimeValues: Record<string, unknown> | null;
}): TSequence => ({
	controls: runtimeValues
		? {
				schema: Internals.sequenceSchema,
				runtimeValues: {
					getSnapshot: () => runtimeValues,
					subscribe: () => () => undefined,
				},
				overrideId: id,
				supportsEffects: true,
				componentIdentity: null,
				componentName: '<Sequence>',
				videoConfigValues: null,
			}
		: null,
	displayName: id,
	documentationLink: null,
	duration,
	effects: [],
	effectRuntimeValues: null,
	from,
	sequencePlaybackRate: 1,
	frozenFrame: null,
	getStack: () => null,
	id,
	isInsideSeries: false,
	loopDisplay: undefined,
	parent,
	postmountDisplay: null,
	premountDisplay: null,
	marker: null,
	refForOutline: null,
	showInTimeline: true,
	timelineOrder: null,
	trimBefore: null,
	type: 'sequence',
});

const getLimits = ({
	id,
	sequences,
	mountedSequences,
	nodePaths,
	compositionDurationInFrames,
	movingSequenceIds,
	sourceProps,
}: {
	id: string;
	sequences: TSequence[];
	mountedSequences: TSequence[];
	nodePaths: Record<string, SequencePropsSubscriptionKey>;
	compositionDurationInFrames: number;
	movingSequenceIds: ReadonlySet<string> | null;
	sourceProps: Parameters<
		typeof getEditorSequenceTimingLimits
	>[0]['getSequencePropStatuses'];
}) => {
	const {tracks} = createTimelineCalculator()({
		sequences,
		overrideIdsToNodePaths: nodePaths,
	});
	return getEditorSequenceTimingLimits({
		track: tracks.find((track) => track.sequence.id === id)!,
		tracks,
		sequences: mountedSequences,
		compositionDurationInFrames,
		movingSequenceIds,
		getSequencePropStatuses: sourceProps,
		getMediaDurationInSeconds: () => null,
	});
};

const makeTrackWithClips = (
	clips: {id: string; from: number; duration: number}[],
) => {
	const track = makeSequence({
		id: 'track',
		parent: null,
		from: 0,
		duration: 300,
		runtimeValues: {},
	});
	track.controls!.componentIdentity = 'dev.remotion.remotion.Track';
	track.timelineTrack = {
		id: 'track',
		role: 'track',
		name: 'Track',
		seriesOffset: null,
	};
	return [
		track,
		...clips.map((clip) => {
			const sequence = makeSequence({
				...clip,
				parent: 'track',
				runtimeValues: null,
			});
			sequence.timelineTrack = {
				id: 'track',
				role: 'clip',
				name: 'Track',
				seriesOffset: null,
			};
			return sequence;
		}),
	];
};

test('limits a layer to the composition and to its enclosing layer', () => {
	const sequences = [
		makeSequence({
			id: 'parent',
			parent: null,
			from: 20,
			duration: 100,
			runtimeValues: null,
		}),
		makeSequence({
			id: 'child',
			parent: 'parent',
			from: 10,
			duration: 30,
			runtimeValues: null,
		}),
	];
	const options = {
		sequences,
		mountedSequences: sequences,
		nodePaths: {},
		movingSequenceIds: null,
		sourceProps: () => null,
	};

	expect(
		getLimits({...options, id: 'parent', compositionDurationInFrames: 300}),
	).toMatchObject({
		playbackRate: 1,
		minimumFrom: 0,
		maximumFrom: 200,
		minimumDuration: 1,
		maximumDuration: 280,
	});
	expect(
		getLimits({...options, id: 'child', compositionDurationInFrames: 300}),
	).toMatchObject({
		minimumFrom: 0,
		maximumFrom: 70,
		minimumDuration: 1,
		maximumDuration: 90,
	});
	expect(
		getLimits({...options, id: 'parent', compositionDurationInFrames: Infinity})
			?.maximumFrom,
	).toBe(Infinity);
});

test('returns null for a track whose sequence is not mounted', () => {
	const sequences = [
		makeSequence({
			id: 'layer',
			parent: null,
			from: 0,
			duration: 30,
			runtimeValues: null,
		}),
	];

	expect(
		getLimits({
			id: 'layer',
			sequences,
			mountedSequences: [],
			nodePaths: {},
			compositionDurationInFrames: 300,
			movingSequenceIds: null,
			sourceProps: () => null,
		}),
	).toBeNull();
});

test('stops a clip at its neighbours in a <Track>', () => {
	const sequences = makeTrackWithClips([
		{id: 'a', from: 0, duration: 60},
		{id: 'b', from: 100, duration: 60},
		{id: 'c', from: 200, duration: 60},
	]);
	const options = {
		id: 'b',
		sequences,
		mountedSequences: sequences,
		nodePaths: {},
		compositionDurationInFrames: 300,
		sourceProps: () => null,
	};

	expect(getLimits({...options, movingSequenceIds: null})).toMatchObject({
		minimumFrom: 60,
		maximumFrom: 140,
		maximumDuration: 100,
	});
	expect(
		getLimits({...options, movingSequenceIds: new Set(['a', 'c'])}),
	).toMatchObject({
		minimumFrom: 0,
		maximumFrom: 240,
		maximumDuration: 200,
	});
});

test('includes the current value of a layer that is outside of its limits', () => {
	const overlapping = makeTrackWithClips([
		{id: 'a', from: 0, duration: 60},
		{id: 'b', from: 30, duration: 60},
	]);
	const options = {
		sequences: overlapping,
		mountedSequences: overlapping,
		nodePaths: {},
		compositionDurationInFrames: 300,
		movingSequenceIds: null,
		sourceProps: () => null,
	};

	expect(getLimits({...options, id: 'a'})).toMatchObject({
		minimumFrom: 0,
		maximumFrom: 0,
		minimumDuration: 1,
		maximumDuration: 60,
	});
	expect(getLimits({...options, id: 'b'})).toMatchObject({
		minimumFrom: 30,
		maximumFrom: 240,
	});

	const pastTheEnd = [
		makeSequence({
			id: 'layer',
			parent: null,
			from: 120,
			duration: 50,
			runtimeValues: null,
		}),
	];
	expect(
		getLimits({
			id: 'layer',
			sequences: pastTheEnd,
			mountedSequences: pastTheEnd,
			nodePaths: {},
			compositionDurationInFrames: 100,
			movingSequenceIds: null,
			sourceProps: () => null,
		}),
	).toMatchObject({
		minimumFrom: 0,
		maximumFrom: 120,
		minimumDuration: 1,
		maximumDuration: 50,
	});
});

test('prefers a static value in the source code over the mounted element', () => {
	const sequences = [
		makeSequence({
			id: 'layer',
			parent: null,
			from: 0,
			duration: 60,
			runtimeValues: {durationInFrames: 60},
		}),
	];
	const nodePath: SequencePropsSubscriptionKey = {
		absolutePath: '/src/Composition.tsx',
		effectKeys: [],
		nodePath: ['sequence', 'layer'],
		sequenceKeys: [],
		videoConfigValues: null,
	};
	const requested: (readonly string[])[] = [];
	const options = {
		id: 'layer',
		sequences,
		mountedSequences: sequences,
		compositionDurationInFrames: 300,
		movingSequenceIds: null,
	};

	expect(
		getLimits({
			...options,
			nodePaths: {layer: nodePath},
			sourceProps: (nodePathInfo, keys) => {
				expect(nodePathInfo.sequenceSubscriptionKey).toEqual(nodePath);
				requested.push(keys);
				return {
					durationInFrames: {
						status: 'static',
						codeValue: 40,
						keyframeDisplayOffsetAdjustment: null,
					},
				};
			},
		})?.maximumFrom,
	).toBe(260);
	expect(requested).toEqual([
		['durationInFrames', 'trimBefore', 'trimAfter', 'playbackRate', 'loop'],
	]);
	expect(
		getLimits({
			...options,
			nodePaths: {layer: nodePath},
			sourceProps: () => null,
		})?.maximumFrom,
	).toBe(240);
	expect(
		getLimits({
			...options,
			nodePaths: {},
			sourceProps: () => {
				throw new Error('A track without a node path has no source');
			},
		})?.maximumFrom,
	).toBe(240);
});

test('exposes the mounted sequences with their own timing', async () => {
	const controller = createEditorController();
	expect(controller.timeline.getSequences()).toEqual([]);

	const view = render(
		<Canvas controller={controller}>
			<Player
				component={() => (
					<Sequence name="Parent" from={20} durationInFrames={80} layout="none">
						<Sequence name="Child" from={5} durationInFrames={40} layout="none">
							<div />
						</Sequence>
					</Sequence>
				)}
				durationInFrames={100}
				compositionWidth={1920}
				compositionHeight={1080}
				fps={30}
				initialFrame={30}
				numberOfSharedAudioTags={0}
				initiallyMuted
				acknowledgeRemotionLicense
			/>
		</Canvas>,
	);

	await waitFor(() => {
		expect(
			controller.timeline
				.getSequences()
				.map(({displayName, from, duration}) => ({displayName, from, duration}))
				.sort((a, b) => a.displayName.localeCompare(b.displayName)),
		).toEqual([
			{displayName: 'Child', from: 5, duration: 40},
			{displayName: 'Parent', from: 20, duration: 80},
		]);
	});

	const tracks = controller.timeline.getSnapshot();
	const child = tracks.find((track) => track.sequence.displayName === 'Child')!;
	expect(child.sequence.from).toBe(25);
	expect(
		getEditorSequenceTimingLimits({
			track: child,
			tracks,
			sequences: controller.timeline.getSequences(),
			compositionDurationInFrames: 100,
			movingSequenceIds: null,
			getSequencePropStatuses: () => null,
			getMediaDurationInSeconds: () => null,
		}),
	).toMatchObject({
		minimumFrom: 0,
		maximumFrom: 40,
		minimumDuration: 1,
		maximumDuration: 75,
	});

	view.unmount();
	expect(controller.timeline.getSequences()).toEqual([]);
});
