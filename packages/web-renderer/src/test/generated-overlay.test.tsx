import {test} from 'vitest';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {expectExactPixels} from './expect-native-pixels';
import {generatedOverlay} from './fixtures/absolute-overlay';

test('absolute decorations respect child paint order and group opacity', async (t) => {
	const frames = Array.from(
		{length: generatedOverlay.durationInFrames},
		(_, frame) => frame,
	);
	const results = await renderFramesOnWeb({
		composition: generatedOverlay,
		frames,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	for (const frame of frames) {
		if (frame === 27 || frame === 28 || frame === 33) continue;
		// Firefox can sample the upper and lower rows of the rotated texture
		// differently from a flat rectangle. Compare the same projected plane.
		if (frame === 17 && t.task.file.projectName === 'firefox') {
			await expectExactPixels(
				generatedOverlay,
				await results[28].blob({format: 'png'}),
				await results[17].blob({format: 'png'}),
			);
			continue;
		}

		if (frame === 26) {
			await expectExactPixels(
				generatedOverlay,
				await results[27].blob({format: 'png'}),
				await results[26].blob({format: 'png'}),
			);
			continue;
		}

		if (frame === 19) {
			await expectExactPixels(
				generatedOverlay,
				await results[33].blob({format: 'png'}),
				await results[frame].blob({format: 'png'}),
			);
			continue;
		}

		const canvas = new OffscreenCanvas(360, 240);
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = 'white';
		ctx.fillRect(0, 0, 360, 240);
		// Composite both rectangles as one layer so the browser rounds opacity.
		const layer = new OffscreenCanvas(360, 240).getContext('2d')!;
		if (frame === 25 || frame === 29 || frame === 30) {
			if (frame === 30) {
				layer.fillStyle = 'black';
				layer.fillRect(120, 0, 1, 240);
				layer.fillStyle = 'blue';
				layer.fillRect(60, 140, 40, 40);
				layer.globalCompositeOperation = 'destination-over';
				layer.fillStyle = 'orange';
				layer.fillRect(0, 0, 120, 240);
				layer.globalCompositeOperation = 'source-over';
			}

			layer.fillStyle = 'lime';
			layer.fillRect(0, 0, 120, 120);
		} else if (frame >= 20) {
			layer.fillStyle = 'red';
			layer.fillRect(0, 0, 200, 200);
			if (frame === 21) {
				layer.fillStyle = 'lime';
				layer.fillRect(0, 0, 120, 120);
			}

			layer.fillStyle = 'blue';
			layer.fillRect(24, 60, 312, 120);
			if (frame !== 21) {
				if (frame === 32) layer.globalAlpha = 0.5;
				layer.fillStyle = 'lime';
				layer.fillRect(0, 0, 120, 120);
			}

			if (frame === 24) {
				layer.fillStyle = 'magenta';
				layer.fillRect(0, 0, 80, 100);
			}
		} else if (frame === 18) {
			layer.fillStyle = 'lime';
			layer.fillRect(0, 0, 40, 20);
			layer.fillStyle = 'blue';
			layer.fillRect(0, 150, 120, 50);
		} else if (frame === 17) {
			layer.fillStyle = 'blue';
			layer.fillRect(102, 60, 156, 120);
		} else if (frame >= 9 && frame <= 12) {
			layer.fillStyle = 'red';
			layer.fillRect(frame === 10 ? 100 : 0, 0, 160, 200);
			const raised = () => {
				layer.fillStyle = 'lime';
				layer.fillRect(frame === 10 ? 10 : 170, 0, 100, 200);
			};

			if (frame === 11) raised();
			layer.fillStyle = 'blue';
			layer.fillRect(24, 60, 312, 120);
			if (frame !== 11) raised();
			if (frame === 12) {
				layer.fillStyle = 'red';
				layer.fillRect(260, 0, 70, 200);
			}
		} else {
			layer.fillStyle = 'lime';
			if (frame < 6) layer.fillRect(0, 0, 180, 200);
			else if (frame !== 8 && frame !== 14 && frame !== 16)
				layer.fillRect(40, 20, 260, 200);
			layer.fillStyle = 'blue';
			// Only ::before with a positioned child is covered on the left.
			const left = frame === 1 || frame === 4 ? 180 : 24;
			layer.fillRect(
				left,
				60,
				(frame === 15 ? 40 : frame === 7 ? 200 : 336) - left,
				120,
			);
		}

		if (frame === 14 && 'filter' in ctx) ctx.filter = 'opacity(0.4)';
		else if (frame === 3 || frame === 12 || frame === 14 || frame === 18)
			ctx.globalAlpha = 0.4;
		ctx.drawImage(layer.canvas, 0, 0);
		await expectExactPixels(
			{
				...generatedOverlay,
				cases: [{composition: generatedOverlay, frame}],
				columns: 1,
			},
			await canvas.convertToBlob(),
			await results[frame].blob({format: 'png'}),
		);
	}
});
