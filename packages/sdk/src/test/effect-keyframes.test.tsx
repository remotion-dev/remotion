import {afterEach, expect, test} from 'bun:test';
import {Player} from '@remotion/player';
import {act, cleanup, render, waitFor} from '@testing-library/react';
import React, {useContext} from 'react';
import type {
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
} from 'remotion';
import {Internals} from 'remotion';
import type {EditorOptimisticValuesSetOptions} from '../editor-controller';
import {
	Canvas,
	connectEditorController,
	createEditorController,
	getEditorKeyframeEasingChange,
	getEditorKeyframeSettings,
	getEditorKeyframeSettingsChange,
	getEditorKeyframeToggle,
	getEditorKeyframeValueChange,
	startTimelineKeyframeDrag,
	type EditorKeyframeChange,
	type SequenceNodePathInfo,
} from '../index';

afterEach(() => {
	cleanup();
});

const makeNodePathInfo = (node: number): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: {
		absolutePath: '/video.tsx',
		nodePath: ['body', node],
		sequenceKeys: [],
		effectKeys: [],
		videoConfigValues: null,
	},
	auxiliaryKeys: [],
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
});

const makeStatus = (
	values: readonly [number, number],
): CanUpdateSequencePropStatusKeyframed => ({
	status: 'keyframed',
	keyframeSyntax: 'expression',
	interpolationFunction: 'interpolate',
	keyframeDisplayOffsetAdjustment: null,
	keyframes: [
		{frame: 10, value: values[0]},
		{frame: 20, value: values[1]},
	],
	easing: [{type: 'linear'}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
	outputType: null,
});

test.each([
	{name: 'in the document of the canvas', isolated: false},
	{name: 'over a MessagePort', isolated: true},
])(
	'optimistic values of a prop and of two effects are kept apart and cleared together, $name',
	async ({isolated}) => {
		let overrides: React.ContextType<
			typeof Internals.VisualModeDragOverridesContext
		> | null = null;
		const Composition: React.FC = () => {
			overrides = useContext(Internals.VisualModeDragOverridesContext);
			return null;
		};

		const preview = createEditorController();
		const editor = isolated ? createEditorController() : preview;
		const connections: {readonly disconnect: () => void}[] = [];
		const ports: MessagePort[] = [];
		if (isolated) {
			const {port1, port2} = new MessageChannel();
			ports.push(port1, port2);
			connections.push(
				connectEditorController({
					controller: editor,
					port: port1,
					side: 'editor',
				}),
				connectEditorController({
					controller: preview,
					port: port2,
					side: 'preview',
				}),
			);
		}

		const readNode = (node: number) => {
			const {sequenceSubscriptionKey} = makeNodePathInfo(node);
			return [
				overrides!.getDragOverrides(sequenceSubscriptionKey),
				overrides!.getEffectDragOverrides(sequenceSubscriptionKey, 0),
				overrides!.getEffectDragOverrides(sequenceSubscriptionKey, 1),
			];
		};

		try {
			render(
				<Canvas controller={preview}>
					<Player
						component={Composition}
						durationInFrames={100}
						compositionWidth={100}
						compositionHeight={100}
						fps={30}
						numberOfSharedAudioTags={0}
						initiallyMuted
						acknowledgeRemotionLicense
					/>
				</Canvas>,
			);
			await waitFor(() => expect(overrides).not.toBeNull());

			const set = (
				options: Omit<EditorOptimisticValuesSetOptions, 'nodePathInfo'> & {
					readonly node: number;
				},
			) => {
				const {node, ...value} = options;
				editor.optimisticValues.set(
					structuredClone({...value, nodePathInfo: makeNodePathInfo(node)}),
				);
			};

			const key = 'amount';
			const prop = {type: 'static', value: 1} as const;
			const firstEffect = {type: 'static', value: 2} as const;
			const secondEffect = {
				type: 'keyframed',
				status: makeStatus([3, 4]),
			} as const;
			const otherNode = {type: 'static', value: 5} as const;
			act(() => {
				set({node: 0, effectIndex: null, key, value: prop});
				set({node: 0, effectIndex: 0, key, value: firstEffect});
				set({node: 0, effectIndex: 1, key, value: secondEffect});
				set({node: 1, effectIndex: 1, key, value: otherNode});
			});
			await waitFor(() =>
				expect(readNode(1)).toEqual([{}, {}, {amount: otherNode}]),
			);
			expect(readNode(0)).toEqual([
				{amount: prop},
				{amount: firstEffect},
				{amount: secondEffect},
			]);

			act(() => editor.optimisticValues.clear(makeNodePathInfo(0)));
			await waitFor(() => expect(readNode(0)).toEqual([{}, {}, {}]));
			expect(readNode(1)).toEqual([{}, {}, {amount: otherNode}]);
		} finally {
			for (const connection of connections) {
				connection.disconnect();
			}

			for (const port of ports) {
				port.close();
			}
		}
	},
);

test('changes of an effect parameter name the effect', () => {
	const schema = {
		amount: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema;
	const propStatus = makeStatus([3, 4]);
	const target = (effectIndex: number | null) => ({
		nodePathInfo: makeNodePathInfo(0),
		effectIndex,
		track: {keyframeDisplayOffset: 0, keyframePlaybackRate: 1},
		schema,
		key: 'amount',
		propStatus,
	});

	for (const effectIndex of [null, 0, 1]) {
		const field = target(effectIndex);
		const changes: (EditorKeyframeChange | null)[] = [
			getEditorKeyframeToggle({
				...field,
				optimisticValue: null,
				defaultValue: null,
				frame: 10,
				durationInFrames: 100,
			}).change,
			getEditorKeyframeToggle({
				...field,
				optimisticValue: null,
				defaultValue: null,
				frame: 15,
				durationInFrames: 100,
			}).change,
			getEditorKeyframeValueChange({...field, sourceFrame: 10, value: 7}),
			((result) => (result.canEdit ? result.change : null))(
				getEditorKeyframeEasingChange({
					...field,
					segmentIndex: 0,
					easing: {type: 'linear'},
				}),
			),
			getEditorKeyframeSettingsChange({
				...field,
				settings: getEditorKeyframeSettings(propStatus),
			}),
		];
		expect(
			changes.map((change) => [change?.operation.type, change?.effectIndex]),
		).toEqual([
			['remove', effectIndex],
			['add', effectIndex],
			['add', effectIndex],
			['easing', effectIndex],
			['settings', effectIndex],
		]);
	}

	const previewed: EditorOptimisticValuesSetOptions[] = [];
	const reported: EditorKeyframeChange[] = [];
	const keyframes = [
		['controls', 'amount'],
		['effects', '0', 'amount'],
		['effects', '1', 'amount'],
	].map((auxiliaryKeys) => ({
		type: 'keyframe' as const,
		nodePathInfo: {...makeNodePathInfo(0), auxiliaryKeys},
		frame: 10,
	}));
	startTimelineKeyframeDrag({
		event: Object.assign(new MouseEvent('pointerdown'), {pointerId: 1}),
		captureTarget: document.createElement('div'),
		item: keyframes[0],
		getSelectedItems: () => keyframes,
		onSelect: () => undefined,
		getKeyframeProp: ({nodePathInfo: {auxiliaryKeys}}) =>
			target(auxiliaryKeys[0] === 'effects' ? Number(auxiliaryKeys[1]) : null),
		timelineWidth: 1000,
		durationInFrames: 100,
		optimisticValues: {
			set: (options) => previewed.push(options),
			clear: () => undefined,
		},
		onDragStart: null,
		onDragMove: null,
		onDragEnd: ({changes}) => reported.push(...changes),
	});
	window.dispatchEvent(
		new PointerEvent('pointermove', {pointerId: 1, buttons: 1, clientX: 50}),
	);
	window.dispatchEvent(
		new PointerEvent('pointerup', {pointerId: 1, buttons: 0, clientX: 50}),
	);
	expect(previewed.map(({effectIndex}) => effectIndex)).toEqual([null, 0, 1]);
	expect(
		reported.map(({effectIndex, operation}) => [effectIndex, operation]),
	).toEqual(
		[null, 0, 1].map((effectIndex) => [
			effectIndex,
			{type: 'move', moves: [{fromFrame: 10, toFrame: 15}]},
		]),
	);
	expect(structuredClone(reported)).toEqual(reported);
});
