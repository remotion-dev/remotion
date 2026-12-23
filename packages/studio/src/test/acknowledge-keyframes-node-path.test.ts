import {afterEach, expect, test} from 'bun:test';
import type {SequenceNodePathMutation} from '@remotion/studio-shared';
import type {DragOverrideValue, SequencePropsSubscriptionKey} from 'remotion';
import {Internals} from 'remotion';
import {createCanvasDragPreview} from '../components/canvas-drag-preview';
import {
	queueSequenceNodePathMutation,
	takePendingSequenceNodePathMutations,
} from '../helpers/sequence-node-path-mutations';

afterEach(() => {
	takePendingSequenceNodePathMutations();
});

const absolutePath = '/project/src/Layers.tsx';
const before: SequencePropsSubscriptionKey = {
	absolutePath,
	nodePath: ['program', 'body', 1, 'declarations', 0, 'init', 'body'],
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
};
const after: SequencePropsSubscriptionKey = {
	...before,
	nodePath: [
		'program',
		'body',
		1,
		'declarations',
		0,
		'init',
		'body',
		'body',
		1,
		'argument',
	],
};
// Adding a keyframe made the component call useCurrentFrame(), which moved the layer.
const addedFrameHook: SequenceNodePathMutation = {
	mutationId: 'added-frame-hook',
	timelineSelection: null,
	files: [
		{
			absolutePath,
			remappings: [{oldNodePath: before.nodePath, newNodePath: after.nodePath}],
		},
	],
};

const previewOpacity = () => {
	const overrides = new Map<
		string,
		Readonly<Record<string, DragOverrideValue>>
	>();
	const updateDragOverrides = (
		nodePath: SequencePropsSubscriptionKey,
		update: (
			current: Readonly<Record<string, DragOverrideValue>>,
		) => Readonly<Record<string, DragOverrideValue>>,
	) => {
		const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
		overrides.set(key, update(overrides.get(key) ?? {}));
	};

	const preview = createCanvasDragPreview({
		updateDragOverrides,
		setPropStatuses: () => undefined,
		setPropStatusesBatch: null,
		getPropStatuses: () => undefined,
	});
	preview.setDragOverrides(
		before,
		'opacity',
		Internals.makeStaticDragOverride(0.2),
	);
	expect(
		overrides.get(Internals.makeSequencePropsSubscriptionKey(before)),
	).toHaveProperty('opacity');

	return {
		preview,
		getOverrides: () =>
			overrides.get(Internals.makeSequencePropsSubscriptionKey(before)),
	};
};

const result = {
	nodePath: after,
	effectIndex: null,
	props: {
		opacity: {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: 0.2,
		},
	},
	sourceVersion: null,
} as const;

test('the edit that moved the layer retires its preview before Fast Refresh', () => {
	const {preview, getOverrides} = previewOpacity();
	preview.acknowledgeKeyframes([result], addedFrameHook);
	expect(getOverrides()).not.toHaveProperty('opacity');
});

test('a later edit retires its preview while an earlier move waits for Fast Refresh', () => {
	queueSequenceNodePathMutation(addedFrameHook);
	const {preview, getOverrides} = previewOpacity();
	// The request was rebased to the moved layer, and this edit kept the path.
	preview.acknowledgeKeyframes([result], null);
	expect(getOverrides()).not.toHaveProperty('opacity');
});
