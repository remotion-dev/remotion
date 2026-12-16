import {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import type {ExpandedFoldersState} from '../helpers/persist-open-folders';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {FolderContext} from '../state/folders';
import {SidebarContext} from '../state/sidebar';
import {explorerSidebarTabs} from './ExplorerPanelRef';

export const useSelectAsset = () => {
	const {setCanvasContent} = useContext(Internals.CompositionSetters);
	const {selectedSidebarPanel, setSelectedSidebarPanel} =
		useContext(SidebarContext);
	const {setAssetFoldersExpanded} = useContext(FolderContext);

	return useCallback(
		(asset: string) => {
			setCanvasContent({type: 'asset', asset});
			if (!getStudioExperimentalNewLayout()) {
				explorerSidebarTabs.current?.selectAssetsPanel();
			} else if (selectedSidebarPanel === 'compositions') {
				setSelectedSidebarPanel('assets');
			}

			setAssetFoldersExpanded((ex) => {
				const split = asset.split('/');

				const keysToExpand = split.map((_, i) => {
					return split.slice(0, i).join('/');
				});
				const newState: ExpandedFoldersState = {
					...ex,
				};
				for (const key of keysToExpand) {
					newState[key] = true;
				}

				return newState;
			});
		},
		[
			selectedSidebarPanel,
			setSelectedSidebarPanel,
			setAssetFoldersExpanded,
			setCanvasContent,
		],
	);
};
