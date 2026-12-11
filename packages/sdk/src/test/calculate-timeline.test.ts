import {expect, test} from 'bun:test';
import type {TSequence} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {getEditorMarkers} from '../markers';
import {getTrackVolumeKeyframeRanges} from '../volume-keyframe-ranges';

const makeSequence = ({
	id,
	parent,
	from,
}: {
	id: string;
	parent: string | null;
	from: number;
}): TSequence => ({
	controls: null,
	displayName: id,
	documentationLink: null,
	duration: 100,
	effects: [],
	effectRuntimeValues: null,
	from,
	sequencePlaybackRate: 1,
	frozenFrame: null,
	getStack: () => null,
	id,
	isInsideSeries: false,
	loopDisplay: undefined,
	parent,
	postmountDisplay: null,
	premountDisplay: null,
	marker: null,
	refForOutline: null,
	showInTimeline: true,
	timelineOrder: null,
	trimBefore: null,
	type: 'sequence',
});

test('returns an empty timeline when there are no sequences', () => {
	const calculateTimeline = createTimelineCalculator();
	expect(
		calculateTimeline({overrideIdsToNodePaths: {}, sequences: []}).tracks,
	).toEqual([]);
});

test('normalizes nesting and visible starts', () => {
	const calculateTimeline = createTimelineCalculator();
	const {tracks: timeline} = calculateTimeline({
		overrideIdsToNodePaths: {},
		sequences: [
			makeSequence({id: 'child', parent: 'parent', from: -10}),
			makeSequence({id: 'parent', parent: null, from: 20}),
		],
	});

	expect(
		timeline.map(
			({
				depth,
				sequence,
				sequenceFrameOffset,
				parentVisibleStart,
				parentVisibleEnd,
			}) => ({
				depth,
				from: sequence.from,
				id: sequence.id,
				sequenceFrameOffset,
				parentVisibleStart,
				parentVisibleEnd,
			}),
		),
	).toEqual([
		{
			id: 'parent',
			depth: 0,
			from: 20,
			sequenceFrameOffset: 0,
			parentVisibleStart: 0,
			parentVisibleEnd: null,
		},
		{
			id: 'child',
			depth: 1,
			from: 20,
			sequenceFrameOffset: 10,
			parentVisibleStart: 20,
			parentVisibleEnd: 120,
		},
	]);
});

test('resolves a nested marker start while retaining its authored offset for editing', () => {
	const {tracks} = createTimelineCalculator()({
		overrideIdsToNodePaths: {},
		sequences: [
			{
				...makeSequence({id: 'parent', parent: null, from: 100}),
				trimBefore: 10,
				sequencePlaybackRate: 2,
			},
			{
				...makeSequence({id: 'marker', parent: 'parent', from: 30}),
				duration: 20,
				marker: {durationInFrames: 20, color: 'blue', children: null},
			},
		],
	});
	expect(getEditorMarkers(tracks)).toMatchObject([
		{from: 110, track: {localStart: 30, keyframePlaybackRate: 2}},
	]);
});

test('committed Fiber order takes precedence over internal order', () => {
	const calculateTimeline = createTimelineCalculator();
	const right = makeSequence({
		id: 'right',
		parent: null,
		from: 10,
	});
	const left = makeSequence({
		id: 'left',
		parent: null,
		from: 0,
	});
	right.timelineOrder = 1;
	left.timelineOrder = 0;

	const {tracks: timeline} = calculateTimeline({
		overrideIdsToNodePaths: {},
		sequences: [right, left],
	});

	expect(timeline.map((track) => track.sequence.id)).toEqual(['left', 'right']);
});

test('retimed nested tracks use composition geometry and local media clocks', () => {
	const calculateTimeline = createTimelineCalculator();
	const outer: TSequence = {
		...makeSequence({id: 'outer', parent: null, from: 10}),
		sequencePlaybackRate: 1.5,
		trimBefore: 6,
	};
	const inner: TSequence = {
		...makeSequence({id: 'inner', parent: 'outer', from: 30}),
		sequencePlaybackRate: 2,
		duration: 60,
		trimBefore: 8,
	};
	const video: TSequence = {
		...makeSequence({id: 'video', parent: 'inner', from: 0}),
		type: 'video',
		duration: 180,
		src: 'video.mp4',
		playbackRate: 0.5,
		mediaFrameAtSequenceZero: 5,
		startMediaFrom: 5,
		loopVolumeCurveBehavior: 'repeat',
		frozenMediaFrame: null,
		muted: false,
		loopDisplay: {durationInFrames: 30, startOffset: 0, numberOfTimes: 6},
	};
	const {tracks} = calculateTimeline({
		sequences: [outer, inner, video],
		overrideIdsToNodePaths: {},
	});
	const childTrack = tracks.find((track) => track.sequence.id === 'inner')!;
	const mediaTrack = tracks.find((track) => track.sequence.id === 'video')!;
	expect(childTrack.sequence.from).toBe(26);
	expect(childTrack.sequence.duration).toBe(40);
	expect(childTrack.sequence.sequencePlaybackRate).toBe(3);
	expect(childTrack.sequenceFrameOffset).toBeCloseTo(8);
	expect(childTrack.keyframePlaybackRate).toBe(1.5);
	expect(mediaTrack.sequence.from).toBe(26);
	expect(mediaTrack.sequence.duration).toBe(40);
	expect(mediaTrack.sequenceFrameOffset).toBeCloseTo(8);
	expect(mediaTrack.sequence.loopDisplay).toEqual({
		durationInFrames: 10,
		startOffset: 0,
		numberOfTimes: 4,
		phaseOffsetInFrames: expect.closeTo(8 / 3),
		mediaOffsetInFrames: expect.closeTo(8 / 3),
	});
	if (mediaTrack.sequence.type !== 'video') throw new Error('Expected video');
	expect(
		mediaTrack.sequence.playbackRate * mediaTrack.sequence.sequencePlaybackRate,
	).toBe(1.5);
	expect(mediaTrack.sequence).not.toHaveProperty('volume');
	const getRanges = getTrackVolumeKeyframeRanges(mediaTrack.sequence)!;
	const ranges = getRanges();
	expect(ranges.map(({source}) => source)).toEqual([0, 0, 0, 0, 0]);
	expect(ranges[0].from).toBe(26);
	expect(ranges[0].end).toBeCloseTo(26 + (30 - 8) / 3);
	expect(ranges[0].rate).toBe(3);
	expect(getRanges()).toBe(ranges);
});
