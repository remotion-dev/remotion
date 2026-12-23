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
// Mutation IDs are only queued once per session, so each test uses its own.
const addedFrameHook = (mutationId: string): SequenceNodePathMutation => ({
	mutationId,
	timelineSelection: null,
	files: [
		{
			absolutePath,
			remappings: [{oldNodePath: before.nodePath, newNodePath: after.nodePath}],
		},
	],
});

const previewOpacity = (layer: SequencePropsSubscriptionKey) => {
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
		layer,
		'opacity',
		Internals.makeStaticDragOverride(0.2),
	);
	expect(
		overrides.get(Internals.makeSequencePropsSubscriptionKey(layer)),
	).toHaveProperty('opacity');

	return {
		preview,
		getOverrides: () =>
			overrides.get(Internals.makeSequencePropsSubscriptionKey(layer)),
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
	const {preview, getOverrides} = previewOpacity(before);
	preview.acknowledgeKeyframes([result], addedFrameHook('moved-on-ack'));
	expect(getOverrides()).not.toHaveProperty('opacity');
});

test('a later edit retires its preview while an earlier move waits for Fast Refresh', () => {
	queueSequenceNodePathMutation(addedFrameHook('moved-earlier'));
	const {preview, getOverrides} = previewOpacity(before);
	// The request was rebased to the moved layer, and this edit kept the path.
	preview.acknowledgeKeyframes([result], null);
	expect(getOverrides()).not.toHaveProperty('opacity');
});

test('an edit whose move already went through Fast Refresh retires its preview', () => {
	const mutation = addedFrameHook('moved-and-refreshed');
	queueSequenceNodePathMutation(mutation);
	takePendingSequenceNodePathMutations();
	// Fast Refresh already moved the preview to the new path.
	const {preview, getOverrides} = previewOpacity(after);
	preview.acknowledgeKeyframes([result], mutation);
	expect(getOverrides()).not.toHaveProperty('opacity');
});

test('an edit queued after this one does not change where its preview is found', () => {
	const mutation = addedFrameHook('moved-before-sibling');
	queueSequenceNodePathMutation(mutation);
	// The next edit moved another layer to the path this layer now has.
	queueSequenceNodePathMutation({
		mutationId: 'moved-sibling',
		timelineSelection: null,
		files: [
			{
				absolutePath,
				remappings: [
					{
						oldNodePath: [...before.nodePath, 'body', 2, 'argument'],
						newNodePath: after.nodePath,
					},
				],
			},
		],
	});
	const {preview, getOverrides} = previewOpacity(before);
	preview.acknowledgeKeyframes([result], mutation);
	expect(getOverrides()).not.toHaveProperty('opacity');
});
