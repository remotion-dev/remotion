import {expect, test} from 'bun:test';
import type {EditorLayer} from '@remotion/sdk';
import {Internals, type PropStatuses} from 'remotion';
import {getKeyframeContextName} from '../components/Timeline/get-keyframe-context-name';

test('the context for agents names the prop, the frames and the frames of a callback', () => {
	const nodePathInfo = {
		sequenceSubscriptionKey: {
			absolutePath: '/project/src/Comp.tsx',
			nodePath: ['body', 0],
			sequenceKeys: [],
			effectKeys: [],
			videoConfigValues: null,
		},
		auxiliaryKeys: [],
		index: 0,
		numberOfSequencesWithThisNodePath: 1,
		supportsEffects: true,
	};
	// The second pass of a loop shows the keyframes again, 20 frames later.
	const callback = () => [
		{from: 0, end: 20, source: 0, rate: 1, clockSegment: 0},
		{from: 20, end: 40, source: 0, rate: 1, clockSegment: 1},
	];
	const track = {
		nodePathInfo,
		sequence: {keyframeTiming: {callback, expression: null}},
	} as unknown as EditorLayer;
	const propStatuses: PropStatuses = {
		[Internals.makeSequencePropsSubscriptionKey(
			nodePathInfo.sequenceSubscriptionKey,
		)]: {
			canUpdate: true,
			durationDependentKeyframes: null,
			effectsSource: 'editable',
			effects: [],
			props: {
				volume: {
					status: 'keyframed',
					keyframeSyntax: 'frame-callback',
					keyframeDisplayOffsetAdjustment: null,
					interpolationFunction: 'interpolate',
					keyframes: [
						{frame: 5, value: 0},
						{frame: 15, value: 1},
					],
					easing: [{type: 'linear'}],
					clamping: {left: 'clamp', right: 'clamp'},
					posterize: undefined,
					output: undefined,
					outputType: null,
				},
			},
		},
	};

	for (const [auxiliaryKeys, keyframe, easing] of [
		[
			['controls', 'volume'],
			'Property "volume", keyframe at frame 25 (callback frame 5)',
			'Property "volume", easing from frame 25 to 35 (callback frames 5 to 15)',
		],
		[
			['controls', 'style.opacity'],
			'Property "style.opacity", keyframe at frame 25',
			'Property "style.opacity", easing from frame 25 to 35',
		],
		[
			['effects', '1', 'amount'],
			'Effect property "amount", keyframe at frame 25',
			'Effect property "amount", easing from frame 25 to 35',
		],
		[[], null, null],
	] as const) {
		const info = {...nodePathInfo, auxiliaryKeys: [...auxiliaryKeys]};
		expect(
			getKeyframeContextName(
				{type: 'keyframe', nodePathInfo: info, frame: 25},
				track,
				propStatuses,
			),
		).toBe(keyframe);
		expect(
			getKeyframeContextName(
				{
					type: 'easing',
					nodePathInfo: info,
					fromFrame: 25,
					toFrame: 35,
					segmentIndex: 0,
				},
				track,
				propStatuses,
			),
		).toBe(easing);
	}
});
