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
	getCanvasLayerScale,
	getCanvasLayerScaleEdge,
	startCanvasLayerScaleDrag,
	type CanvasLayerScaleReason,
	type CanvasOutlineEdge,
	type EditorSequencePropChange,
} from '@remotion/sdk';
import {act, cleanup, render} from '@testing-library/react';
import React from 'react';
import {Interactive, Internals, Sequence} from 'remotion';

const key = 'style.scale';
const compositionDuration = 100;
const layerCount = 1000;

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
const edges: CanvasOutlineEdge[] = ['top', 'right', 'bottom', 'left'];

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
	// Far below the maximum of 100, where a linked scale loses its ratio (#14700).
	const factor = () => pick([integer(1, 30) / 10, integer(1, 300) / 100]);
	const scale = (axes: 1 | 2 | 3) =>
		new Array(axes).fill(true).map(factor).join(' ');

	const elements = [
		{tagName: 'Interactive.Div', layout: null},
		{tagName: 'Sequence', layout: null},
		{tagName: 'Sequence', layout: 'none'},
		{tagName: 'Custom', layout: null},
	];

	return new Array(layerCount).fill(true).map((_, index) => {
		const {tagName, layout} = pick(elements);
		let frame = integer(0, compositionDuration - 1);
		const getKeyframes = () => {
			const frames = [integer(0, 20), integer(21, 50), integer(51, 90)].slice(
				0,
				integer(2, 3),
			);
			const axes = pick([1, 1, 2, 3] as const);
			const asNumber = axes === 1 && random() < 0.5;
			const options = [
				pick([null, "extrapolateLeft: 'clamp'"]),
				pick([null, "extrapolateRight: 'clamp'"]),
				pick([null, "outputType: 'scale'"]),
			].filter((option) => option !== null);
			const offset = pick([0, 0, 10]);
			// Half of the drags replace a keyframe instead of adding one.
			if (random() < 0.5) {
				frame =
					pick(
						frames.filter(
							(keyframe) => keyframe + offset < compositionDuration,
						),
					) + offset;
			}

			return `interpolate(${offset === 0 ? 'frame' : `frame - ${offset}`}, [${frames.join(
				', ',
			)}], [${frames
				.map(() => (asNumber ? factor() : `'${scale(axes)}'`))
				.join(', ')}]${options.length ? `, {${options.join(', ')}}` : ''})`;
		};

		const value = pick([
			() => null,
			() => '1',
			() => String(factor()),
			() => `'${scale(1)}'`,
			() => `'${scale(2)}'`,
			() => `'${scale(3)}'`,
			() => 'getScale()',
			() => `\`\${frame / 50} 1\``,
			getKeyframes,
			getKeyframes,
			getKeyframes,
		])();
		const style =
			value === null
				? ''
				: random() < 0.5
					? `style={{opacity: 0.5, scale: ${value}}}`
					: `style={{scale: ${value}}}`;
		const width = integer(20, 400);
		const height = integer(20, 400);
		return {
			name: `Layer ${index}`,
			tagName,
			layout,
			frame,
			edge: pick(edges),
			points: [
				{x: 0, y: 0},
				{x: width, y: 0},
				{x: width, y: height},
				{x: 0, y: height},
			] as const,
			linked: pick([null, true, false]),
			deltaX: pick([0, integer(-150, 150), integer(-900, 900) / 7]),
			deltaY: pick([0, integer(-150, 150), integer(-900, 900) / 7]),
			source: `import {Interactive, interpolate, Sequence, useCurrentFrame} from 'remotion';
import {Custom} from './Custom';
import {getScale} from './get-scale';
export const Layer = () => {
	const frame = useCurrentFrame();
	return (
		<div>
			<${tagName} ${layout === null ? '' : `layout="${layout}"`} ${style} />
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

test('the codemods write every scale that getCanvasLayerScale() allows', () => {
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
										sequenceKeys: [key],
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

	const written = {static: 0, keyframe: 0, unchanged: 0};
	const refused = new Map<CanvasLayerScaleReason, number>();
	const failures: unknown[] = [];
	for (const {
		name,
		source,
		frame,
		edge,
		points,
		linked,
		deltaX,
		deltaY,
	} of layers) {
		const layer = controller.layers
			.getSnapshot()
			.find(({sequence}) => sequence.displayName === name)!;
		const node = nodes.get(name)!;
		const videoConfig = layer.sequence.controls!.videoConfigValues ?? undefined;
		const getStatus = (current: typeof project) =>
			Internals.evaluateSourcePropStatuses(
				getNodeProps({project: current, node, keys: [key]}).props,
				videoConfig ?? null,
			)[key];
		const scale = getCanvasLayerScale({
			layers: [layer],
			frame,
			getSequencePropStatuses: () =>
				getNodeProps({project, node, keys: [key]}).props,
			getOptimisticValues: null,
			getLinked: linked === null ? null : () => linked,
		});
		const [reason] = scale.reasons;
		if (reason !== null) {
			refused.set(reason, (refused.get(reason) ?? 0) + 1);
			continue;
		}

		// The drag that an application starts, with a pointer that is moved and released.
		let changes: readonly EditorSequencePropChange[] = [];
		startCanvasLayerScaleDrag({
			event: {
				button: 0,
				pointerId: 1,
				clientX: 0,
				clientY: 0,
				shiftKey: false,
				metaKey: false,
				ctrlKey: false,
				preventDefault: () => undefined,
				stopPropagation: () => undefined,
			},
			captureTarget: document.createElement('div'),
			edge: getCanvasLayerScaleEdge({points, edge})!,
			selected: true,
			containsSelection: false,
			onSelect: () => undefined,
			getScale: () => scale,
			optimisticValues: {set: () => undefined, clear: () => undefined},
			onDragStart: null,
			onDragEnd: (end) => {
				changes = end.changes;
			},
		});
		for (const [type, init] of [
			['pointermove', {buttons: 1, clientX: deltaX, clientY: deltaY}],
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

		const [change] = changes;
		written[change.type]++;
		try {
			const before = getStatus(project);
			const result =
				change.type === 'static'
					? updateMultipleNodeProps({
							project,
							changes: [
								{
									node,
									updates: [
										{
											key: change.key,
											value: change.value,
											defaultValue: change.defaultValue,
										},
									],
									schema: change.schema,
									videoConfig,
								},
							],
						})
					: updateNodeKeyframes({
							project,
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
						});
			const after = getStatus(applyCodemodChanges(project, result.changes));
			const expected =
				change.type === 'static'
					? // A value that is the default is removed from the source.
						change.value === change.defaultValue
						? undefined
						: change.value
					: before.status === 'keyframed'
						? [
								...before.keyframes.filter(
									(keyframe) => keyframe.frame !== change.frame,
								),
								{frame: change.frame, value: change.value},
							]
								.map((keyframe) => [Number(keyframe.frame), keyframe.value])
								.sort(([a], [b]) => Number(a) - Number(b))
						: before.status;
			const actual =
				after.status === 'static'
					? after.codeValue
					: after.status === 'keyframed'
						? after.keyframes.map((keyframe) => [
								Number(keyframe.frame),
								keyframe.value,
							])
						: after.status;
			if (!Bun.deepEquals(actual, expected)) {
				failures.push({source, frame, change, expected, actual});
			}
		} catch (error) {
			failures.push({source, frame, change, error: String(error)});
		}
	}

	expect(failures).toEqual([]);
	expect(written.static).toBeGreaterThan(100);
	expect(written.keyframe).toBeGreaterThan(100);
	expect(written.unchanged).toBeGreaterThan(10);
	expect([...refused.keys()].sort()).toEqual(['computed', 'no-scale-prop']);
}, 60_000);
