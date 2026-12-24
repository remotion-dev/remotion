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
	getCanvasLayerMove,
	getCanvasLayerMoveChanges,
	type CanvasLayerMoveReason,
} from '@remotion/sdk';
import {act, cleanup, render} from '@testing-library/react';
import React from 'react';
import {Interactive, Internals, Sequence} from 'remotion';

const key = 'style.translate';
const compositionDuration = 100;
const fps = 30;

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
	const coordinate = () => pick([integer(-200, 200), integer(-999, 999) / 100]);
	const position = (is3D: boolean) =>
		[coordinate(), coordinate(), ...(is3D ? [coordinate()] : [])]
			.map((value) => `${value}px`)
			.join(' ');

	const elements = [
		{tagName: 'Interactive.Div', layout: null},
		{tagName: 'Sequence', layout: null},
		{tagName: 'Sequence', layout: 'none'},
		{tagName: 'Custom', layout: null},
	];
	const translates = [
		null,
		() => `'0px 0px'`,
		'position',
		() => `'${coordinate()}px'`,
		() => `'${integer(1, 90)}% ${coordinate()}px'`,
		() => `'${coordinate()}px ${integer(1, 90)}%'`,
		() => 'getPosition()',
		() => `\`\${frame}px ${coordinate()}px\``,
		() => `\`\${width / 4}px ${coordinate()}px\``,
		// Keyframes vary in more ways than the other values.
		'keyframes',
		'keyframes',
		'keyframes',
		'keyframes',
	] as const;
	// Every kind of layer, with random numbers.
	const combinations = elements.flatMap((element) =>
		translates.flatMap((translate) =>
			(translate === 'position' || translate === 'keyframes'
				? [false, true]
				: [false]
			).flatMap((is3D) =>
				(translate === null ? [false] : [false, true]).map((withOpacity) => ({
					...element,
					translate,
					is3D,
					withOpacity,
				})),
			),
		),
	);

	return combinations.map(
		({tagName, layout, translate: getTranslate, is3D, withOpacity}, index) => {
			let frame = integer(0, compositionDuration - 1);
			const getKeyframes = () => {
				const frames = [integer(0, 20), integer(21, 50), integer(51, 90)].slice(
					0,
					integer(2, 3),
				);
				const usesFps = random() < 0.3;
				const options = [
					pick([null, "extrapolateLeft: 'clamp'"]),
					pick([null, "extrapolateRight: 'clamp'"]),
					pick([null, 'easing: Easing.bezier(0.42, 0, 0.58, 1)']),
				].filter((option) => option !== null);
				const offset = pick([0, 0, 10]);
				// Half of the moves replace a keyframe instead of adding one.
				if (random() < 0.5) {
					frame =
						pick(
							frames.filter(
								(keyframe) => keyframe + offset < compositionDuration,
							),
						) + offset;
				}

				return `interpolate(${offset === 0 ? 'frame' : `frame - ${offset}`}, [${frames
					.map((keyframe) => (usesFps ? `${keyframe / fps} * fps` : keyframe))
					.join(', ')}], [${frames
					.map(() => `'${position(is3D)}'`)
					.join(', ')}]${options.length ? `, {${options.join(', ')}}` : ''})`;
			};

			const translate =
				getTranslate === null
					? null
					: getTranslate === 'position'
						? `'${position(is3D)}'`
						: getTranslate === 'keyframes'
							? getKeyframes()
							: getTranslate();
			const style =
				translate === null
					? ''
					: withOpacity
						? `style={{opacity: 0.5, translate: ${translate}}}`
						: `style={{translate: ${translate}}}`;
			return {
				name: `Layer ${index}`,
				tagName,
				layout,
				frame,
				deltaX: pick([integer(-50, 50), integer(-500, 500) / 30]),
				deltaY: pick([0, integer(-50, 50), integer(-500, 500) / 30]),
				source: `import {Easing, Interactive, interpolate, Sequence, useCurrentFrame, useVideoConfig} from 'remotion';
import {Custom} from './Custom';
import {getPosition} from './get-position';
export const Layer = () => {
	const frame = useCurrentFrame();
	const {fps, width} = useVideoConfig();
	return (
		<div>
			<${tagName} ${layout === null ? '' : `layout="${layout}"`} ${style} />
		</div>
	);
};
`,
			};
		},
	);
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

test('the codemods write every move that getCanvasLayerMove() allows', () => {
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
				fps={fps}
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
	const refused = new Map<CanvasLayerMoveReason, number>();
	const failures: unknown[] = [];
	for (const {name, source, frame, deltaX, deltaY} of layers) {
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
		const move = getCanvasLayerMove({
			layers: [layer],
			frame,
			getSequencePropStatuses: () =>
				getNodeProps({project, node, keys: [key]}).props,
			getOptimisticValues: null,
		});
		const [reason] = move.reasons;
		if (reason !== null) {
			refused.set(reason, (refused.get(reason) ?? 0) + 1);
			continue;
		}

		const {changes} = getCanvasLayerMoveChanges({move, deltaX, deltaY});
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
	expect(written.static).toBeGreaterThan(20);
	expect(written.keyframe).toBeGreaterThan(40);
	expect([...refused.keys()].sort()).toEqual([
		'computed',
		'no-translate-prop',
		'not-in-pixels',
	]);
});
