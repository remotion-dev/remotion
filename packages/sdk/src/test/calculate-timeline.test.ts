import {expect, test} from 'bun:test';
import {waitFor} from '@testing-library/react';
import type {TSequence} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {getTrackCallbackKeyframeRanges} from '../callback-keyframe-ranges';
import {connectEditorController} from '../connect-editor-controller';
import {
	createEditorController,
	getEditorControllerInternals,
} from '../editor-controller';
import {getTimelineSequenceTimingLimits} from '../get-timeline-sequence-timing-limits';
import {getEditorMarkers} from '../markers';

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
	playbackRateCurve: null,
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
	const getRanges = getTrackCallbackKeyframeRanges(mediaTrack.sequence)!;
	const ranges = getRanges();
	expect(ranges.map(({source}) => source)).toEqual([0, 0, 0, 0, 0]);
	expect(ranges[0].from).toBe(26);
	expect(ranges[0].end).toBeCloseTo(26 + (30 - 8) / 3);
	expect(ranges[0].rate).toBe(3);
	expect(getRanges()).toBe(ranges);
});

test('maps nested ramps, looped media and callback keyframes in composition time', () => {
	const outer: TSequence = {
		...makeSequence({id: 'outer', parent: null, from: 10}),
		trimBefore: 2,
		playbackRateCurve: {
			rate: (frame) => (frame < 4 ? 1 : 2),
			behavior: 'repeat',
		},
	};
	const video: TSequence = {
		...makeSequence({id: 'video', parent: outer.id, from: 6}),
		type: 'video',
		duration: 9,
		src: 'video.mp4',
		playbackRate: 1,
		playbackRateCurve: {
			rate: (frame) => (frame < 2 ? 0.5 : 2),
			behavior: 'repeat',
		},
		mediaFrameAtSequenceZero: 30,
		startMediaFrom: 30,
		loopVolumeCurveBehavior: 'repeat',
		frozenMediaFrame: null,
		muted: false,
		loopDisplay: {durationInFrames: 6, startOffset: 0, numberOfTimes: 1.5},
	};
	const calculate = createTimelineCalculator();
	const {tracks} = calculate({
		sequences: [outer, video],
		overrideIdsToNodePaths: {},
	});
	const clip = tracks.find((track) => track.sequence.id === video.id)!.sequence;
	expect(clip.from).toBe(14);
	expect(clip.duration).toBe(4.5);
	expect(clip.timelineClock!.sourceAt(1)).toBe(31);
	expect(clip.timelineClock!.sourceAt(3)).toBe(30);
	expect(clip.timelineClock!.sourceAt(4)).toBe(31);
	expect(getTrackCallbackKeyframeRanges(clip)!()).toEqual([
		{from: 14, end: 17, source: 0, rate: 2},
		{from: 17, end: 18.5, source: 0, rate: 2},
	]);
	const extended: TSequence = {
		...video,
		loopVolumeCurveBehavior: 'extend',
	};
	const updated = calculate({
		sequences: [outer, extended],
		overrideIdsToNodePaths: {},
	}).tracks.find((track) => track.sequence.id === video.id)!.sequence;
	expect(updated.timelineClock!.sourceAt(4)).toBe(34);
	expect(getTrackCallbackKeyframeRanges(updated)!()).toEqual([
		{from: 14, end: 18.5, source: 0, rate: 2},
	]);
});

test('an editable ramp uses its full source distance and parent clock for resize and move limits', () => {
	const outer: TSequence = {
		...makeSequence({id: 'outer', parent: null, from: 10}),
		trimBefore: 2,
		duration: 30,
		playbackRateCurve: {rate: (f) => (f < 5 ? 1 : 2), behavior: 'repeat'},
	};
	const container: TSequence = {
		...makeSequence({id: 'container', parent: outer.id, from: 12}),
		duration: 8,
		playbackRateCurve: {rate: (f) => (f < 4 ? 0.5 : 2), behavior: 'repeat'},
		canInferDuration: true,
	};
	const source: TSequence = {
		...makeSequence({id: 'content', parent: container.id, from: 3}),
		unclippedDuration: 7,
	};
	const sequences = [outer, container, source];
	const {tracks} = createTimelineCalculator()({
		sequences,
		overrideIdsToNodePaths: {},
	});
	const track = tracks.find((item) => item.sequence.id === container.id)!;
	expect(track.sequence.from).toBe(17.5);
	expect(track.sequence.duration).toBe(4);
	const limits = getTimelineSequenceTimingLimits({
		track,
		tracks,
		sequences,
		movingSequenceIds: null,
		timelineDurationInFrames: 100,
		getMediaDurationInSeconds: () => null,
		propStatuses: {},
	});
	expect(limits.minimumDuration).toBe(2);
	expect(limits.maximumDuration).toBe(8);
	expect(limits.minimumFrom).toBe(2);
	expect(limits.maximumFrom).toBe(49);
});

test('an extended media ramp uses the enclosing loop clock and restarts at the trim on each pass', async () => {
	const outer: TSequence = {
		...makeSequence({id: 'loop', parent: null, from: 2}),
		duration: 12,
		loopDisplay: {durationInFrames: 4, startOffset: 0, numberOfTimes: 3},
	};
	const inner: TSequence = {
		...makeSequence({id: 'inner', parent: outer.id, from: 0}),
		sequencePlaybackRate: 2,
		duration: 4,
	};
	const video: TSequence = {
		...makeSequence({id: 'video', parent: inner.id, from: 0}),
		type: 'video',
		duration: 8,
		src: 'video.mp4',
		playbackRate: 1,
		playbackRateCurve: {
			rate: (frame) => (frame < 8 ? 0.5 : frame < 16 ? 1 : 2),
			behavior: 'extend',
		},
		mediaFrameAtSequenceZero: 10,
		startMediaFrom: 10,
		loopVolumeCurveBehavior: 'extend',
		frozenMediaFrame: null,
		muted: false,
	};

	const preview = createEditorController();
	const editor = createEditorController();
	const {port1, port2} = new MessageChannel();
	const client = connectEditorController({
		controller: editor,
		port: port1,
		side: 'editor',
	});
	const server = connectEditorController({
		controller: preview,
		port: port2,
		side: 'preview',
	});
	try {
		getEditorControllerInternals(preview).setSequences([outer, inner, video]);
		await waitFor(() => expect(editor.layers.getSnapshot()).toHaveLength(3));
		for (const controller of [preview, editor]) {
			const clip = controller.layers
				.getSnapshot()
				.find((track) => track.sequence.id === video.id)!.sequence;
			const clock = clip.timelineClock!;
			expect(getTrackCallbackKeyframeRanges(clip)!()).toEqual([
				{from: 2, end: 14, source: 0, rate: 2},
			]);
			expect([0, 1, 4, 5, 8, 9].map(clock.sourceAt)).toEqual([
				10, 11, 10, 12, 10, 14,
			]);
			// The callback is continuous across passes, but the waveform jumps
			// back to the trim point. Each pass has a different source length.
			expect(clock.waveformRanges!()).toEqual([
				{from: 0, end: 4, source: 0, rate: 1},
				{from: 4, end: 8, source: 0, rate: 2},
				{from: 8, end: 12, source: 0, rate: 4},
			]);
		}
	} finally {
		client.disconnect();
		server.disconnect();
		port1.close();
		port2.close();
	}
});

test('a clipped waveform keeps fractional gaps between passes of a ramped parent', () => {
	const outer: TSequence = {
		...makeSequence({id: 'parent', parent: null, from: 0}),
		duration: 9,
		loopDisplay: {durationInFrames: 4.5, startOffset: 0, numberOfTimes: 2},
		playbackRateCurve: {
			rate: (frame) => (frame < 2 ? 1 : 2),
			behavior: 'repeat',
		},
	};
	const audio: TSequence = {
		...makeSequence({id: 'child', parent: outer.id, from: 1}),
		type: 'audio',
		duration: 5,
		src: 'tone.wav',
		playbackRate: 1.5,
		mediaFrameAtSequenceZero: 2,
		startMediaFrom: 2,
		loopVolumeCurveBehavior: 'repeat',
		frozenMediaFrame: null,
		muted: false,
	};
	const {tracks} = createTimelineCalculator()({
		sequences: [outer, audio],
		overrideIdsToNodePaths: {},
	});
	const child = tracks.find((t) => t.sequence.id === audio.id)!.sequence;
	expect(child.timelineClock!.waveformRanges!()).toEqual([
		{from: 0, end: 1, source: 0, rate: 1.5},
		{from: 1, end: 3, source: 1.5, rate: 3},
		{from: 4.5, end: 5.5, source: 0, rate: 1.5},
		{from: 5.5, end: 7.5, source: 1.5, rate: 3},
	]);
});
