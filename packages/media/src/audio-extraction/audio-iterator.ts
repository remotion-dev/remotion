import type {AudioSample, AudioSampleSink} from 'mediabunny';
import {Internals, type LogLevel} from 'remotion';
import {isCodecReclaimedError} from '../is-type-of-error';
import type {RememberActualMatroskaTimestamps} from '../video-extraction/remember-actual-matroska-timestamps';
import {makeAudioCache} from './audio-cache';

// https://discord.com/channels/@me/1409810025844838481/1415028953093111870
// Audio frames might have dependencies on previous and next frames so we need to decode a bit more
// and then discard it.
// The worst case seems to be FLAC files with a 65'535 sample window, which would be 1486.0ms at 44.1Khz.
// So let's set a threshold of 1.5 seconds.

const EXTRA_THRESHOLD_IN_SECONDS = 1.5;
const safetyOutOfOrderThreshold = 0.2;

const warned: Record<string, boolean> = {};

const warnAboutMatroskaOnce = (src: string, logLevel: LogLevel) => {
	if (warned[src]) {
		return;
	}

	warned[src] = true;

	Internals.Log.warn(
		{logLevel, tag: '@remotion/media'},
		`Audio from ${src} will need to be read from the beginning. https://www.remotion.dev/docs/media/support#matroska-limitation`,
	);
};

export const makeAudioIterator = ({
	audioSampleSink,
	isMatroska,
	startTimestamp,
	src,
	actualMatroskaTimestamps,
	logLevel,
}: {
	audioSampleSink: AudioSampleSink;
	isMatroska: boolean;
	startTimestamp: number;
	src: string;
	actualMatroskaTimestamps: RememberActualMatroskaTimestamps;
	logLevel: LogLevel;
}) => {
	// Matroska timestamps are not accurate unless we start from the beginning
	// So for matroska, we need to decode all samples :(

	// https://github.com/Vanilagy/mediabunny/issues/105

	let sampleIterator = audioSampleSink.samples(
		isMatroska ? 0 : Math.max(0, startTimestamp - EXTRA_THRESHOLD_IN_SECONDS),
	);
	if (isMatroska) {
		warnAboutMatroskaOnce(src, logLevel);
	}

	let fullDuration: number | null = null;

	const cache = makeAudioCache();

	let lastUsed = Date.now();
	let deleted = false;
	let decodeFailure: {error: unknown} | null = null;

	const getNextSample = async () => {
		lastUsed = Date.now();
		if (decodeFailure) {
			throw decodeFailure.error;
		}

		let retried = false;
		const timestamps = cache.getOpenTimestamps();
		const lastTimestamp = timestamps[timestamps.length - 1];
		try {
			while (true) {
				const {value: sample, done} = await sampleIterator
					.next()
					.catch(async (error: unknown) => {
						if (retried || deleted || !isCodecReclaimedError(error)) {
							throw error;
						}

						retried = true;
						await sampleIterator.return().catch(() => undefined);
						if (deleted) {
							throw error;
						}

						sampleIterator = audioSampleSink.samples(
							isMatroska
								? 0
								: Math.max(
										0,
										(cache.getNewestTimestamp() ?? startTimestamp) -
											EXTRA_THRESHOLD_IN_SECONDS,
									),
						);
						return sampleIterator.next();
					});
				if (done) {
					fullDuration = cache.getNewestTimestamp();
					return null;
				}

				const realTimestamp = actualMatroskaTimestamps.getRealTimestamp(
					sample.timestamp,
				);
				if (realTimestamp !== null && realTimestamp !== sample.timestamp) {
					sample.setTimestamp(realTimestamp);
				}

				// Re-decoding includes priming samples that are already cached.
				if (
					retried &&
					lastTimestamp !== undefined &&
					sample.timestamp <= lastTimestamp
				) {
					sample.close();
					continue;
				}

				actualMatroskaTimestamps.observeTimestamp(sample.timestamp);
				actualMatroskaTimestamps.observeTimestamp(
					sample.timestamp + sample.duration,
				);
				cache.addFrame(sample);

				return sample;
			}
		} catch (error) {
			decodeFailure = {error};
			await sampleIterator.return().catch(() => undefined);
			throw error;
		}
	};

	const getSamples = async (timestamp: number, durationInSeconds: number) => {
		lastUsed = Date.now();

		if (fullDuration !== null && timestamp > fullDuration) {
			// Clear all samples before the timestamp
			// Do this in the while loop because samples might start from 0
			cache.clearBeforeThreshold(fullDuration - safetyOutOfOrderThreshold);

			return [];
		}

		const samples: AudioSample[] = cache.getSamples(
			timestamp,
			durationInSeconds,
		);

		const newestTimestamp = cache.getNewestTimestamp();
		if (newestTimestamp !== null) {
			if (newestTimestamp >= timestamp + durationInSeconds - 0.0000000001) {
				return samples;
			}
		}

		while (true) {
			const sample = await getNextSample();

			// Clear all samples before the timestamp
			// Do this in the while loop because samples might start from 0
			// Also do this after a sample has just been added, if it was the last sample we now have the duration
			// and can prevent deleting the last sample

			const deleteBefore =
				fullDuration === null ? timestamp : Math.min(timestamp, fullDuration);

			cache.clearBeforeThreshold(deleteBefore - safetyOutOfOrderThreshold);

			if (sample === null) {
				break;
			}

			if (sample.timestamp + sample.duration - 0.0000000001 <= timestamp) {
				continue;
			}

			if (sample.timestamp >= timestamp + durationInSeconds - 0.0000000001) {
				break;
			}

			samples.push(sample);
		}

		return samples;
	};

	const logOpenFrames = () => {
		const openTimestamps = cache.getOpenTimestamps();
		if (openTimestamps.length > 0) {
			const first = openTimestamps[0];
			const last = openTimestamps[openTimestamps.length - 1];

			Internals.Log.verbose(
				{logLevel, tag: '@remotion/media'},
				'Open audio samples for src',
				src,
				`${first.toFixed(3)}...${last.toFixed(3)}`,
			);
		}
	};

	const getCacheStats = () => {
		return {
			count: cache.getOpenTimestamps().length,
			size: cache.getTotalSize(),
		};
	};

	const canSatisfyRequestedTime = (timestamp: number) => {
		const oldestTimestamp = cache.getOldestTimestamp() ?? startTimestamp;
		if (fullDuration !== null && timestamp > fullDuration) {
			return true;
		}

		return (
			oldestTimestamp < timestamp && Math.abs(oldestTimestamp - timestamp) < 10
		);
	};

	const prepareForDeletion = () => {
		deleted = true;
		cache.deleteAll();
		sampleIterator
			.return()
			.then((value) => {
				if (value.value) {
					value.value.close();
				}
			})
			.catch(() => undefined);

		fullDuration = null;
	};

	let op = Promise.resolve<AudioSample[]>([]);

	return {
		src,
		audioSampleSink,
		getSamples: (ts: number, dur: number) => {
			op = op.then(() => getSamples(ts, dur));
			return op;
		},
		waitForCompletion: async () => {
			await op;
			return true;
		},
		canSatisfyRequestedTime,
		logOpenFrames,
		getCacheStats,
		getLastUsed: () => lastUsed,
		prepareForDeletion,
		startTimestamp,
		clearBeforeThreshold: cache.clearBeforeThreshold,
		getOldestTimestamp: cache.getOldestTimestamp,
		getNewestTimestamp: cache.getNewestTimestamp,
	};
};

export type AudioSampleIterator = ReturnType<typeof makeAudioIterator>;
