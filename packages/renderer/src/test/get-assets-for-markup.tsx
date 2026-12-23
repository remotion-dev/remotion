import {render} from '@testing-library/react';
import type {ComponentType} from 'react';
import React, {
	act,
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useState,
} from 'react';
import type {CompositionManagerContext, TRenderAsset} from 'remotion';
import {continueRender, delayRender, Internals} from 'remotion';

// @ts-expect-error
global.IS_REACT_ACT_ENVIRONMENT = true;

let collectAssets = (): TRenderAsset[] => [];

const waitForWindowToBeReady = () => {
	return new Promise<void>((resolve) => {
		let interval: Timer | null = null;
		const check = () => {
			if (window.remotion_renderReady) {
				clearInterval(interval as Timer);
				resolve();
			}
		};

		interval = setInterval(check, 5);
	});
};

const ID = 'markup';

export const getAssetsForMarkup = async (
	Markup: React.FC,
	config: {
		durationInFrames: number;
		width: number;
		height: number;
		fps: number;
	},
) => {
	const collectedAssets: TRenderAsset[][] = [];
	const Wrapped = ({frameState}: {frameState: Record<string, number>}) => {
		window.remotion_audioEnabled = true;
		window.remotion_videoEnabled = true;
		window.remotion_logLevel = 'info';
		const [renderAssets, setAssets] = useState<TRenderAsset[]>([]);

		const registerRenderAsset = useCallback((renderAsset: TRenderAsset) => {
			Internals.validateRenderAsset(renderAsset);
			setAssets((assts) => {
				return [...assts, renderAsset];
			});
		}, []);
		const unregisterRenderAsset = useCallback((id: string) => {
			setAssets((assts) => {
				return assts.filter((a) => a.id !== id);
			});
		}, []);
		useLayoutEffect(() => {
			if (typeof window !== 'undefined') {
				collectAssets = () => {
					act(() => {
						setAssets([]); // clear assets at next render
					});
					return renderAssets;
				};
			}
		}, [renderAssets]);
		const compositions = useContext(Internals.CompositionManager);

		const value: CompositionManagerContext = useMemo(() => {
			return {
				...compositions,
				compositions: [
					{
						...config,
						id: ID,
						component: React.lazy(() =>
							Promise.resolve({
								default: Markup as ComponentType<unknown>,
							}),
						),
						order: null,
						defaultProps: undefined,
						folderName: null,
						parentFolderName: null,
						schema: null,
						calculateMetadata: null,
						durationInFrames: config.durationInFrames,
						fps: config.fps,
						height: config.height,
						width: config.width,
						stack: null,
					},
				],
				canvasContent: {
					type: 'composition',
					compositionId: 'markup',
				},
			};
		}, [compositions]);

		const assetContext = useMemo(() => {
			return {renderAssets, registerRenderAsset, unregisterRenderAsset};
		}, [renderAssets, registerRenderAsset, unregisterRenderAsset]);

		return (
			<Internals.CanUseRemotionHooksProvider>
				<Internals.CompositionManagerProvider
					onlyRenderComposition={null}
					currentCompositionMetadata={null}
					initialCompositions={[]}
					initialCanvasContent={null}
				>
					<Internals.RemotionRootContexts
						audioContextMode="suspend-when-idle"
						frameState={frameState}
						audioEnabled
						videoEnabled
						numberOfAudioTags={0}
						logLevel="info"
						audioLatencyHint="interactive"
						previewSampleRate={null}
					>
						<Internals.RenderAssetManagerProvider collectAssets={null}>
							<Internals.CompositionManager.Provider value={value}>
								<Internals.VideoProvider>
									<Internals.RenderAssetManager.Provider value={assetContext}>
										<Markup />
									</Internals.RenderAssetManager.Provider>
								</Internals.VideoProvider>
							</Internals.CompositionManager.Provider>
						</Internals.RenderAssetManagerProvider>
					</Internals.RemotionRootContexts>
				</Internals.CompositionManagerProvider>
			</Internals.CanUseRemotionHooksProvider>
		);
	};

	const handle = delayRender('Mounting the composition');
	const {rerender} = render(<Wrapped frameState={{[ID]: 0}} />);
	continueRender(handle);
	for (
		let currentFrame = 0;
		currentFrame < config.durationInFrames;
		currentFrame++
	) {
		if (currentFrame > 0) {
			rerender(<Wrapped frameState={{[ID]: currentFrame}} />);
		}

		await waitForWindowToBeReady();
		collectedAssets.push(collectAssets());
	}

	return collectedAssets;
};
