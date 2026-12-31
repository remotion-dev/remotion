import {rmSync, writeFileSync} from 'fs';
import {join} from 'path';
import {VERSION} from 'remotion/version';
import {
	AAC_PACKET_SAMPLES,
	AAC_PREROLL_PACKETS,
	getClosestAacPacket,
	AAC_ENCODER_DELAY_IN_PACKETS,
} from './aac-priming';
import {callFf} from './call-ffmpeg';
import type {LogLevel} from './log-level';
import {Log} from './logger';
import type {CancelSignal} from './make-cancel-signal';
import type {AudioCodec} from './options/audio-codec';
import {getAudioEncoderArgs} from './options/audio-codec';
import {parseFfmpegProgress} from './parse-ffmpeg-progress';
import {truthy} from './truthy';

const encodeAudio = async ({
	files,
	resolvedAudioCodec,
	audioBitrate,
	filelistDir,
	output,
	indent,
	logLevel,
	addRemotionMetadata,
	fps,
	binariesDirectory,
	cancelSignal,
	onProgress,
}: {
	files: string[];
	resolvedAudioCodec: AudioCodec;
	audioBitrate: string | null;
	filelistDir: string;
	output: string;
	indent: boolean;
	logLevel: LogLevel;
	addRemotionMetadata: boolean;
	fps: number;
	binariesDirectory: string | null;
	cancelSignal: CancelSignal | undefined;
	onProgress: (frames: number) => void;
}) => {
	const fileList = files.map((p) => `file '${p}'`).join('\n');
	const fileListTxt = join(filelistDir, 'audio-files.txt');
	writeFileSync(fileListTxt, fileList);
	const startCombining = Date.now();

	const command = [
		'-hide_banner',
		'-f',
		'concat',
		'-safe',
		'0',
		'-i',
		fileListTxt,
		...getAudioEncoderArgs(resolvedAudioCodec, audioBitrate),
		'-vn',
		addRemotionMetadata ? `-metadata` : null,
		addRemotionMetadata ? `comment=Made with Remotion ${VERSION}` : null,
		'-y',
		output,
	];
	Log.verbose(
		{indent, logLevel},
		`Combining audio with re-encoding, command: ${command.join(' ')}`,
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
			const utf8 = data.toString('utf8');
			const parsed = parseFfmpegProgress(utf8, fps);
			if (parsed === undefined) {
				Log.verbose({indent, logLevel}, utf8);
			} else {
				onProgress(parsed);
				Log.verbose({indent, logLevel}, `Encoded ${parsed} audio frames`);
			}
		});
		await task;
		Log.verbose(
			{indent, logLevel},
			`Encoded audio in ${Date.now() - startCombining}ms`,
		);
		return output;
	} catch (e) {
		rmSync(fileListTxt, {recursive: true});
		throw e;
	}
};

const combineAudioSeamlessly = async ({
	files,
	filelistDir,
	indent,
	logLevel,
	output,
	chunkDurationsInFrames,
	addRemotionMetadata,
	fps,
	binariesDirectory,
	cancelSignal,
	onProgress,
	sampleRate,
}: {
	files: string[];
	filelistDir: string;
	logLevel: LogLevel;
	output: string;
	chunkDurationsInFrames: number[];
	addRemotionMetadata: boolean;
	fps: number;
	binariesDirectory: string | null;
	cancelSignal: CancelSignal | undefined;
	indent: boolean;
	onProgress: (frames: number) => void;
	sampleRate: number;
}) => {
	if (chunkDurationsInFrames.length !== files.length) {
		throw new Error(
			`Expected one audio file per chunk (${chunkDurationsInFrames.length}), got ${files.length}`,
		);
	}

	const startConcatenating = Date.now();
	const packetToMicroseconds = (packets: number) =>
		(packets * AAC_PACKET_SAMPLES * 1_000_000) / sampleRate;
	let framesBefore = 0;
	const fileList = files
		.map((p, i) => {
			const isLast = i === files.length - 1;
			const start = getClosestAacPacket(framesBefore / fps, sampleRate);
			framesBefore += chunkDurationsInFrames[i];
			const endTime = framesBefore / fps;
			// Keep a partial final packet. All interior cuts share a packet boundary.
			const end = isLast
				? Math.ceil(Math.round(endTime * sampleRate) / AAC_PACKET_SAMPLES)
				: getClosestAacPacket(endTime, sampleRate);

			// Only the first chunk keeps encoder priming. Later chunks also
			// include preroll, limited by the start of the composition.
			const skip =
				AAC_ENCODER_DELAY_IN_PACKETS + Math.min(start, AAC_PREROLL_PACKETS);
			// The concat demuxer seeks backwards and excludes the outpoint.
			// Round inward so a fractional microsecond never adds a packet.
			const inpoint = i === 0 ? 0 : Math.ceil(packetToMicroseconds(skip));
			const outpoint = Math.floor(packetToMicroseconds(skip + end - start));
			// A very short chunk can start and end at the same packet.
			if (inpoint >= outpoint) {
				return null;
			}

			return [
				`file '${p}'`,
				`inpoint ${inpoint}us`,
				`outpoint ${outpoint}us`,
			].join('\n');
		})
		.filter(truthy)
		.join('\n');

	const fileListTxt = join(filelistDir, 'audio-files.txt');

	writeFileSync(fileListTxt, fileList);

	const command = [
		'-hide_banner',
		'-f',
		'concat',
		'-safe',
		'0',
		'-i',
		fileListTxt,
		'-c:a',
		'copy',
		'-vn',
		addRemotionMetadata ? `-metadata` : null,
		addRemotionMetadata ? `comment=Made with Remotion ${VERSION}` : null,
		'-y',
		output,
	];
	Log.verbose(
		{indent, logLevel},
		`Combining AAC audio seamlessly, command: ${command.join(' ')}`,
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
			const utf8 = data.toString('utf8');
			const parsed = parseFfmpegProgress(utf8, fps);
			if (parsed !== undefined) {
				onProgress(parsed);
				Log.verbose({indent, logLevel}, `Encoded ${parsed} audio frames`);
			}
		});
		await task;
		Log.verbose(
			{indent, logLevel},
			`Combined audio seamlessly in ${Date.now() - startConcatenating}ms`,
		);
		return output;
	} catch (e) {
		rmSync(fileListTxt, {recursive: true});
		Log.error({indent, logLevel}, e);
		throw e;
	}
};

export const createCombinedAudio = ({
	seamless,
	filelistDir,
	files,
	indent,
	logLevel,
	audioBitrate,
	resolvedAudioCodec,
	output,
	chunkDurationsInFrames,
	addRemotionMetadata,
	binariesDirectory,
	fps,
	cancelSignal,
	onProgress,
	sampleRate,
}: {
	seamless: boolean;
	filelistDir: string;
	files: string[];
	indent: boolean;
	logLevel: LogLevel;
	audioBitrate: string | null;
	resolvedAudioCodec: AudioCodec;
	output: string;
	chunkDurationsInFrames: number[];
	addRemotionMetadata: boolean;
	binariesDirectory: string | null;
	fps: number;
	cancelSignal: CancelSignal | undefined;
	onProgress: (frames: number) => void;
	sampleRate: number;
}): Promise<string> => {
	if (seamless) {
		return combineAudioSeamlessly({
			filelistDir,
			files,
			indent,
			logLevel,
			output,
			chunkDurationsInFrames,
			addRemotionMetadata,
			binariesDirectory,
			fps,
			cancelSignal,
			onProgress,
			sampleRate,
		});
	}

	return encodeAudio({
		filelistDir,
		files,
		resolvedAudioCodec,
		audioBitrate,
		output,
		indent,
		logLevel,
		addRemotionMetadata,
		binariesDirectory,
		fps,
		cancelSignal,
		onProgress,
	});
};
