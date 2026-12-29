import {useCallback, useContext} from 'react';
import {Internals} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {getFileManagerName} from '../../helpers/get-file-manager-name';
import {isSpecialTab} from '../../helpers/is-special-tab';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {showNotification} from '../Notifications/NotificationCenter';
import {usePanelActions} from '../panel-menu-items';
import {openInFileExplorer} from '../RenderQueue/actions';
import {RenderQueueActionsContext} from '../RenderQueue/context';
import {getRenderJobForOutput} from '../RenderQueue/get-render-job-for-output';
import {openRenderOutputInFileExplorer} from '../RenderQueue/RenderQueueOpenInFolder';
import {getCopyContextForAgentsMenuItem} from './get-copy-context-for-agents-menu-item';

export const useAssetTimelineContextMenu = (): (() =>
	| ComboboxValue[]
	| null) => {
	const compositionManagerRef = useContext(
		Internals.CompositionManagerRefContext,
	);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {getJobs} = useContext(RenderQueueActionsContext);
	const {openItem} = usePanelActions();

	return useCallback(() => {
		const {canvasContent} = compositionManagerRef.current;
		if (
			!canvasContent ||
			canvasContent.type === 'composition' ||
			isSpecialTab(canvasContent)
		) {
			return null;
		}

		const copyContextItem = getCopyContextForAgentsMenuItem({
			contextForAgents:
				canvasContent.type === 'asset'
					? window.remotion_publicFolderExists
						? `Asset: ${window.remotion_publicFolderExists}/${canvasContent.asset}`
						: `Asset: staticFile(${JSON.stringify(canvasContent.asset)})`
					: `Render output: ${canvasContent.type === 'output' ? canvasContent.path : canvasContent.displayName}`,
		});

		if (
			canvasContent.type === 'output-blob' ||
			getBrowserStudioOperations() !== null
		) {
			return [openItem(canvasContent), copyContextItem];
		}

		let onClick: () => void;
		if (canvasContent.type === 'output') {
			const job = getRenderJobForOutput({jobs: getJobs(), canvasContent});
			if (!job) {
				return [openItem(canvasContent), copyContextItem];
			}

			onClick = () => openRenderOutputInFileExplorer(job);
		} else {
			onClick = () => {
				openInFileExplorer({
					directory:
						window.remotion_publicFolderExists + '/' + canvasContent.asset,
				}).catch((err) => {
					showNotification(`Could not open file: ${err.message}`, 2000);
				});
			};
		}

		const id =
			canvasContent.type === 'output'
				? 'open-output-in-explorer'
				: 'open-asset-in-explorer';
		return [
			{
				type: 'item',
				id,
				label: `Show in ${getFileManagerName(window.remotion_fileSystemPlatform)}`,
				keyHint: null,
				leftItem: null,
				quickSwitcherLabel: null,
				subMenu: null,
				value: id,
				disabled:
					Boolean(window.remotion_isReadOnlyStudio) ||
					(canvasContent.type === 'asset' &&
						!window.remotion_publicFolderExists) ||
					previewServerState.type !== 'connected',
				onClick,
			},
			openItem(canvasContent),
			copyContextItem,
		];
	}, [compositionManagerRef, getJobs, openItem, previewServerState.type]);
};
