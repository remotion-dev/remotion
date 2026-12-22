import React from 'react';
import {Internals, type DelayRenderScope, type LogLevel} from 'remotion';
import {makeAudioManager} from './audio-extraction/audio-manager';
import {makeSinkManager} from './get-sink';
import {getMaxVideoCacheSize} from './max-cache-size';
import {makeSerializedQueue} from './serialized-queue';
import {makeKeyframeManager} from './video-extraction/keyframe-manager';

// Frames can be out of order, but we don't expect them to be more than 0.2 seconds out of order
export const getSafeWindowOfMonotonicity = (fps: number) => (0.2 * 30) / fps;

export const makeMediaCache = (isSparseFrameRender: boolean) => {
	const activeWaitsBySource = new Map<string, number>();
	const mountedSources = new Map<string, number>();
	const changedSources = new Set<string>();
	const renderHandles = new Set<{
		scope: DelayRenderScope;
		handle: number;
		src: string;
		resume: (() => void) | null;
	}>();
	// Only work behind the waiting source in the same serialized queue
	// depends on that download. Frame and audio queues advance independently.
	const pendingFrames = new Set<{src: string}>();
	const pendingAudio = new Set<{src: string}>();
	const waitingSources = () => {
		const waiting = new Set(activeWaitsBySource.keys());
		for (const queue of [pendingFrames, pendingAudio]) {
			const first = queue.values().next().value;
			if (first && activeWaitsBySource.has(first.src)) {
				for (const item of queue) waiting.add(item.src);
			}
		}

		return waiting;
	};

	const updateTimeouts = () => {
		const waiting = waitingSources();
		for (const entry of renderHandles) {
			if (waiting.has(entry.src)) {
				entry.resume ??= Internals.suspendDelayRenderTimeout(
					entry.scope,
					entry.handle,
				);
			} else if (entry.resume) {
				entry.resume();
				entry.resume = null;
			}
		}
	};

	const makeExtractionQueue = (pending: Set<{src: string}>) => {
		const enqueue = makeSerializedQueue();
		return <T>(src: string, extract: () => Promise<T>) => {
			const item = {src};
			pending.add(item);
			if (activeWaitsBySource.size) updateTimeouts();
			return enqueue(async () => {
				try {
					return await extract();
				} finally {
					pending.delete(item);
					if (activeWaitsBySource.size) updateTimeouts();
				}
			});
		};
	};

	const managers: {
		keyframeManager: ReturnType<typeof makeKeyframeManager>;
		audioManager: ReturnType<typeof makeAudioManager>;
		sinkManager: ReturnType<typeof makeSinkManager>;
		getDecodedCacheStats: () => {count: number; totalSize: number};
	} = {
		getDecodedCacheStats: () => {
			const video = managers.keyframeManager.getCacheStats();
			const audio = managers.audioManager.getCacheStats();
			return {
				count: video.count + audio.count,
				totalSize: video.totalSize + audio.totalSize,
			};
		},
		keyframeManager: makeKeyframeManager({
			trimIdleSources: (budget) => managers.sinkManager.trimIdleSources(budget),
			onSourceUnused: (src) => managers.sinkManager.releaseUnusedSource(src),
		}),
		audioManager: makeAudioManager({
			trimIdleSources: (budget) => managers.sinkManager.trimIdleSources(budget),
			onSourceUnused: (src) => managers.sinkManager.releaseUnusedSource(src),
		}),
		sinkManager: makeSinkManager({
			getDecodedCacheSize: () => managers.getDecodedCacheStats().totalSize,
			hasDecodedSource: (src) =>
				managers.keyframeManager.hasSource(src) ||
				managers.audioManager.hasSource(src),
			onEvictSource: (src, logLevel) => {
				managers.keyframeManager.clearSource(src, logLevel);
				managers.audioManager.clearSource(src);
			},
			onOfflineWait: (src, waiting) => {
				const next = (activeWaitsBySource.get(src) ?? 0) + (waiting ? 1 : -1);
				if (next > 0) {
					activeWaitsBySource.set(src, next);
				} else {
					activeWaitsBySource.delete(src);
				}

				updateTimeouts();
			},
		}),
	};
	const {
		sinkManager,
		keyframeManager: keyframeManagerInstance,
		audioManager: audioManagerInstance,
		getDecodedCacheStats,
	} = managers;
	const queueFrameExtraction = makeExtractionQueue(pendingFrames);
	const queueAudioExtraction = makeExtractionQueue(pendingAudio);
	let disposed = false;

	return {
		isSparseFrameRender,
		sinkManager,
		mountSource: (src: string) => {
			const previous = mountedSources.get(src) ?? 0;
			mountedSources.set(src, previous + 1);
			if (previous === 0) {
				changedSources.add(src);
				sinkManager.setSourceMounted(src, true);
			}

			return () => {
				const remaining = mountedSources.get(src)! - 1;
				if (remaining > 0) {
					mountedSources.set(src, remaining);
				} else {
					mountedSources.delete(src);
					changedSources.add(src);
				}
			};
		},
		setSourceMountedByRenderTabs: (src: string, mounted: boolean) => {
			sinkManager.setSourceMounted(src, mounted || mountedSources.has(src));
		},
		flushMountedSources: () => {
			for (const src of changedSources) {
				sinkManager.setSourceMounted(src, mountedSources.has(src));
			}

			changedSources.clear();
		},
		takeMountedSources: () => {
			if (changedSources.size === 0) {
				return null;
			}

			const released = Array.from(changedSources).filter(
				(src) => !mountedSources.has(src),
			);
			changedSources.clear();
			return {mounted: Array.from(mountedSources.keys()), released};
		},
		trackRenderHandle: (
			scope: DelayRenderScope,
			handle: number,
			src: string,
		) => {
			const entry = {
				scope,
				handle,
				src,
				resume:
					activeWaitsBySource.size && waitingSources().has(src)
						? Internals.suspendDelayRenderTimeout(scope, handle)
						: null,
			};
			renderHandles.add(entry);
			return () => {
				entry.resume?.();
				renderHandles.delete(entry);
			};
		},
		keyframeManager: keyframeManagerInstance,
		audioManager: audioManagerInstance,
		getTotalCacheStats: () => {
			const {count, totalSize} = getDecodedCacheStats();
			return {count, totalSize: totalSize + sinkManager.getReadCacheBytes()};
		},
		isDisposed: () => disposed,
		queueFrameExtraction,
		queueAudioExtraction,
		dispose: (logLevel: LogLevel) => {
			if (disposed) {
				return;
			}

			disposed = true;
			for (const entry of renderHandles) {
				entry.resume?.();
			}

			renderHandles.clear();
			try {
				keyframeManagerInstance.dispose(logLevel);
			} finally {
				try {
					audioManagerInstance.dispose();
				} finally {
					sinkManager.dispose();
				}
			}
		},
	};
};

export type MediaCache = ReturnType<typeof makeMediaCache>;

export const globalMediaCache = makeMediaCache(false);
export const {keyframeManager, audioManager, getTotalCacheStats} =
	globalMediaCache;

export const useRenderMediaCache = (
	logLevel: LogLevel,
	src: string,
): MediaCache => {
	const {manager: renderResourceManager} = React.useContext(
		Internals.RenderResourceManagerContext,
	);

	const cache =
		renderResourceManager?.getOrCreateResource({
			key: '@remotion/media/cache',
			create: () => {
				const resource = makeMediaCache(
					renderResourceManager.isSparseFrameRender,
				);

				return {
					resource,
					onFrameCommit: resource.flushMountedSources,
					dispose: () => resource.dispose(logLevel),
				};
			},
		}) ?? globalMediaCache;
	React.useLayoutEffect(() => {
		if (cache === globalMediaCache) {
			const mediaSources = window.remotion_renderMediaSources;
			if (!mediaSources) {
				return;
			}

			mediaSources.claimSource(src);
		}

		return cache.mountSource(src);
	}, [cache, src]);
	return cache;
};

export {getMaxVideoCacheSize};

export const useMaxMediaCacheSize = (logLevel: LogLevel) => {
	const context = React.useContext(Internals.MaxMediaCacheSizeContext);
	if (context === null) {
		return getMaxVideoCacheSize(logLevel);
	}

	return context;
};
