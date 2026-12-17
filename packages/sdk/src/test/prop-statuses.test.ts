import {expect, test} from 'bun:test';
import type {CanUpdateSequencePropSource} from 'remotion';
import {getEditorKeyframes, getEditorPropStatuses} from '../index';

const videoConfig = {
	fps: 30,
	width: 1920,
	height: 1080,
	durationInFrames: 150,
};

// style={{opacity: interpolate(frame, [0, fps * 2], [0, 1])}}
const opacity: CanUpdateSequencePropSource = {
	status: 'keyframed',
	keyframeSyntax: 'expression',
	keyframeDisplayOffsetAdjustment: null,
	interpolationFunction: 'interpolate',
	keyframes: [
		{frame: 0, value: 0},
		{
			frame: {
				type: 'video-config-multiplication',
				identifier: 'fps',
				binding: {type: 'video-config', field: 'fps'},
				multiplier: 2,
				factorPosition: 'right',
			},
			value: 1,
		},
	],
	easing: [{type: 'linear'}],
	clamping: {left: 'extend', right: 'extend'},
	posterize: undefined,
	output: undefined,
};

test('keyframe frames that depend on the video config become numbers', () => {
	const propStatuses = getEditorPropStatuses({
		props: {'style.opacity': opacity},
		videoConfig,
		includeCallbackKeyframes: false,
	});

	expect(
		getEditorKeyframes({
			track: {keyframeDisplayOffset: 10, keyframePlaybackRate: 1},
			propStatus: propStatuses['style.opacity'],
		}),
	).toEqual([
		{frame: 10, value: 0},
		{frame: 70, value: 1},
	]);
});

test('values that depend on an unknown video config are computed', () => {
	expect(
		getEditorPropStatuses({
			props: {
				'style.opacity': opacity,
				color: {
					status: 'static',
					codeValue: 'red',
					keyframeDisplayOffsetAdjustment: null,
				},
			},
			videoConfig: null,
			includeCallbackKeyframes: false,
		}),
	).toEqual({
		'style.opacity': {status: 'computed'},
		color: {
			status: 'static',
			codeValue: 'red',
			keyframeDisplayOffsetAdjustment: null,
		},
	});
});

test('keyframes inside a callback are only reported when requested', () => {
	const volume: CanUpdateSequencePropSource = {
		...opacity,
		keyframeSyntax: 'frame-callback',
	};
	const evaluate = (includeCallbackKeyframes: boolean) =>
		getEditorPropStatuses({
			props: {volume},
			videoConfig,
			includeCallbackKeyframes,
		}).volume;

	expect(evaluate(false)).toEqual({status: 'computed'});
	expect(evaluate(true)).toMatchObject({
		status: 'keyframed',
		keyframeSyntax: 'frame-callback',
		keyframes: [
			{frame: 0, value: 0},
			{frame: 60, value: 1},
		],
	});
});
