import type {LogLevel} from 'remotion';
import {Internals} from 'remotion';
import {getMaxVideoCacheSize} from './max-cache-size';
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
	cacheBudget,
}: {
	onOfflineWait: (waiting: boolean) => void;
	onEvictSource: (src: string, logLevel: LogLevel) => void;
	cacheBudget: number | null;
}) => {
	type Source = {
		leases: number;
		sinks: Map<string, ReturnType<typeof makeSinks>>;
	};

	// Insertion order tracks recency. Group request variants by URL because
	// the decoded-frame and audio caches also use the URL as their key.
	const sources = new Map<string, Source>();
	let readCacheBytes = 0;
	let trimScheduled = false;
	let disposed = false;

	const trim = (budget: number, logLevel: LogLevel) => {
		for (const [src, source] of sources) {
			if (readCacheBytes <= budget) {
				break;
			}

			if (source.leases > 0) {
				continue;
			}

			onEvictSource(src, logLevel);
			sources.delete(src);
			for (const sink of source.sinks.values()) {
				sink.dispose();
			}
		}
	};

	return {
		acquireSink(
			src: string,
			logLevel: LogLevel,
			credentials: RequestCredentials | undefined,
			requestInit: MediaRequestInit | undefined,
		) {
			if (disposed) {
				throw new Error('Media cache has already been disposed');
			}

			const budget = cacheBudget ?? getMaxVideoCacheSize(logLevel);
			const normalizedRequestInit = normalizeMediaRequestInit(requestInit);
			const key = getSinkCacheKey({
				src,
				credentials,
				requestInit: normalizedRequestInit,
			});
			const source: Source = sources.get(src) ?? {leases: 0, sinks: new Map()};
			sources.delete(src);
			sources.set(src, source);
			source.leases++;

			let sink = source.sinks.get(key);
			if (!sink) {
				try {
					Internals.Log.verbose(
						{logLevel, tag: '@remotion/media'},
						`Sink for ${src} was not found, creating new sink`,
					);
					sink = makeSinks(
						src,
						logLevel,
						credentials,
						normalizedRequestInit,
						onOfflineWait,
						(change) => {
							readCacheBytes += change;
							if (
								source.leases === 0 &&
								readCacheBytes > budget &&
								change > 0 &&
								!trimScheduled
							) {
								// Speculative reads can finish after the extraction lease ends.
								trimScheduled = true;
								queueMicrotask(() => {
									trimScheduled = false;
									if (!disposed) {
										trim(budget, logLevel);
									}
								});
							}
						},
					);
				} catch (error) {
					source.leases--;
					if (source.sinks.size === 0) {
						sources.delete(src);
					}

					throw error;
				}

				source.sinks.set(key, sink);
			}

			let released = false;
			return {
				sink: sink.promise,
				[Symbol.dispose]() {
					if (released || disposed) {
						return;
					}

					released = true;
					source.leases--;
					// Overlapping extractions can temporarily pin more than the limit.
					trim(budget, logLevel);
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
