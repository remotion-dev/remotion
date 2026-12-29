import {expect, test} from 'bun:test';
import {
	getMissedFramesWithPlaybackrate,
	getMissedFramesWithTrimApplied,
} from './test-utils';

//playback rate, ensure no frames are missed

test(
	'should render frames with correct playback speed - MP4 codec video',
	async () => {
		const missedFrames = await getMissedFramesWithPlaybackrate('codec');
		expect(missedFrames).toBeLessThanOrEqual(0);
	},
	{
		timeout: 90000,
	},
);

//should ensure that trimmed version is as expected

test(
	'should render correct frames after applying trim - MP4 codec video',
	async () => {
		const missedFrames = await getMissedFramesWithTrimApplied('codec');
		expect(missedFrames).toBeLessThanOrEqual(0);
	},
	{
		timeout: 90000,
	},
);
