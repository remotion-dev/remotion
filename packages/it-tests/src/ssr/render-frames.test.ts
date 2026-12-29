import {expect, test} from 'bun:test';
import {execSync} from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
	RenderInternals,
	openBrowser,
	renderFrames,
	selectComposition,
	stitchFramesToVideo,
} from '@remotion/renderer';
import {PNG} from 'pngjs';

const exampleBuild = path.join(__dirname, '..', '..', '..', 'example', 'build');

test.each([
	{id: 'audio-testing-base64', mode: 'immediate stitch'},
	{id: 'audio-testing-base64', mode: 'delayed stitch'},
	{id: 'audio-testing-base64', mode: 'delayed muted stitch'},
	{id: '22khz', mode: 'delayed stitch'},
	{id: 'audio-testing-base64', mode: 'frames only'},
])(
	'renderFrames() should keep assets until cleanup for $id with $mode (#14837)',
	async ({id, mode}) => {
		const puppeteerInstance = await openBrowser('chrome');
		const framesDir = await fs.promises.mkdtemp(
			path.join(os.tmpdir(), 'remotion-'),
		);
		try {
			const composition = await selectComposition({
				id,
				serveUrl: exampleBuild,
				puppeteerInstance,
				inputProps: {},
			});

			const outPath = path.join(framesDir, 'out.mp4');
			const muted = mode === 'delayed muted stitch';

			const {assetsInfo, frameCount, cleanup} = await renderFrames({
				composition,
				imageFormat: 'jpeg',
				muted,
				inputProps: {},
				onFrameUpdate: () => undefined,
				serveUrl: exampleBuild,
				puppeteerInstance,
				// The local staticFile() audio in 22khz starts at frame 31.
				frameRange: id === '22khz' ? [31, 35] : [0, 4],
				outputDir: framesDir,
				onStart: () => undefined,
			});

			const {assetDir} = assetsInfo.downloadMap;
			try {
				if (mode !== 'immediate stitch') {
					expect(await fs.promises.readdir(framesDir)).toHaveLength(frameCount);
				}

				if (mode === 'frames only') {
					expect(fs.existsSync(assetDir)).toBe(true);
					cleanup();
					expect(fs.existsSync(assetDir)).toBe(false);
					expect(await fs.promises.readdir(framesDir)).toHaveLength(frameCount);
					return;
				}

				await stitchFramesToVideo({
					assetsInfo,
					muted,
					force: true,
					fps: composition.fps,
					height: composition.height,
					outputLocation: outPath,
					width: composition.width,
					codec: 'h264',
					metadata: {Author: 'Lunar'},
				});
				expect(fs.existsSync(assetDir)).toBe(false);
			} finally {
				cleanup();
			}

			const probe = await RenderInternals.callFf({
				bin: 'ffprobe',
				args: [outPath],
				indent: false,
				logLevel: 'info',
				binariesDirectory: null,
				cancelSignal: undefined,
			});
			expect(probe.stderr).toMatch(/Video: h264/);
			if (muted) {
				expect(probe.stderr).not.toMatch(/Audio:/);
			} else {
				expect(probe.stderr).toMatch(/Audio: aac/);
			}
		} finally {
			RenderInternals.deleteDirectory(framesDir);
			await puppeteerInstance.close({silent: false});
		}
	},
);

test('renderFrames() should render selected frames with HTML-in-canvas motion blur (#12656)', async () => {
	const puppeteerInstance = await openBrowser('chrome');
	const selectedFramesDir = await fs.promises.mkdtemp(
		path.join(os.tmpdir(), 'remotion-selected-frames-'),
	);

	try {
		const renderSelection = async (frames: number[], accelerate: boolean) => {
			const inputProps = {accelerate};
			const composition = await selectComposition({
				id: 'ten-frame-tester',
				serveUrl: exampleBuild,
				puppeteerInstance,
				inputProps,
			});

			return renderFrames({
				composition,
				frames,
				imageFormat: 'png',
				inputProps,
				onFrameUpdate: () => undefined,
				serveUrl: exampleBuild,
				concurrency: null,
				outputDir: selectedFramesDir,
				onStart: () => undefined,
				puppeteerInstance,
			});
		};
		const selectedFramesRender = await renderSelection([5, 0, 2], false);
		expect(selectedFramesRender.frameCount).toBe(3);
		expect((await fs.promises.readdir(selectedFramesDir)).sort()).toEqual([
			'element-0.png',
			'element-2.png',
			'element-5.png',
		]);
		for (const frame of [0, 2, 5]) {
			const png = PNG.sync.read(
				await fs.promises.readFile(
					path.join(selectedFramesDir, `element-${frame}.png`),
				),
			);
			const left = 32 + frame * 32;
			// At frame 0 the earlier samples clamp to 0. Later frames include
			// four samples on either side, producing distinct blended edges.
			const probes =
				frame === 0
					? [
							[left + 1, 4],
							[left + 17, 8],
							[left + 29, 2],
						]
					: [
							[left - 13, 1],
							[left - 9, 2],
							[left + 3, 5],
						];
			for (const [x, coveredSamples] of probes) {
				const offset = (30 * png.width + x) * 4;
				const red = Math.round((coveredSamples * 255) / 8);
				expect(
					Array.from(png.data.subarray(offset, offset + 4)),
					`motion blur at frame ${frame}, x=${x}`,
				).toEqual([red, 0, 0, 255]);
			}
		}

		// The shutter straddles the change from 1× to 2×. The first four
		// samples move four pixels each, the next four move eight pixels each.
		await renderSelection([2], true);
		const ramp = PNG.sync.read(
			await fs.promises.readFile(path.join(selectedFramesDir, 'element-2.png')),
		);
		for (const [x, samples] of [
			[79, 0],
			[83, 1],
			[87, 2],
			[95, 4],
			[101, 5],
			[113, 3],
			[137, 1],
		]) {
			expect(
				ramp.data[(30 * ramp.width + x) * 4],
				`ramped motion blur at x=${x}`,
			).toBe(Math.round((samples * 255) / 8));
		}
	} finally {
		RenderInternals.deleteDirectory(selectedFramesDir);
		await puppeteerInstance.close({silent: false});
	}
});

test('renderFrames() should await async frame buffer callbacks', async () => {
	const puppeteerInstance = await openBrowser('chrome');

	try {
		const scripts = await selectComposition({
			id: 'scripts',
			serveUrl: exampleBuild,
			puppeteerInstance,
			inputProps: {},
		});
		const completedFrames: number[] = [];
		let notifyFirstFrameReceived: () => void = () => {
			throw new Error('The first frame was not received.');
		};
		const firstFrameReceived = new Promise<void>((resolve) => {
			notifyFirstFrameReceived = resolve;
		});
		let releaseFirstFrame: () => void = () => {
			throw new Error('The first frame was not received.');
		};
		const firstFrameCanFinish = new Promise<void>((resolve) => {
			releaseFirstFrame = resolve;
		});

		const render = renderFrames({
			composition: scripts,
			frames: [0],
			imageFormat: 'jpeg',
			inputProps: {},
			onFrameUpdate: () => undefined,
			serveUrl: exampleBuild,
			concurrency: 1,
			outputDir: null,
			onStart: () => undefined,
			puppeteerInstance,
			onFrameBuffer: async (_buffer, frame) => {
				if (frame === 0) {
					notifyFirstFrameReceived();
					await firstFrameCanFinish;
				}

				completedFrames.push(frame);
			},
		});

		await firstFrameReceived;
		const stateWhileCallbackIsPending = await Promise.race([
			render.then(() => 'finished' as const),
			new Promise<'pending'>((resolve) => {
				setTimeout(() => resolve('pending'), 500);
			}),
		]);
		releaseFirstFrame();
		await render;

		expect(stateWhileCallbackIsPending).toBe('pending');
		expect(completedFrames).toEqual([0]);
	} finally {
		await puppeteerInstance.close({silent: false});
	}
});

const getChildChromeProcesses = () =>
	execSync(`ps -o pid=,args= --ppid ${process.pid}`, {encoding: 'utf8'})
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => /chrom/i.test(line))
		.map((line) => Number(line.split(' ')[0]));

test.skipIf(process.platform !== 'linux')(
	'renderFrames() should close the replacement browser after Chrome crashes',
	async () => {
		const puppeteerInstance = await openBrowser('chrome');
		const tenFrameTester = await selectComposition({
			id: 'ten-frame-tester',
			serveUrl: exampleBuild,
			puppeteerInstance,
			inputProps: {},
		});
		await puppeteerInstance.close({silent: false});
		expect(getChildChromeProcesses()).toEqual([]);

		let crashedPid: number | null = null;
		const {frameCount, cleanup} = await renderFrames({
			composition: tenFrameTester,
			imageFormat: 'jpeg',
			inputProps: {},
			serveUrl: exampleBuild,
			concurrency: 1,
			outputDir: null,
			onFrameBuffer: () => undefined,
			onStart: () => undefined,
			onFrameUpdate: () => {
				if (crashedPid !== null) {
					return;
				}

				const [pid] = getChildChromeProcesses();
				crashedPid = pid;
				process.kill(pid, 'SIGKILL');
			},
		});

		cleanup();
		expect(crashedPid).not.toBe(null);
		expect(frameCount).toBe(10);

		let remaining = getChildChromeProcesses();
		for (let i = 0; i < 50 && remaining.length > 0; i++) {
			await new Promise((resolve) => {
				setTimeout(resolve, 100);
			});
			remaining = getChildChromeProcesses();
		}

		for (const pid of remaining) {
			process.kill(pid, 'SIGKILL');
		}

		expect(remaining).toEqual([]);
	},
);
