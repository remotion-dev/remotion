import {VideoSample} from 'mediabunny';
import {expect, onTestFinished, test} from 'vitest';
import {makePreviewSampleResizer} from '../resize-preview-sample';

test.each(['width', 'height'] as const)(
	'a 1px preview %s keeps the other dimension positive',
	(axis) => {
		const landscape = axis === 'width';
		const canvas = new OffscreenCanvas(
			landscape ? 1920 : 800,
			landscape ? 800 : 1920,
		);
		const context = canvas.getContext('2d');
		if (!context) {
			throw new Error('Could not get 2d context');
		}

		context.fillRect(0, 0, canvas.width, canvas.height);
		const sample = new VideoSample(canvas, {timestamp: 0, duration: 1 / 30});
		onTestFinished(() => sample.close());
		const resizer = makePreviewSampleResizer({axis, size: 1});
		onTestFinished(() => resizer.dispose());
		const frame = resizer.resize(sample);
		onTestFinished(() => frame.close());
		expect([frame.displayWidth, frame.displayHeight]).toEqual([1, 1]);
	},
);
