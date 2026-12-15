import React from 'react';
import {Internals, type DelayRenderScope, type LogLevel} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {makeAudioManager} from './audio-extraction/audio-manager';
import {makeSinkManager} from './get-sink';
import {getMaxVideoCacheSize} from './max-cache-size';
import {makeSerializedQueue} from './serialized-queue';
import {makeKeyframeManager} from './video-extraction/keyframe-manager';

// Frames can be out of order, but we don't expect them to be more than 0.2 seconds out of order
export const getSafeWindowOfMonotonicity = (fps: number) => (0.2 * 30) / fps;

export const makeMediaCache = () => {
	let offlineWaits = 0;
	const mountedSources = new Map<string, number>();
	const changedSources = new Set<string>();
	const renderHandles = new Set<{
		scope: DelayRenderScope;
		handle: number;
		canChangeLayout: boolean;
		resume: (() => void) | null;
	}>();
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
			onOfflineWait: (waiting) => {
				offlineWaits += waiting ? 1 : -1;
				for (const entry of renderHandles) {
					if (offlineWaits > 0 && entry.resume === null) {
						entry.resume = Internals.suspendDelayRenderTimeout(
							entry.scope,
							entry.handle,
						);
					} else if (offlineWaits === 0 && entry.resume !== null) {
						entry.resume();
						entry.resume = null;
					}
				}
			},
		}),
	};
	const {
		sinkManager,
		keyframeManager: keyframeManagerInstance,
		audioManager: audioManagerInstance,
		getDecodedCacheStats,
	} = managers;
	const queueFrameExtraction = makeSerializedQueue();
	const queueAudioExtraction = makeSerializedQueue();
	let disposed = false;

	return {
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
		hasPendingLayout: (scope: DelayRenderScope, currentHandle: number) => {
			// Web renders wait for font loads separately from scoped delay handles.
			if (NoReactInternals.getPendingFontLoads().length > 0) {
				return true;
			}

			const mediaHandles = new Set<number>();
			for (const entry of renderHandles) {
				if (entry.scope === scope && !entry.canChangeLayout) {
					mediaHandles.add(entry.handle);
				}
			}

			return scope.remotion_delayRenderHandles.some(
				(handle) => handle !== currentHandle && !mediaHandles.has(handle),
			);
		},
		trackRenderHandle: (
			scope: DelayRenderScope,
			handle: number,
			canChangeLayout: boolean,
		) => {
			const entry = {
				scope,
				handle,
				canChangeLayout,
				resume:
					offlineWaits > 0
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

export const globalMediaCache = makeMediaCache();
export const {keyframeManager, audioManager, getTotalCacheStats} =
	globalMediaCache;

export const useRenderMediaCache = (
	logLevel: LogLevel,
	src: string,
): MediaCache => {
	const renderResourceManager = React.useContext(
		Internals.RenderResourceManagerContext,
	);

	const cache =
		renderResourceManager?.getOrCreateResource({
			key: '@remotion/media/cache',
			create: () => {
				const resource = makeMediaCache();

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
