import {describe, expect, test} from 'bun:test';
import {getMediaSyncAction} from '../get-media-sync-action.js';
import {getMediaTime} from '../video/get-current-time.js';
import {getPausedMediaSeekTime} from '../video/get-paused-media-seek-time.js';

const chromeTruncateToMicroseconds = (time: number) => {
	return Math.trunc(time * 1_000_000) / 1_000_000;
};

describe('getPausedMediaSeekTime', () => {
	test('aims integer composition frames at the middle of the frame', () => {
		const fps = 30;
		for (const frame of [0, 1, 41, 44, 47, 62, 123, 246]) {
			const desiredTime = getMediaTime({
				frame,
				playbackRate: 1,
				startFrom: 0,
				fps,
			});
			const seekTime = getPausedMediaSeekTime({desiredTime, fps});
			expect(seekTime).toBeCloseTo((frame + 0.5) / fps, 10);
			expect(chromeTruncateToMicroseconds(seekTime)).toBeGreaterThanOrEqual(
				frame / fps,
			);
			expect(chromeTruncateToMicroseconds(seekTime)).toBeLessThan(
				(frame + 1) / fps,
			);
		}
	});

	test('keeps an already mid-frame timestamp inside the same frame', () => {
		const fps = 30;
		// trimBefore={45.5} shifts the inner frame and startFrom together, so the
		// first visible frame maps to media time 45.5 / fps.
		const desiredTime = getMediaTime({
			frame: 45.5,
			playbackRate: 1,
			startFrom: 45.5,
			fps,
		});
		expect(desiredTime).toBeCloseTo(45.5 / fps, 10);
		expect(getPausedMediaSeekTime({desiredTime, fps})).toBeCloseTo(
			45.5 / fps,
			10,
		);
	});

	test('does not skip ahead when playbackRate is 0.5', () => {
		const fps = 30;
		const desiredTime = getMediaTime({
			frame: 1,
			playbackRate: 0.5,
			startFrom: 0,
			fps,
		});
		expect(desiredTime * fps).toBeCloseTo(0.5, 10);
		expect(getPausedMediaSeekTime({desiredTime, fps})).toBeCloseTo(
			0.5 / fps,
			10,
		);
	});

	test('aims playbackRate 2 timestamps at the middle of the reached media frame', () => {
		const fps = 30;
		const desiredTime = getMediaTime({
			frame: 1,
			playbackRate: 2,
			startFrom: 0,
			fps,
		});
		expect(desiredTime * fps).toBeCloseTo(2, 10);
		expect(getPausedMediaSeekTime({desiredTime, fps})).toBeCloseTo(
			2.5 / fps,
			10,
		);
	});

	test('recovers the frame index when media time is a few ulps early', () => {
		const fps = 24;
		const desiredTime = getMediaTime({
			frame: 62,
			playbackRate: 1,
			startFrom: 0,
			fps,
		});
		expect(desiredTime * fps).toBeLessThan(62);
		expect(getPausedMediaSeekTime({desiredTime, fps})).toBeCloseTo(
			62.5 / fps,
			10,
		);
	});

	test('leaves non-finite times unchanged', () => {
		expect(
			getPausedMediaSeekTime({desiredTime: Number.NaN, fps: 30}),
		).toBeNaN();
		expect(
			getPausedMediaSeekTime({
				desiredTime: Number.POSITIVE_INFINITY,
				fps: 30,
			}),
		).toBe(Number.POSITIVE_INFINITY);
	});
});

describe('paused seek target through getMediaSyncAction', () => {
	const fps = 30;
	const frame = 47;
	const mediaTime = getMediaTime({
		frame,
		playbackRate: 1,
		startFrom: 0,
		fps,
	});
	const pausedSeekTime = getPausedMediaSeekTime({desiredTime: mediaTime, fps});

	test('paused sync seeks to the mid-frame target and clamps to duration', () => {
		const action = getMediaSyncAction({
			duration: 1.57,
			currentTime: 0,
			paused: true,
			ended: false,
			desiredUnclampedTime: pausedSeekTime,
			mediaTagTime: 0,
			rvcTime: null,
			isVariableFpsVideo: false,
			acceptableTimeShift: 0.45,
			lastSeekDueToShift: null,
			playing: false,
			playbackRate: 1,
			mediaTagBufferingOrStalled: false,
			playerBuffering: false,
			absoluteFrame: frame,
			onlyWarnForMediaSeekingError: false,
			isPremounting: false,
			isPostmounting: false,
			pauseWhenBuffering: true,
			mediaType: 'video',
		});
		expect(action.type).toBe('seek-due-to-shift');
		if (action.type === 'seek-due-to-shift') {
			expect(action.shouldBeTime).toBe(1.57);
		}
	});

	test('does not re-seek when already parked on the mid-frame target', () => {
		const action = getMediaSyncAction({
			duration: Number.POSITIVE_INFINITY,
			currentTime: pausedSeekTime,
			paused: true,
			ended: false,
			desiredUnclampedTime: pausedSeekTime,
			mediaTagTime: pausedSeekTime,
			rvcTime: null,
			isVariableFpsVideo: false,
			acceptableTimeShift: 0.45,
			lastSeekDueToShift: null,
			playing: false,
			playbackRate: 1,
			mediaTagBufferingOrStalled: false,
			playerBuffering: false,
			absoluteFrame: frame,
			onlyWarnForMediaSeekingError: false,
			isPremounting: false,
			isPostmounting: false,
			pauseWhenBuffering: true,
			mediaType: 'video',
		});
		expect(action.type).toBe('seek-if-not-playing');
		if (action.type === 'seek-if-not-playing') {
			expect(action.why).toBe(null);
			expect(action.shouldBeTime).toBe(pausedSeekTime);
		}
	});

	test('playing sync still uses the exact frame start', () => {
		const action = getMediaSyncAction({
			duration: Number.POSITIVE_INFINITY,
			currentTime: mediaTime,
			paused: false,
			ended: false,
			desiredUnclampedTime: mediaTime,
			mediaTagTime: mediaTime,
			rvcTime: null,
			isVariableFpsVideo: false,
			acceptableTimeShift: 0.45,
			lastSeekDueToShift: null,
			playing: true,
			playbackRate: 1,
			mediaTagBufferingOrStalled: false,
			playerBuffering: false,
			absoluteFrame: frame,
			onlyWarnForMediaSeekingError: false,
			isPremounting: false,
			isPostmounting: false,
			pauseWhenBuffering: true,
			mediaType: 'video',
		});
		expect(action.type).toBe('none');
	});
});
