import {rmSync, writeFileSync} from 'fs';
import {join} from 'path';
import {VERSION} from 'remotion/version';
import {callFf} from './call-ffmpeg';
import type {Codec} from './codec';
import {convertNumberOfGifLoopsToFfmpegSyntax} from './convert-number-of-gif-loops-to-ffmpeg';
import type {LogLevel} from './log-level';
import {Log} from './logger';
import type {CancelSignal} from './make-cancel-signal';
import {parseFfmpegProgress} from './parse-ffmpeg-progress';
import {truthy} from './truthy';

export const combineVideoStreams = async ({
	fps,
	codec,
	filelistDir,
	numberOfGifLoops,
	output,
	indent,
	logLevel,
	onProgress,
	files,
	addRemotionMetadata,
	binariesDirectory,
	cancelSignal,
}: {
	fps: number;
	codec: Codec;
	filelistDir: string;
	numberOfGifLoops: number | null;
	output: string;
	indent: boolean;
	logLevel: LogLevel;
	onProgress: (p: number) => void;
	files: string[];
	addRemotionMetadata: boolean;
	binariesDirectory: string | null;
	cancelSignal: CancelSignal | undefined;
}) => {
	const fileList = files.map((p) => `file '${p}'`).join('\n');

	const fileListTxt = join(filelistDir, 'video-files.txt');
	writeFileSync(fileListTxt, fileList);
	const startTime = Date.now();

	// One `split[v],palettegen,[v]paletteuse` graph buffers every decoded frame,
	// because palettegen emits its palette only at the end. Two passes over the
	// concat list keep that global palette and bound memory to a single decode.
	// https://github.com/remotion-dev/remotion/issues/14044
	if (codec === 'gif') {
		const paletteFile = join(filelistDir, 'palette.png');
		const paletteCommand = [
			'-hide_banner',
			'-r',
			String(fps),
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
			paletteFile,
		];
		const encodeCommand = [
			'-hide_banner',
			'-r',
			String(fps),
			'-f',
			'concat',
			'-safe',
			'0',
			'-i',
			fileListTxt,
			'-i',
			paletteFile,
			numberOfGifLoops === null ? null : '-loop',
			numberOfGifLoops === null
				? null
				: convertNumberOfGifLoopsToFfmpegSyntax(numberOfGifLoops),
			'-filter_complex',
			'[0:v][1:v]paletteuse',
			'-an',
			'-c:v',
			'gif',
			// Keep the MP4/MOV video time base consistent with the initial encoding.
			'-video_track_timescale',
			'90000',
			addRemotionMetadata ? `-metadata` : null,
			addRemotionMetadata ? `comment=Made with Remotion ${VERSION}` : null,
			'-y',
			output,
		].filter(truthy);

		try {
			Log.verbose(
				{indent, logLevel},
				`Generating GIF palette, command: ${paletteCommand.join(' ')}`,
			);
			const paletteTask = callFf({
				args: paletteCommand,
				bin: 'ffmpeg',
				indent,
				logLevel,
				binariesDirectory,
				cancelSignal,
			});
			paletteTask.stderr?.on('data', (data: Buffer) => {
				const text = data.toString('utf8');
				const parsed = parseFfmpegProgress(text, fps);
				if (parsed === undefined) {
					Log.verbose({indent, logLevel}, text);
				} else {
					Log.verbose(
						{indent, logLevel},
						`Read ${parsed} frames for GIF palette`,
					);
				}
			});
			await paletteTask;

			Log.verbose(
				{indent, logLevel},
				`Combining video with reencoding, command: ${encodeCommand.join(' ')}`,
			);
			const task = callFf({
				args: encodeCommand,
				bin: 'ffmpeg',
				indent,
				logLevel,
				binariesDirectory,
				cancelSignal,
			});
			task.stderr?.on('data', (data: Buffer) => {
				const parsed = parseFfmpegProgress(data.toString('utf8'), fps);
				if (parsed === undefined) {
					Log.verbose({indent, logLevel}, data.toString('utf8'));
				} else {
					Log.verbose({indent, logLevel}, `Encoded ${parsed} video frames`);
					onProgress(parsed);
				}
			});
			await task;
			Log.verbose(
				{indent, logLevel},
				`Finished combining video in ${Date.now() - startTime}ms`,
			);
			return output;
		} finally {
			rmSync(fileListTxt, {force: true});
			rmSync(paletteFile, {force: true});
		}
	}

	const command = [
		'-hide_banner',
		'-r',
		String(fps),
		'-f',
		'concat',
		'-safe',
		'0',
		'-i',
		fileListTxt,
		numberOfGifLoops === null ? null : '-loop',
		numberOfGifLoops === null
			? null
			: convertNumberOfGifLoopsToFfmpegSyntax(numberOfGifLoops),
		'-an',
		'-c:v',
		'copy',
		// Keep the MP4/MOV video time base consistent with the initial encoding.
		'-video_track_timescale',
		'90000',
		codec === 'h265' ? '-tag:v' : null,
		codec === 'h265' ? 'hvc1' : null,
		addRemotionMetadata ? `-metadata` : null,
		addRemotionMetadata ? `comment=Made with Remotion ${VERSION}` : null,
		'-y',
		output,
	].filter(truthy);

	Log.verbose(
		{indent, logLevel},
		`Combining video without reencoding, command: ${command.join(' ')}`,
	);

	try {
		const task = callFf({
			args: command,
			bin: 'ffmpeg',
			indent,
			logLevel,
			binariesDirectory,
			cancelSignal,
		});
		task.stderr?.on('data', (data: Buffer) => {
			const parsed = parseFfmpegProgress(data.toString('utf8'), fps);
			if (parsed === undefined) {
				Log.verbose({indent, logLevel}, data.toString('utf8'));
			} else {
				Log.verbose({indent, logLevel}, `Encoded ${parsed} video frames`);
				onProgress(parsed);
			}
		});
		await task;
		Log.verbose(
			{indent, logLevel},
			`Finished combining video in ${Date.now() - startTime}ms`,
		);
		return output;
	} catch (e) {
		rmSync(fileListTxt, {recursive: true});
		throw e;
	}
};
