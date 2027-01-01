import {cancelRender, Internals, type LogLevel} from 'remotion';

const getUncachedMaxCacheSize = (logLevel: LogLevel) => {
	if (
		typeof window !== 'undefined' &&
		window.remotion_mediaCacheSizeInBytes !== undefined &&
		window.remotion_mediaCacheSizeInBytes !== null
	) {
		if (window.remotion_mediaCacheSizeInBytes < 240 * 1024 * 1024) {
			cancelRender(
				new Error(
					`The minimum value for the "mediaCacheSizeInBytes" prop is 240MB (${240 * 1024 * 1024}), got: ${window.remotion_mediaCacheSizeInBytes}`,
				),
			);
		}

		if (window.remotion_mediaCacheSizeInBytes > 20_000 * 1024 * 1024) {
			cancelRender(
				new Error(
					`The maximum value for the "mediaCacheSizeInBytes" prop is 20GB (${20000 * 1024 * 1024}), got: ${window.remotion_mediaCacheSizeInBytes}`,
				),
			);
		}

		Internals.Log.verbose(
			{logLevel, tag: '@remotion/media'},
			`Using cache size set using "mediaCacheSizeInBytes": ${(window.remotion_mediaCacheSizeInBytes / 1024 / 1024).toFixed(1)} MB`,
		);
		return window.remotion_mediaCacheSizeInBytes;
	}

	if (
		typeof window !== 'undefined' &&
		window.remotion_initialMemoryAvailable !== undefined &&
		window.remotion_initialMemoryAvailable !== null
	) {
		const value = window.remotion_initialMemoryAvailable / 2;
		if (value < 500 * 1024 * 1024) {
			Internals.Log.verbose(
				{logLevel, tag: '@remotion/media'},
				`Using cache size set based on minimum value of 500MB (which is more than half of the available system memory!)`,
			);
			return 500 * 1024 * 1024;
		}

		if (value > 20_000 * 1024 * 1024) {
			Internals.Log.verbose(
				{logLevel, tag: '@remotion/media'},
				`Using cache size set based on maximum value of 20GB (which is less than half of the available system memory)`,
			);
			return 20_000 * 1024 * 1024;
		}

		Internals.Log.verbose(
			{logLevel, tag: '@remotion/media'},
			`Using cache size set based on available memory (50% of available memory): ${(value / 1024 / 1024).toFixed(1)} MB`,
		);
		return value;
	}

	return null;
};

let cachedMaxCacheSize: number | null | undefined;

const getCacheSizeFromWindow = (logLevel: LogLevel) => {
	if (cachedMaxCacheSize === undefined) {
		cachedMaxCacheSize = getUncachedMaxCacheSize(logLevel);
	}

	return cachedMaxCacheSize;
};

export const getMaxVideoCacheSize = (logLevel: LogLevel) => {
	return getCacheSizeFromWindow(logLevel) ?? 1_500_000_000;
};

const MIN_SOURCE_CACHE_SIZE = 8 * 1024 * 1024;
const MAX_SOURCE_CACHE_SIZE = 64 * 1024 * 1024;

export const getMaxSourceCacheSizeFromBudget = (budget: number) => {
	return Math.min(
		MAX_SOURCE_CACHE_SIZE,
		Math.max(MIN_SOURCE_CACHE_SIZE, Math.floor(budget / 16)),
	);
};

export const getMaxSourceCacheSize = (logLevel: LogLevel) => {
	const budget = getCacheSizeFromWindow(logLevel);
	return budget === null ? 62_500_000 : getMaxSourceCacheSizeFromBudget(budget);
};
