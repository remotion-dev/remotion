import type {AudioSampleSink} from 'mediabunny';
import {Internals, type LogLevel} from 'remotion';
import {makeSerializedQueue} from '../serialized-queue';
import type {RememberActualMatroskaTimestamps} from '../video-extraction/remember-actual-matroska-timestamps';
import type {AudioSampleIterator} from './audio-iterator';
import {makeAudioIterator} from './audio-iterator';

export const makeAudioManager = ({
	trimIdleSources,
	onSourceUnused,
}: {
	trimIdleSources: (budget: number) => number;
	onSourceUnused: (src: string) => void;
}) => {
	const iterators: AudioSampleIterator[] = [];
	let disposed = false;

	const hasSource = (src: string) =>
		iterators.some((iterator) => iterator.src === src);

	const removeIterator = (index: number) => {
		const iterator = iterators[index];
		iterator.prepareForDeletion();
		iterators.splice(index, 1);
		if (!hasSource(iterator.src)) {
			onSourceUnused(iterator.src);
		}
	};

	const makeIterator = ({
		timeInSeconds,
		src,
		audioSampleSink,
		isMatroska,
		actualMatroskaTimestamps,
		logLevel,
	}: {
		timeInSeconds: number;
		src: string;
		audioSampleSink: AudioSampleSink;
		isMatroska: boolean;
		actualMatroskaTimestamps: RememberActualMatroskaTimestamps;
		logLevel: LogLevel;
	}): AudioSampleIterator => {
		const iterator = makeAudioIterator({
			audioSampleSink,
			isMatroska,
			startTimestamp: timeInSeconds,
			src,
			actualMatroskaTimestamps,
			logLevel,
		});

		iterators.push(iterator);

		return iterator;
	};

	const getIteratorMostInThePast = () => {
		let mostInThePast = null;
		let mostInThePastIterator = null;
		for (const iterator of iterators) {
			const lastUsed = iterator.getLastUsed();
			if (mostInThePast === null || lastUsed < mostInThePast) {
				mostInThePast = lastUsed;
				mostInThePastIterator = iterator;
			}
		}

		return mostInThePastIterator;
	};

	const deleteOldestIterator = () => {
		const iterator = getIteratorMostInThePast();
		if (iterator) {
			removeIterator(iterators.indexOf(iterator));
		}
	};

	const deleteDuplicateIterators = (logLevel: LogLevel) => {
		const rangesBySink = new Map<AudioSampleSink, Set<string>>();
		for (let i = 0; i < iterators.length; i++) {
			const iterator = iterators[i];
			const seenKeys =
				rangesBySink.get(iterator.audioSampleSink) ?? new Set<string>();
			const key = `${iterator.getOldestTimestamp()}-${iterator.getNewestTimestamp()}`;

			if (seenKeys.has(key)) {
				removeIterator(i);
				i--;
				Internals.Log.verbose(
					{logLevel, tag: '@remotion/media'},
					`Deleted duplicate iterator for ${iterator.src}`,
				);
			}

			seenKeys.add(key);
			rangesBySink.set(iterator.audioSampleSink, seenKeys);
		}
	};

	const getIterator = async ({
		src,
		timeInSeconds,
		audioSampleSink,
		isMatroska,
		actualMatroskaTimestamps,
		logLevel,
		maxCacheSize,
	}: {
		src: string;
		timeInSeconds: number;
		audioSampleSink: AudioSampleSink;
		isMatroska: boolean;
		actualMatroskaTimestamps: RememberActualMatroskaTimestamps;
		logLevel: LogLevel;
		maxCacheSize: number;
	}) => {
		if (disposed) {
			throw new Error('Media cache has already been disposed');
		}

		let decodedSize = trimIdleSources(maxCacheSize);
		let attempts = 0;
		const maxAttempts = 3;
		while (decodedSize > maxCacheSize && attempts < maxAttempts) {
			deleteOldestIterator();
			decodedSize = trimIdleSources(maxCacheSize);
			attempts++;
		}

		if (decodedSize > maxCacheSize && attempts >= maxAttempts) {
			Internals.Log.warn(
				{logLevel, tag: '@remotion/media'},
				`Audio cache: Exceeded max cache size after ${maxAttempts} attempts. Still ${decodedSize} bytes used, target was ${maxCacheSize} bytes.`,
			);
		}

		for (const iterator of iterators) {
			if (
				iterator.audioSampleSink === audioSampleSink &&
				(await iterator.waitForCompletion()) &&
				iterator.canSatisfyRequestedTime(timeInSeconds)
			) {
				return iterator;
			}
		}

		for (let i = iterators.length - 1; i >= 0; i--) {
			const iterator = iterators[i];
			// delete iterator with same starting timestamp as requested
			if (
				iterator.audioSampleSink === audioSampleSink &&
				iterator.startTimestamp === timeInSeconds
			) {
				removeIterator(i);
			}
		}

		deleteDuplicateIterators(logLevel);
		if (disposed) {
			throw new Error('Media cache has already been disposed');
		}

		return makeIterator({
			src,
			timeInSeconds,
			audioSampleSink,
			isMatroska,
			actualMatroskaTimestamps,
			logLevel,
		});
	};

	const getCacheStats = () => {
		let totalCount = 0;
		let totalSize = 0;
		for (const iterator of iterators) {
			const {count, size} = iterator.getCacheStats();
			totalCount += count;
			totalSize += size;
		}

		return {count: totalCount, totalSize};
	};

	const logOpenFrames = () => {
		for (const iterator of iterators) {
			iterator.logOpenFrames();
		}
	};

	const clearSource = (src: string) => {
		for (let i = iterators.length - 1; i >= 0; i--) {
			const iterator = iterators[i];
			if (iterator.src === src) {
				removeIterator(i);
			}
		}
	};

	const clearAll = () => {
		const sources = new Set<string>();
		for (const iterator of iterators) {
			iterator.prepareForDeletion();
			sources.add(iterator.src);
		}

		iterators.length = 0;
		for (const src of sources) {
			onSourceUnused(src);
		}
	};

	const dispose = () => {
		if (disposed) {
			return;
		}

		disposed = true;
		clearAll();
	};

	const enqueue = makeSerializedQueue();

	return {
		getIterator: ({
			src,
			timeInSeconds,
			audioSampleSink,
			isMatroska,
			actualMatroskaTimestamps,
			logLevel,
			maxCacheSize,
		}: {
			src: string;
			timeInSeconds: number;
			audioSampleSink: AudioSampleSink;
			isMatroska: boolean;
			actualMatroskaTimestamps: RememberActualMatroskaTimestamps;
			logLevel: LogLevel;
			maxCacheSize: number;
		}) => {
			return enqueue(() =>
				getIterator({
					src,
					timeInSeconds,
					audioSampleSink,
					isMatroska,
					actualMatroskaTimestamps,
					logLevel,
					maxCacheSize,
				}),
			);
		},
		getCacheStats,
		hasSource,
		getIteratorMostInThePast,
		logOpenFrames,
		deleteDuplicateIterators,
		clearAll,
		clearSource,
		dispose,
	};
};
