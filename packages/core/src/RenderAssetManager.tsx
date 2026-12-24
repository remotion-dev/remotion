import {
	createContext,
	useCallback,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
} from 'react';
import type {TRenderAsset} from './CompositionManager.js';
import {validateRenderAsset} from './validation/validate-artifact.js';

export type RenderAssetManagerContext = {
	registerRenderAsset: (renderAsset: TRenderAsset) => void;
	unregisterRenderAsset: (id: string) => void;
};

export const RenderAssetManager = createContext<RenderAssetManagerContext>({
	// Must be undefined, otherwise error in Player
	registerRenderAsset: () => undefined,
	unregisterRenderAsset: () => undefined,
});

export type CollectAssetsRef = {
	collectAssets: () => TRenderAsset[];
};

export const RenderAssetManagerProvider: React.FC<{
	children: React.ReactNode;
	collectAssets: null | React.RefObject<CollectAssetsRef | null>;
}> = ({children, collectAssets}) => {
	const renderAssetsRef = useRef<TRenderAsset[]>([]);

	const drainAssets = useCallback(() => {
		const assets = renderAssetsRef.current;
		renderAssetsRef.current = [];
		return assets;
	}, []);

	useImperativeHandle(collectAssets, () => ({collectAssets: drainAssets}), [
		drainAssets,
	]);

	useLayoutEffect(() => {
		if (collectAssets === null && typeof window !== 'undefined') {
			window.remotion_collectAssets = drainAssets;
		}
	}, [collectAssets, drainAssets]);

	const contextValue = useMemo<RenderAssetManagerContext>(() => {
		return {
			registerRenderAsset: (asset) => {
				validateRenderAsset(asset);
				renderAssetsRef.current.push(asset);
			},
			unregisterRenderAsset: (id) => {
				if (renderAssetsRef.current.length > 0) {
					renderAssetsRef.current = renderAssetsRef.current.filter(
						(asset) => asset.id !== id,
					);
				}
			},
		};
	}, []);

	return (
		<RenderAssetManager.Provider value={contextValue}>
			{children}
		</RenderAssetManager.Provider>
	);
};
