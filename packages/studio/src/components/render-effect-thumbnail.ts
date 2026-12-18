import {EditorInternals} from '@remotion/sdk';
import type {EffectCatalogItem} from '@remotion/studio-shared';
import {Internals} from 'remotion';
import type {EffectPreviewFactory} from './effect-preview-loaders';

const {getEffectPickerConfig} = EditorInternals;

const thumbnails = new WeakMap<
	HTMLCanvasElement,
	Map<string, HTMLCanvasElement>
>();
let renderQueue = Promise.resolve();
let lastYield = -Infinity;

export const getCachedEffectThumbnail = (
	snapshot: HTMLCanvasElement | null,
	effectId: string,
): HTMLCanvasElement | null => {
	return snapshot === null
		? null
		: (thumbnails.get(snapshot)?.get(effectId) ?? null);
};

export const renderEffectThumbnail = ({
	snapshot,
	item,
	signal,
}: {
	readonly snapshot: HTMLCanvasElement;
	readonly item: EffectCatalogItem;
	readonly signal: AbortSignal;
}): Promise<HTMLCanvasElement | null> => {
	if (signal.aborted) {
		return Promise.resolve(null);
	}

	const cached = getCachedEffectThumbnail(snapshot, item.id);
	if (cached) {
		return Promise.resolve(cached);
	}

	const render = renderQueue.then(async () => {
		if (signal.aborted) {
			return null;
		}

		const queuedCached = getCachedEffectThumbnail(snapshot, item.id);
		if (queuedCached) {
			return queuedCached;
		}

		if (performance.now() - lastYield >= 8) {
			await new Promise<void>((resolve) => {
				requestAnimationFrame(() => setTimeout(resolve, 0));
			});
			lastYield = performance.now();
		}

		if (signal.aborted) {
			return null;
		}

		const {effectPreviewLoaders} = await import('./effect-preview-loaders');
		const load = effectPreviewLoaders[item.effect.importPath];
		if (!load) {
			return null;
		}

		const module = await load();
		if (signal.aborted) {
			return null;
		}

		const factory = module[item.effect.name] as
			| EffectPreviewFactory
			| undefined;
		if (typeof factory !== 'function') {
			return null;
		}

		let cache = thumbnails.get(snapshot);
		if (!cache) {
			cache = new Map();
			thumbnails.set(snapshot, cache);
		}

		const effect = factory(getEffectPickerConfig(item));
		const {width, height} = snapshot;
		const geometry = Internals.effectCanvasGeometries.get(snapshot);
		const state = Internals.createEffectChainState(
			width,
			height,
			geometry
				? {
						x: (geometry.contentRect.x * width) / geometry.width,
						y: (geometry.contentRect.y * height) / geometry.height,
						width: (geometry.contentRect.width * width) / geometry.width,
						height: (geometry.contentRect.height * height) / geometry.height,
					}
				: null,
		);
		const output = document.createElement('canvas');
		output.width = width;
		output.height = height;
		try {
			const completed = await Internals.runEffectChain({
				state,
				source: snapshot,
				effects: [{...effect, memoized: true}],
				output,
				width,
				height,
			});
			if (!completed || signal.aborted) {
				return null;
			}

			const thumbnail = document.createElement('canvas');
			const scale = Math.min(1, 320 / Math.max(width, height));
			thumbnail.width = Math.max(1, Math.round(width * scale));
			thumbnail.height = Math.max(1, Math.round(height * scale));
			const context = thumbnail.getContext('2d');
			if (!context) {
				return null;
			}

			context.drawImage(output, 0, 0, thumbnail.width, thumbnail.height);
			cache.set(item.id, thumbnail);
			return thumbnail;
		} finally {
			Internals.cleanupEffectChainState(state);
			output.width = 0;
			output.height = 0;
		}
	});

	// A failed or unsupported effect should not block the remaining cards.
	renderQueue = render.then(
		() => undefined,
		() => undefined,
	);
	return render.catch(() => null);
};
