import type {VideoSampleSink} from 'mediabunny';
import {Internals, type LogLevel} from 'remotion';
import {getSafeWindowOfMonotonicity} from '../caches';
import {renderTimestampRange} from '../render-timestamp-range';
import {makeSerializedQueue} from '../serialized-queue';
import {type KeyframeBank, makeKeyframeBank} from './keyframe-bank';

// A bank that was returned within the last N requests for the same src is
// treated as belonging to another active playhead (a second <Video> of the
// same src, mounted at a different timeline position) and is exempt from
// timestamp-based clearing. Without this, the layer furthest ahead in the
// file deletes the other layers' banks on every request, forcing each of
// them to re-seek and re-decode from the previous keyframe for every frame.
// Memory is still bounded: banks that age out of the window are cleared
// here as before, and `ensureToStayUnderMaxCacheSize()` evicts
// least-recently-used banks whenever the cache exceeds its budget.
const RECENTLY_USED_REQUEST_COUNT = 50;

// Hardware video decoders have a platform session-count ceiling (e.g. macOS
// AppleAVD allows ~256 concurrent VTDecompressionSessions across the process
// before failing with OSStatus -12913 / WebCodecs EncodingError). Because each
// bank retains only 1-2 decoded frames, a byte-only cache budget can still
// hold hundreds of open banks for finished clips.
//
// Two-tier eviction avoids thrashing active video walls while still closing
// finished clips and bounding total open decoders:
// - Above SOFT_OPEN_KEYFRAME_BANKS, evict banks that have gone stale (not
//   requested within max(RECENTLY_USED_REQUEST_COUNT, openBanks * 2) global
//   requests), so finished clips close while active 25+ tile walls stay warm.
// - Above MAX_OPEN_KEYFRAME_BANKS, evict the oldest idle bank unconditionally
//   so extreme stacks still stay well below macOS's ~256-session limit.
const SOFT_OPEN_KEYFRAME_BANKS = 24;
const MAX_OPEN_KEYFRAME_BANKS = 128;

export const makeKeyframeManager = ({
	trimIdleSources,
	onSourceUnused,
}: {
	trimIdleSources: (budget: number) => number;
	onSourceUnused: (src: string) => void;
}) => {
	const sources: Record<string, KeyframeBank[]> = {};
	let disposed = false;

	// How many times a bank has been requested for a given src, and at which
	// request each bank was last handed out. Used to detect banks that other
	// concurrently-mounted components are actively reading from.
	let requestCountForSrc: Record<string, number> = {};
	const lastRequestForBank = new WeakMap<KeyframeBank, number>();
	let globalRequestCount = 0;
	const lastGlobalRequestForBank = new WeakMap<KeyframeBank, number>();

	const hasSource = (src: string) => (sources[src]?.length ?? 0) > 0;
	const forgetSourceIfEmpty = (src: string) => {
		if (sources[src]?.length === 0) {
			delete sources[src];
			delete requestCountForSrc[src];
			onSourceUnused(src);
		}
	};

	const addKeyframeBank = ({
		src,
		bank,
		logLevel,
	}: {
		src: string;
		bank: KeyframeBank;
		logLevel: LogLevel;
	}) => {
		if (disposed) {
			bank.prepareForDeletion(logLevel, 'media cache was disposed');
			return false;
		}

		sources[src] = sources[src] ?? [];
		sources[src].push(bank);
		return true;
	};

	const logCacheStats = (logLevel: LogLevel) => {
		let count = 0;
		let totalSize = 0;

		for (const src in sources) {
			for (const bank of sources[src]) {
				const {size, timestamps} = bank.getOpenFrameCount();
				count += timestamps.length;
				totalSize += size;
				if (size === 0) {
					continue;
				}

				Internals.Log.verbose(
					{logLevel, tag: '@remotion/media'},
					`Open frames for src ${src}: ${renderTimestampRange(timestamps)}`,
				);
			}
		}

		Internals.Log.verbose(
			{logLevel, tag: '@remotion/media'},
			`Video cache stats: ${count} open frames, ${totalSize} bytes`,
		);
	};

	const getCacheStats = () => {
		let count = 0;
		let totalSize = 0;

		for (const src in sources) {
			for (const bank of sources[src]) {
				const {timestamps, size} = bank.getOpenFrameCount();
				count += timestamps.length;
				totalSize += size;
				if (size === 0) {
					continue;
				}
			}
		}

		return {count, totalSize};
	};

	const getTheKeyframeBankMostInThePast = () => {
		let mostInThePast = null;
		let mostInThePastBank = null;

		let numberOfBanks = 0;

		for (const src in sources) {
			for (const bank of sources[src]) {
				numberOfBanks++;
				if (bank.isBusy()) {
					continue;
				}

				const index = sources[src].indexOf(bank);

				const lastUsed = bank.getLastUsed();
				if (mostInThePast === null || lastUsed < mostInThePast) {
					mostInThePast = lastUsed;
					mostInThePastBank = {src, bank, index};
				}
			}
		}

		if (!mostInThePastBank) {
			return {mostInThePastBank: null, numberOfBanks};
		}

		return {mostInThePastBank, numberOfBanks};
	};

	const getOpenBankCount = () => {
		let count = 0;
		for (const src in sources) {
			count += sources[src].length;
		}

		return count;
	};

	const deleteOldestKeyframeBank = async (
		logLevel: LogLevel,
		reason = 'deleted oldest keyframe bank to stay under max cache size',
	): Promise<{finish: boolean}> => {
		const {mostInThePastBank, numberOfBanks} =
			getTheKeyframeBankMostInThePast();

		if (numberOfBanks < 2 || mostInThePastBank === null) {
			return {finish: true};
		}

		const {bank, src, index} = mostInThePastBank;
		const range = bank.getRangeOfTimestamps();
		sources[src].splice(index, 1);
		forgetSourceIfEmpty(src);
		const {framesDeleted, closed} = bank.prepareForDeletion(logLevel, reason);
		await closed;
		if (range) {
			Internals.Log.verbose(
				{logLevel, tag: '@remotion/media'},
				`Deleted ${framesDeleted} frames for src ${src} from ${range?.firstTimestamp}sec to ${range?.lastTimestamp}sec to free up memory.`,
			);
		}

		return {finish: false};
	};

	const ensureToStayUnderMaxCacheSize = async (
		logLevel: LogLevel,
		maxCacheSize: number,
	) => {
		let decodedSize = trimIdleSources(maxCacheSize);
		let attempts = 0;
		const maxAttempts = 3;

		while (decodedSize > maxCacheSize && attempts < maxAttempts) {
			const {finish} = await deleteOldestKeyframeBank(logLevel);
			if (finish) {
				break;
			}

			Internals.Log.verbose(
				{logLevel, tag: '@remotion/media'},
				'Deleted oldest keyframe bank to stay under max cache size',
				(decodedSize / 1024 / 1024).toFixed(1),
				'out of',
				(maxCacheSize / 1024 / 1024).toFixed(1),
			);

			decodedSize = trimIdleSources(maxCacheSize);
			attempts++;
		}

		if (decodedSize > maxCacheSize && attempts >= maxAttempts) {
			Internals.Log.warn(
				{logLevel, tag: '@remotion/media'},
				`Exceeded max cache size after ${maxAttempts} attempts. Remaining cache size: ${(decodedSize / 1024 / 1024).toFixed(1)} MB, target was ${(maxCacheSize / 1024 / 1024).toFixed(1)} MB.`,
			);
		}
	};

	const ensureUnderMaxOpenBanks = async (logLevel: LogLevel) => {
		// Hard ceiling: always stay below platform hardware-decoder session limits.
		while (getOpenBankCount() >= MAX_OPEN_KEYFRAME_BANKS) {
			const {finish} = await deleteOldestKeyframeBank(
				logLevel,
				'deleted oldest keyframe bank to stay under max open decoder cap',
			);
			if (finish) {
				break;
			}
		}

		// Soft cap: evict stale finished-clip banks without thrashing active video walls.
		while (getOpenBankCount() >= SOFT_OPEN_KEYFRAME_BANKS) {
			const {mostInThePastBank, numberOfBanks} =
				getTheKeyframeBankMostInThePast();
			if (numberOfBanks < 2 || mostInThePastBank === null) {
				break;
			}

			const lastGlobalRequest =
				lastGlobalRequestForBank.get(mostInThePastBank.bank) ?? 0;
			const staleWindow = Math.max(
				RECENTLY_USED_REQUEST_COUNT,
				numberOfBanks * 2,
			);
			if (globalRequestCount - lastGlobalRequest <= staleWindow) {
				break;
			}

			const {finish} = await deleteOldestKeyframeBank(
				logLevel,
				'deleted stale keyframe bank to stay under soft open decoder cap',
			);
			if (finish) {
				break;
			}
		}
	};

	const clearKeyframeBanksBeforeTime = async ({
		timestampInSeconds,
		src,
		logLevel,
		fps,
	}: {
		timestampInSeconds: number;
		src: string;
		logLevel: LogLevel;
		fps: number;
	}) => {
		const threshold = timestampInSeconds - getSafeWindowOfMonotonicity(fps);

		if (!sources[src]) {
			return;
		}

		const banks = sources[src];
		const currentRequest = requestCountForSrc[src] ?? 0;
		const closedPromises: Promise<void>[] = [];

		for (const bank of banks) {
			// Decoding happens after the manager hands out a bank and therefore
			// outside the manager queue. Deleting a busy bank would close frames and
			// its sample iterator while that operation is still using them.
			if (bank.isBusy()) {
				continue;
			}

			const range = bank.getRangeOfTimestamps();
			if (!range) {
				continue;
			}

			// Don't clear (or trim) a bank another playhead is actively reading
			// from, even if it lies behind this request's timestamp.
			const lastRequest = lastRequestForBank.get(bank);
			if (
				lastRequest !== undefined &&
				currentRequest - lastRequest < RECENTLY_USED_REQUEST_COUNT
			) {
				continue;
			}

			if (range.lastTimestamp < threshold) {
				const {closed} = bank.prepareForDeletion(
					logLevel,
					'cleared before threshold ' + threshold,
				);
				closedPromises.push(closed);
				Internals.Log.verbose(
					{logLevel, tag: '@remotion/media'},
					`[Video] Cleared frames for src ${src} from ${range.firstTimestamp}sec to ${range.lastTimestamp}sec`,
				);
				const bankIndex = banks.indexOf(bank);
				delete sources[src][bankIndex];
			} else {
				bank.deleteFramesBeforeTimestamp({
					timestampInSeconds: threshold,
					logLevel,
				});
			}
		}

		sources[src] = sources[src].filter((bank) => bank !== undefined);
		forgetSourceIfEmpty(src);

		if (closedPromises.length > 0) {
			await Promise.all(closedPromises);
		}

		logCacheStats(logLevel);
	};

	const getKeyframeBankOrRefetch = async ({
		timestamp,
		videoSampleSink,
		timeResolution,
		src,
		logLevel,
	}: {
		timestamp: number;
		videoSampleSink: VideoSampleSink;
		timeResolution: number;
		src: string;
		logLevel: LogLevel;
	}): Promise<KeyframeBank | null> => {
		// The start packet timestamp can be higher than the packets following it
		// https://discord.com/channels/809501355504959528/1001500302375125055/1456710188865159343
		// e.g. key packet timestamp is 0.08sec, but the next packet is 0.04sec
		const existingBanks = sources[src] ?? [];
		const existingBank = existingBanks?.find((bank) =>
			bank.canSatisfyTimestamp(timestamp),
		);

		// Bank does not yet exist, we need to fetch
		if (!existingBank) {
			await ensureUnderMaxOpenBanks(logLevel);
			if (disposed) {
				return null;
			}

			Internals.Log.trace(
				{logLevel, tag: '@remotion/media'},
				`Creating new keyframe bank for src ${src} at timestamp ${timestamp}`,
			);
			const newKeyframeBank = await makeKeyframeBank({
				videoSampleSink,
				timeResolution,
				logLevel,
				src,
				initialTimestampRequest: timestamp,
			});

			if (!addKeyframeBank({src, bank: newKeyframeBank, logLevel})) {
				return null;
			}

			return newKeyframeBank;
		}

		// Bank exists and still has the frame we want
		if (existingBank.canSatisfyTimestamp(timestamp)) {
			Internals.Log.trace(
				{logLevel, tag: '@remotion/media'},
				`Keyframe bank exists and satisfies timestamp ${timestamp}`,
			);
			return existingBank;
		}

		Internals.Log.verbose(
			{logLevel, tag: '@remotion/media'},
			`Keyframe bank exists but frame at time ${timestamp} does not exist anymore.`,
		);

		// Bank exists but frames have already been evicted!
		// First delete it entirely and wait for its decoder iterator to close.
		const {closed} = existingBank.prepareForDeletion(
			logLevel,
			'already existed but evicted',
		);
		sources[src] = sources[src].filter((bank) => bank !== existingBank);
		forgetSourceIfEmpty(src);
		await closed;
		if (disposed) {
			return null;
		}

		// Then refetch
		const replacementKeybank = await makeKeyframeBank({
			videoSampleSink,
			timeResolution,
			initialTimestampRequest: timestamp,
			logLevel,
			src,
		});

		if (!addKeyframeBank({src, bank: replacementKeybank, logLevel})) {
			return null;
		}

		return replacementKeybank;
	};

	const requestKeyframeBank = async ({
		timestamp,
		videoSampleSink,
		timeResolution,
		src,
		logLevel,
		maxCacheSize,
		fps,
	}: {
		timestamp: number;
		videoSampleSink: VideoSampleSink;
		timeResolution: number;
		src: string;
		logLevel: LogLevel;
		maxCacheSize: number;
		fps: number;
	}) => {
		if (disposed) {
			return null;
		}

		requestCountForSrc[src] = (requestCountForSrc[src] ?? 0) + 1;
		globalRequestCount++;

		await ensureToStayUnderMaxCacheSize(logLevel, maxCacheSize);

		await clearKeyframeBanksBeforeTime({
			timestampInSeconds: timestamp,
			src,
			logLevel,
			fps,
		});

		const keyframeBank = await getKeyframeBankOrRefetch({
			timestamp,
			videoSampleSink,
			timeResolution,
			src,
			logLevel,
		});

		if (keyframeBank) {
			lastRequestForBank.set(keyframeBank, requestCountForSrc[src] ?? 0);
			lastGlobalRequestForBank.set(keyframeBank, globalRequestCount);
		}

		return keyframeBank;
	};

	const clearSource = (src: string, logLevel: LogLevel) => {
		const banks = sources[src];
		if (!banks) {
			return;
		}

		for (const bank of banks) {
			bank.prepareForDeletion(logLevel, 'source cache evicted');
		}

		delete sources[src];
		delete requestCountForSrc[src];
		onSourceUnused(src);
	};

	const clearAll = (logLevel: LogLevel) => {
		for (const src of Object.keys(sources)) {
			clearSource(src, logLevel);
		}

		requestCountForSrc = {};
		globalRequestCount = 0;
	};

	const dispose = (logLevel: LogLevel) => {
		if (disposed) {
			return;
		}

		disposed = true;
		clearAll(logLevel);
	};

	const enqueue = makeSerializedQueue();

	return {
		requestKeyframeBank: ({
			timestamp,
			videoSampleSink,
			timeResolution,
			src,
			logLevel,
			maxCacheSize,
			fps,
		}: {
			timestamp: number;
			videoSampleSink: VideoSampleSink;
			timeResolution: number;
			src: string;
			logLevel: LogLevel;
			maxCacheSize: number;
			fps: number;
		}) => {
			return enqueue(() =>
				requestKeyframeBank({
					timestamp,
					videoSampleSink,
					timeResolution,
					src,
					logLevel,
					maxCacheSize,
					fps,
				}),
			);
		},
		getCacheStats,
		hasSource,
		clearAll,
		clearSource,
		dispose,
	};
};

export type KeyframeManager = Awaited<ReturnType<typeof makeKeyframeManager>>;
