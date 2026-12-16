import {expect, test} from 'bun:test';
import {EditorInternals} from '@remotion/sdk';
import type {_InternalTypes, TSequence} from 'remotion';
import {getTimelineMediaStartFrame} from '../components/Timeline/get-timeline-media-start-frame';

const getStack = () => null;

const withoutKeyframeDisplayOffset = <
	T extends {
		keyframeDisplayOffset: number;
		keyframePlaybackRate: number;
		sequenceFrameOffset: number;
		cascadedStart: number;
		localStart: number;
	},
>(
	tracks: T[],
) =>
	tracks.map(
		({
			keyframeDisplayOffset,
			keyframePlaybackRate,
			sequenceFrameOffset,
			cascadedStart,
			localStart,
			...track
		}) => {
			expect(keyframeDisplayOffset).toBe(0);
			expect(sequenceFrameOffset).toBe(0);
			expect(cascadedStart).toBeGreaterThanOrEqual(0);
			expect(typeof localStart).toBe('number');
			return track;
		},
	);

test('Should calculate timeline with no sequences', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const calculated = calculate({
		overrideIdsToNodePaths: {},
		sequences: [],
	}).tracks;
	expect(calculated).toEqual([]);
});

test('Should calculate a basic timeline', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const calculated = calculate({
		overrideIdsToNodePaths: {},
		sequences: [
			{
				displayName: 'Audio',
				documentationLink: null,
				duration: 100,
				from: 0,
				trimBefore: null,
				id: '0.1',
				parent: null,
				showInTimeline: true,
				timelineOrder: null,
				type: 'sequence',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				frozenFrame: null,
			},
		],
	}).tracks;
	expect(withoutKeyframeDisplayOffset(calculated)).toEqual([
		{
			nodePathInfo: null,
			parentVisibleStart: 0,
			parentVisibleEnd: null,
			depth: 0,
			sequence: {
				displayName: 'Audio',
				documentationLink: null,
				duration: 100,
				from: 0,
				trimBefore: null,
				id: '0.1',
				parent: null,
				showInTimeline: true,
				timelineOrder: null,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				type: 'sequence',
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				timelineClock: null,
				frozenFrame: null,
			},
		},
	]);
});

test('Should follow order of nesting', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const calculated = calculate({
		overrideIdsToNodePaths: {},
		sequences: [
			{
				displayName: 'Audio',
				documentationLink: null,
				duration: 100,
				from: 0,
				trimBefore: null,
				id: '0.2',
				parent: '0.1',
				showInTimeline: true,
				timelineOrder: null,
				type: 'sequence',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				frozenFrame: null,
			},
			{
				displayName: 'Audio',
				documentationLink: null,
				duration: 100,
				from: 0,
				trimBefore: null,
				id: '0.1',
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				parent: null,
				showInTimeline: true,
				timelineOrder: null,
				type: 'sequence',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				frozenFrame: null,
			},
		],
	}).tracks;
	expect(withoutKeyframeDisplayOffset(calculated)).toEqual([
		{
			nodePathInfo: null,
			parentVisibleStart: 0,
			parentVisibleEnd: null,
			sequence: {
				displayName: 'Audio',
				documentationLink: null,
				duration: 100,
				from: 0,
				trimBefore: null,
				id: '0.1',
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				parent: null,
				showInTimeline: true,
				timelineOrder: null,
				type: 'sequence',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				timelineClock: null,
				frozenFrame: null,
			},
			depth: 0,
		},
		{
			nodePathInfo: null,
			parentVisibleStart: 0,
			parentVisibleEnd: 100,
			sequence: {
				displayName: 'Audio',
				documentationLink: null,
				duration: 100,
				from: 0,
				trimBefore: null,
				id: '0.2',
				parent: '0.1',
				showInTimeline: true,
				timelineOrder: null,
				type: 'sequence',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				timelineClock: null,
				frozenFrame: null,
			},
			depth: 1,
		},
	]);
});

test('Should inherit loop display from parent for media tracks', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const calculated = calculate({
		overrideIdsToNodePaths: {},
		sequences: [
			{
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				frozenFrame: null,
				displayName: 'Loop',
				documentationLink: null,
				duration: 100,
				from: 50,
				trimBefore: null,
				id: 'loop',
				parent: null,
				showInTimeline: true,
				timelineOrder: null,
				type: 'sequence',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: {
					durationInFrames: 100,
					sourceDurationInFrames: 100,
					numberOfTimes: 3,
					startOffset: -50,
				},
			},
			{
				displayName: 'video.mp4',
				documentationLink: null,
				duration: 100,
				from: 0,
				trimBefore: null,
				id: 'video',
				parent: 'loop',
				showInTimeline: true,
				timelineOrder: null,
				type: 'video',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				src: 'video.mp4',
				muted: false,
				startMediaFrom: 0,
				playbackRate: 1,
				loopVolumeCurveBehavior: 'repeat',
				frozenMediaFrame: null,
				mediaFrameAtSequenceZero: null,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				frozenFrame: null,
			},
		],
	}).tracks;

	expect(calculated[1].sequence.loopDisplay).toEqual({
		durationInFrames: 100,
		sourceDurationInFrames: 100,
		numberOfTimes: 3,
		startOffset: -50,
		phaseOffsetInFrames: 0,
		mediaOffsetInFrames: 0,
	});
});

test('Should calculate sequence frame offset for negative from values', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const calculated = calculate({
		overrideIdsToNodePaths: {},
		sequences: [
			{
				displayName: 'Trimmed',
				documentationLink: null,
				duration: 137,
				from: -37,
				trimBefore: null,
				id: 'trimmed',
				parent: null,
				showInTimeline: true,
				timelineOrder: null,
				type: 'sequence',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				frozenFrame: null,
			},
		],
	}).tracks;

	expect(calculated[0].sequence.from).toBe(0);
	expect(calculated[0].sequenceFrameOffset).toBe(37);
	expect(calculated[0].cascadedStart).toBe(-37);
});

test('Should calculate sequence frame offset for trimBefore values', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const calculated = calculate({
		overrideIdsToNodePaths: {},
		sequences: [
			{
				displayName: 'Trimmed',
				documentationLink: null,
				duration: 120,
				from: 0,
				trimBefore: 20,
				id: 'trimmed',
				parent: null,
				showInTimeline: true,
				timelineOrder: null,
				type: 'sequence',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				frozenFrame: null,
			},
		],
	}).tracks;

	expect(calculated[0].sequence.from).toBe(0);
	expect(calculated[0].sequenceFrameOffset).toBe(20);
});

test('Should account for a parent Sequence trimBefore in video thumbnails', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const calculated = calculate({
		overrideIdsToNodePaths: {},
		sequences: [
			{
				displayName: 'Independent clip 01',
				documentationLink: null,
				duration: 54,
				from: 24,
				trimBefore: 24,
				id: 'sequence',
				parent: null,
				showInTimeline: true,
				timelineOrder: null,
				type: 'sequence',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				frozenFrame: null,
			},
			{
				displayName: 'Independent video 01',
				documentationLink: null,
				duration: 54,
				from: 0,
				trimBefore: null,
				id: 'video',
				parent: 'sequence',
				showInTimeline: true,
				timelineOrder: null,
				type: 'video',
				getStack,
				marker: null,
				refForOutline: null,
				isInsideSeries: false,
				premountDisplay: null,
				postmountDisplay: null,
				controls: null,
				loopDisplay: undefined,
				effects: [],
				effectRuntimeValues: null,
				sequencePlaybackRate: 1,
				playbackRateCurve: null,
				frozenFrame: null,
				loopVolumeCurveBehavior: 'repeat',
				frozenMediaFrame: null,
				mediaFrameAtSequenceZero: 0,
				src: 'https://remotion.media/video.mp4',
				muted: false,
				startMediaFrom: 0,
				playbackRate: 1,
			},
		],
	}).tracks;
	const video = calculated.find((track) => track.sequence.type === 'video');

	if (!video || video.sequence.type !== 'video') {
		throw new Error('Expected a video track');
	}

	expect(
		getTimelineMediaStartFrame({
			startMediaFrom: video.sequence.startMediaFrom,
			mediaFrameAtSequenceZero: video.sequence.mediaFrameAtSequenceZero,
			sequenceFrameOffset: video.sequenceFrameOffset,
			playbackRate: video.sequence.playbackRate,
		}),
	).toBe(24);
});

test('Should hide descendants of sequences with connected compositions', () => {
	const calculate = EditorInternals.createTimelineCalculator();
	const LinkedChild = () => null;
	const makeSequence = ({
		id,
		parent,
		timelineOrder,
		singleChildComponent,
	}: {
		id: string;
		parent: string | null;
		timelineOrder: number;
		singleChildComponent?: unknown;
	}): TSequence => ({
		controls: null,
		displayName: id,
		documentationLink: null,
		duration: 100,
		effects: [],
		effectRuntimeValues: null,
		from: 0,
		sequencePlaybackRate: 1,
		playbackRateCurve: null,
		frozenFrame: null,
		getStack,
		id,
		isInsideSeries: false,
		loopDisplay: undefined,
		timelineOrder,
		parent,
		postmountDisplay: null,
		premountDisplay: null,
		marker: null,
		refForOutline: null,
		showInTimeline: true,
		singleChildComponent,
		trimBefore: null,
		type: 'sequence',
	});
	const connectedComposition = {
		componentFromProps: LinkedChild,
	} as unknown as _InternalTypes['AnyComposition'];

	const calculated = calculate({
		compositions: [connectedComposition],
		showConnectedCompositionChildren: true,
		overrideIdsToNodePaths: {},
		sequences: [
			makeSequence({
				id: 'linked',
				parent: null,
				timelineOrder: 0,
				singleChildComponent: LinkedChild,
			}),
			makeSequence({id: 'child', parent: 'linked', timelineOrder: 1}),
			makeSequence({id: 'grandchild', parent: 'child', timelineOrder: 2}),
			makeSequence({id: 'sibling', parent: null, timelineOrder: 3}),
		],
	}).tracks;

	expect(calculated.map((track) => track.sequence.id)).toEqual([
		'linked',
		'sibling',
	]);
});
