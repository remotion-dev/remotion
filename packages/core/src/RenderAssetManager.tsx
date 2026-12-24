import {
	createContext,
	useCallback,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {CaptionsAsset, TRenderAsset} from './CompositionManager.js';
import {validateRenderAsset} from './validation/validate-artifact.js';

export type RenderAssetManagerContext = {
	registerRenderAsset: (renderAsset: TRenderAsset) => void;
	unregisterRenderAsset: (id: string) => void;
	renderAssets: TRenderAsset[];
};

export const RenderAssetManager = createContext<RenderAssetManagerContext>({
	// Must be undefined, otherwise error in Player
	registerRenderAsset: () => undefined,
	unregisterRenderAsset: () => undefined,
	renderAssets: [],
});

export type CollectAssetsRef = {
	collectAssets: () => TRenderAsset[];
};

export const RenderAssetManagerProvider: React.FC<{
	children: React.ReactNode;
	collectAssets: null | React.RefObject<CollectAssetsRef | null>;
}> = ({children, collectAssets}) => {
	const [renderAssets, setRenderAssets] = useState<TRenderAsset[]>([]);
	const renderAssetsRef = useRef<TRenderAsset[]>([]);
	// Only the renderer needs the per-frame captions. Publishing them through
	// React state would re-render every asset consumer on each frame.
	const captionsRef = useRef(new Map<string, CaptionsAsset>());

	const registerRenderAsset = useCallback((renderAsset: TRenderAsset) => {
		if (renderAsset.type === 'captions') {
			captionsRef.current.set(renderAsset.id, renderAsset);
			return;
		}

		validateRenderAsset(renderAsset);
		renderAssetsRef.current = [...renderAssetsRef.current, renderAsset];
		setRenderAssets(renderAssetsRef.current);
	}, []);

	const drainAssets = useCallback(() => {
		const assets = renderAssetsRef.current;
		if (assets.length > 0) {
			renderAssetsRef.current = [];
			setRenderAssets([]);
		}

		if (captionsRef.current.size === 0) {
			return assets;
		}

		const combined = [...assets, ...captionsRef.current.values()];
		captionsRef.current.clear();
		return combined;
	}, []);

	useImperativeHandle(collectAssets, () => ({collectAssets: drainAssets}), [
		drainAssets,
	]);

	const unregisterRenderAsset = useCallback((id: string) => {
		if (
			captionsRef.current.delete(id) ||
			renderAssetsRef.current.length === 0
		) {
			return;
		}

		const remaining = renderAssetsRef.current.filter((a) => a.id !== id);
		if (remaining.length !== renderAssetsRef.current.length) {
			renderAssetsRef.current = remaining;
			setRenderAssets(remaining);
		}
	}, []);

	useLayoutEffect(() => {
		if (collectAssets === null && typeof window !== 'undefined') {
			window.remotion_collectAssets = drainAssets;
		}
	}, [collectAssets, drainAssets]);

	const contextValue: RenderAssetManagerContext = useMemo(() => {
		return {
			registerRenderAsset,
			unregisterRenderAsset,
			renderAssets,
		};
	}, [renderAssets, registerRenderAsset, unregisterRenderAsset]);

	return (
		<RenderAssetManager.Provider value={contextValue}>
			{children}
		</RenderAssetManager.Provider>
	);
};
