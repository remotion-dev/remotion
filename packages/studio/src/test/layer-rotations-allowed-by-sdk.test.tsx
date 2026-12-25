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
	getCanvasLayerRotation,
	startCanvasLayerRotationDrag,
	type CanvasLayerRotationReason,
	type EditorSequencePropChange,
} from '@remotion/sdk';
import {act, cleanup, render} from '@testing-library/react';
import React from 'react';
import {Interactive, Internals, Sequence} from 'remotion';

const key = 'style.rotate';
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
	const angle = () =>
		pick([`${integer(-360, 360)}deg`, `${integer(-3600, 3600) / 10}deg`]);
	const rotation = () =>
		pick([angle, angle, () => `x ${angle()}`, () => `0 1 0 ${angle()}`])();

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
			const options = [
				pick([null, "extrapolateLeft: 'clamp'"]),
				pick([null, "extrapolateRight: 'clamp'"]),
			].filter((option) => option !== null);
			const offset = pick([0, 0, 10]);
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
			)}], [${frames.map(() => `'${angle()}'`).join(', ')}]${
				options.length ? `, {${options.join(', ')}}` : ''
			})`;
		};

		const value = pick([
			() => null,
			() => "'0deg'",
			() => `'${rotation()}'`,
			() => `'${rotation()}'`,
			() => "'0.25turn'",
			() => 'getRotation()',
			() => `\`\${frame}deg\``,
			getKeyframes,
			getKeyframes,
			getKeyframes,
		])();
		const others = [
			pick([null, "transformOrigin: '0% 100%'", "transformOrigin: 'left top'"]),
			pick([null, null, null, "translate: '0px 0px 10px'"]),
			pick([null, null, null, "scale: '1 1 2'"]),
		].filter((other) => other !== null);
		const props = [...others, ...(value === null ? [] : [`rotate: ${value}`])];
		const style = props.length === 0 ? '' : `style={{${props.join(', ')}}}`;
		return {
			name: `Layer ${index}`,
			tagName,
			layout,
			frame,
			transform3DMode: random() < 0.2,
			shiftKey: random() < 0.3,
			endAngle: pick([0, integer(-179, 179), integer(-3600, 3600) / 100]),
			source: `import {Interactive, interpolate, Sequence, useCurrentFrame} from 'remotion';
import {Custom} from './Custom';
import {getRotation} from './get-rotation';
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

test('the codemods write every rotation that getCanvasLayerRotation() allows', () => {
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

	const written = {static: 0, keyframe: 0, unchanged: 0, in3D: 0};
	const refused = new Map<CanvasLayerRotationReason, number>();
	const failures: unknown[] = [];
	for (const {
		name,
		source,
		frame,
		transform3DMode,
		shiftKey,
		endAngle,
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
		const rotation = getCanvasLayerRotation({
			layers: [layer],
			frame,
			getSequencePropStatuses: (_, requested) =>
				getNodeProps({project, node, keys: [...requested]}).props,
			getOptimisticValues: null,
			getTransform3DMode: () => transform3DMode,
		});
		const [reason] = rotation.reasons;
		if (reason !== null) {
			refused.set(reason, (refused.get(reason) ?? 0) + 1);
			continue;
		}

		if (rotation.layers[0].transform3DMode) {
			written.in3D++;
		}

		let changes: readonly EditorSequencePropChange[] = [];
		startCanvasLayerRotationDrag({
			event: {
				button: 0,
				pointerId: 1,
				clientX: 100,
				clientY: 0,
				shiftKey,
				metaKey: false,
				ctrlKey: false,
				preventDefault: () => undefined,
				stopPropagation: () => undefined,
			},
			captureTarget: document.createElement('div'),
			pivot: {x: 0, y: 0},
			selected: true,
			containsSelection: false,
			onSelect: () => undefined,
			getRotation: () => rotation,
			snapping: true,
			optimisticValues: {set: () => undefined, clear: () => undefined},
			onDragStart: null,
			onRotationChange: null,
			onDragEnd: (end) => {
				changes = end.changes;
			},
		});
		const radians = (endAngle * Math.PI) / 180;
		for (const [type, init] of [
			['pointermove', {buttons: 1, clientX: 100, clientY: 20, shiftKey}],
			[
				'pointermove',
				{
					buttons: 1,
					clientX: 100 * Math.cos(radians),
					clientY: 100 * Math.sin(radians),
					shiftKey,
				},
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
					? change.value === change.defaultValue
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
	expect(written.in3D).toBeGreaterThan(50);
	expect([...refused.keys()].sort()).toEqual(['computed', 'no-rotate-prop']);
}, 60_000);
