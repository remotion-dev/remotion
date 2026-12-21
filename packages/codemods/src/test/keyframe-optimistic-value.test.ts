import {expect, test} from 'bun:test';
import {
	optimisticAddEffectKeyframe,
	optimisticAddSequenceKeyframe,
	optimisticMoveSequenceKeyframes,
	optimisticUpdateSequenceKeyframeSettings,
} from '@remotion/studio-shared';
import type {InteractivitySchema} from 'remotion';
import {computeSequencePropsStatusFromContent} from '../sequence-props';
import {
	updateEffectKeyframesAst,
	updateSequenceKeyframesAst,
} from '../update-keyframes';
import {lineContainingToNodePath} from './node-path-test-utils';

// While a keyframe change saves, Studio and the SDK show an optimistic value.
// It must be the value that is read from the written code afterwards.

const readStatus = ({
	source,
	element,
	keys,
	effects,
}: {
	source: string;
	element: string;
	keys: string[];
	effects: string[][];
}) =>
	computeSequencePropsStatusFromContent({
		fileContents: source,
		includeSourceLocation: false,
		nodePath: lineContainingToNodePath(source, element),
		componentIdentity: null,
		keys,
		effects,
	});

test('moving a keyframe onto another one drops the same easing as the written code', () => {
	const source = `import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
export const MyComp = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill
			style={{
				opacity: interpolate(frame, [0, 10, 20, 30], [0, 1, 0, 0.5], {
					easing: [Easing.quad, Easing.cubic, Easing.step1],
				}),
			}}
		/>
	);
};`;
	const read = (input: string) =>
		readStatus({
			source: input,
			element: '<AbsoluteFill',
			keys: ['style.opacity'],
			effects: [],
		});

	const optimistic = optimisticMoveSequenceKeyframes({
		previous: read(source),
		videoConfigValues: null,
		keyframes: [{fieldKey: 'style.opacity', fromFrame: 30, toFrame: 20}],
	});
	const {serialized} = updateSequenceKeyframesAst({
		videoConfigValues: null,
		input: source,
		nodePath: lineContainingToNodePath(source, '<AbsoluteFill'),
		updates: [
			{
				key: 'style.opacity',
				operation: {type: 'move', moves: [{fromFrame: 30, toFrame: 20}]},
			},
		],
	});
	const written = read(serialized);

	expect(serialized).toContain('interpolate(frame, [0, 10, 20], [0, 1, 0.5]');
	expect(written.props['style.opacity']).toMatchObject({
		easing: [
			{type: 'bezier', x1: 1 / 3, y1: 0, x2: 2 / 3, y2: 1 / 3},
			{type: 'bezier', x1: 1 / 3, y1: 0, x2: 2 / 3, y2: 0},
		],
	});
	expect(optimistic).toEqual(written);
});

test('adding a keyframe to an integer effect param keeps the existing segments linear', () => {
	const schema = {
		outerRadius: {
			type: 'number',
			default: 150,
			hiddenFromList: false,
		},
		points: {
			type: 'number',
			step: 1,
			integer: true,
			default: 6,
			hiddenFromList: false,
		},
	} satisfies InteractivitySchema;
	const source = `import {irisWipe} from '@remotion/effects/iris-wipe';
import {interpolate, Solid, useCurrentFrame} from 'remotion';

export const MyComp = () => {
	const frame = useCurrentFrame();
	return (
		<Solid
			width={400}
			height={400}
			color="red"
			effects={[irisWipe({outerRadius: 150, points: interpolate(frame, [0, 30], [3, 33])})]}
		/>
	);
};`;
	const read = (input: string) =>
		readStatus({
			source: input,
			element: '<Solid',
			keys: [],
			effects: [['points']],
		});

	const optimistic = optimisticAddEffectKeyframe({
		previous: read(source),
		videoConfigValues: null,
		effectIndex: 0,
		fieldKey: 'points',
		frame: 15,
		value: 18,
		schema,
	});
	const {serialized} = updateEffectKeyframesAst({
		videoConfigValues: null,
		input: source,
		sequenceNodePath: lineContainingToNodePath(source, '<Solid'),
		effectIndex: 0,
		schema,
		updates: [{key: 'points', operation: {type: 'add', frame: 15, value: 18}}],
	});

	expect(serialized).toContain('interpolate(frame, [0, 15, 30], [3, 18, 33])');
	expect(serialized).not.toContain('Easing');
	expect(optimistic).toEqual(read(serialized));
});

test('the first keyframe on style.scale gets the perceptual-scale output', () => {
	const source = `import {AbsoluteFill, useCurrentFrame} from 'remotion';
export const MyComp = () => {
	const frame = useCurrentFrame();
	return <AbsoluteFill style={{scale: 1}} />;
};`;
	const read = (input: string) =>
		readStatus({
			source: input,
			element: '<AbsoluteFill',
			keys: ['style.scale'],
			effects: [],
		});

	const optimistic = optimisticAddSequenceKeyframe({
		previous: read(source),
		videoConfigValues: null,
		fieldKey: 'style.scale',
		frame: 10,
		value: 1,
	});
	const {serialized} = updateSequenceKeyframesAst({
		videoConfigValues: null,
		input: source,
		nodePath: lineContainingToNodePath(source, '<AbsoluteFill'),
		updates: [
			{key: 'style.scale', operation: {type: 'add', frame: 10, value: 1}},
		],
	});

	expect(serialized).toContain("output: 'perceptual-scale'");
	expect(optimistic).toEqual(read(serialized));
});

test('a settings change without output keeps the existing output', () => {
	const source = `import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
export const MyComp = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill
			style={{scale: interpolate(frame, [0, 10], [1, 2], {output: 'perceptual-scale'})}}
		/>
	);
};`;
	const read = (input: string) =>
		readStatus({
			source: input,
			element: '<AbsoluteFill',
			keys: ['style.scale'],
			effects: [],
		});
	const settings = {
		type: 'settings',
		clamping: {left: 'clamp', right: 'clamp'},
		posterize: undefined,
		output: undefined,
	} as const;

	const optimistic = optimisticUpdateSequenceKeyframeSettings({
		previous: read(source),
		fieldKey: 'style.scale',
		settings,
	});
	const {serialized} = updateSequenceKeyframesAst({
		videoConfigValues: null,
		input: source,
		nodePath: lineContainingToNodePath(source, '<AbsoluteFill'),
		updates: [{key: 'style.scale', operation: settings}],
	});
	const written = read(serialized);

	expect(written.props['style.scale']).toMatchObject({
		output: 'perceptual-scale',
		clamping: {left: 'clamp', right: 'clamp'},
	});
	expect(optimistic).toEqual(written);
});
