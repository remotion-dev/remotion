import {afterAll, expect, test} from 'bun:test';
import {
	applyCodemodChanges,
	getNodeProps,
	getNodes,
	updateMultipleNodeProps,
	updateNodeKeyframes,
	type NodeReference,
} from '@remotion/codemods';
import {Player} from '@remotion/player';
import {
	Canvas,
	createEditorController,
	getCanvasLayerCrop,
	startCanvasLayerCropDrag,
	type CanvasLayerCropHandle,
	type CanvasLayerCropReason,
	type EditorSequencePropChange,
} from '@remotion/sdk';
import {act, cleanup, render} from '@testing-library/react';
import React from 'react';
import {Interactive, Internals, Sequence} from 'remotion';

const cropKeys = ['cropLeft', 'cropRight', 'cropTop', 'cropBottom'];
const originKey = 'style.transformOrigin';
const keys = [...cropKeys, originKey];
const compositionDuration = 100;
const layerCount = 1000;
const handles: CanvasLayerCropHandle[] = [
	'top-left',
	'top-right',
	'bottom-left',
	'bottom-right',
	'top',
	'right',
	'bottom',
	'left',
];

const Custom = Interactive.create({
	Component: ({style}: {readonly style?: React.CSSProperties}) => (
		<div style={style} />
	),
	componentName: 'Custom',
	schema: Interactive.baseSchema,
});
const components: Record<string, React.ElementType> = {
	'Interactive.Div': Interactive.Div,
	Sequence,
	Custom,
};

const generateLayers = (seed: number) => {
	let state = seed;
	const random = () => {
		state = (state * 1664525 + 1013904223) % 2 ** 32;
		return state / 2 ** 32;
	};

	const integer = (min: number, max: number) =>
		min + Math.floor(random() * (max - min + 1));
	const pick = <T,>(values: readonly T[]): T =>
		values[integer(0, values.length - 1)];
	const cropValue = () =>
		pick([0, integer(0, 40) / 100, integer(0, 4000) / 10000]);

	const elements = [
		{tagName: 'Interactive.Div', layout: null},
		{tagName: 'Sequence', layout: null},
		{tagName: 'Sequence', layout: 'none'},
		{tagName: 'Custom', layout: null},
	];

	return new Array(layerCount).fill(true).map((_, index) => {
		const {tagName, layout} = pick(elements);
		let frame = integer(0, compositionDuration - 1);
		// Left out: keyframed crop props of one layer with different shifts of
		// `frame`. A drag places all keyframes with the shift of the first
		// animated prop. Covered by
		// https://github.com/remotion-dev/remotion/issues/ISSUE-B2
		const offset = pick([0, 0, 10]);
		const frames = [integer(0, 20), integer(21, 50), integer(51, 90)].slice(
			0,
			integer(2, 3),
		);
		if (random() < 0.5) {
			frame =
				pick(
					frames.filter((keyframe) => keyframe + offset < compositionDuration),
				) + offset;
		}

		const options = [
			pick([null, "extrapolateLeft: 'clamp'"]),
			pick([null, "extrapolateRight: 'clamp'"]),
		].filter((option) => option !== null);
		const getKeyframes = () =>
			`interpolate(${offset === 0 ? 'frame' : `frame - ${offset}`}, [${frames.join(
				', ',
			)}], [${frames.map(() => cropValue()).join(', ')}]${
				options.length ? `, {${options.join(', ')}}` : ''
			})`;
		const crops = cropKeys.flatMap((key) => {
			const value = pick([
				() => null,
				() => null,
				() => `${cropValue()}`,
				() => `${cropValue()}`,
				getKeyframes,
				() => (random() < 0.2 ? 'getCrop()' : null),
			])();
			return value === null ? [] : [`${key}={${value}}`];
		});
		const origin = pick([
			null,
			null,
			"'50% 50%'",
			"'0% 100%'",
			"'left top'",
			"'25% 50% 10px'",
			'getOrigin()',
		]);
		const style = origin === null ? '' : `style={{transformOrigin: ${origin}}}`;
		return {
			name: `Layer ${index}`,
			tagName,
			layout,
			frame,
			handle: pick(handles),
			end: [integer(-20, 120) / 100, integer(-20, 120) / 100] as const,
			dimensions: {
				width: pick([100, 150, 200, 333]),
				height: pick([80, 100, 150]),
			},
			source: `import {Interactive, interpolate, Sequence, useCurrentFrame} from 'remotion';
import {Custom} from './Custom';
import {getCrop, getOrigin} from './get-values';
export const Layer = () => {
	const frame = useCurrentFrame();
	return (
		<div>
			<${tagName} ${layout === null ? '' : `layout="${layout}"`} ${crops.join(' ')} ${style} />
		</div>
	);
};
`,
		};
	});
};

const originalIsPlayer = Object.getOwnPropertyDescriptor(
	window,
	'remotion_isPlayer',
);

afterAll(() => {
	cleanup();
	if (originalIsPlayer) {
		Object.defineProperty(window, 'remotion_isPlayer', originalIsPlayer);
	} else {
		Reflect.deleteProperty(window, 'remotion_isPlayer');
	}
});

test('the codemods write every crop that getCanvasLayerCrop() allows', () => {
	const layers = generateLayers(1);
	const controller = createEditorController();
	const Composition = () =>
		layers.map(({name, tagName, layout}) =>
			React.createElement(components[tagName], {
				key: name,
				name,
				...(layout === null ? {} : {layout}),
			}),
		);
	render(
		<Canvas controller={controller}>
			<Player
				component={Composition}
				durationInFrames={compositionDuration}
				compositionWidth={100}
				compositionHeight={100}
				fps={30}
				numberOfSharedAudioTags={0}
				initiallyMuted
				acknowledgeRemotionLicense
			/>
		</Canvas>,
	);

	const project = {
		rootDir: '/',
		files: Object.fromEntries(
			layers.map(({name, source}) => [`/${name}.tsx`, source]),
		),
	};
	const nodes = new Map<string, NodeReference>(
		layers.map(({name}) => [
			name,
			getNodes({project, filePath: `/${name}.tsx`}).at(-1)!,
		]),
	);
	act(() => {
		controller.setSequenceNodePaths(
			Object.fromEntries(
				controller.layers.getSnapshot().flatMap(({sequence}) => {
					const node = nodes.get(sequence.displayName);
					return node && sequence.controls
						? [
								[
									sequence.controls.overrideId,
									{
										absolutePath: node.filePath,
										nodePath: node.nodePath,
										sequenceKeys: keys,
										effectKeys: [],
										videoConfigValues: sequence.controls.videoConfigValues,
									},
								],
							]
						: [];
				}),
			),
		);
	});

	const written = {static: 0, keyframe: 0, origin: 0, unchanged: 0};
	const refused = new Map<CanvasLayerCropReason, number>();
	const failures: unknown[] = [];
	for (const {name, source, frame, handle, end, dimensions} of layers) {
		const layer = controller.layers
			.getSnapshot()
			.find(({sequence}) => sequence.displayName === name)!;
		const node = nodes.get(name)!;
		const videoConfig = layer.sequence.controls!.videoConfigValues ?? undefined;
		const getStatuses = (current: typeof project) =>
			Internals.evaluateSourcePropStatuses(
				getNodeProps({project: current, node, keys}).props,
				videoConfig ?? null,
			);
		const crop = getCanvasLayerCrop({
			layer,
			frame,
			// Left out: a selected keyframe at another frame than `frame`. The drag
			// reads the crop at `frame` but writes it at `keyframeFrame`. Covered by
			// https://github.com/remotion-dev/remotion/issues/ISSUE-B1
			keyframeFrame: null,
			getSequencePropStatuses: (_, requested) =>
				getNodeProps({project, node, keys: [...requested]}).props,
			getOptimisticValues: null,
		});
		if (crop.reason !== null) {
			refused.set(crop.reason, (refused.get(crop.reason) ?? 0) + 1);
			continue;
		}

		const {width, height} = dimensions;
		let changes: readonly EditorSequencePropChange[] = [];
		startCanvasLayerCropDrag({
			event: {
				button: 0,
				pointerId: 1,
				clientX: width / 2,
				clientY: height / 2,
				preventDefault: () => undefined,
				stopPropagation: () => undefined,
			},
			captureTarget: document.createElement('div'),
			handle,
			points: [
				{x: 0, y: 0},
				{x: width, y: 0},
				{x: width, y: height},
				{x: 0, y: height},
			],
			dimensions,
			pointsOrigin: {x: 0, y: 0},
			getCrop: () => crop,
			optimisticValues: {set: () => undefined, clear: () => undefined},
			onDragStart: null,
			onDragEnd: (result) => {
				changes = result.changes;
			},
		});
		for (const [type, init] of [
			[
				'pointermove',
				{buttons: 1, clientX: end[0] * width, clientY: end[1] * height},
			],
			['pointerup', {buttons: 0}],
		] as const) {
			window.dispatchEvent(
				Object.assign(new Event(type, {cancelable: true}), {
					pointerId: 1,
					...init,
				}),
			);
		}

		if (changes.length === 0) {
			written.unchanged++;
			continue;
		}

		try {
			const before = getStatuses(project);
			const staticChanges = changes.filter(
				(change) => change.type === 'static',
			);
			let current = project;
			if (staticChanges.length > 0) {
				current = applyCodemodChanges(
					current,
					updateMultipleNodeProps({
						project: current,
						changes: [
							{
								node,
								updates: staticChanges.map((change) => ({
									key: change.key,
									value: change.value,
									defaultValue: change.defaultValue,
								})),
								schema: staticChanges[0].schema,
								videoConfig,
							},
						],
					}).changes,
				);
			}

			for (const change of changes) {
				if (change.type === 'keyframe') {
					current = applyCodemodChanges(
						current,
						updateNodeKeyframes({
							project: current,
							node,
							updates: [
								{
									key: change.key,
									operation: {
										type: 'add',
										frame: change.frame,
										value: change.value,
									},
								},
							],
							schema: change.schema,
							videoConfig,
						}).changes,
					);
				}
			}

			const after = getStatuses(current);
			for (const change of changes) {
				if (change.key === originKey) {
					written.origin++;
				} else {
					written[change.type]++;
				}

				const previous = before[change.key];
				const expected =
					change.type === 'static'
						? change.value === change.defaultValue
							? undefined
							: change.value
						: previous.status === 'keyframed'
							? [
									...previous.keyframes.filter(
										(keyframe) => keyframe.frame !== change.frame,
									),
									{frame: change.frame, value: change.value},
								]
									.map((keyframe) => [Number(keyframe.frame), keyframe.value])
									.sort(([a], [b]) => Number(a) - Number(b))
							: previous.status;
				const status = after[change.key];
				const actual =
					status.status === 'static'
						? status.codeValue
						: status.status === 'keyframed'
							? status.keyframes.map((keyframe) => [
									Number(keyframe.frame),
									keyframe.value,
								])
							: status.status;
				if (!Bun.deepEquals(actual, expected)) {
					failures.push({source, frame, change, expected, actual});
				}
			}
		} catch (error) {
			failures.push({source, frame, changes, error: String(error)});
		}
	}

	expect(failures).toEqual([]);
	expect(written.static).toBeGreaterThan(100);
	expect(written.keyframe).toBeGreaterThan(100);
	expect(written.origin).toBeGreaterThan(50);
	expect(written.unchanged).toBeGreaterThan(5);
	expect([...refused.keys()].sort()).toEqual(['computed', 'no-crop-prop']);
}, 60_000);
