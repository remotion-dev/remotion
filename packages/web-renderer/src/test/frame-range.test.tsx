import {ALL_FORMATS, BlobSource, EncodedPacketSink, Input} from 'mediabunny';
import {expect, test} from 'vitest';
import type {RenderMediaOnWebProgress} from '../render-media-on-web';
import {renderMediaOnWeb} from '../render-media-on-web';
import '../symbol-dispose';

test('should reject with invalid frame range', async (t) => {
	const Component: React.FC = () => {
		return null;
	};

	const prom = renderMediaOnWeb({
		composition: {
			component: Component,
			id: 'frame-range-test',
			width: 400,
			height: 400,
			fps: 30,
			durationInFrames: 20,
		},
		inputProps: {},
		frameRange: [-10, 50],
		outputTarget:
			t.task.file.projectName === 'webkit' ? 'arraybuffer' : 'web-fs',
		licenseKey: 'free-license',
	});
	await expect(prom).rejects.toThrow(
		'The "durationInFrames" of the composition was evaluated to be 20, but frame range -10-50 is not inbetween 0-19',
	);
});

test('a partial render reports progress only until completion and encodes the selected duration', async (t) => {
	if (t.task.file.projectName === 'webkit') {
		t.skip();
		return;
	}

	const fps = 30;
	const frameRange: [number, number] = [10, 15];
	const expectedFrames = frameRange[1] - frameRange[0] + 1;
	const updates: RenderMediaOnWebProgress[] = [];
	const result = await renderMediaOnWeb({
		composition: {
			component: () => null,
			id: 'frame-range-test',
			width: 100,
			height: 100,
			fps,
			durationInFrames: 20,
		},
		inputProps: {},
		frameRange,
		outputTarget: 'arraybuffer',
		licenseKey: 'free-license',
		muted: true,
		onFrame: async (frame) => {
			// Give the first frame a measurable duration for the time estimate.
			if (updates.length === 0)
				await new Promise((resolve) => setTimeout(resolve, 40));
			return frame;
		},
		onProgress: (progress) => {
			updates.push({...progress});
		},
	});

	const completed = updates.length;
	expect(completed).toBeGreaterThan(1);
	expect(updates[0].renderedFrames).toBeGreaterThan(0);
	expect(updates[0].encodedFrames).toBeLessThan(expectedFrames);
	expect(updates[0].renderEstimatedTime).toBeGreaterThan(0);
	expect(updates[0].doneIn).toBeNull();
	expect(updates[0].progress).toBeGreaterThan(0);
	expect(updates[0].progress).toBeLessThan(1);
	expect(updates[completed - 1]).toEqual({
		renderedFrames: expectedFrames,
		encodedFrames: expectedFrames,
		doneIn: expect.any(Number),
		renderEstimatedTime: 0,
		progress: 1,
	});

	using input = new Input({
		formats: ALL_FORMATS,
		source: new BlobSource(await result.getBlob()),
	});
	expect(await input.computeDuration()).toBeCloseTo(expectedFrames / fps, 5);

	// A pending update would fire within the 250 ms throttle interval.
	await new Promise((resolve) => setTimeout(resolve, 500));
	expect(updates).toHaveLength(completed);
});

test.for([
	{frames: 1, fps: 30, replaceFrame: false},
	{frames: 2, fps: 30, replaceFrame: true},
	{frames: 61, fps: 30, replaceFrame: false},
	{frames: 7, fps: 24, replaceFrame: false},
	{frames: 7, fps: 60, replaceFrame: false},
])(
	'should preserve the final MP4 sample duration for $frames frames at $fps fps (replacement: $replaceFrame)',
	async ({frames, fps, replaceFrame}, t) => {
		if (t.task.file.projectName === 'webkit') {
			t.skip();
			return;
		}

		const result = await renderMediaOnWeb({
			composition: {
				component: () => null,
				id: 'final-sample-duration-test',
				width: 160,
				height: 96,
				fps,
				durationInFrames: frames,
			},
			inputProps: {},
			container: 'mp4',
			videoCodec: 'h264',
			muted: true,
			outputTarget: 'arraybuffer',
			licenseKey: 'free-license',
			onFrame: replaceFrame
				? (frame) => new VideoFrame(frame, {timestamp: frame.timestamp})
				: undefined,
		});

		using input = new Input({
			formats: ALL_FORMATS,
			source: new BlobSource(await result.getBlob()),
		});
		const track = await input.getPrimaryVideoTrack();
		if (!track) {
			throw new Error('Expected a video track');
		}

		expect(await track.computeDuration()).toBeCloseTo(frames / fps, 5);
		let packetCount = 0;
		let finalDuration: number | null = null;
		for await (const packet of new EncodedPacketSink(track).packets()) {
			packetCount++;
			finalDuration = packet.duration;
		}

		expect(packetCount).toBe(frames);
		expect(finalDuration).toBeCloseTo(1 / fps, 5);
	},
);
