import {Internals} from 'remotion';
import {expect, test} from 'vitest';
import {getSourceWindow, getTimeInSeconds} from '../get-time-in-seconds';

test('should not return negative time for looping video with trim', () => {
	const result = getTimeInSeconds({
		unloopedTimeInSeconds: 17.047,
		playbackRate: 1,
		loop: true,
		trimBefore: 640,
		trimAfter: 1800,
		mediaDurationInSeconds: 596.4741950113379,
		fps: 24,
		ifNoMediaDuration: 'fail',
		src: 'https://remotion.media/BigBuckBunny.mp4',
	});

	expect(result).not.toBeNull();
	expect(result).toBeGreaterThanOrEqual(0);
});

test('the ramp clock runs across a cut and the audio skips the discarded range', () => {
	const ranges = [
		{from: 0, to: 30},
		{from: 90, to: 120},
	];
	const playbackRate = () => 2;
	const at = (frame: number) =>
		Internals.getPlaybackState({
			frame,
			playbackRate,
			startsAt: 0,
			loopDuration: null,
			behavior: 'repeat',
		});
	const before = at(14);
	const after = at(15);
	expect(
		getSourceWindow({
			ranges,
			position: before.position,
			duration: 0,
			loop: false,
		})[0].from,
	).toBe(28);
	expect(
		getSourceWindow({
			ranges,
			position: after.position,
			duration: 0,
			loop: false,
		})[0].from,
	).toBe(90);
	expect(after.callbackFrame).toBe(15);
	expect(
		getSourceWindow({
			ranges,
			position: before.position,
			duration: at(16).position - before.position,
			loop: false,
		}),
	).toEqual([
		{from: 28, duration: 2},
		{from: 90, duration: 2},
	]);
});
