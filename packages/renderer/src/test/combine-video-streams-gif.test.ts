import {afterEach, expect, mock, spyOn, test} from 'bun:test';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

mock.module('remotion/version', () => ({
	VERSION: '4.0.0-test',
}));

const callFfmpeg = require('../call-ffmpeg');
const {makeCancelSignal} = require('../make-cancel-signal');
const {combineVideoStreams} = require('../combine-video-streams');

const remotionComment = 'comment=Made with Remotion 4.0.0-test';

const spies: {mockRestore: () => void}[] = [];

afterEach(() => {
	spies.splice(0).forEach((spy) => spy.mockRestore());
});

const pinPng = path.join(
	__dirname,
	'..',
	'..',
	'..',
	'example',
	'public',
	'stuttgart-pin.png',
);

test('GIF combine generates a palette, then encodes without buffering every frame', async () => {
	const filelistDir = await fs.promises.mkdtemp(
		path.join(os.tmpdir(), 'remotion-gif-combine-'),
	);
	const output = path.join(filelistDir, 'out.gif');
	const fileListTxt = path.join(filelistDir, 'video-files.txt');
	const {cancelSignal} = makeCancelSignal();
	const calls: {args: (string | null)[]; cancelSignal: unknown}[] = [];
	const progress: number[] = [];
	let fileListContents = '';

	spies.push(
		spyOn(callFfmpeg, 'callFf').mockImplementation(((options: {
			args: (string | null)[];
			cancelSignal: unknown;
		}) => {
			calls.push({
				args: options.args,
				cancelSignal: options.cancelSignal,
			});
			const stderr = new EventEmitter();
			const promise = new Promise<void>((resolve, reject) => {
				setImmediate(() => {
					try {
						const isPalette = options.args.includes('palettegen');
						const isEncode = options.args.includes('[0:v][1:v]paletteuse');
						if (isPalette) {
							fs.writeFileSync(
								options.args[options.args.length - 1] as string,
								'palette',
							);
							fileListContents = fs.readFileSync(fileListTxt, 'utf8');
						}

						if (isEncode) {
							const inputs = options.args.flatMap(
								(arg: string | null, index: number) => {
									return arg === '-i' ? [options.args[index + 1]] : [];
								},
							);
							if (
								!fs.existsSync(String(inputs[0])) ||
								!fs.existsSync(String(inputs[1]))
							) {
								reject(new Error('GIF encode started without temp files'));
								return;
							}
						}

						stderr.emit(
							'data',
							Buffer.from(isPalette ? 'frame=    2 \n' : 'frame=    5 \n'),
						);
						resolve();
					} catch (error) {
						reject(error);
					}
				});
			});
			return Object.assign(promise, {stderr});
		}) as never),
	);

	try {
		const result = await combineVideoStreams({
			fps: 30,
			codec: 'gif',
			filelistDir,
			numberOfGifLoops: 0,
			output,
			indent: false,
			logLevel: 'error',
			onProgress: (frame: number) => {
				progress.push(frame);
			},
			files: ['/chunks/00000000.ts', '/chunks/00000001.ts'],
			addRemotionMetadata: true,
			binariesDirectory: null,
			cancelSignal,
		});

		expect(result).toBe(output);
		expect(calls).toHaveLength(2);
		expect(calls[0]?.cancelSignal).toBe(cancelSignal);
		expect(calls[1]?.cancelSignal).toBe(cancelSignal);
		expect(calls[0]?.args.join(' ')).toBe(
			[
				'-hide_banner',
				'-r',
				'30',
				'-f',
				'concat',
				'-safe',
				'0',
				'-i',
				fileListTxt,
				'-vf',
				'palettegen',
				'-frames:v',
				'1',
				'-update',
				'1',
				'-an',
				'-y',
				path.join(filelistDir, 'palette.png'),
			].join(' '),
		);
		expect(calls[1]?.args.join(' ')).toBe(
			[
				'-hide_banner',
				'-r',
				'30',
				'-f',
				'concat',
				'-safe',
				'0',
				'-i',
				fileListTxt,
				'-i',
				path.join(filelistDir, 'palette.png'),
				'-loop',
				'-1',
				'-filter_complex',
				'[0:v][1:v]paletteuse',
				'-an',
				'-c:v',
				'gif',
				'-video_track_timescale',
				'90000',
				'-metadata',
				remotionComment,
				'-y',
				output,
			].join(' '),
		);
		expect(calls[0]?.args.join(' ')).not.toContain(
			'split[v],palettegen,[v]paletteuse',
		);
		expect(calls[1]?.args.join(' ')).not.toContain(
			'split[v],palettegen,[v]paletteuse',
		);
		expect(fileListContents).toBe(
			"file '/chunks/00000000.ts'\nfile '/chunks/00000001.ts'",
		);
		expect(progress).toEqual([5]);
		expect(fs.existsSync(fileListTxt)).toBe(false);
		expect(fs.existsSync(path.join(filelistDir, 'palette.png'))).toBe(false);
	} finally {
		fs.rmSync(filelistDir, {recursive: true, force: true});
	}
});

test('GIF combine deletes the file list and palette when encoding fails', async () => {
	const filelistDir = await fs.promises.mkdtemp(
		path.join(os.tmpdir(), 'remotion-gif-combine-fail-'),
	);
	const fileListTxt = path.join(filelistDir, 'video-files.txt');
	const paletteFile = path.join(filelistDir, 'palette.png');
	let encodeCalls = 0;

	spies.push(
		spyOn(callFfmpeg, 'callFf').mockImplementation(((options: {
			args: (string | null)[];
		}) => {
			const stderr = new EventEmitter();
			const promise = new Promise<void>((resolve, reject) => {
				setImmediate(() => {
					if (options.args.includes('palettegen')) {
						fs.writeFileSync(paletteFile, 'palette');
						stderr.emit('data', Buffer.from('frame=    1 \n'));
						resolve();
						return;
					}

					encodeCalls++;
					reject(new Error('encode failed'));
				});
			});
			return Object.assign(promise, {stderr});
		}) as never),
	);

	try {
		await expect(
			combineVideoStreams({
				fps: 15,
				codec: 'gif',
				filelistDir,
				numberOfGifLoops: null,
				output: path.join(filelistDir, 'out.gif'),
				indent: false,
				logLevel: 'error',
				onProgress: () => {
					throw new Error('palette progress must not be reported');
				},
				files: ['/chunks/only.ts'],
				addRemotionMetadata: false,
				binariesDirectory: null,
				cancelSignal: undefined,
			}),
		).rejects.toThrow('encode failed');
		expect(encodeCalls).toBe(1);
		expect(fs.existsSync(fileListTxt)).toBe(false);
		expect(fs.existsSync(paletteFile)).toBe(false);
	} finally {
		fs.rmSync(filelistDir, {recursive: true, force: true});
	}
});

test('non-GIF combine still copies streams in one pass', async () => {
	const filelistDir = await fs.promises.mkdtemp(
		path.join(os.tmpdir(), 'remotion-copy-combine-'),
	);
	const calls: (string | null)[][] = [];

	spies.push(
		spyOn(callFfmpeg, 'callFf').mockImplementation(((options: {
			args: (string | null)[];
		}) => {
			calls.push(options.args);
			return Object.assign(Promise.resolve(), {stderr: null});
		}) as never),
	);

	try {
		await combineVideoStreams({
			fps: 30,
			codec: 'h264',
			filelistDir,
			numberOfGifLoops: null,
			output: path.join(filelistDir, 'out.mp4'),
			indent: false,
			logLevel: 'error',
			onProgress: () => undefined,
			files: ['/chunks/00000000.mp4'],
			addRemotionMetadata: false,
			binariesDirectory: null,
			cancelSignal: undefined,
		});
		expect(calls).toHaveLength(1);
		expect(calls[0]?.join(' ')).toContain('-c:v copy');
		expect(calls[0]?.join(' ')).not.toContain('palette');
	} finally {
		fs.rmSync(filelistDir, {recursive: true, force: true});
	}
});

test(
	'GIF combine matches the previous global-palette frames',
	async () => {
		const dir = await fs.promises.mkdtemp(
			path.join(os.tmpdir(), 'remotion-gif-palette-'),
		);
		const chunk = path.join(dir, 'chunk.ts');
		const legacyList = path.join(dir, 'legacy.txt');
		const filelistDir = path.join(dir, 'list');
		const onePass = path.join(dir, 'one.gif');
		const twoPass = path.join(dir, 'two.gif');
		await fs.promises.mkdir(filelistDir);

		try {
			await callFfmpeg.callFf({
				bin: 'ffmpeg',
				args: [
					'-hide_banner',
					'-loglevel',
					'error',
					'-loop',
					'1',
					'-i',
					pinPng,
					'-vf',
					'scale=64:64',
					'-frames:v',
					'4',
					'-r',
					'10',
					'-pix_fmt',
					'yuv420p',
					'-c:v',
					'libx264',
					'-g',
					'4',
					'-f',
					'mpegts',
					'-y',
					chunk,
				],
				indent: false,
				logLevel: 'error',
				binariesDirectory: null,
				cancelSignal: undefined,
			});
			await fs.promises.writeFile(
				legacyList,
				`file '${chunk}'\nfile '${chunk}'\n`,
			);
			await callFfmpeg.callFf({
				bin: 'ffmpeg',
				args: [
					'-hide_banner',
					'-loglevel',
					'error',
					'-r',
					'10',
					'-f',
					'concat',
					'-safe',
					'0',
					'-i',
					legacyList,
					'-loop',
					'-1',
					'-filter_complex',
					'split[v],palettegen,[v]paletteuse',
					'-an',
					'-c:v',
					'gif',
					'-video_track_timescale',
					'90000',
					'-metadata',
					remotionComment,
					'-y',
					onePass,
				],
				indent: false,
				logLevel: 'error',
				binariesDirectory: null,
				cancelSignal: undefined,
			});

			const progress: number[] = [];
			await combineVideoStreams({
				fps: 10,
				codec: 'gif',
				filelistDir,
				numberOfGifLoops: 0,
				output: twoPass,
				indent: false,
				logLevel: 'error',
				onProgress: (frame: number) => {
					progress.push(frame);
				},
				files: [chunk, chunk],
				addRemotionMetadata: true,
				binariesDirectory: null,
				cancelSignal: undefined,
			});

			expect(progress.length).toBeGreaterThan(0);
			expect(fs.existsSync(path.join(filelistDir, 'video-files.txt'))).toBe(
				false,
			);
			expect(fs.existsSync(path.join(filelistDir, 'palette.png'))).toBe(false);
			expect(fs.statSync(twoPass).size).toBeGreaterThan(0);

			const decode = async (input: string, pattern: string) => {
				await callFfmpeg.callFf({
					bin: 'ffmpeg',
					args: [
						'-hide_banner',
						'-loglevel',
						'error',
						'-i',
						input,
						'-y',
						pattern,
					],
					indent: false,
					logLevel: 'error',
					binariesDirectory: null,
					cancelSignal: undefined,
				});
			};

			await decode(onePass, path.join(dir, 'one-%d.png'));
			await decode(twoPass, path.join(dir, 'two-%d.png'));
			const frames = fs
				.readdirSync(dir)
				.filter((file) => file.startsWith('one-'))
				.map((file) => file.slice('one-'.length));
			expect(frames.length).toBeGreaterThan(1);
			for (const frame of frames) {
				expect(
					fs.readFileSync(path.join(dir, `two-${frame}`)).toString('base64'),
				).toBe(
					fs.readFileSync(path.join(dir, `one-${frame}`)).toString('base64'),
				);
			}
		} finally {
			fs.rmSync(dir, {recursive: true, force: true});
		}
	},
	{timeout: 20_000},
);
