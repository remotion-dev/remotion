import {expect, test} from 'bun:test';
import {getMissedFramesForCodecs} from './test-utils';

test(
	'renders correct frames from embedded WebM and MP4 across video components',
	async () => {
		const missedFrames = await getMissedFramesForCodecs();
		expect(missedFrames.webm.normal, 'WebM Html5Video').toBeLessThanOrEqual(8);
		expect(missedFrames.webm.offthread, 'WebM OffthreadVideo').toBe(0);
		expect(missedFrames.webm.codec, 'WebM @remotion/media Video').toBe(0);
		expect(missedFrames.mp4.normal, 'MP4 Html5Video').toBeLessThanOrEqual(8);
		expect(missedFrames.mp4.offthread, 'MP4 OffthreadVideo').toBe(0);
		expect(missedFrames.mp4.codec, 'MP4 @remotion/media Video').toBe(0);
		expect(
			missedFrames.fractionalTrim,
			'MP4 OffthreadVideo fractional trim',
		).toBe(0);
	},
	{retry: 3, timeout: 90000},
);
