import React, {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {Internals} from 'remotion';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {
	BACKGROUND,
	TIMELINE_BLUE,
	TIMELINE_DROP_BLUE_ALPHA_12,
} from '../helpers/colors';
import {
	createFolderTree,
	sortFolderTreeAlphabetically,
} from '../helpers/create-folder-tree';
import {
	applyOptimisticCompositionOperations,
	useCompositionsWithoutPendingDeletions,
	useOptimisticCompositionOperations,
} from '../helpers/optimistic-composition-operations';
import {ExpandedFoldersContext} from '../helpers/persist-open-folders';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {FolderContext} from '../state/folders';
import {SetSelectedModalContext} from '../state/modals';
import {useZIndex} from '../state/z-index';
import {
	type CompositionSelectorActiveDrag,
	hasCompositionSelectorDragData,
	parseCompositionSelectorDragData,
} from './composition-selector-drag-data';
import {CompositionSelectorItem} from './CompositionSelectorItem';
import {ContextMenuForTarget} from './ContextMenu';
import {CompositionPanelFooter} from './ExplorerPanelFooter';
import {useSelectComposition} from './InitialCompositionLoader';
import {moveCompositionOrFolder} from './move-composition-or-folder';
import {ExplorerQuickSwitcherTrigger} from './QuickSwitcher/ExplorerQuickSwitcherTrigger';
import {getRootCompositionMenuItems} from './root-composition-menu-items';

export const useCompositionNavigation = () => {
	const {
		compositions: registeredCompositions,
		folders,
		canvasContent,
	} = useContext(Internals.CompositionManager);
	const compositions = useCompositionsWithoutPendingDeletions({
		compositions: registeredCompositions,
		folders,
	});
	const selectComposition = useSelectComposition();

	const navigateToNextComposition = useCallback(() => {
		if (
			!canvasContent ||
			canvasContent.type !== 'composition' ||
			compositions.length <= 1
		) {
			return;
		}

		const currentIndex = compositions.findIndex(
			(c) => c.id === canvasContent.compositionId,
		);
		if (currentIndex === -1) {
			return;
		}

		const nextIndex = (currentIndex + 1) % compositions.length;
		const nextComposition = compositions[nextIndex];
		selectComposition(nextComposition, true);
	}, [canvasContent, compositions, selectComposition]);

	const navigateToPreviousComposition = useCallback(() => {
		if (
			!canvasContent ||
			canvasContent.type !== 'composition' ||
			compositions.length <= 1
		) {
			return;
		}

		const currentIndex = compositions.findIndex(
			(c) => c.id === canvasContent.compositionId,
		);
		if (currentIndex === -1) {
			return;
		}

		const previousIndex =
			(currentIndex - 1 + compositions.length) % compositions.length;
		const previousComposition = compositions[previousIndex];
		selectComposition(previousComposition, true);
	}, [canvasContent, compositions, selectComposition]);

	return useMemo(
		() => ({
			navigateToNextComposition,
			navigateToPreviousComposition,
		}),
		[navigateToNextComposition, navigateToPreviousComposition],
	);
};

const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	flex: 1,
	overflow: 'hidden',
	backgroundColor: BACKGROUND,
};

const list: React.CSSProperties = {
	flex: 1,
	overflowY: 'auto',
	paddingTop: 4,
	paddingBottom: 4,
	backgroundColor: BACKGROUND,
};

const rootReorderLine: React.CSSProperties = {
	backgroundColor: TIMELINE_BLUE,
	height: 2,
	pointerEvents: 'none',
	width: '100%',
};

const autoScrollThreshold = 70;
const maxAutoScrollSpeed = 18;

const getAutoScrollSpeed = ({
	clientY,
	element,
}: {
	clientY: number;
	element: HTMLElement;
}) => {
	const {top, bottom} = element.getBoundingClientRect();
	const threshold = Math.min(autoScrollThreshold, element.clientHeight / 2);
	if (threshold <= 0) {
		return 0;
	}

	const distanceToTop = clientY - top;
	const distanceToBottom = bottom - clientY;

	if (distanceToTop < threshold) {
		const progress = Math.min(1, (threshold - distanceToTop) / threshold);
		return -Math.ceil(progress * maxAutoScrollSpeed);
	}

	if (distanceToBottom < threshold) {
		const progress = Math.min(1, (threshold - distanceToBottom) / threshold);
		return Math.ceil(progress * maxAutoScrollSpeed);
	}

	return 0;
};

export const CompositionSelector: React.FC<{
	readonly onCompositionSelected: (() => void) | null;
}> = ({onCompositionSelected}) => {
	const experimentalLayout = getStudioExperimentalNewLayout();
	const {compositions, canvasContent, folders} = useContext(
		Internals.CompositionManager,
	);
	const compositionManagerRef = useContext(
		Internals.CompositionManagerRefContext,
	);
	const optimisticOperations = useOptimisticCompositionOperations({
		compositions,
		folders,
	});
	const {foldersExpanded} = useContext(ExpandedFoldersContext);
	const {compositionSortOrder, setCompositionSortOrder} =
		useContext(FolderContext);
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const connectionStatus = useContext(StudioServerConnectionCtx)
		.previewServerState.type;
	const menuItems = useMemo(() => {
		return getRootCompositionMenuItems({
			connectionStatus,
			readOnlyStudio: window.remotion_isReadOnlyStudio,
			setSelectedModal,
			compositionSortOrder,
			setCompositionSortOrder,
		});
	}, [
		compositionSortOrder,
		connectionStatus,
		setCompositionSortOrder,
		setSelectedModal,
	]);
	const getRootContextMenuItems = useCallback(
		() => menuItems.allItems,
		[menuItems],
	);
	const [rootDragHovered, setRootDragHovered] = useState(false);
	const [folderDropTarget, setFolderDropTarget] = useState<string | null>(null);
	const listStyle = useMemo((): React.CSSProperties => {
		if (rootDragHovered && compositionSortOrder === 'alphabetical') {
			return {
				...list,
				backgroundColor: TIMELINE_DROP_BLUE_ALPHA_12,
				boxShadow: `inset 0 0 0 1px ${TIMELINE_BLUE}`,
			};
		}

		return list;
	}, [compositionSortOrder, rootDragHovered]);
	const activeDragRef = useRef<CompositionSelectorActiveDrag | null>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const autoScrollAnimation = useRef<number | null>(null);
	const autoScrollSpeed = useRef(0);

	const {tabIndex} = useZIndex();
	const selectComposition = useSelectComposition();
	const onSelectComposition = useCallback(
		(composition: Parameters<typeof selectComposition>[0], push: boolean) => {
			selectComposition(composition, push);
			onCompositionSelected?.();
		},
		[onCompositionSelected, selectComposition],
	);

	const items = useMemo(() => {
		const tree = applyOptimisticCompositionOperations({
			items: createFolderTree(compositions, folders, foldersExpanded),
			operations: optimisticOperations,
			foldersExpanded,
		});

		return compositionSortOrder === 'alphabetical'
			? sortFolderTreeAlphabetically(tree)
			: tree;
	}, [
		compositionSortOrder,
		compositions,
		folders,
		foldersExpanded,
		optimisticOperations,
	]);

	const toggleFolder = useCallback(
		(folderName: string, parentName: string | null) => {
			Internals.compositionSelectorRef.current?.toggleFolder(
				folderName,
				parentName,
			);
		},
		[],
	);

	const clearRootDragHover = useCallback(() => {
		setRootDragHovered(false);
	}, []);

	const stopCompositionListAutoScroll = useCallback(() => {
		autoScrollSpeed.current = 0;
		if (autoScrollAnimation.current !== null) {
			cancelAnimationFrame(autoScrollAnimation.current);
			autoScrollAnimation.current = null;
		}
	}, []);

	const runCompositionListAutoScroll = useCallback(() => {
		const listElement = listRef.current;
		const speed = autoScrollSpeed.current;

		if (listElement === null || speed === 0) {
			autoScrollAnimation.current = null;
			return;
		}

		const scrollTopBefore = listElement.scrollTop;
		listElement.scrollTop += speed;

		if (listElement.scrollTop === scrollTopBefore) {
			autoScrollAnimation.current = null;
			return;
		}

		autoScrollAnimation.current = requestAnimationFrame(
			runCompositionListAutoScroll,
		);
	}, []);

	const setCompositionListAutoScrollSpeed = useCallback(
		(speed: number) => {
			if (speed === 0) {
				stopCompositionListAutoScroll();
				return;
			}

			autoScrollSpeed.current = speed;
			if (autoScrollAnimation.current === null) {
				autoScrollAnimation.current = requestAnimationFrame(
					runCompositionListAutoScroll,
				);
			}
		},
		[runCompositionListAutoScroll, stopCompositionListAutoScroll],
	);

	const onCompositionListDragOverCapture = useCallback(
		(event: React.DragEvent<HTMLElement>) => {
			if (
				window.remotion_isReadOnlyStudio ||
				!hasCompositionSelectorDragData(event.dataTransfer.types)
			) {
				stopCompositionListAutoScroll();
				return;
			}

			const listElement = listRef.current;
			if (listElement === null) {
				stopCompositionListAutoScroll();
				return;
			}

			setCompositionListAutoScrollSpeed(
				getAutoScrollSpeed({clientY: event.clientY, element: listElement}),
			);
		},
		[setCompositionListAutoScrollSpeed, stopCompositionListAutoScroll],
	);

	useEffect(() => {
		return stopCompositionListAutoScroll;
	}, [stopCompositionListAutoScroll]);

	const onRootDragOver = useCallback((event: React.DragEvent<HTMLElement>) => {
		if (
			window.remotion_isReadOnlyStudio ||
			!hasCompositionSelectorDragData(event.dataTransfer.types)
		) {
			return;
		}

		setFolderDropTarget(null);

		if (
			activeDragRef.current === null ||
			activeDragRef.current.parentFolderPath === null
		) {
			setRootDragHovered(false);
			return;
		}

		event.preventDefault();
		event.dataTransfer.dropEffect = 'move';
		setRootDragHovered(true);
	}, []);

	const onRootDragLeave = useCallback(
		(event: React.DragEvent<HTMLElement>) => {
			const {relatedTarget} = event;
			if (
				relatedTarget instanceof Node &&
				event.currentTarget.contains(relatedTarget)
			) {
				return;
			}

			stopCompositionListAutoScroll();
			setRootDragHovered(false);
		},
		[stopCompositionListAutoScroll],
	);

	const onRootDrop = useCallback(
		async (event: React.DragEvent<HTMLElement>) => {
			if (window.remotion_isReadOnlyStudio) {
				return;
			}

			const dragData = parseCompositionSelectorDragData(event.dataTransfer);
			if (dragData === null) {
				return;
			}

			if (
				activeDragRef.current === null ||
				activeDragRef.current.parentFolderPath === null
			) {
				event.stopPropagation();
				setRootDragHovered(false);
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			stopCompositionListAutoScroll();
			setRootDragHovered(false);
			// The dragged row may remount at its new position before `dragend`.
			activeDragRef.current = null;

			await moveCompositionOrFolder({
				dragData,
				destination: {type: 'root'},
				destinationFile: null,
				getSnapshot: () => compositionManagerRef.current,
				setSelectedModal,
			});
		},
		[compositionManagerRef, stopCompositionListAutoScroll, setSelectedModal],
	);

	return (
		<div style={container}>
			<ContextMenuForTarget
				triggerRef={listRef}
				getItems={getRootContextMenuItems}
			/>
			{experimentalLayout ? null : (
				<ExplorerQuickSwitcherTrigger
					mode="compositions"
					getActions={getRootContextMenuItems}
				/>
			)}
			<div
				ref={listRef}
				className="__remotion-vertical-scrollbar"
				style={listStyle}
				onDragOverCapture={onCompositionListDragOverCapture}
				onDragEndCapture={stopCompositionListAutoScroll}
				onDragOver={onRootDragOver}
				onDragLeave={onRootDragLeave}
				onDropCapture={stopCompositionListAutoScroll}
				onDrop={onRootDrop}
			>
				{items.map((c, index) => {
					return (
						<CompositionSelectorItem
							key={c.key + c.type}
							level={0}
							currentComposition={
								canvasContent && canvasContent.type === 'composition'
									? canvasContent.compositionId
									: null
							}
							selectComposition={onSelectComposition}
							toggleFolder={toggleFolder}
							clearRootDragHover={clearRootDragHover}
							canReorder={compositionSortOrder === 'registration'}
							folderDropTarget={folderDropTarget}
							setFolderDropTarget={setFolderDropTarget}
							tabIndex={tabIndex}
							item={c}
							activeDragRef={activeDragRef}
							parentFolderPath={null}
							previousSibling={index === 0 ? null : items[index - 1]}
							nextSibling={index === items.length - 1 ? null : items[index + 1]}
						/>
					);
				})}
				{rootDragHovered && compositionSortOrder === 'registration' ? (
					<div data-composition-root-reorder-line style={rootReorderLine} />
				) : null}
			</div>
			{experimentalLayout ? (
				<CompositionPanelFooter
					menuItems={menuItems}
					sortOrder={compositionSortOrder}
				/>
			) : null}
		</div>
	);
};
