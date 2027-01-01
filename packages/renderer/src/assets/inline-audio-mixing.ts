import fs, {writeSync} from 'node:fs';
import path from 'node:path';
import type {InlineAudioAsset} from 'remotion/no-react';
import {deleteDirectory} from '../delete-directory';
import type {LogLevel} from '../log-level';
import type {CancelSignal} from '../make-cancel-signal';
import {applyPitchCurve, type PitchCurve} from './apply-pitch-curve';
import {applyToneFrequencyUsingFfmpeg} from './apply-tone-frequency';
import {makeAndReturn} from './download-map';

const numberTo32BiIntLittleEndian = (num: number) => {
	return new Uint8Array([
		num & 0xff,
		(num >> 8) & 0xff,
		(num >> 16) & 0xff,
		(num >> 24) & 0xff,
	]);
};

const numberTo16BitLittleEndian = (num: number) => {
	return new Uint8Array([num & 0xff, (num >> 8) & 0xff]);
};

/**
 * When multiplying seconds by sample rate, floating point errors can cause
 * results like 244799.99999999997 instead of 244800 (5.1 * 48000).
 * This snaps to the nearest integer when within tolerance,
 * preventing Math.floor/Math.ceil from rounding incorrectly.
 */
const correctFloatingPointError = (value: number): number => {
	const rounded = Math.round(value);
	if (Math.abs(value - rounded) < 0.00001) {
		return rounded;
	}

	return value;
};

const BIT_DEPTH = 16;
const BYTES_PER_SAMPLE = BIT_DEPTH / 8;
const NUMBER_OF_CHANNELS = 2;
const WAV_HEADER_SIZE = 44;

export type InlineAudioTrack = {
	outName: string;
	startInSamples: number;
	durationInSamples: number;
};

export const makeInlineAudioMixing = (dir: string, sampleRate: number) => {
	const folderToAdd = makeAndReturn(dir, 'remotion-inline-audio-mixing');
	const openFiles: Record<string, number> = {};
	const writtenHeaders: Record<string, boolean> = {};
	const toneFrequencies: Record<string, number> = {};
	const pitchCurves = new Map<string, PitchCurve>();
	let pitchRange: {firstSample: number; length: number} | null = null;
	const sampleAt = (frame: number, fps: number, offset: number) =>
		Math.floor(correctFloatingPointError((frame / fps + offset) * sampleRate));
	const startTimesInSamples: Record<string, number> = {};
	const writtenDataSizes: Record<string, number> = {};

	const cleanup = () => {
		for (const fileName of Object.keys(openFiles)) {
			try {
				fs.closeSync(openFiles[fileName]);
				delete openFiles[fileName];
			} catch {}
		}

		deleteDirectory(folderToAdd);
	};

	const getListOfAssets = (): InlineAudioTrack[] => {
		return Object.keys(writtenHeaders)
			.map((outName) => ({
				outName,
				startInSamples: startTimesInSamples[outName],
				durationInSamples:
					writtenDataSizes[outName] / (NUMBER_OF_CHANNELS * BYTES_PER_SAMPLE),
			}))
			.sort((a, b) => a.startInSamples - b.startInSamples);
	};

	const getFilePath = (asset: InlineAudioAsset) => {
		return path.join(folderToAdd, `${asset.id}.wav`);
	};

	const ensureAsset = (asset: InlineAudioAsset) => {
		const filePath = getFilePath(asset);
		if (openFiles[filePath] === undefined) {
			openFiles[filePath] = fs.openSync(
				filePath,
				asset.pitchCurve ? 'w+' : 'w',
			);
		}

		if (writtenHeaders[filePath]) {
			return;
		}

		writtenHeaders[filePath] = true;
		writtenDataSizes[filePath] = 0;

		const fd = openFiles[filePath];
		writeSync(fd, new Uint8Array([0x52, 0x49, 0x46, 0x46]), 0, 4, 0); // "RIFF"
		writeSync(fd, numberTo32BiIntLittleEndian(36), 0, 4, 4); // Remaining size
		writeSync(fd, new Uint8Array([0x57, 0x41, 0x56, 0x45]), 0, 4, 8); // "WAVE"
		writeSync(fd, new Uint8Array([0x66, 0x6d, 0x74, 0x20]), 0, 4, 12); // "fmt "
		writeSync(fd, new Uint8Array([BIT_DEPTH, 0x00, 0x00, 0x00]), 0, 4, 16); // fmt chunk size = 16
		writeSync(fd, new Uint8Array([0x01, 0x00]), 0, 2, 20); // Audio format (PCM) = 1, set 3 if float32 would be true
		writeSync(fd, new Uint8Array([NUMBER_OF_CHANNELS, 0x00]), 0, 2, 22); // Number of channels
		writeSync(fd, numberTo32BiIntLittleEndian(sampleRate), 0, 4, 24); // Sample rate
		writeSync(
			fd,
			numberTo32BiIntLittleEndian(
				sampleRate * NUMBER_OF_CHANNELS * BYTES_PER_SAMPLE,
			),
			0,
			4,
			28,
		); // Byte rate
		writeSync(
			fd,
			numberTo16BitLittleEndian(NUMBER_OF_CHANNELS * BYTES_PER_SAMPLE),
			0,
			2,
			32,
		); // Block align
		writeSync(fd, numberTo16BitLittleEndian(BIT_DEPTH), 0, 2, 34); // Bits per sample
		writeSync(fd, new Uint8Array([0x64, 0x61, 0x74, 0x61]), 0, 4, 36); // "data"
		writeSync(fd, numberTo32BiIntLittleEndian(0), 0, 4, 40); // Data size
	};

	const finish = async ({
		binariesDirectory,
		indent,
		logLevel,
		cancelSignal,
		sampleRate: finishSampleRate,
	}: {
		indent: boolean;
		logLevel: LogLevel;
		binariesDirectory: string | null;
		cancelSignal: CancelSignal | undefined;
		sampleRate: number;
	}) => {
		for (const fileName of Object.keys(writtenHeaders)) {
			const fd = openFiles[fileName];
			const dataSize = Math.max(0, fs.fstatSync(fd).size - WAV_HEADER_SIZE);
			writtenDataSizes[fileName] = dataSize;
			writeSync(fd, numberTo32BiIntLittleEndian(36 + dataSize), 0, 4, 4);
			writeSync(fd, numberTo32BiIntLittleEndian(dataSize), 0, 4, 40);
			const curve = pitchCurves.get(fileName);
			if (curve) {
				await applyPitchCurve({
					fd,
					curve,
					headerSize: WAV_HEADER_SIZE,
					outputLength: dataSize / (NUMBER_OF_CHANNELS * BYTES_PER_SAMPLE),
					sampleRate: finishSampleRate,
					cancelSignal,
				});
			}

			fs.closeSync(fd);
			delete openFiles[fileName];

			if (curve) continue;
			const frequency = toneFrequencies[fileName];
			if (frequency === 1) {
				continue;
			}

			const tmpFile = fileName.replace(/.wav$/, '-tmp.wav');
			await applyToneFrequencyUsingFfmpeg({
				input: fileName,
				output: tmpFile,
				toneFrequency: frequency,
				indent,
				logLevel,
				binariesDirectory,
				cancelSignal,
				sampleRate: finishSampleRate,
			});
			fs.renameSync(tmpFile, fileName);
		}
	};

	const addAsset = ({
		asset,
		fps,
		totalNumberOfFrames,
		firstFrame,
		trimLeftOffset,
		trimRightOffset,
	}: {
		asset: InlineAudioAsset;
		fps: number;
		totalNumberOfFrames: number;
		firstFrame: number;
		trimLeftOffset: number;
		trimRightOffset: number;
	}) => {
		ensureAsset(asset);

		const filePath = getFilePath(asset);
		if (
			!asset.pitchCurve &&
			toneFrequencies[filePath] !== undefined &&
			toneFrequencies[filePath] !== asset.toneFrequency
		) {
			throw new Error(
				`toneFrequency must be the same across the entire audio, got ${asset.toneFrequency}, but before it was ${toneFrequencies[filePath]}`,
			);
		}

		const fileDescriptor = openFiles[filePath];
		toneFrequencies[filePath] = asset.toneFrequency;

		const assetStartInVideo = asset.startInVideo ?? firstFrame;
		const firstFrameForAsset = Math.max(assetStartInVideo, firstFrame);
		// For pitch curves anchor the sample grid to frame zero. Rounding a
		// fractional frame duration relative to each chunk can move a sample.
		if (asset.pitchCurve && !pitchRange) {
			const firstSample = sampleAt(firstFrame, fps, trimLeftOffset);
			const lastSampleExclusive = sampleAt(
				firstFrame + totalNumberOfFrames,
				fps,
				trimRightOffset,
			);
			pitchRange = {firstSample, length: lastSampleExclusive - firstSample};
		}

		const range = asset.pitchCurve ? pitchRange : null;
		const relativeSample = (frame: number) =>
			range
				? sampleAt(frame, fps, 0) - range.firstSample
				: Math.floor(
						correctFloatingPointError(
							((frame - firstFrame) / fps - trimLeftOffset) * sampleRate,
						),
					);
		const startInSamples = Math.max(0, relativeSample(firstFrameForAsset));
		if (
			startTimesInSamples[filePath] !== undefined &&
			startTimesInSamples[filePath] !== startInSamples
		) {
			throw new Error(
				`The start time for inline audio asset ${asset.id} changed from ${startTimesInSamples[filePath]} to ${startInSamples} samples`,
			);
		}

		startTimesInSamples[filePath] = startInSamples;

		const raw = new Int16Array(asset.audio);
		const isFirst = asset.frame === firstFrame;
		const isLast = asset.frame === totalNumberOfFrames + firstFrame - 1;

		// The decoder rounds source windows outwards. Each worker owns exactly
		// [start, end) on the output clock, even at fractional frame rates.
		const start = isFirst ? 0 : relativeSample(asset.frame);
		const end = isLast
			? (range?.length ??
				Math.ceil(
					correctFloatingPointError(
						(totalNumberOfFrames / fps - trimLeftOffset + trimRightOffset) *
							sampleRate,
					),
				))
			: relativeSample(asset.frame + 1);
		const skip = isFirst
			? range
				? -relativeSample(firstFrame)
				: Math.floor(correctFloatingPointError(trimLeftOffset * sampleRate))
			: 0;
		const arr = raw.subarray(
			skip * NUMBER_OF_CHANNELS,
			(skip + Math.max(0, end - start)) * NUMBER_OF_CHANNELS,
		);
		const position =
			(start - startInSamples) * NUMBER_OF_CHANNELS * BYTES_PER_SAMPLE;

		if (asset.pitchCurve) {
			const curve: PitchCurve = pitchCurves.get(filePath) ?? {
				fps,
				frames: new Map(),
			};
			for (const part of [asset, ...asset.pitchCurve.context]) {
				const pcm = part === asset ? raw : new Int16Array(part.audio);
				const length = Math.min(
					pcm.length / NUMBER_OF_CHANNELS,
					relativeSample(part.frame + 1) - relativeSample(part.frame),
				);
				curve.frames.set(part.frame, {
					frame: part.frame,
					start: relativeSample(part.frame) - startInSamples,
					length,
					toneFrequency: part.toneFrequency,
					changes:
						'pitchCurve' in part ? asset.pitchCurve.changes : part.changes,
					pcm:
						part !== asset ||
						skip > 0 ||
						arr.length < length * NUMBER_OF_CHANNELS
							? pcm
							: null,
				});
			}

			pitchCurves.set(filePath, curve);
		}

		writeSync(
			fileDescriptor,
			arr,
			0,
			arr.byteLength,
			WAV_HEADER_SIZE + position,
		);
		writtenDataSizes[filePath] = Math.max(
			writtenDataSizes[filePath],
			position + arr.byteLength,
		);
	};

	return {
		cleanup,
		addAsset,
		getListOfAssets,
		getOutputLengthInSamples: (seconds: number) =>
			pitchRange?.length ?? Math.round(seconds * sampleRate),
		finish,
	};
};

export type InlineAudioMixing = ReturnType<typeof makeInlineAudioMixing>;
