import {
	type EditorLayer,
	getEditorSequenceActions,
	getEffectAddition,
	areEditorSequenceNodesJsxSiblings,
	getEditorSequenceReorderInsertionIndex,
	getEditorSequenceReorderSelection,
} from '@remotion/sdk';
import {type ReorderSequencePosition} from '@remotion/studio-shared';
import React, {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {
	_InternalTypes,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {areSequenceNodePathInfosEqual} from '../../helpers/are-sequence-node-path-infos-equal';
import {canUseEffectOperations} from '../../helpers/browser-studio-operations';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {
	BORDER_TIMELINE_DROP_BLUE,
	TIMELINE_BLUE,
	TIMELINE_DROP_BLUE_ALPHA_16,
	WHITE,
} from '../../helpers/colors';
import {startEscapeCancelableDeferredPointerSession} from '../../helpers/escape-cancelable-pointer-session';
import {getEffectsSource} from '../../helpers/get-effects-source';
import {
	getConnectedCompositionFrame,
	getSequenceDoubleClickAction,
} from '../../helpers/get-sequence-double-click-action';
import type {SequenceNodePathInfo} from '../../helpers/get-timeline-sequence-sort-key';
import {
	isStudioInteractivityEnabled,
	isStudioSelectionEnabled,
} from '../../helpers/interactivity-enabled';
import {useIsStill} from '../../helpers/is-current-selected-still';
import {isPointerSessionRelease} from '../../helpers/pointer-session';
import {getStudioKeyboardShortcutsEnabled} from '../../helpers/studio-runtime-config';
import {
	TIMELINE_ITEM_BORDER_BOTTOM,
	TIMELINE_LIST_ITEM_ROW_HEIGHT,
} from '../../helpers/timeline-layout';
import {useKeybinding} from '../../helpers/use-keybinding';
import {useKeyboardShortcutLabel} from '../../helpers/use-keyboard-shortcut-label';
import {
	useRuntimeValue,
	useRuntimeValueSelector,
} from '../../helpers/use-runtime-values';
import {SetSelectedModalContext} from '../../state/modals';
import {getActiveStudioDialog} from '../../state/studio-dialog';
import {useTimelineSequenceHover} from '../../state/timeline-sequence-hover';
import {Transform3DModeStateContext} from '../../state/transform-3d-mode';
import {CompositionOrStillIcon} from '../CompositionOrStillIcon';
import {useConfirmationDialog} from '../ConfirmationDialog';
import {ContextMenu} from '../ContextMenu';
import {
	addEffectFromDrop,
	hasEffectDragType,
	isLutEffectDrop,
	LUT_EFFECT_DROP_TARGET_ATTR,
} from '../effect-drag-and-drop';
import {
	ExpandedTracksGetterContext,
	ExpandedTracksSetterContext,
} from '../ExpandedTracksProvider';
import {useSelectComposition} from '../InitialCompositionLoader';
import {Spacing} from '../layout';
import {showNotification} from '../Notifications/NotificationCenter';
import {reorderSequence} from '../reorder-sequence-api';
import {
	canEditSelectedOutlineCrop,
	cropFieldKeys,
	rotateFieldKey,
} from '../selected-outline-types';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {useAddEffect} from '../use-add-effect';
import {useSelectAsset} from '../use-select-asset';
import {useSelectEffects} from '../use-select-effects';
import {disableSequenceInteractivity} from './disable-sequence-interactivity';
import {duplicateSequencesFromSource} from './duplicate-selected-timeline-item';
import {
	getMultiSequenceContextMenuItems,
	getSequenceContextMenuItems,
} from './get-sequence-context-menu-items';
import {getSequenceSplitMenuItem} from './get-sequence-split-menu-item';
import {getSequenceUnwrapMenuItem} from './get-sequence-unwrap-menu-item';
import {getSequencesContextForAgents} from './get-sequences-context-for-agents';
import {getCurrentFrame} from './imperative-state';
import {isSequenceSplitPending} from './pending-sequence-splits';
import {saveSequenceProps} from './save-sequence-prop';
import {getLayerKeyframeTiming} from './sequence-keyframe-timing';
import {
	canSplitTimelineSequences,
	splitSelectedTimelineItems,
} from './split-selected-timeline-item';
import {getTimelineAssetLinkInfo} from './timeline-asset-link';
import {timelineVerticalScroll} from './timeline-refs';
import {
	EDGE_SCROLL_VERTICAL_INCREMENT,
	startTimelineEdgeAutoScroll,
} from './timeline-scroll-logic';
import {getTimelineSequenceHeight} from './timeline-track-groups';
import {TimelineDuplicateCount} from './TimelineDuplicateCount';
import {
	TimelineExpandArrowButton,
	TimelineExpandArrowSpacer,
} from './TimelineExpandArrowButton';
import {TimelineExpandedSection} from './TimelineExpandedSection';
import {TimelineLayerChildrenToggle} from './TimelineLayerChildren';
import {TimelineLayerEye, TimelineLayerEyeSpacer} from './TimelineLayerEye';
import {TimelineMediaInfo} from './TimelineMediaInfo';
import {TimelineRowChrome} from './TimelineRowChrome';
import {
	getMultiSelectedSequenceNodePathInfos,
	getTimelineColor,
	getTimelineSequenceSelectionKey,
	isTimelineSelectionModifierEvent,
	type TimelineSelection,
	useTimelineRowContainsSelection,
	useTimelineRowSelection,
	useCurrentTimelineSelectionStateAsRef,
} from './TimelineSelection';
import {TimelineSequenceName} from './TimelineSequenceName';
import {TIMELINE_TIME_INDICATOR_HEIGHT} from './TimelineTimeIndicators';
import {useTimelineRowsRef} from './TimelineVirtualization';
import {useAssetTimelineContextMenu} from './use-asset-timeline-context-menu';
import {useDeleteTimelineItems} from './use-delete-timeline-items';
import {useOpenSequenceInApps} from './use-open-sequence-in-apps';
import {useRenameSequence} from './use-rename-sequence';
import {getSequenceFreezeFrameMenuItem} from './use-sequence-freeze-frame-menu-item';
import {useTimelineSequenceHasExpandableContent} from './use-timeline-expanded-tree';

const labelContainerStyle: React.CSSProperties = {
	alignItems: 'center',
	alignSelf: 'stretch',
	display: 'flex',
	flex: 1,
	flexDirection: 'row',
	minWidth: 0,
};

const effectDropHighlight: React.CSSProperties = {
	backgroundColor: TIMELINE_DROP_BLUE_ALPHA_16,
	outline: BORDER_TIMELINE_DROP_BLUE,
	outlineOffset: -1,
};

type SequenceReorderDragData = {
	readonly sourceNodePaths: readonly SequencePropsSubscriptionKey[];
	readonly sourceNodePathKeys: readonly string[];
	readonly siblingIndexes: readonly number[];
	readonly parentId: string | null;
	readonly fileName: string;
};

type TimelineSequenceLabelProps = {
	readonly disabled: boolean;
	readonly isExpanded: boolean;
	readonly nodePathInfo: SequenceNodePathInfo | null;
	readonly selectedItems: readonly TimelineSelection[];
	readonly sequence: TSequence;
	readonly canHaveExpandableContent: boolean;
	readonly displayName: string;
	readonly fallbackDisplayName: string;
	readonly selected: boolean;
	readonly containsSelection: boolean;
	readonly editing: boolean;
	readonly onCancelEditing: () => void;
	readonly onSaveName: (name: string) => Promise<void>;
	readonly numberOfHiddenDuplicates: number;
};

const TimelineSequenceLabelInner: React.FC<TimelineSequenceLabelProps> = ({
	disabled,
	isExpanded,
	nodePathInfo,
	selectedItems,
	sequence,
	canHaveExpandableContent,
	displayName,
	fallbackDisplayName,
	selected,
	containsSelection,
	editing,
	onCancelEditing,
	onSaveName,
	numberOfHiddenDuplicates,
}) => {
	const {toggleTrack} = useContext(ExpandedTracksSetterContext);
	const hasExpandableContent = useTimelineSequenceHasExpandableContent({
		sequence,
		nodePathInfo,
		selectedItems,
	});
	const showChevronSlot = canHaveExpandableContent && nodePathInfo !== null;
	const showChevron = showChevronSlot && hasExpandableContent;
	const onToggleExpand = useCallback(() => {
		if (nodePathInfo !== null) {
			toggleTrack(nodePathInfo);
		}
	}, [nodePathInfo, toggleTrack]);

	return (
		<>
			<TimelineSequenceName
				displayName={displayName}
				fallbackDisplayName={fallbackDisplayName}
				selected={selected}
				containsSelection={containsSelection}
				editing={editing}
				onCancelEditing={onCancelEditing}
				onSaveName={onSaveName}
				chevronSlot={
					showChevronSlot && !editing && numberOfHiddenDuplicates === 0
						? showChevron
							? 'occupied'
							: 'empty'
						: 'none'
				}
			/>
			{numberOfHiddenDuplicates > 0 ? (
				<>
					<Spacing x={0.5} />
					<TimelineDuplicateCount count={numberOfHiddenDuplicates} />
				</>
			) : null}
			{showChevronSlot ? (
				<>
					<Spacing x={0.5} />
					{showChevron ? (
						<TimelineExpandArrowButton
							iconVariant="timeline"
							isExpanded={isExpanded}
							onClick={onToggleExpand}
							label="track properties"
							disabled={disabled}
						/>
					) : (
						<TimelineExpandArrowSpacer />
					)}
				</>
			) : null}
		</>
	);
};

const TimelineSequenceLabel = React.memo(
	TimelineSequenceLabelInner,
	(first, second) =>
		first.disabled === second.disabled &&
		first.isExpanded === second.isExpanded &&
		first.selectedItems === second.selectedItems &&
		first.canHaveExpandableContent === second.canHaveExpandableContent &&
		first.displayName === second.displayName &&
		first.fallbackDisplayName === second.fallbackDisplayName &&
		first.selected === second.selected &&
		first.containsSelection === second.containsSelection &&
		first.editing === second.editing &&
		first.onCancelEditing === second.onCancelEditing &&
		first.onSaveName === second.onSaveName &&
		first.numberOfHiddenDuplicates === second.numberOfHiddenDuplicates &&
		getLayerKeyframeTiming(first.sequence) ===
			getLayerKeyframeTiming(second.sequence) &&
		first.sequence.controls?.schema === second.sequence.controls?.schema &&
		first.sequence.controls?.runtimeValues ===
			second.sequence.controls?.runtimeValues &&
		first.sequence.effects === second.sequence.effects &&
		(first.nodePathInfo === second.nodePathInfo ||
			(first.nodePathInfo !== null &&
				second.nodePathInfo !== null &&
				areSequenceNodePathInfosEqual(
					first.nodePathInfo,
					second.nodePathInfo,
				))),
);

const sequenceReorderWrapper: React.CSSProperties = {
	position: 'relative',
};

const sequenceReorderLineBase: React.CSSProperties = {
	backgroundColor: TIMELINE_BLUE,
	height: 2,
	left: 0,
	pointerEvents: 'none',
	position: 'absolute',
	right: 0,
	zIndex: 1,
};

const sequenceReorderAfterLineWrapper: React.CSSProperties = {
	height: 0,
	left: 0,
	position: 'absolute',
	right: 0,
};

const sequenceReorderAfterLine: React.CSSProperties = {
	...sequenceReorderLineBase,
	top: -1,
};

type SequenceDropTarget =
	| {
			readonly type: 'valid';
			readonly dragData: SequenceReorderDragData;
			readonly position: ReorderSequencePosition;
	  }
	| {
			readonly type: 'invalid';
			readonly reason: string;
	  };

type SequencePointerDropTarget = {
	readonly nodePathKey: string | null;
	readonly getDropTarget: (
		clientY: number,
		dragData: SequenceReorderDragData,
	) => SequenceDropTarget | null;
	readonly setDropIndicator: (position: ReorderSequencePosition | null) => void;
	readonly reorder: (
		dropTarget: Extract<SequenceDropTarget, {type: 'valid'}>,
	) => void;
};

const sequencePointerDropTargets = new Map<
	HTMLDivElement,
	SequencePointerDropTarget
>();

const getSequencePointerDropTargetAtPoint = ({
	clientX,
	clientY,
}: {
	readonly clientX: number;
	readonly clientY: number;
}) => {
	for (const element of document.elementsFromPoint(clientX, clientY)) {
		let current: Element | null = element;
		while (current) {
			const dropTarget = sequencePointerDropTargets.get(
				current as HTMLDivElement,
			);
			if (dropTarget) {
				return dropTarget;
			}

			current = current.parentElement;
		}
	}

	return null;
};

const SEQUENCE_REORDER_POINTER_THRESHOLD = 3;

const TimelineSequenceItemInner: React.FC<{
	readonly showBottomBorder: boolean;
	readonly packed: boolean;
	readonly afterDropLineOffset: number;
	readonly sequence: EditorLayer['sequence'];
	readonly connectedCompositions: readonly _InternalTypes['AnyComposition'][];
	readonly nestedDepth: number;
	readonly nodePathInfo: SequenceNodePathInfo | null;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
	readonly sequenceFrameOffset: number;
	readonly siblingIndex: number;
	readonly numberOfHiddenDuplicates: number;
	readonly showProvisionalVisibilityToggle: boolean;
}> = ({
	showBottomBorder,
	packed,
	afterDropLineOffset,
	connectedCompositions,
	nestedDepth,
	sequence,
	nodePathInfo,
	keyframeDisplayOffset,
	keyframePlaybackRate,
	sequenceFrameOffset,
	siblingIndex,
	numberOfHiddenDuplicates,
	showProvisionalVisibilityToggle,
}) => {
	const isPackedTrack = sequence.timelineTrack?.role === 'track';
	const nodePath = nodePathInfo?.sequenceSubscriptionKey ?? null;
	const calculateTimeline = useTimelineCalculator();
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {hovered, onPointerEnter, onPointerLeave} =
		useTimelineSequenceHover(nodePathInfo);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const previewConnected = previewServerState.type === 'connected';
	const previewInteractive = previewConnected && isStudioInteractivityEnabled();
	const compositionManagerRef = useContext(
		Internals.CompositionManagerRefContext,
	);
	const isStill = useIsStill();
	const canMutateEffects =
		previewConnected && isStudioSelectionEnabled() && canUseEffectOperations();
	const {getIsExpanded} = useContext(ExpandedTracksGetterContext);
	const timelineRowsRef = useTimelineRowsRef();
	const {setPropStatuses} = useContext(Internals.VisualModeSettersContext);
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const selectEffects = useSelectEffects();
	const addEffect = useAddEffect();
	const rotateShortcut = useKeyboardShortcutLabel('selectRotateProp');
	const effectsShortcut = useKeyboardShortcutLabel('selectEffects');
	const {isHighestContext} = useKeybinding();
	const selectAsset = useSelectAsset();
	const getAssetContextMenu = useAssetTimelineContextMenu();
	const selectComposition = useSelectComposition();
	const deleteTimelineItems = useDeleteTimelineItems();
	const {onSelect, selectable, selected, selectedItems, selectItem} =
		useTimelineRowSelection(nodePathInfo);
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const selectedSequenceNodePathInfos = selected
		? getMultiSelectedSequenceNodePathInfos(selectedItems)
		: null;
	const containsSelection = useTimelineRowContainsSelection(nodePathInfo);
	const [effectDropHovered, setEffectDropHovered] = useState(false);
	useEffect(() => {
		if (!effectDropHovered) {
			return;
		}

		const clearEffectDropHover = () => setEffectDropHovered(false);
		document.addEventListener('drop', clearEffectDropHover, {capture: true});
		document.addEventListener('dragend', clearEffectDropHover, {capture: true});
		return () => {
			document.removeEventListener('drop', clearEffectDropHover, {
				capture: true,
			});
			document.removeEventListener('dragend', clearEffectDropHover, {
				capture: true,
			});
		};
	}, [effectDropHovered]);
	const [isRenaming, setIsRenaming] = useState(false);
	const [sequenceDropIndicator, setSequenceDropIndicator] =
		useState<ReorderSequencePosition | null>(null);
	const sequenceReorderWrapperRef = useRef<HTMLDivElement>(null);
	const stopPointerSession = useRef<(() => void) | null>(null);
	const suppressNextClick = useRef(false);
	const {
		canConfigureApps,
		canOpenInEditor,
		getSequenceSourceDoubleClickHandler,
		codingAgentInfo,
		editorInfo,
		openInCodingAgent,
		openInEditor,
		originalLocation,
	} = useOpenSequenceInApps(sequence, nodePath);

	const validatedLocation = useMemo(() => {
		if (
			!originalLocation ||
			!originalLocation.source ||
			!originalLocation.line
		) {
			return null;
		}

		return {
			source: originalLocation.source,
			line: originalLocation.line,
			column: originalLocation.column ?? 0,
		};
	}, [originalLocation]);

	const {
		canRename: canRenameThisSequence,
		displayName,
		fallbackDisplayName,
		propStatusesForOverride,
		saveName,
	} = useRenameSequence({
		clientId:
			previewInteractive && previewServerState.type === 'connected'
				? previewServerState.clientId
				: null,
		nodePathInfo,
		sequence,
		validatedLocation,
	});
	const timelineDisplayName =
		sequence.displayName === '' && connectedCompositions.length === 1
			? connectedCompositions[0].id
			: displayName;
	const sequenceActions = getEditorSequenceActions({
		track: {sequence, nodePathInfo},
		propStatuses: null,
	});
	const nodePathKey = useMemo(
		() =>
			nodePath ? Internals.makeSequencePropsSubscriptionKey(nodePath) : null,
		[nodePath],
	);
	const parentId = sequence.parent ?? null;
	const canReorderSequence =
		previewInteractive &&
		Boolean(nodePathKey && validatedLocation?.source) &&
		sequenceActions.canReorder;
	const canHandleSequenceDrag = previewInteractive;
	const confirm = useConfirmationDialog();

	const deleteDisabled =
		!previewInteractive ||
		!sequenceActions.canDelete ||
		!validatedLocation?.source;

	const isProgrammaticallyDuplicated =
		(nodePathInfo?.numberOfSequencesWithThisNodePath ?? 1) > 1;
	const duplicateDisabled =
		!previewInteractive ||
		!sequenceActions.canDuplicate ||
		!validatedLocation?.source;
	const disableInteractivityDisabled =
		!previewInteractive ||
		!sequence.showInTimeline ||
		!nodePath ||
		!validatedLocation?.source;

	const onDuplicateSequenceFromSource = useCallback(() => {
		if (duplicateDisabled || !validatedLocation?.source || !nodePathInfo) {
			return;
		}

		duplicateSequencesFromSource([nodePathInfo], confirm).catch(
			() => undefined,
		);
	}, [confirm, duplicateDisabled, nodePathInfo, validatedLocation?.source]);
	const onDuplicateSelectedSequences = useCallback(() => {
		if (!previewInteractive || selectedSequenceNodePathInfos === null) {
			return;
		}

		duplicateSequencesFromSource(selectedSequenceNodePathInfos, confirm).catch(
			() => undefined,
		);
	}, [confirm, previewInteractive, selectedSequenceNodePathInfos]);
	const onSplitSelectedSequences = useCallback(() => {
		if (
			!canSplitTimelineSequences() ||
			selectedSequenceNodePathInfos === null
		) {
			return;
		}

		splitSelectedTimelineItems({
			selections: selectedItems,
			tracks: calculateTimeline({
				sequences: sequencesRef.current,
				overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
			}).tracks,
			propStatuses: propStatusesRef.current,
			splitFrame: getCurrentFrame(),
		})?.catch(() => undefined);
	}, [
		calculateTimeline,
		overrideIdToNodePathMappingsRef,
		propStatusesRef,
		selectedItems,
		selectedSequenceNodePathInfos,
		sequencesRef,
	]);

	const onDeleteSequenceFromSource = useCallback(() => {
		if (
			deleteDisabled ||
			!validatedLocation?.source ||
			!nodePath ||
			!nodePathInfo
		) {
			return;
		}

		deleteTimelineItems([{type: 'sequence', nodePathInfo}]);
	}, [
		deleteDisabled,
		deleteTimelineItems,
		nodePath,
		validatedLocation?.source,
		nodePathInfo,
	]);
	const onDeleteSelectedSequences = useCallback(() => {
		if (!previewInteractive || selectedSequenceNodePathInfos === null) {
			return;
		}

		deleteTimelineItems(
			selectedSequenceNodePathInfos.map((selectedNodePathInfo) => ({
				type: 'sequence',
				nodePathInfo: selectedNodePathInfo,
			})),
		);
	}, [deleteTimelineItems, previewInteractive, selectedSequenceNodePathInfos]);

	const onDisableSequenceInteractivity = useCallback(() => {
		if (
			disableInteractivityDisabled ||
			!nodePath ||
			!validatedLocation?.source ||
			previewServerState.type !== 'connected'
		) {
			return;
		}

		disableSequenceInteractivity({
			fileName: validatedLocation.source,
			nodePath,
			setPropStatuses,
			clientId: previewServerState.clientId,
		});
	}, [
		disableInteractivityDisabled,
		nodePath,
		previewServerState,
		setPropStatuses,
		validatedLocation?.source,
	]);

	const getSequenceDropTarget = useCallback(
		(
			clientY: number,
			dragData: SequenceReorderDragData,
		): SequenceDropTarget | null => {
			if (!nodePath || !nodePathKey || !validatedLocation?.source) {
				return {
					type: 'invalid',
					reason: 'This sequence cannot be reordered from source.',
				};
			}

			if (dragData.sourceNodePathKeys.includes(nodePathKey)) {
				return {
					type: 'invalid',
					reason: 'Drop onto another sequence to reorder.',
				};
			}

			if (nodePathInfo?.numberOfSequencesWithThisNodePath !== 1) {
				return {
					type: 'invalid',
					reason: 'Programmatically duplicated sequences cannot be reordered.',
				};
			}

			if (
				dragData.parentId !== parentId ||
				dragData.fileName !== validatedLocation.source ||
				dragData.sourceNodePaths.some(
					(source) =>
						!areEditorSequenceNodesJsxSiblings({
							source,
							target: nodePath,
						}),
				)
			) {
				return {
					type: 'invalid',
					reason: 'Sequences can only be reordered with direct JSX siblings.',
				};
			}

			const element = sequenceReorderWrapperRef.current;
			if (!element) {
				return null;
			}

			const rect = element.getBoundingClientRect();
			const before = clientY < rect.top + rect.height / 2;
			const insertionIndex = getEditorSequenceReorderInsertionIndex({
				sourceIndexes: dragData.siblingIndexes,
				targetIndex: siblingIndex,
				position: before ? 'before' : 'after',
			});

			if (insertionIndex === null) {
				return {
					type: 'invalid',
					reason: 'This sequence is already in that position.',
				};
			}

			return {
				type: 'valid',
				dragData,
				position: before ? ('before' as const) : ('after' as const),
			};
		},
		[
			nodePath,
			nodePathInfo?.numberOfSequencesWithThisNodePath,
			nodePathKey,
			parentId,
			siblingIndex,
			validatedLocation?.source,
		],
	);

	const reorderSequenceFromPointer = useCallback(
		async (dropTarget: Extract<SequenceDropTarget, {type: 'valid'}>) => {
			if (
				!canReorderSequence ||
				previewServerState.type !== 'connected' ||
				!nodePath ||
				!validatedLocation?.source
			) {
				return;
			}

			try {
				const result = await reorderSequence({
					fileName: validatedLocation.source,
					sourceNodePaths: [...dropTarget.dragData.sourceNodePaths],
					targetNodePath: nodePath,
					position: dropTarget.position,
					clientId: previewServerState.clientId,
				});

				if (!result.success) {
					showNotification(result.reason, 4000);
				}
			} catch (err) {
				showNotification((err as Error).message, 4000);
			}
		},
		[
			canReorderSequence,
			nodePath,
			previewServerState,
			validatedLocation?.source,
		],
	);

	useEffect(() => {
		const element = sequenceReorderWrapperRef.current;
		if (!element || !canHandleSequenceDrag) {
			return;
		}

		const pointerDropTarget: SequencePointerDropTarget = {
			nodePathKey,
			getDropTarget: getSequenceDropTarget,
			reorder: (dropTarget) => {
				reorderSequenceFromPointer(dropTarget).catch(() => undefined);
			},
			setDropIndicator: setSequenceDropIndicator,
		};
		sequencePointerDropTargets.set(element, pointerDropTarget);

		return () => {
			sequencePointerDropTargets.delete(element);
		};
	}, [
		canHandleSequenceDrag,
		getSequenceDropTarget,
		nodePathKey,
		reorderSequenceFromPointer,
	]);

	useEffect(() => {
		return () => stopPointerSession.current?.();
	}, []);

	const onSequencePointerDown = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (!(e.target instanceof Element)) {
				return;
			}

			if (
				e.button !== 0 ||
				!e.isPrimary ||
				e.target.closest('[data-remotion-sequence-reorder-row]') !==
					e.currentTarget ||
				e.target.closest(
					'button, input, textarea, select, [contenteditable="true"], [data-timeline-layer-eye]',
				) ||
				!canReorderSequence ||
				!nodePath ||
				!nodePathInfo ||
				!nodePathKey ||
				!validatedLocation?.source ||
				isTimelineSelectionModifierEvent(e)
			) {
				return;
			}

			stopPointerSession.current?.();

			const selectedNodePathInfos = getEditorSequenceReorderSelection({
				draggedItem: {type: 'sequence', nodePathInfo},
				selectedItems,
			});
			const sourceRows = selectedNodePathInfos.map((info) => {
				const key = Internals.makeSequencePropsSubscriptionKey(
					info.sequenceSubscriptionKey,
				);
				return timelineRowsRef.current.find(
					(row) =>
						row.track.nodePathInfo !== null &&
						Internals.makeSequencePropsSubscriptionKey(
							row.track.nodePathInfo.sequenceSubscriptionKey,
						) === key,
				);
			});
			if (
				sourceRows.some(
					(row, index) =>
						!row ||
						row.track.sequence.parent !== parentId ||
						selectedNodePathInfos[index].numberOfSequencesWithThisNodePath !==
							1 ||
						selectedNodePathInfos[index].sequenceSubscriptionKey
							.absolutePath !== nodePath.absolutePath,
				)
			) {
				return;
			}

			const orderedSourceRows = sourceRows
				.map((row) => row!)
				.sort((left, right) => left.siblingIndex - right.siblingIndex);

			const dragData: SequenceReorderDragData = {
				fileName: validatedLocation.source,
				sourceNodePaths: selectedNodePathInfos.map(
					(info) => info.sequenceSubscriptionKey,
				),
				sourceNodePathKeys: selectedNodePathInfos.map((info) =>
					Internals.makeSequencePropsSubscriptionKey(
						info.sequenceSubscriptionKey,
					),
				),
				parentId,
				siblingIndexes: sourceRows.map((row) => row!.siblingIndex),
			};
			const sourceElement = e.currentTarget;
			const sourceRect = sourceElement.getBoundingClientRect();
			const startX = e.clientX;
			const startY = e.clientY;
			let currentClientY = startY;
			let dragPreview: HTMLDivElement | null = null;
			let activeDropTarget: SequencePointerDropTarget | null = null;
			let activeDrop: Extract<SequenceDropTarget, {type: 'valid'}> | null =
				null;
			let didDrag = false;
			let previousUserSelect = '';
			let previousWebkitUserSelect = '';

			const updateDropTarget = (clientY: number) => {
				const pointerDropTarget = getSequencePointerDropTargetAtPoint({
					clientX: startX,
					clientY,
				});
				const dropTarget = pointerDropTarget?.getDropTarget(clientY, dragData);

				if (activeDropTarget !== pointerDropTarget) {
					activeDropTarget?.setDropIndicator(null);
				}

				activeDropTarget = pointerDropTarget;
				activeDrop = dropTarget?.type === 'valid' ? dropTarget : null;
				activeDropTarget?.setDropIndicator(activeDrop?.position ?? null);
			};

			const verticalScroll = timelineVerticalScroll.current;
			const autoScroll = startTimelineEdgeAutoScroll({
				includeHorizontal: false,
				includeVertical: true,
				verticalTopOffset: isStill ? 0 : TIMELINE_TIME_INDICATOR_HEIGHT,
				onTick: (directions) => {
					if (directions.y === null || !verticalScroll) {
						return;
					}

					verticalScroll.scrollTop +=
						directions.y === 'up'
							? -EDGE_SCROLL_VERTICAL_INCREMENT
							: EDGE_SCROLL_VERTICAL_INCREMENT;
					updateDropTarget(currentClientY);
				},
			});

			stopPointerSession.current = startEscapeCancelableDeferredPointerSession({
				captureTarget: sourceElement,
				event: e.nativeEvent,
				onMove: (pointerEvent, capturePointer) => {
					currentClientY = pointerEvent.clientY;
					if (
						!didDrag &&
						Math.hypot(
							pointerEvent.clientX - startX,
							pointerEvent.clientY - startY,
						) < SEQUENCE_REORDER_POINTER_THRESHOLD
					) {
						return;
					}

					if (!didDrag) {
						didDrag = true;
						capturePointer();
						const draggedItem = {type: 'sequence', nodePathInfo} as const;

						if (
							!currentSelection.current.isSelected(draggedItem) &&
							!currentSelection.current.containsSelection(nodePathInfo)
						) {
							currentSelection.current.selectItem(draggedItem);
						}

						previousUserSelect = document.body.style.userSelect;
						previousWebkitUserSelect = document.body.style.webkitUserSelect;
						document.body.style.userSelect = 'none';
						document.body.style.webkitUserSelect = 'none';

						const renderedRows = new Map(
							[...sequencePointerDropTargets].flatMap(([element, target]) =>
								target.nodePathKey
									? [[target.nodePathKey, element] as const]
									: [],
							),
						);
						dragPreview = document.createElement('div');
						dragPreview.setAttribute('aria-hidden', 'true');
						dragPreview.setAttribute(
							'data-remotion-sequence-reorder-preview',
							'true',
						);
						let draggedRowOffset = 0;
						let previewHeight = 0;
						for (const row of orderedSourceRows) {
							const key = Internals.makeSequencePropsSubscriptionKey(
								row.track.nodePathInfo!.sequenceSubscriptionKey,
							);
							const renderedRow = renderedRows.get(key);
							const rowHeight =
								renderedRow?.getBoundingClientRect().height ??
								sourceRect.height;
							const previewRow = renderedRow
								? (renderedRow.cloneNode(true) as HTMLDivElement)
								: document.createElement('div');
							previewRow.removeAttribute('data-remotion-sequence-reorder-row');
							if (!renderedRow) {
								previewRow.textContent =
									row.track.sequence.displayName ||
									row.track.sequence.controls?.componentName ||
									'<Sequence>';
								Object.assign(previewRow.style, {
									alignItems: 'center',
									backgroundColor: '#20242c',
									color: WHITE,
									display: 'flex',
									fontFamily: 'Arial, Helvetica, sans-serif',
									fontSize: '12px',
									paddingLeft: '12px',
								});
							}

							Object.assign(previewRow.style, {
								boxSizing: 'border-box',
								height: `${rowHeight}px`,
								width: '100%',
							});
							if (row.track.sequence.id === sequence.id) {
								draggedRowOffset = previewHeight;
							}

							previewHeight += rowHeight;
							dragPreview.appendChild(previewRow);
						}

						Object.assign(dragPreview.style, {
							display: 'flex',
							flexDirection: 'column',
							left: `${sourceRect.left}px`,
							margin: '0',
							opacity: '0.8',
							pointerEvents: 'none',
							position: 'fixed',
							top: `${sourceRect.top - draggedRowOffset}px`,
							width: `${sourceRect.width}px`,
							zIndex: '2147483647',
						});
						document.body.appendChild(dragPreview);
					}

					pointerEvent.preventDefault();
					dragPreview!.style.transform = `translate3d(0, ${pointerEvent.clientY - startY}px, 0)`;
					updateDropTarget(pointerEvent.clientY);
					autoScroll.update({clientX: startX, clientY: pointerEvent.clientY});
				},
				onEnd: (reason, pointerEvent) => {
					const released = isPointerSessionRelease(reason, pointerEvent);
					if (released && didDrag) {
						updateDropTarget(pointerEvent.clientY);
					}

					autoScroll.stop();
					activeDropTarget?.setDropIndicator(null);
					dragPreview?.remove();
					stopPointerSession.current = null;

					if (!didDrag) {
						return;
					}

					document.body.style.userSelect = previousUserSelect;
					document.body.style.webkitUserSelect = previousWebkitUserSelect;
					suppressNextClick.current = true;
					setTimeout(() => {
						suppressNextClick.current = false;
					}, 0);

					if (released && activeDrop) {
						activeDropTarget?.reorder(activeDrop);
					}
				},
			});
		},
		[
			canReorderSequence,
			currentSelection,
			isStill,
			nodePath,
			nodePathKey,
			nodePathInfo,
			parentId,
			selectedItems,
			sequence.id,
			timelineRowsRef,
			validatedLocation?.source,
		],
	);

	const onSequenceClickCapture = useCallback(
		(e: React.MouseEvent<HTMLDivElement>) => {
			if (!suppressNextClick.current) {
				return;
			}

			e.preventDefault();
			e.stopPropagation();
			suppressNextClick.current = false;
		},
		[],
	);

	const mediaSrc =
		sequence.type === 'audio' ||
		sequence.type === 'video' ||
		sequence.type === 'image'
			? sequence.src
			: null;
	const isExpanded =
		!packed &&
		previewConnected &&
		nodePathInfo !== null &&
		getIsExpanded(nodePathInfo);

	const codeHiddenStatus = propStatusesForOverride?.hidden;
	const runtimeHidden = useRuntimeValue(sequence.controls, 'hidden');

	const isItemHidden = useMemo(() => {
		const propStatus =
			codeHiddenStatus && codeHiddenStatus.status === 'static'
				? codeHiddenStatus.codeValue
				: undefined;
		const effective = (propStatus ?? runtimeHidden) as boolean | undefined;
		return effective ?? false;
	}, [codeHiddenStatus, runtimeHidden]);

	const onToggleVisibility = useCallback(
		(type: 'enable' | 'disable') => {
			if (
				!sequence.controls ||
				!nodePath ||
				!validatedLocation ||
				!propStatusesForOverride ||
				!codeHiddenStatus ||
				codeHiddenStatus.status !== 'static' ||
				previewServerState.type !== 'connected'
			) {
				return;
			}

			const newValue = type !== 'enable';
			const {schema} = sequence.controls;

			const fieldSchema = schema.hidden;
			const defaultValue =
				fieldSchema && fieldSchema.type === 'boolean'
					? JSON.stringify(fieldSchema.default)
					: null;

			saveSequenceProps({
				addedKeyframes: null,
				movedKeyframes: null,
				changes: [
					{
						fileName: validatedLocation.source,
						nodePath,
						fieldKey: 'hidden',
						value: newValue,
						defaultValue,
						schema,
					},
				],
				setPropStatuses,
				clientId: previewServerState.clientId,
				actionLabel: newValue ? 'Hide sequence' : 'Show sequence',
			});
		},
		[
			codeHiddenStatus,
			propStatusesForOverride,
			nodePath,
			previewServerState,
			sequence.controls,
			setPropStatuses,
			validatedLocation,
		],
	);

	const outerHeight = useMemo(
		() => getTimelineSequenceHeight(sequence) + TIMELINE_ITEM_BORDER_BOTTOM,
		[sequence],
	);
	const stackMediaName = Boolean(mediaSrc);
	const namesStyle = useMemo(
		(): React.CSSProperties => ({
			...labelContainerStyle,
			...(stackMediaName
				? {
						alignItems: 'stretch',
						flexDirection: 'column',
						justifyContent: 'center',
					}
				: {}),
		}),
		[stackMediaName],
	);
	const nameRowStyle = useMemo(
		(): React.CSSProperties =>
			stackMediaName
				? {
						display: 'flex',
						alignItems: 'center',
						height: 16,
						minWidth: 0,
					}
				: {display: 'contents'},
		[stackMediaName],
	);

	const connectedCompositionIconStyle = useMemo(
		(): React.CSSProperties => ({
			flexShrink: 0,
			height: 12,
			// Center the icon on whole pixels, including in taller audio/video rows.
			marginBottom: (outerHeight - TIMELINE_ITEM_BORDER_BOTTOM) % 2,
			width: 12,
		}),
		[outerHeight],
	);

	const inner: React.CSSProperties = useMemo(() => {
		return {
			height: stackMediaName ? 30 : TIMELINE_LIST_ITEM_ROW_HEIGHT,
			color: WHITE,
			fontFamily: 'Arial, Helvetica, sans-serif',
			wordBreak: 'break-all',
			textAlign: 'left',
			flexShrink: 0,
		};
	}, [stackMediaName]);

	const rowStyle = useMemo((): React.CSSProperties => {
		return effectDropHovered
			? {
					...inner,
					...effectDropHighlight,
				}
			: inner;
	}, [effectDropHovered, inner]);

	const hasExpandableContent =
		!packed &&
		isStudioInteractivityEnabled() &&
		(Boolean(sequence.controls) || sequence.effects.length > 0);

	const canToggleVisibility =
		previewInteractive &&
		Boolean(sequence.controls) &&
		nodePath !== null &&
		validatedLocation !== null &&
		codeHiddenStatus !== undefined &&
		codeHiddenStatus !== null &&
		codeHiddenStatus.status === 'static';
	const showVisibilityToggle =
		canToggleVisibility ||
		(previewInteractive && showProvisionalVisibilityToggle);

	const onSequenceDoubleClick = useCallback(
		(e: React.MouseEvent<HTMLDivElement>) => {
			if (isTimelineSelectionModifierEvent(e)) {
				e.stopPropagation();
				return;
			}

			const onSourceDoubleClick = getSequenceSourceDoubleClickHandler();
			const action = getSequenceDoubleClickAction({
				button: e.button,
				canOpenSource: onSourceDoubleClick !== null,
				numberOfConnectedCompositions: connectedCompositions.length,
				// The track list row reorders via native drag-and-drop, which
				// already suppresses `dblclick` after a drag.
				sequenceWasDragged: false,
			});
			if (action === null) {
				return;
			}

			e.stopPropagation();
			if (action === 'open-connected-composition') {
				const timelinePosition = getCurrentFrame();
				selectComposition(
					connectedCompositions[0],
					true,
					getConnectedCompositionFrame({
						timelinePosition,
						sequence,
						sequenceFrameOffset,
					}),
				);
				return;
			}

			onSourceDoubleClick?.();
		},
		[
			getSequenceSourceDoubleClickHandler,
			connectedCompositions,
			selectComposition,
			sequence,
			sequenceFrameOffset,
		],
	);

	const canRenameSelectedSequence =
		canRenameThisSequence &&
		selected &&
		selectedItems.length === 1 &&
		selectedItems[0]?.type === 'sequence';

	const onCancelRenaming = useCallback(() => {
		setIsRenaming(false);
	}, []);

	const onSaveName = useCallback(
		async (name: string) => {
			setIsRenaming(false);
			await saveName(name);
		},
		[saveName],
	);

	React.useEffect(() => {
		if (!canRenameSelectedSequence || !getStudioKeyboardShortcutsEnabled()) {
			setIsRenaming(false);
			return;
		}

		const onKeyDown = (e: KeyboardEvent) => {
			if (!isHighestContext || getActiveStudioDialog() !== null) {
				return;
			}

			const commandKey = window.navigator.platform.startsWith('Mac')
				? e.metaKey
				: e.ctrlKey;

			if (commandKey || e.key.toLowerCase() !== 'enter') {
				return;
			}

			if (
				document.activeElement instanceof HTMLInputElement ||
				document.activeElement instanceof HTMLTextAreaElement ||
				document.activeElement instanceof HTMLButtonElement
			) {
				return;
			}

			e.preventDefault();
			e.stopImmediatePropagation();
			setIsRenaming(true);
		};

		window.addEventListener('keydown', onKeyDown, true);

		return () => {
			window.removeEventListener('keydown', onKeyDown, true);
		};
	}, [canRenameSelectedSequence, isHighestContext]);

	const onRenameSequence = useCallback(() => {
		if (!canRenameThisSequence) {
			return;
		}

		setIsRenaming(true);
	}, [canRenameThisSequence]);

	const {propStatuses} = useContext(Internals.VisualModePropStatusesContext);
	const effectsSource = getEffectsSource(propStatuses, nodePath);
	const canAddEffect =
		getEffectAddition({sequence, nodePathInfo, effectsSource}).canAdd &&
		canMutateEffects &&
		Boolean(validatedLocation?.source);
	const canCrop = useRuntimeValueSelector({
		controls: sequence.controls,
		selector: (runtimeValues) => {
			if (
				!previewInteractive ||
				!sequence.controls ||
				!nodePathInfo ||
				!propStatusesForOverride ||
				!validatedLocation?.source
			) {
				return false;
			}

			const activeSchema = Internals.flattenActiveSchema(
				sequence.controls.schema,
				(key) => runtimeValues[key],
			);
			return canEditSelectedOutlineCrop({
				schema: activeSchema,
				propStatuses: propStatusesForOverride,
			});
		},
	});
	const canRotate = nodePathInfo !== null;
	const {setManuallyEnabled} = useContext(Transform3DModeStateContext);

	const onAddEffect = useCallback(() => {
		if (
			!canAddEffect ||
			previewServerState.type !== 'connected' ||
			nodePathInfo === null ||
			!validatedLocation?.source
		) {
			return;
		}

		selectEffects(nodePathInfo);
	}, [
		canAddEffect,
		nodePathInfo,
		previewServerState,
		selectEffects,
		validatedLocation?.source,
	]);

	const onCrop = useCallback(() => {
		if (!canCrop || !nodePathInfo) {
			return;
		}

		selectItem(
			{
				type: 'sequence-prop',
				nodePathInfo: {
					...nodePathInfo,
					auxiliaryKeys: ['controls', cropFieldKeys.left],
				},
				key: cropFieldKeys.left,
			},
			undefined,
			undefined,
			{reveal: true},
		);
	}, [canCrop, nodePathInfo, selectItem]);

	const onRotate = useCallback(() => {
		if (!canRotate || !nodePathInfo) {
			return;
		}

		setManuallyEnabled(getTimelineSequenceSelectionKey(nodePathInfo), true);
		selectItem(
			{
				type: 'sequence-prop',
				nodePathInfo: {
					...nodePathInfo,
					auxiliaryKeys: ['controls', rotateFieldKey],
				},
				key: rotateFieldKey,
			},
			undefined,
			undefined,
			{reveal: true},
		);
	}, [canRotate, nodePathInfo, selectItem, setManuallyEnabled]);

	const getContextMenuItems = useCallback(
		(event: MouseEvent) => {
			const contextMenuTarget =
				event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
			const assetContextMenu = getAssetContextMenu();
			if (assetContextMenu !== null) {
				return assetContextMenu;
			}

			if (selectable && !selected) {
				onSelect({mode: 'replace'});
			}

			if (selectedSequenceNodePathInfos !== null) {
				return getMultiSequenceContextMenuItems({
					selectedItemCount: selectedSequenceNodePathInfos.length,
					getContextForAgents: () =>
						getSequencesContextForAgents({
							nodePathInfos: selectedSequenceNodePathInfos,
							tracks: calculateTimeline({
								sequences: sequencesRef.current,
								overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
							}).tracks,
						}),
					deleteDisabled: !previewInteractive,
					duplicateDisabled: !previewInteractive,
					splitDisabled:
						!canSplitTimelineSequences() ||
						isPackedTrack ||
						selectedSequenceNodePathInfos.some(isSequenceSplitPending),
					onDeleteSelectedSequences,
					onDuplicateSelectedSequences,
					onSplitSelectedSequences,
				});
			}

			const {canvasContent} = compositionManagerRef.current;
			const unwrapMenuItem = getSequenceUnwrapMenuItem({
				sequence,
				sourceLocation: validatedLocation,
				setSelectedModal,
				canEditSource: previewInteractive && Boolean(validatedLocation?.source),
				compositionId:
					canvasContent?.type === 'composition'
						? canvasContent.compositionId
						: null,
				isTransition: sequence.timelineTrack?.role === 'transition',
				nodePath,
			});

			const splitMenuItem = getSequenceSplitMenuItem({
				nodePathInfo,
				sequence,
				propStatuses: propStatusesForOverride,
				splitFrame: getCurrentFrame(),
				keyframeDisplayOffset,
				keyframePlaybackRate,
				canEditSource:
					canSplitTimelineSequences() && Boolean(validatedLocation?.source),
				hasMultipleSelection: selected && selectedItems.length > 1,
			});

			const freezeFrameMenuItem = getSequenceFreezeFrameMenuItem({
				clientId:
					previewInteractive && previewServerState.type === 'connected'
						? previewServerState.clientId
						: null,
				nodePath,
				propStatusesForOverride,
				sequence,
				sequenceFrameOffset,
				setPropStatuses,
				timelinePosition: getCurrentFrame(),
				validatedSource: validatedLocation?.source ?? null,
			});

			return getSequenceContextMenuItems(
				{
					assetLinkInfo: mediaSrc ? getTimelineAssetLinkInfo(mediaSrc) : null,
					canOpenInEditor,
					codingAgentInfo,
					copyImageElement: null,
					deleteDisabled,
					disableInteractivityDisabled,
					duplicateDisabled,
					editorInfo,
					includeSourceEditItems: isStudioInteractivityEnabled(),
					isProgrammaticallyDuplicated,
					onConfigureApps: canConfigureApps
						? () => {
								setSelectedModal({
									type: 'settings',
									initialTab: 'apps',
									initialPublicLicenseKey:
										window.remotion_renderDefaults?.publicLicenseKey ?? null,
								});
							}
						: null,
					onDeleteSequenceFromSource,
					onDisableSequenceInteractivity,
					onDuplicateSequenceFromSource,
					openInCodingAgent,
					openInEditor,
					originalLocation,
					selectAsset,
					sequence,
					sourceActions: isStudioInteractivityEnabled()
						? {
								rename: {
									type: 'item' as const,
									id: 'rename-sequence',
									keyHint: null,
									label: 'Rename',
									leftItem: null,
									disabled: !canRenameThisSequence,
									onClick: () => {
										onRenameSequence();
									},
									quickSwitcherLabel: null,
									subMenu: null,
									value: 'rename-sequence',
								},
								timing: [
									...(!isPackedTrack && splitMenuItem ? [splitMenuItem] : []),
									...(!isPackedTrack && freezeFrameMenuItem
										? [freezeFrameMenuItem]
										: []),
								],
								appearance: [
									...(canCrop
										? [
												{
													type: 'item' as const,
													id: 'crop',
													keyHint: null,
													label: isProgrammaticallyDuplicated
														? 'Crop all'
														: 'Crop',
													leftItem: null,
													disabled: false,
													onClick: onCrop,
													quickSwitcherLabel: null,
													subMenu: null,
													value: 'crop',
												},
											]
										: []),
									...(canRotate
										? [
												{
													type: 'item' as const,
													id: 'rotate',
													keyHint: rotateShortcut,
													label: isProgrammaticallyDuplicated
														? 'Rotate all'
														: 'Rotate',
													leftItem: null,
													disabled: false,
													onClick: onRotate,
													quickSwitcherLabel: null,
													subMenu: null,
													value: 'rotate',
												},
											]
										: []),
									...(getEffectAddition({
										sequence,
										nodePathInfo,
										effectsSource: null,
									}).canAdd
										? [
												{
													type: 'item' as const,
													id: 'add-effect',
													keyHint: effectsShortcut,
													label: 'Add effect',
													leftItem: null,
													disabled: !canAddEffect,
													onClick: onAddEffect,
													quickSwitcherLabel: null,
													subMenu: null,
													value: 'add-effect',
												},
											]
										: []),
								],
								unwrap: unwrapMenuItem,
							}
						: null,
				},
				contextMenuTarget,
			);
		},
		[
			getAssetContextMenu,
			compositionManagerRef,
			canAddEffect,
			canCrop,
			canRotate,
			canConfigureApps,
			canOpenInEditor,
			canRenameThisSequence,
			codingAgentInfo,
			deleteDisabled,
			disableInteractivityDisabled,
			duplicateDisabled,
			editorInfo,
			effectsShortcut,
			isProgrammaticallyDuplicated,
			isPackedTrack,
			keyframeDisplayOffset,
			keyframePlaybackRate,
			mediaSrc,
			nodePath,
			nodePathInfo,
			onAddEffect,
			onCrop,
			onRotate,
			onDeleteSequenceFromSource,
			onDeleteSelectedSequences,
			onDisableSequenceInteractivity,
			onDuplicateSequenceFromSource,
			onDuplicateSelectedSequences,
			onSplitSelectedSequences,
			onRenameSequence,
			onSelect,
			openInCodingAgent,
			openInEditor,
			originalLocation,
			calculateTimeline,
			overrideIdToNodePathMappingsRef,
			previewInteractive,
			previewServerState,
			propStatusesForOverride,
			rotateShortcut,
			selectAsset,
			selectable,
			selected,
			selectedItems.length,
			selectedSequenceNodePathInfos,
			sequence,
			sequenceFrameOffset,
			sequencesRef,
			setSelectedModal,
			setPropStatuses,
			validatedLocation,
		],
	);
	const canDropEffect =
		canMutateEffects &&
		nodePath !== null &&
		validatedLocation !== null &&
		getEffectAddition({sequence, nodePathInfo, effectsSource}).canAdd;

	const sequenceReorderLineStyle = useMemo((): React.CSSProperties | null => {
		if (sequenceDropIndicator !== 'before') {
			return null;
		}

		return {
			...sequenceReorderLineBase,
			top: -1,
		};
	}, [sequenceDropIndicator]);

	const onEffectDragOver = useCallback(
		(e: React.DragEvent<HTMLDivElement>) => {
			if (!canDropEffect || !hasEffectDragType(e.dataTransfer)) {
				return;
			}

			e.preventDefault();
			e.dataTransfer.dropEffect = 'copy';
			setEffectDropHovered(true);
		},
		[canDropEffect],
	);

	const onEffectDragLeave = useCallback(
		(e: React.DragEvent<HTMLDivElement>) => {
			if (e.currentTarget.contains(e.relatedTarget as Node | null)) {
				return;
			}

			setEffectDropHovered(false);
		},
		[],
	);

	const onEffectDrop = useCallback(
		async (e: React.DragEvent<HTMLDivElement>) => {
			if (
				!canDropEffect ||
				previewServerState.type !== 'connected' ||
				nodePathInfo === null ||
				validatedLocation === null ||
				(!hasEffectDragType(e.dataTransfer) && !isLutEffectDrop(e.nativeEvent))
			) {
				return;
			}

			e.preventDefault();
			e.stopPropagation();
			setEffectDropHovered(false);

			await addEffectFromDrop({
				dataTransfer: e.dataTransfer,
				nodePathInfo,
				addEffect,
			});
		},
		[
			addEffect,
			canDropEffect,
			nodePathInfo,
			previewServerState,
			validatedLocation,
		],
	);

	const trackRow = (
		<TimelineRowChrome
			depth={nestedDepth}
			eye={
				showVisibilityToggle ? (
					<TimelineLayerEye
						type={sequence.type === 'audio' ? 'speaker' : 'eye'}
						displayName={timelineDisplayName || fallbackDisplayName}
						hidden={isItemHidden}
						onInvoked={canToggleVisibility ? onToggleVisibility : null}
					/>
				) : (
					<TimelineLayerEyeSpacer />
				)
			}
			arrow={<TimelineLayerChildrenToggle sequence={sequence} />}
			style={rowStyle}
			selected={selected}
			selectable={selectable}
			onSelect={onSelect}
			showSelectedBackground
			containsSelection={containsSelection}
			hovered={hovered}
			outerHeight={outerHeight}
			showBottomBorder={showBottomBorder}
			onDragLeave={canDropEffect ? onEffectDragLeave : undefined}
			onDragOver={canDropEffect ? onEffectDragOver : undefined}
			onDrop={canDropEffect ? onEffectDrop : undefined}
			onDoubleClick={onSequenceDoubleClick}
			onPointerEnter={onPointerEnter}
			onPointerLeave={onPointerLeave}
		>
			<div style={namesStyle}>
				<div style={nameRowStyle}>
					{connectedCompositions.length > 0 ? (
						<>
							<CompositionOrStillIcon
								color={getTimelineColor(false, false)}
								composition={connectedCompositions[0]}
								style={connectedCompositionIconStyle}
							/>
							<Spacing x={0.5} />
						</>
					) : null}
					<TimelineSequenceLabel
						displayName={timelineDisplayName}
						fallbackDisplayName={fallbackDisplayName}
						selected={selected}
						containsSelection={containsSelection}
						editing={isRenaming}
						onCancelEditing={onCancelRenaming}
						onSaveName={onSaveName}
						numberOfHiddenDuplicates={numberOfHiddenDuplicates}
						canHaveExpandableContent={hasExpandableContent}
						disabled={!previewInteractive}
						isExpanded={isExpanded}
						nodePathInfo={nodePathInfo}
						selectedItems={selectedItems}
						sequence={sequence}
					/>
				</div>
				{mediaSrc ? (
					<div
						style={{
							display: 'flex',
							height: 14,
							marginTop: -2,
							paddingLeft: 2,
							minWidth: 0,
						}}
					>
						<TimelineMediaInfo
							src={mediaSrc}
							isImage={sequence.type === 'image'}
						/>
					</div>
				) : null}
			</div>
		</TimelineRowChrome>
	);

	const reorderableTrackRow = canHandleSequenceDrag ? (
		<div
			ref={sequenceReorderWrapperRef}
			data-remotion-sequence-reorder-row
			onClickCapture={onSequenceClickCapture}
			onPointerDownCapture={onSequencePointerDown}
			style={sequenceReorderWrapper}
		>
			{sequenceReorderLineStyle ? (
				<div style={sequenceReorderLineStyle} />
			) : null}
			{trackRow}
			{sequenceDropIndicator === 'after' ? (
				<div
					style={{
						...sequenceReorderAfterLineWrapper,
						top: afterDropLineOffset,
					}}
				>
					<div style={sequenceReorderAfterLine} />
				</div>
			) : null}
		</div>
	) : (
		trackRow
	);

	const trackRowWithDropTarget = (
		<div
			{...{
				[LUT_EFFECT_DROP_TARGET_ATTR]: canDropEffect ? 'true' : undefined,
			}}
		>
			{reorderableTrackRow}
		</div>
	);

	return (
		<>
			{previewConnected || window.remotion_isReadOnlyStudio ? (
				<ContextMenu getItems={getContextMenuItems}>
					{trackRowWithDropTarget}
				</ContextMenu>
			) : (
				trackRowWithDropTarget
			)}
			{previewConnected &&
			isStudioInteractivityEnabled() &&
			isExpanded &&
			hasExpandableContent &&
			nodePathInfo &&
			validatedLocation ? (
				<TimelineExpandedSection
					sequence={sequence}
					validatedLocation={validatedLocation}
					nodePathInfo={nodePathInfo}
					nestedDepth={nestedDepth}
					keyframeDisplayOffset={keyframeDisplayOffset}
					keyframePlaybackRate={keyframePlaybackRate}
				/>
			) : null}
		</>
	);
};

export const TimelineSequenceItem = React.memo(TimelineSequenceItemInner);
