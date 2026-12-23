import type {InteractivitySchema, SequenceNodePath, TSequence} from 'remotion';
import type {EditorLayer, SequenceNodePathInfo} from '../index';

export const makeNodePathInfo = ({
	nodePath,
	absolutePath = '/project/src/Comp.tsx',
	count = 1,
}: {
	nodePath: SequenceNodePath;
	absolutePath?: string;
	count?: number;
}): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: {
		absolutePath,
		nodePath,
		sequenceKeys: ['from', 'durationInFrames'],
		effectKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys: [],
	index: 0,
	numberOfSequencesWithThisNodePath: count,
	supportsEffects: true,
});

export const makeLayer = ({
	id,
	nodePathInfo,
	parent = null,
	effects = 0,
	componentIdentity = null,
	durationInFrames = 30,
	hasControls = true,
}: {
	id: string;
	nodePathInfo: SequenceNodePathInfo | null;
	parent?: string | null;
	effects?: number;
	componentIdentity?: string | null;
	durationInFrames?: number;
	hasControls?: boolean;
}): EditorLayer => {
	const effectDefinitions: readonly {readonly schema: InteractivitySchema}[] =
		new Array(effects).fill(null).map(() => ({schema: {}}));
	const sequence = {
		controls: hasControls
			? {
					schema: {},
					runtimeValues: {
						getSnapshot: () => ({durationInFrames}),
						subscribe: () => () => undefined,
					},
					videoConfigValues: null,
					overrideId: id,
					supportsEffects: true,
					componentIdentity,
					componentName: '<Sequence>',
				}
			: null,
		displayName: id,
		documentationLink: null,
		duration: durationInFrames,
		effects: effectDefinitions as TSequence['effects'],
		effectRuntimeValues: null,
		from: 0,
		sequencePlaybackRate: 1,
		playbackRateCurve: null,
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
	} as TSequence;
	return {
		sequence: {...sequence, loopDisplay: undefined, timelineClock: null},
		depth: 0,
		nodePathInfo,
		keyframeDisplayOffset: 0,
		keyframePlaybackRate: 1,
		sequenceFrameOffset: 0,
		cascadedStart: 0,
		localStart: 0,
		parentVisibleStart: 0,
		parentVisibleEnd: null,
	};
};
