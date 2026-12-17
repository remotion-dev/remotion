import {expect, test} from 'bun:test';
import {waitFor} from '@testing-library/react';
import {
	Internals,
	type CanUpdateSequencePropStatusKeyframed,
	type TSequence,
} from 'remotion';
import {createTimelineCalculator} from '../calculate-timeline';
import {connectEditorController} from '../connect-editor-controller';
import {
	createEditorController,
	getEditorControllerInternals,
} from '../editor-controller';
import {getTimelineSequenceTimingLimits} from '../get-timeline-sequence-timing-limits';
import {getEditorKeyframeEasingSegments} from '../keyframe-easing';
import {getLayerKeyframeTiming} from '../keyframe-ranges';
import {
	type EditorKeyframeChange,
	getEditorKeyframes,
	getEditorKeyframeToggle,
	getEditorPropValueAtFrame,
	getEditorKeyframeDisplayFrame,
	getEditorKeyframeSourceFrame,
} from '../keyframes';
import {getEditorMarkers} from '../markers';
import {getEditorSequenceTimingLimits} from '../sequence-timing-limits';
import {startTimelineKeyframeDrag} from '../timeline-keyframe-drag';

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
		{
			from: 110,
			endFrame: 119.5,
			track: {localStart: 30, keyframePlaybackRate: 2},
		},
	]);
});

test('the end of a range marker follows the parent ramp across its speed change', () => {
	const {tracks} = createTimelineCalculator()({
		overrideIdsToNodePaths: {},
		sequences: [
			{
				...makeSequence({id: 'parent', parent: null, from: 10}),
				playbackRateCurve: {rate: (f) => (f < 20 ? 1 : 2), behavior: 'repeat'},
			},
			{
				...makeSequence({id: 'marker', parent: 'parent', from: 10}),
				duration: 31,
				marker: {durationInFrames: 31, color: 'blue', children: null},
			},
		],
	});
	expect(getEditorMarkers(tracks)).toMatchObject([
		{from: 20, endFrame: 40, durationInFrames: 31},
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
		loopDisplay: {
			sourceDurationInFrames: 15,
			durationInFrames: 30,
			startOffset: 0,
			numberOfTimes: 6,
		},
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
		sourceDurationInFrames: 15,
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
	const getRanges = getLayerKeyframeTiming(mediaTrack.sequence)!.callback;
	const ranges = getRanges();
	expect(ranges.map(({source}) => source)).toEqual([0, 0, 0, 0, 0]);
	expect(ranges[0].from).toBe(26);
	expect(ranges[0].end).toBeCloseTo(26 + (30 - 8) / 3);
	expect(ranges[0].rate).toBe(3);
	expect(getRanges()).toBe(ranges);
});

test('loop indicators follow the source even while an extended ramp continues', () => {
	const loop: TSequence = {
		...makeSequence({id: 'loop', parent: null, from: 2}),
		duration: 50,
		loopDisplay: {
			sourceDurationInFrames: 24,
			durationInFrames: 15,
			startOffset: 0,
			numberOfTimes: 50 / 15,
		},
		playbackRateCurve: {
			rate: (f) => (f < 4 ? 0.5 : f < 25 ? 2 : 1),
			behavior: 'extend',
		},
	};
	const {tracks} = createTimelineCalculator()({
		sequences: [loop],
		overrideIdsToNodePaths: {},
	});
	const clock = tracks[0].sequence.timelineClock!;
	// The 24 source frames take 15, then 14, then 24 output frames.
	expect(clock.loopPasses()).toEqual([
		{from: 2, end: 17},
		{from: 17, end: 31},
		{from: 31, end: 52},
	]);
	expect([15, 29, 49].map(clock.sourceAt)).toEqual([0, 0, 20]);
});

test('a speed change late in an extended loop keeps the same easing segment', () => {
	const parent: TSequence = {
		...makeSequence({id: 'loop', parent: null, from: 0}),
		duration: 97,
		loopDisplay: {
			durationInFrames: 3.5,
			sourceDurationInFrames: 7,
			startOffset: 0,
			numberOfTimes: 97 / 3.5,
		},
		playbackRateCurve: {
			rate: (frame) => (frame === 95 ? 0.05 : 2),
			behavior: 'extend',
		},
	};
	const {tracks} = createTimelineCalculator()({
		sequences: [
			parent,
			{...makeSequence({id: 'child', parent: parent.id, from: 0}), duration: 7},
		],
		overrideIdsToNodePaths: {},
	});
	const child = tracks.find((t) => t.sequence.id === 'child')!.sequence;
	// At 96 the source frame is 190.05 % 7, just above 1.05.
	expect(child.timelineClock!.loopPasses().at(-1)?.from).toBe(94.5);
	const timing = getLayerKeyframeTiming(child)!;
	for (const ranges of [timing.callback(), timing.expression!()]) {
		const last = ranges.slice(-3);
		expect(last.map((part) => part.from)).toEqual([94.5, 95, 96]);
		expect(new Set(last.map((part) => part.clockSegment)).size).toBe(1);
	}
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
		loopDisplay: {
			sourceDurationInFrames: 9,
			durationInFrames: 6,
			startOffset: 0,
			numberOfTimes: 1.5,
		},
	};
	const calculate = createTimelineCalculator();
	const {tracks} = calculate({
		sequences: [outer, video],
		overrideIdsToNodePaths: {},
	});
	const clip = tracks.find((track) => track.sequence.id === video.id)!.sequence;
	expect(clip.from).toBe(14);
	expect(clip.duration).toBe(4.5);
	expect(
		clip.loopDisplay!.durationInFrames * clip.loopDisplay!.numberOfTimes,
	).toBe(4.5);
	expect(clip.timelineClock!.loopPasses()).toEqual([
		{from: 14, end: 17},
		{from: 17, end: 18.5},
	]);
	expect(clip.timelineClock!.sourceAt(1)).toBe(31);
	expect(clip.timelineClock!.sourceAt(3)).toBe(30);
	expect(clip.timelineClock!.sourceAt(4)).toBe(31);
	expect(getLayerKeyframeTiming(clip)!.callback()).toEqual([
		{from: 14, end: 17, source: 0, rate: 2, clockSegment: 0},
		{from: 17, end: 18.5, source: 0, rate: 2, clockSegment: 1},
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
	expect(updated.timelineClock!.loopPasses()).toEqual([
		{from: 14, end: 17},
		{from: 17, end: 18.5},
	]);
	expect(getLayerKeyframeTiming(updated)!.callback()).toEqual([
		{from: 14, end: 18.5, source: 0, rate: 2, clockSegment: 0},
	]);
});

test('a child expression uses the parent frame while its speed callback starts at zero', () => {
	const parent: TSequence = {
		...makeSequence({id: 'parent', parent: null, from: 10}),
		playbackRateCurve: {rate: (f) => (f < 20 ? 1 : 2), behavior: 'repeat'},
	};
	const child: TSequence = {
		...makeSequence({id: 'child', parent: parent.id, from: 20}),
		sequencePlaybackRate: 0.5,
		trimBefore: 4,
	};
	const track = createTimelineCalculator()({
		sequences: [parent, child],
		overrideIdsToNodePaths: {},
	}).tracks.find((t) => t.sequence.id === child.id)!;
	const propStatus: CanUpdateSequencePropStatusKeyframed = {
		status: 'keyframed',
		keyframeSyntax: 'expression',
		interpolationFunction: 'interpolate',
		keyframeDisplayOffsetAdjustment: null,
		keyframes: [
			{frame: 20, value: 1},
			{frame: 80, value: 2},
		],
		easing: [{type: 'linear'}],
		clamping: {left: 'clamp', right: 'clamp'},
		posterize: undefined,
		output: undefined,
	};
	const frames = (status: CanUpdateSequencePropStatusKeyframed) =>
		getEditorKeyframes({track, propStatus: status}).map((point) => point.frame);
	expect(frames(propStatus)).toEqual([30, 60]);
	expect(getEditorKeyframeSourceFrame({track, propStatus, frame: 40})).toBe(40);
	expect(
		getEditorKeyframeDisplayFrame({track, propStatus, sourceFrame: 40}),
	).toBe(40);
	expect(
		getEditorKeyframeSourceFrame({track, propStatus: null, frame: 35}),
	).toBe(30);
	expect(
		getEditorKeyframeDisplayFrame({track, propStatus: null, sourceFrame: 30}),
	).toBe(35);
	const adjusted = {
		...propStatus,
		keyframeDisplayOffsetAdjustment: 2,
		keyframePlaybackRateAdjustment: 2,
	};
	expect(frames(adjusted)).toEqual([21, 40.5]);
	expect(
		getEditorKeyframeSourceFrame({track, propStatus: adjusted, frame: 40}),
	).toBe(78);
	expect(
		getEditorKeyframeSourceFrame({
			track,
			propStatus: {...propStatus, keyframeSyntax: 'frame-callback'},
			frame: 40,
		}),
	).toBe(20);
});

test('projects, toggles and drags callback keyframes under speed changes and loop resets', () => {
	const parent: TSequence = {
		...makeSequence({id: 'parent', parent: null, from: 10}),
		playbackRateCurve: {
			rate: (frame) => (frame < 4 ? 1 : 2),
			behavior: 'repeat',
		},
	};
	const child: TSequence = {
		...makeSequence({id: 'child', parent: parent.id, from: 0}),
		duration: 9,
		playbackRateCurve: {rate: () => 1, behavior: 'repeat'},
		loopDisplay: {
			sourceDurationInFrames: 6,
			durationInFrames: 6,
			startOffset: 0,
			numberOfTimes: 1.5,
		},
	};
	const calculate = createTimelineCalculator();
	const loopedTrack = calculate({
		sequences: [parent, child],
		overrideIdsToNodePaths: {},
	}).tracks.find((layer) => layer.sequence.id === child.id)!;
	const propStatus: CanUpdateSequencePropStatusKeyframed = {
		status: 'keyframed',
		keyframeSyntax: 'frame-callback',
		interpolationFunction: 'interpolate',
		keyframeDisplayOffsetAdjustment: null,
		keyframes: [
			{frame: 0, value: 0.5},
			{frame: 2, value: 2},
			{frame: 5, value: 0.5},
		],
		easing: [{type: 'linear'}, {type: 'linear'}],
		clamping: {left: 'clamp', right: 'clamp'},
		posterize: undefined,
		output: undefined,
	};
	const field = {
		track: loopedTrack,
		propStatus,
		schema: Internals.sequenceSchema,
		key: 'playbackRate',
	};
	const frames = getEditorKeyframes(field);
	expect(frames.map((point) => point.frame)).toEqual([10, 12, 14.5, 15, 16]);
	expect(
		frames.map(({frame}) => getEditorKeyframeSourceFrame({...field, frame})),
	).toEqual([0, 2, 5, 0, 2]);
	expect(getEditorKeyframeDisplayFrame({...field, sourceFrame: 5})).toBe(14.5);
	expect(getEditorPropValueAtFrame({...field, frame: 14})).toBeCloseTo(1);
	// The parent speeds up at frame 14. Only the loop at 15 interrupts the curve.
	expect(
		getEditorKeyframeEasingSegments(field).map(
			({fromFrame, toFrame, segmentIndex}) => [
				fromFrame,
				toFrame,
				segmentIndex,
			],
		),
	).toEqual([
		[10, 12, 0],
		[12, 14.5, 1],
		[15, 16, 0],
	]);
	const nodePathInfo = {
		sequenceSubscriptionKey: {
			absolutePath: '/video.tsx',
			nodePath: [0],
			sequenceKeys: ['playbackRate'],
			effectKeys: [],
			videoConfigValues: null,
		},
		auxiliaryKeys: ['controls', 'playbackRate'],
		index: 0,
		numberOfSequencesWithThisNodePath: 1,
		supportsEffects: false,
	};
	const toggle = (frame: number) =>
		getEditorKeyframeToggle({
			...field,
			frame,
			durationInFrames: 100,
			nodePathInfo,
			effectIndex: null,
		});
	expect(toggle(16).change?.operation).toMatchObject({
		type: 'remove',
		frame: 2,
	});
	expect(toggle(14).change?.operation).toMatchObject({
		type: 'add',
		frame: 4,
		value: 1,
	});
	const staticToggle = (frame: number) =>
		getEditorKeyframeToggle({
			...field,
			frame,
			durationInFrames: 100,
			nodePathInfo,
			effectIndex: null,
			propStatus: {
				status: 'static',
				codeValue: 1,
				canKeyframe: false,
				keyframeDisplayOffsetAdjustment: null,
			},
		});
	expect(staticToggle(16).change?.operation).toEqual({
		type: 'add',
		frame: 2,
		value: 1,
	});
	expect(staticToggle(17).change).toBeNull();
	expect(getEditorKeyframeSourceFrame({...field, frame: 17})).toBeNaN();
	expect(toggle(17).change).toBeNull();
	expect(getEditorPropValueAtFrame({...field, frame: 17})).toBeNull();
	expect(getEditorKeyframeDisplayFrame({...field, sourceFrame: 6})).toBeNaN();

	const changes: EditorKeyframeChange[] = [];
	const controller = createEditorController();
	const drag = startTimelineKeyframeDrag({
		event: Object.assign(new MouseEvent('pointerdown', {clientX: 160}), {
			pointerId: 1,
		}),
		captureTarget: document.createElement('div'),
		item: {type: 'keyframe', nodePathInfo, frame: 16},
		getSelectedItems: () => [],
		onSelect: () => undefined,
		getKeyframeProp: () => ({...field, nodePathInfo, effectIndex: null}),
		pixelsPerFrame: 10,
		durationInFrames: 100,
		optimisticValues: controller.optimisticValues,
		onDragStart: null,
		onDragMove: null,
		onDragEnd: (end) => changes.push(...end.changes),
	});
	try {
		window.dispatchEvent(
			new PointerEvent('pointermove', {pointerId: 1, buttons: 1, clientX: 140}),
		);
		window.dispatchEvent(
			new PointerEvent('pointerup', {pointerId: 1, buttons: 0, clientX: 140}),
		);
		expect(changes[0].operation).toEqual({
			type: 'move',
			moves: [{fromFrame: 2, toFrame: 4}],
		});
	} finally {
		drag?.();
	}

	// A keyframe exactly where a slow frame ends belongs to the next span.
	const boundary = calculate({
		sequences: [
			{
				...parent,
				trimBefore: 40,
				from: 0,
				playbackRateCurve: {
					rate: (f) => (f === 0 ? 10 : f === 1 ? 0.01 : 2),
					behavior: 'repeat',
				},
			},
			{...child, duration: 70, loopDisplay: undefined},
		],
		overrideIdsToNodePaths: {},
	}).tracks.find((layer) => layer.sequence.id === child.id)!;
	const shifted = {
		...propStatus,
		keyframes: [{frame: 50.01, value: 1}],
		easing: [],
	};
	expect(
		getEditorKeyframes({track: boundary, propStatus: shifted}).map(
			(p) => p.frame,
		),
	).toEqual([2]);
	expect(
		getEditorKeyframeSourceFrame({
			track: boundary,
			propStatus: shifted,
			frame: 2,
		}),
	).toBe(50.01);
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

	const editor = getEditorSequenceTimingLimits({
		track,
		tracks,
		sequences,
		compositionDurationInFrames: 100,
		getMediaDurationInSeconds: () => null,
		getSequencePropStatuses: () => null,
	})!;
	const start = editor.getParentFrame(track.sequence.from);
	expect(start).toBe(12);
	expect(editor.getParentFrame(track.sequence.from + 1) - start).toBe(2);
	expect(editor.initialDuration).toBe(8);
	expect(editor.getSourceDuration(editor.initialDuration)).toBe(10);
	// The first two local frames cover one source frame. Moving the left
	// edge forward by them leaves six local frames, covering six source frames.
	expect(editor.getSourceDuration(2)).toBe(1);
	expect(editor.getSourceDuration(editor.initialDuration - 2)).toBe(6);
});

test('an extended media ramp uses the enclosing loop clock and restarts at the trim on each pass', async () => {
	const outer: TSequence = {
		...makeSequence({id: 'loop', parent: null, from: 2}),
		duration: 12,
		loopDisplay: {
			sourceDurationInFrames: 4,
			durationInFrames: 4,
			startOffset: 0,
			numberOfTimes: 3,
		},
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
		// The first pass covers only 4.8 of the six source frames.
		loopDisplay: {
			durationInFrames: 8,
			numberOfTimes: 1,
			startOffset: 0,
			sourceDurationInFrames: 6,
		},
		playbackRateCurve: {
			rate: (frame) => (frame < 8 ? 0.6 : frame < 16 ? 1 : 2),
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
			expect(getLayerKeyframeTiming(clip)!.callback()).toEqual([
				{from: 2, end: 14, source: 0, rate: 2, clockSegment: 0},
			]);
			expect([0, 1, 4, 5, 7, 8, 9, 11.25].map(clock.sourceAt)).toEqual([
				10, 11.2, 10, 12, 10, 10, 14, 11,
			]);
			// The callback is continuous across passes, but the waveform jumps
			// back to the trim point. Each pass has a different source length.
			expect(clock.waveformRanges!()).toEqual([
				{from: 0, end: 4, source: 0, rate: 1.2},
				{from: 4, end: 8, source: 0, rate: 2},
				{from: 8, end: 12, source: 0, rate: 4},
			]);
			expect(clock.loopPasses()).toEqual([
				{from: 2, end: 6},
				{from: 6, end: 9},
				{from: 9, end: 10},
				{from: 10, end: 11.5},
				{from: 11.5, end: 13},
				{from: 13, end: 14},
			]);
		}
	} finally {
		client.disconnect();
		server.disconnect();
		port1.close();
		port2.close();
	}
});

test('all six source resets in a single frame survive a slow first pass', () => {
	const parent: TSequence = {
		...makeSequence({id: 'loop', parent: null, from: 0}),
		duration: 9,
		loopDisplay: {
			sourceDurationInFrames: 8,
			durationInFrames: 8,
			startOffset: 0,
			numberOfTimes: 9 / 8,
		},
	};
	const clip: TSequence = {
		...makeSequence({id: 'audio', parent: parent.id, from: 0}),
		type: 'audio',
		duration: 8,
		src: 'tone.wav',
		playbackRate: 1,
		playbackRateCurve: {
			rate: (frame) => (frame < 8 ? 0.1 : 6),
			behavior: 'extend',
		},
		loopDisplay: {
			sourceDurationInFrames: 1,
			durationInFrames: 8,
			startOffset: 0,
			numberOfTimes: 1,
		},
		mediaFrameAtSequenceZero: 10,
		startMediaFrom: 10,
		loopVolumeCurveBehavior: 'extend',
		frozenMediaFrame: null,
		muted: false,
	};
	const {tracks} = createTimelineCalculator()({
		sequences: [parent, clip],
		overrideIdsToNodePaths: {},
	});
	const clock = tracks.find((t) => t.sequence.id === clip.id)!.sequence
		.timelineClock!;
	const passes = clock.loopPasses();
	expect(passes).toHaveLength(7);
	expect(passes[0]).toEqual({from: 0, end: 8});
	for (let i = 0; i < 6; i++) {
		expect(passes[i + 1].from).toBeCloseTo(8 + i / 6, 10);
		expect(passes[i + 1].end).toBeCloseTo(8 + (i + 1) / 6, 10);
		expect(clock.sourceAt(8 + i / 6)).toBe(10);
	}
});

test('a clipped waveform keeps fractional gaps between passes of a ramped parent', () => {
	const outer: TSequence = {
		...makeSequence({id: 'parent', parent: null, from: 0}),
		duration: 9,
		loopDisplay: {
			sourceDurationInFrames: 7,
			durationInFrames: 4.5,
			startOffset: 0,
			numberOfTimes: 2,
		},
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
	expect(child.timelineClock!.loopPasses()).toEqual([
		{from: 1, end: 4},
		{from: 5.5, end: 8.5},
	]);
	expect(
		child.loopDisplay!.durationInFrames * child.loopDisplay!.numberOfTimes,
	).toBe(7.5);
	expect(child.timelineClock!.waveformRanges!()).toEqual([
		{from: 0, end: 1, source: 0, rate: 1.5},
		{from: 1, end: 3, source: 1.5, rate: 3},
		{from: 4.5, end: 5.5, source: 0, rate: 1.5},
		{from: 5.5, end: 7.5, source: 1.5, rate: 3},
	]);

	const sampled: number[] = [];
	const nested = createTimelineCalculator()({
		sequences: [
			outer,
			{
				...audio,
				playbackRateCurve: {
					rate: (frame) => {
						sampled.push(frame);
						return 1.5;
					},
					behavior: 'extend',
				},
				loopVolumeCurveBehavior: 'extend',
				loopDisplay: {
					sourceDurationInFrames: 3,
					durationInFrames: 2,
					startOffset: 0,
					numberOfTimes: 2.5,
				},
			},
		],
		overrideIdsToNodePaths: {},
	}).tracks.find((t) => t.sequence.id === audio.id)!.sequence;
	// Layout uses the registered source duration without replaying the child.
	expect(sampled).toEqual([]);
	expect(nested.timelineClock!.loopPasses()).toEqual([
		{from: 1, end: 2.5},
		{from: 2.5, end: 3.5},
		{from: 3.5, end: 4},
		{from: 5.5, end: 7},
		{from: 7, end: 8},
		{from: 8, end: 8.5},
	]);
	expect(
		nested.loopDisplay!.durationInFrames * nested.loopDisplay!.numberOfTimes,
	).toBe(7.5);
});
