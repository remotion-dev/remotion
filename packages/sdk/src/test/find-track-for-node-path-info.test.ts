import {expect, test} from 'bun:test';
import type {SequencePropsSubscriptionKey, TSequence} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {findTrackForNodePathInfo} from '../find-track-for-node-path-info';

const makeNodePathWithEffectKeys = (
	id: string,
	effectKeys: string[][],
): SequencePropsSubscriptionKey => ({
	absolutePath: '/src/Composition.tsx',
	nodePath: [id],
	sequenceKeys: ['style.scale'],
	effectKeys,
	videoConfigValues: null,
});

const makeSequence = (id: string): TSequence => ({
	type: 'sequence',
	sequencePlaybackRate: 1,
	playbackRateCurve: null,
	from: 0,
	trimBefore: null,
	duration: 120,
	id,
	displayName: id,
	documentationLink: null,
	parent: null,
	showInTimeline: true,
	timelineOrder: 0,
	loopDisplay: undefined,
	getStack: () => null,
	marker: null,
	refForOutline: null,
	isInsideSeries: false,
	premountDisplay: null,
	postmountDisplay: null,
	controls: {
		schema: {},
		runtimeValues: {
			getSnapshot: () => ({}),
			subscribe: () => () => undefined,
		},
		videoConfigValues: null,
		overrideId: id,
		supportsEffects: false,
		componentIdentity: null,
		componentName: '<Sequence>',
	},
	effects: [],
	effectRuntimeValues: null,
	frozenFrame: null,
});

test('track lookup survives effect key changes', () => {
	const calculate = createTimelineCalculator();
	const sequences = [makeSequence('sequence')];
	const currentNodePath = makeNodePathWithEffectKeys('sequence', [
		['blur'],
		['noise'],
	]);
	const staleNodePath = makeNodePathWithEffectKeys('sequence', [['blur']]);

	const track = findTrackForNodePathInfo({
		tracks: calculate({
			sequences,
			overrideIdsToNodePaths: {
				sequence: currentNodePath,
			},
		}).tracks,
		nodePathInfo: {
			sequenceSubscriptionKey: staleNodePath,
			auxiliaryKeys: [],
			index: 0,
			numberOfSequencesWithThisNodePath: 1,
			supportsEffects: true,
		},
	});

	expect(track?.nodePathInfo?.sequenceSubscriptionKey).toEqual(currentNodePath);
});
