import {afterEach, expect, test} from 'bun:test';
import type {
	CanUpdateSequencePropsResponse,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import {
	createCanvasDragPreview,
	reconcileCanvasDragPreviewStatuses,
} from '../components/canvas-drag-preview';
import {saveSequencePropsWithResult} from '../components/Timeline/save-sequence-prop';
import {makeBrowserStudioOperations} from './make-browser-studio-operations';

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
	globalThis,
	'window',
);

afterEach(() => {
	if (originalWindowDescriptor) {
		Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
		return;
	}

	Reflect.deleteProperty(globalThis, 'window');
});

const nodePath: SequencePropsSubscriptionKey = {
	absolutePath: '/project/src/Layers.tsx',
	nodePath: ['program', 'body', 0],
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
};
const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
const schema = {
	volume: {type: 'number', default: 1, hiddenFromList: false},
	shape: {
		type: 'enum',
		default: 'circle',
		description: 'Shape',
		variants: {
			circle: {
				radius: {type: 'number', default: 40, hiddenFromList: false},
			},
			square: {
				side: {type: 'number', default: 80, hiddenFromList: false},
			},
		},
	},
} satisfies InteractivitySchema;
const volume = {
	status: 'static',
	keyframeDisplayOffsetAdjustment: null,
	codeValue: 0.5,
} as const;
const circle = {
	status: 'static',
	keyframeDisplayOffsetAdjustment: null,
	codeValue: 'circle',
} as const;
const initial: CanUpdateSequencePropsResponse = {
	canUpdate: true,
	props: {
		volume,
		shape: circle,
		radius: {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: 20,
		},
	},
	effects: [],
	effectsSource: 'editable',
	durationDependentKeyframes: null,
};

const startFailingShapeSave = () => {
	Object.defineProperty(globalThis, 'window', {
		configurable: true,
		value: {
			remotion_browserStudio: makeBrowserStudioOperations({
				saveSequenceProps: () =>
					Promise.reject(new Error('EACCES: permission denied')),
			}),
		},
	});

	const updateDragOverrides = () => undefined;
	const statuses = new Map<string, CanUpdateSequencePropsResponse>([
		[key, initial],
	]);
	const preview = createCanvasDragPreview({
		updateDragOverrides,
		setPropStatuses: (path, update) => {
			const statusKey = Internals.makeSequencePropsSubscriptionKey(path);
			const previous = statuses.get(statusKey);
			if (previous) statuses.set(statusKey, update(previous));
		},
		setPropStatusesBatch: null,
		getPropStatuses: (path) =>
			statuses.get(Internals.makeSequencePropsSubscriptionKey(path)),
	});

	preview.setDragOverrides(
		nodePath,
		'shape',
		Internals.makeStaticDragOverride('square'),
	);
	const save = saveSequencePropsWithResult({
		effectChanges: null,
		addedKeyframes: null,
		movedKeyframes: null,
		changes: [
			{
				fileName: 'src/Layers.tsx',
				nodePath,
				fieldKey: 'shape',
				value: 'square',
				defaultValue: '"circle"',
				schema,
			},
		],
		setPropStatuses: preview.setPropStatuses,
		clientId: 'test',
		actionLabel: 'Update Shape',
	});
	const optimistic = statuses.get(key);
	expect(optimistic?.canUpdate && Object.keys(optimistic.props).sort()).toEqual(
		['shape', 'volume'],
	);

	return {preview, save, statuses, updateDragOverrides};
};

test('a failed enum save brings back the fields of the previous variant', async () => {
	const {preview, save, statuses} = startFailingShapeSave();

	await expect(save).rejects.toThrow('EACCES');
	preview.fail();

	expect(statuses.get(key)).toEqual(initial);
});

test('a failed enum save does not bring back fields removed from the file in the meantime', async () => {
	const {preview, save, statuses, updateDragOverrides} =
		startFailingShapeSave();

	const withoutRadius: CanUpdateSequencePropsResponse = {
		...initial,
		props: {volume, shape: circle},
	};
	statuses.set(
		key,
		reconcileCanvasDragPreviewStatuses(
			updateDragOverrides,
			nodePath,
			withoutRadius,
		),
	);

	await expect(save).rejects.toThrow('EACCES');
	preview.fail();

	expect(statuses.get(key)).toEqual(withoutRadius);
});
