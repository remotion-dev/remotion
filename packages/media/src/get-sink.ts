import type {LogLevel} from 'remotion';
import {Internals} from 'remotion';
import {
	getMaxSourceCacheSize,
	getMaxSourceCacheSizeFromBudget,
} from './max-cache-size';
import {
	getMediaRequestInitFingerprint,
	normalizeMediaRequestInit,
	type MediaRequestInit,
} from './request-init';
import {makeSinks} from './video-extraction/get-frames-since-keyframe';

export const getSinkCacheKey = ({
	src,
	credentials,
	requestInit,
}: {
	src: string;
	credentials: RequestCredentials | undefined;
	requestInit: MediaRequestInit | undefined;
}) =>
	JSON.stringify([
		src,
		credentials,
		getMediaRequestInitFingerprint(requestInit),
	]);

export const makeSinkManager = ({
	onOfflineWait,
	onEvictSource,
	getDecodedCacheSize,
	hasDecodedSource,
}: {
	onOfflineWait: (waiting: boolean) => void;
	onEvictSource: (src: string, logLevel: LogLevel) => void;
	getDecodedCacheSize: () => number;
	hasDecodedSource: (src: string) => boolean;
}) => {
	type Source = {
		leases: number;
		logLevel: LogLevel;
		closeWhenIdle: boolean;
		unmounted: boolean;
		sinks: Map<string, ReturnType<typeof makeSinks>>;
	};

	// Insertion order tracks recency. Group request variants by URL because
	// the decoded-frame and audio caches also use the URL as their key.
	const sources = new Map<string, Source>();
	let readCacheBytes = 0;
	let trimScheduled = false;
	let maxTotalSize = Infinity;
	let disposed = false;

	const closeSource = (src: string, source: Source) => {
		sources.delete(src);
		try {
			onEvictSource(src, source.logLevel);
		} finally {
			for (const sink of source.sinks.values()) {
				sink.dispose();
			}
		}
	};

	const trimIdleSources = (budget: number) => {
		let decodedSize = getDecodedCacheSize();
		for (const [src, source] of sources) {
			if (readCacheBytes + decodedSize <= budget) {
				break;
			}

			if (source.leases === 0) {
				closeSource(src, source);
				decodedSize = getDecodedCacheSize();
			}
		}

		return decodedSize;
	};

	const releaseUnusedSource = (src: string) => {
		const source = sources.get(src);
		if (!source || hasDecodedSource(src)) {
			return;
		}

		if (source.leases > 0) {
			source.closeWhenIdle = true;
			return;
		}

		closeSource(src, source);
	};

	return {
		getReadCacheBytes: () => readCacheBytes,
		releaseUnusedSource,
		setSourceMounted(src: string, mounted: boolean) {
			const source = sources.get(src);
			if (!source) {
				return;
			}

			source.unmounted = !mounted;
			if (source.unmounted && source.leases === 0) {
				closeSource(src, source);
			}
		},
		trimIdleSources,
		acquireSink({
			src,
			logLevel,
			credentials,
			requestInit,
			maxCacheSize,
		}: {
			src: string;
			logLevel: LogLevel;
			credentials: RequestCredentials | undefined;
			requestInit: MediaRequestInit | undefined;
			maxCacheSize: number;
		}) {
			if (disposed) {
				throw new Error('Media cache has already been disposed');
			}

			const normalizedRequestInit = normalizeMediaRequestInit(requestInit);
			const key = getSinkCacheKey({
				src,
				credentials,
				requestInit: normalizedRequestInit,
			});
			const source: Source = sources.get(src) ?? {
				leases: 0,
				closeWhenIdle: false,
				unmounted: false,
				sinks: new Map(),
				logLevel,
			};
			let sink = source.sinks.get(key);
			if (!sink) {
				Internals.Log.verbose(
					{logLevel, tag: '@remotion/media'},
					`Sink for ${src} was not found, creating new sink`,
				);
				const windowLimit = getMaxSourceCacheSize(logLevel);
				// Web renders can set a smaller budget through React context.
				// Keep the existing limit for direct network URLs to avoid extra fetches.
				sink = makeSinks({
					src,
					maxSourceCacheSize: src.startsWith('blob:')
						? Math.min(
								windowLimit,
								getMaxSourceCacheSizeFromBudget(maxCacheSize),
							)
						: windowLimit,
					logLevel,
					credentials,
					requestInit: normalizedRequestInit,
					onOfflineWait,
					onReadCacheBytesChanged: (change) => {
						readCacheBytes += change;
						if (source.leases === 0 && change > 0 && !trimScheduled) {
							// Speculative reads can finish after an extraction.
							trimScheduled = true;
							queueMicrotask(() => {
								trimScheduled = false;
								if (!disposed) {
									trimIdleSources(maxTotalSize);
								}
							});
						}
					},
				});
				source.sinks.set(key, sink);
			}

			maxTotalSize = maxCacheSize;
			sources.delete(src);
			sources.set(src, source);
			source.leases++;
			let released = false;
			return {
				sink: sink.promise,
				[Symbol.dispose]() {
					if (released || disposed) {
						return;
					}

					released = true;
					source.leases--;
					if (source.leases === 0) {
						if (source.unmounted) {
							closeSource(src, source);
						} else if (source.closeWhenIdle) {
							source.closeWhenIdle = false;
							releaseUnusedSource(src);
						}

						trimIdleSources(maxTotalSize);
					}
				},
			};
		},
		dispose: () => {
			if (disposed) {
				return;
			}

			disposed = true;
			let firstError: unknown = null;
			for (const source of sources.values()) {
				for (const sink of source.sinks.values()) {
					try {
						sink.dispose();
					} catch (error) {
						firstError ??= error;
					}
				}
			}

			sources.clear();
			if (firstError !== null) {
				throw firstError;
			}
		},
	};
};

export type SinkManager = ReturnType<typeof makeSinkManager>;
