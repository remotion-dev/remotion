import {getEffectAddition} from '@remotion/sdk';
import React, {useContext, useLayoutEffect} from 'react';
import type {ResolvedStackLocation} from 'remotion';
import {Internals} from 'remotion';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {formatContextForAgents} from '../helpers/format-file-location';
import {getConnectedCompositions} from '../helpers/get-connected-compositions';
import {getEffectsSource} from '../helpers/get-effects-source';
import {
	getDefaultOpenInTarget,
	openGitSource,
} from '../helpers/get-git-menu-item';
import {getSequenceDoubleClickAction} from '../helpers/get-sequence-double-click-action';
import {isStudioInteractivityEnabled} from '../helpers/interactivity-enabled';
import {
	openInCodingAgent as launchCodingAgent,
	openOriginalPositionInEditor,
} from '../helpers/open-in-editor';
import {getFieldsToShow} from '../helpers/timeline-layout';
import {useKeyboardShortcutLabel} from '../helpers/use-keyboard-shortcut-label';
import {SetSelectedModalContext} from '../state/modals';
import {SidebarContext} from '../state/sidebar';
import {Transform3DModeStateContext} from '../state/transform-3d-mode';
import {useConfirmationDialog} from './ConfirmationDialog';
import {getSourceDoubleClickHandler} from './get-source-double-click-handler';
import {useSelectComposition} from './InitialCompositionLoader';
import {showNotification} from './Notifications/NotificationCenter';
import {usePanelActions} from './panel-menu-items';
import type {SelectedOutline} from './selected-outline-geometry';
import type {GetSelectedOutlineMove} from './selected-outline-move';
import {type SelectedOutlineSnapPoint} from './selected-outline-snap';
import {
	cropFieldKeys,
	rotateFieldKey,
	type GetSelectedOutlineRotation,
	type SelectedOutlineContextMenuOpenHandler,
	type SelectedOutlineLayoutTarget,
	type SelectedOutlineTarget,
} from './selected-outline-types';
import {SelectedOutlineCanvasRotation} from './SelectedOutlineCanvasRotation';
import {SelectedOutlinePolygon} from './SelectedOutlinePolygon';
import {useSettings} from './SettingsContext';
import {disableSequenceInteractivity} from './Timeline/disable-sequence-interactivity';
import {duplicateSequencesFromSource} from './Timeline/duplicate-selected-timeline-item';
import {
	findCopyableFrameElement,
	getSequenceContextMenuItems,
} from './Timeline/get-sequence-context-menu-items';
import {getSequenceUnwrapMenuItem} from './Timeline/get-sequence-unwrap-menu-item';
import {getTimelineAssetLinkInfo} from './Timeline/timeline-asset-link';
import {
	getTimelineSequenceSelectionKey,
	type TimelineSelection,
	type TimelineSelectionInteraction,
	useCurrentTimelineSelectionStateAsRef,
} from './Timeline/TimelineSelection';
import {getOriginalLocationFromStack} from './Timeline/TimelineStack/get-stack';
import {useDeleteTimelineItems} from './Timeline/use-delete-timeline-items';
import {useConfigureDefaultApps} from './use-configure-default-apps';
import {
	useDefaultCodingAgentInfo,
	useEditorOpening,
} from './use-default-editor-info';
import {useSelectAsset} from './use-select-asset';
import {useSelectEffects} from './use-select-effects';
import {useSelectedOutlineControlTarget} from './use-selected-outline-control-target';

type SelectedOutlineElementProps = {
	readonly compositionHeight: number;
	readonly compositionWidth: number;
	readonly dragging: boolean;
	readonly getAllDragOutlines: () => readonly SelectedOutline[];
	readonly getLatestTargetByKey: (
		key: string,
	) => SelectedOutlineTarget | undefined;
	readonly getOutlineMove: GetSelectedOutlineMove;
	readonly getOutlineRotation: GetSelectedOutlineRotation;
	readonly layoutTarget: SelectedOutlineLayoutTarget | undefined;
	readonly outline: SelectedOutline;
	readonly onDraggingChange: (dragging: boolean) => void;
	readonly onSnapPointsChange: (
		snapPoints: readonly SelectedOutlineSnapPoint[],
	) => void;
	readonly onSelect: (
		item: TimelineSelection,
		interaction: TimelineSelectionInteraction,
	) => void;
	readonly registerContextMenuOpen: (
		key: string,
		handler: SelectedOutlineContextMenuOpenHandler | null,
	) => void;
	readonly scale: number;
};

const SelectedOutlineElementUnmemoized: React.FC<
	SelectedOutlineElementProps
> = ({
	compositionHeight,
	compositionWidth,
	dragging,
	getAllDragOutlines,
	getLatestTargetByKey,
	getOutlineMove,
	getOutlineRotation,
	layoutTarget,
	outline,
	onDraggingChange,
	onSnapPointsChange,
	onSelect,
	registerContextMenuOpen,
	scale,
}) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {
		canConfigureApps,
		canOpenInEditor: editorAvailable,
		defaultEditorId,
		editorInfo,
	} = useEditorOpening(previewServerState.type === 'connected');
	const codingAgentInfo = useDefaultCodingAgentInfo(canConfigureApps);
	const onConfigureApps = useConfigureDefaultApps();
	const {doubleClickAction} = useSettings();
	const defaultOpenInTarget = getDefaultOpenInTarget({
		canOpenInEditor: editorAvailable,
	});
	const {setPropStatuses} = useContext(Internals.VisualModeSettersContext);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {getDragOverrides} = useContext(
		Internals.VisualModeDragOverridesContext,
	);
	const {
		setRightSidebarTemporaryExpansion,
		setSidebarCollapsedState,
		sidebarCollapsedStateRight,
	} = useContext(SidebarContext);
	const updateResolvedStackTrace = useContext(
		Internals.SequenceStackTracesUpdateContext,
	);
	const confirm = useConfirmationDialog();
	const deleteTimelineItems = useDeleteTimelineItems();
	const selectAsset = useSelectAsset();
	const {openItem} = usePanelActions();
	const selectComposition = useSelectComposition();
	const compositionManagerRef = useContext(
		Internals.CompositionManagerRefContext,
	);
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const selectEffects = useSelectEffects();
	const rotateShortcut = useKeyboardShortcutLabel('selectRotateProp');
	const effectsShortcut = useKeyboardShortcutLabel('selectEffects');
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	const {setManuallyEnabled} = useContext(Transform3DModeStateContext);
	const {controlTarget, getLayoutTarget, getTarget, hovered, onHoverChange} =
		useSelectedOutlineControlTarget({
			getLatestTargetByKey,
			layoutTarget,
		});

	const resolveOriginalLocation = React.useCallback(
		async (resolveTarget: SelectedOutlineTarget) => {
			const stack = resolveTarget.sequence.getStack();
			if (!stack) {
				return null;
			}

			let originalLocation: ResolvedStackLocation | null = null;
			try {
				originalLocation = await getOriginalLocationFromStack(stack);
			} catch (err) {
				showNotification((err as Error).message, 2000);
			}

			updateResolvedStackTrace(stack, originalLocation);
			return originalLocation;
		},
		[updateResolvedStackTrace],
	);

	const onDoubleClickTarget = React.useCallback(
		(
			doubleClickTarget: SelectedOutlineTarget,
			button: number,
			sequenceWasDragged: boolean,
		) => {
			const connectedCompositions = getConnectedCompositions({
				compositions: compositionManagerRef.current.compositions,
				singleChildComponent: doubleClickTarget.sequence.singleChildComponent,
			});
			const nodePath = doubleClickTarget.nodePathInfo.sequenceSubscriptionKey;
			const childrenField = doubleClickTarget.sequence.controls
				? getFieldsToShow({
						schema: doubleClickTarget.sequence.controls.schema,
						currentRuntimeValueDotNotation:
							doubleClickTarget.sequence.controls.runtimeValues.getSnapshot(),
						getDragOverrides,
						propStatuses: propStatusesRef.current,
						nodePath,
						includeTextContent: true,
					})?.find((field) => field.key === 'children')?.fieldSchema
				: null;
			const childrenStatus = Internals.getPropStatusesCtx(
				propStatusesRef.current,
				nodePath,
			)?.children;
			if (
				button === 0 &&
				!sequenceWasDragged &&
				connectedCompositions.length === 0 &&
				previewServerState.type === 'connected' &&
				isStudioInteractivityEnabled() &&
				currentSelection.current.canSelect &&
				(childrenField?.type === 'string' ||
					childrenField?.type === 'text-content') &&
				childrenStatus?.status === 'static'
			) {
				if (sidebarCollapsedStateRight === 'collapsed') {
					setSidebarCollapsedState({left: null, right: 'expanded'});
				} else if (sidebarCollapsedStateRight === 'responsive') {
					setRightSidebarTemporaryExpansion(true);
				}

				currentSelection.current.selectItems(
					[
						{
							type: 'sequence-prop',
							nodePathInfo: {
								...doubleClickTarget.nodePathInfo,
								auxiliaryKeys: [
									...doubleClickTarget.nodePathInfo.auxiliaryKeys,
									'controls',
									'children',
								],
							},
							key: 'children',
						},
					],
					{revealInInspector: true},
				);
				return true;
			}

			const openTargetSource = async () => {
				const originalLocation =
					await resolveOriginalLocation(doubleClickTarget);
				if (originalLocation === null) return;
				if (defaultOpenInTarget === 'editor' && defaultEditorId !== null) {
					await openOriginalPositionInEditor(originalLocation, defaultEditorId);
				} else if (defaultOpenInTarget === 'git-source') {
					openGitSource({folder: false, location: originalLocation});
				}
			};

			const onSourceDoubleClick = getSourceDoubleClickHandler({
				codingAgentInfo,
				doubleClickAction,
				getContextForAgents: async () =>
					formatContextForAgents({
						location: await resolveOriginalLocation(doubleClickTarget),
						name:
							doubleClickTarget.sequence.displayName ||
							doubleClickTarget.sequence.controls?.componentName ||
							'Sequence',
						root: window.remotion_cwd,
					}),
				openSource: defaultOpenInTarget === null ? null : openTargetSource,
			});
			const action = getSequenceDoubleClickAction({
				button,
				canOpenSource: onSourceDoubleClick !== null,
				numberOfConnectedCompositions: connectedCompositions.length,
				sequenceWasDragged,
			});

			if (action === null) {
				return false;
			}

			if (action === 'open-connected-composition') {
				selectComposition(connectedCompositions[0], true);
				return true;
			}

			onSourceDoubleClick?.();

			return true;
		},
		[
			codingAgentInfo,
			compositionManagerRef,
			currentSelection,
			defaultEditorId,
			defaultOpenInTarget,
			doubleClickAction,
			getDragOverrides,
			previewServerState.type,
			propStatusesRef,
			resolveOriginalLocation,
			selectComposition,
			setRightSidebarTemporaryExpansion,
			setSidebarCollapsedState,
			sidebarCollapsedStateRight,
		],
	);

	const onContextMenuOpen = React.useCallback(async () => {
		const contextMenuTarget = getTarget();
		if (contextMenuTarget === undefined) {
			return false;
		}

		if (!contextMenuTarget.selected) {
			onSelect(contextMenuTarget.selection, {mode: 'replace'});
		}

		const originalLocation = await resolveOriginalLocation(contextMenuTarget);

		const nodePath = contextMenuTarget.nodePathInfo.sequenceSubscriptionKey;
		const mediaSrc =
			contextMenuTarget.sequence.type === 'audio' ||
			contextMenuTarget.sequence.type === 'video' ||
			contextMenuTarget.sequence.type === 'image'
				? contextMenuTarget.sequence.src
				: null;
		const assetLinkInfo = mediaSrc ? getTimelineAssetLinkInfo(mediaSrc) : null;
		const canOpenInEditor = Boolean(originalLocation && editorAvailable);
		const sourceEditingEnabled = isStudioInteractivityEnabled();
		const disableInteractivityDisabled =
			!sourceEditingEnabled || !contextMenuTarget.sequence.showInTimeline;
		const sourceEditDisabled =
			!sourceEditingEnabled ||
			!contextMenuTarget.sequence.controls ||
			!nodePath.absolutePath;
		const isProgrammaticallyDuplicated =
			contextMenuTarget.nodePathInfo.numberOfSequencesWithThisNodePath > 1;
		const canAddEffect =
			getEffectAddition({
				...contextMenuTarget,
				effectsSource: getEffectsSource(propStatusesRef.current, nodePath),
			}).canAdd &&
			!sourceEditDisabled &&
			previewServerState.type === 'connected';
		const canCrop = contextMenuTarget.canCrop && !sourceEditDisabled;
		const canRotate = !sourceEditDisabled && outline.path === null;
		const outlineElement =
			contextMenuTarget.sequence.refForOutline?.current ?? null;
		const {canvasContent} = compositionManagerRef.current;
		const unwrapMenuItem = getSequenceUnwrapMenuItem({
			sequence: contextMenuTarget.sequence,
			sourceLocation:
				originalLocation?.source && originalLocation.line !== null
					? {source: originalLocation.source, line: originalLocation.line}
					: null,
			setSelectedModal,
			canEditSource:
				!sourceEditDisabled && previewServerState.type === 'connected',
			compositionId:
				canvasContent?.type === 'composition'
					? canvasContent.compositionId
					: null,
			isTransition:
				contextMenuTarget.sequence.timelineTrack?.role === 'transition',
			nodePath,
		});

		return getSequenceContextMenuItems({
			assetLinkInfo,
			canOpenInEditor,
			codingAgentInfo,
			copyImageElement:
				contextMenuTarget.sequence.type === 'image'
					? outlineElement
					: findCopyableFrameElement(outlineElement),
			deleteDisabled: sourceEditDisabled,
			disableInteractivityDisabled,
			duplicateDisabled: sourceEditDisabled || isProgrammaticallyDuplicated,
			editorInfo,
			includeSourceEditItems: sourceEditingEnabled,
			isProgrammaticallyDuplicated,
			onConfigureApps,
			onDeleteSequenceFromSource: () => {
				if (sourceEditDisabled || previewServerState.type !== 'connected') {
					return;
				}

				deleteTimelineItems([
					{
						type: 'sequence',
						nodePathInfo: contextMenuTarget.nodePathInfo,
					},
				]);
			},
			onDisableSequenceInteractivity: () => {
				if (
					disableInteractivityDisabled ||
					previewServerState.type !== 'connected'
				) {
					return;
				}

				disableSequenceInteractivity({
					fileName: nodePath.absolutePath,
					nodePath,
					setPropStatuses,
					clientId: previewServerState.clientId,
				});
			},
			onDuplicateSequenceFromSource: () => {
				if (sourceEditDisabled) {
					return;
				}

				duplicateSequencesFromSource(
					[contextMenuTarget.nodePathInfo],
					confirm,
				).catch(() => undefined);
			},
			openInCodingAgent: (codingAgentId, codingAgentName, contextForAgents) => {
				launchCodingAgent(codingAgentId, contextForAgents)
					.then((response) => {
						if (!response.success) {
							showNotification(`Could not open ${codingAgentName}`, 2000);
						}
					})
					.catch((err) => {
						showNotification((err as Error).message, 2000);
					});
			},
			openInEditor: (editorId) => {
				const resolvedEditorId = editorId ?? defaultEditorId;
				if (!originalLocation || !resolvedEditorId || !editorAvailable) {
					return;
				}

				openOriginalPositionInEditor(originalLocation, resolvedEditorId).catch(
					(err) => {
						showNotification((err as Error).message, 2000);
					},
				);
			},
			originalLocation,
			getOpenInPanelItem: openItem,
			selectAsset,
			sequence: contextMenuTarget.sequence,
			sourceActions: sourceEditingEnabled
				? {
						rename: null,
						timing: [],
						appearance: [
							{
								type: 'item' as const,
								id: 'crop',
								keyHint: null,
								label: isProgrammaticallyDuplicated ? 'Crop all' : 'Crop',
								leftItem: null,
								disabled: !canCrop,
								onClick: () => {
									if (!canCrop) {
										return;
									}

									onSelect(
										{
											type: 'sequence-prop',
											nodePathInfo: {
												...contextMenuTarget.nodePathInfo,
												auxiliaryKeys: ['controls', cropFieldKeys.left],
											},
											key: cropFieldKeys.left,
										},
										{mode: 'replace'},
									);
								},
								quickSwitcherLabel: null,
								subMenu: null,
								value: 'crop',
							},
							{
								type: 'item' as const,
								id: 'rotate',
								keyHint: rotateShortcut,
								label: isProgrammaticallyDuplicated ? 'Rotate all' : 'Rotate',
								leftItem: null,
								disabled: !canRotate,
								onClick: () => {
									if (!canRotate) {
										return;
									}

									setManuallyEnabled(
										getTimelineSequenceSelectionKey(
											contextMenuTarget.nodePathInfo,
										),
										true,
									);
									onSelect(
										{
											type: 'sequence-prop',
											nodePathInfo: {
												...contextMenuTarget.nodePathInfo,
												auxiliaryKeys: ['controls', rotateFieldKey],
											},
											key: rotateFieldKey,
										},
										{mode: 'replace'},
									);
								},
								quickSwitcherLabel: null,
								subMenu: null,
								value: 'rotate',
							},
							...(getEffectAddition({...contextMenuTarget, effectsSource: null})
								.canAdd
								? [
										{
											type: 'item' as const,
											id: 'add-effect',
											keyHint: effectsShortcut,
											label: 'Add effect',
											leftItem: null,
											disabled: !canAddEffect,
											onClick: () => {
												if (
													!canAddEffect ||
													previewServerState.type !== 'connected'
												) {
													return;
												}

												selectEffects(contextMenuTarget.nodePathInfo);
											},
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
		});
	}, [
		onConfigureApps,
		compositionManagerRef,
		codingAgentInfo,
		confirm,
		deleteTimelineItems,
		editorInfo,
		getTarget,
		effectsShortcut,
		selectEffects,
		onSelect,
		defaultEditorId,
		editorAvailable,
		previewServerState,
		propStatusesRef,
		resolveOriginalLocation,
		rotateShortcut,
		setManuallyEnabled,
		openItem,
		selectAsset,
		setSelectedModal,
		setPropStatuses,
		outline.path,
	]);
	useLayoutEffect(() => {
		registerContextMenuOpen(outline.key, onContextMenuOpen);
		return () => {
			registerContextMenuOpen(outline.key, null);
		};
	}, [onContextMenuOpen, outline.key, registerContextMenuOpen]);

	return (
		<>
			<SelectedOutlinePolygon
				compositionHeight={compositionHeight}
				compositionWidth={compositionWidth}
				containsSelection={layoutTarget?.containsSelection === true}
				directlySelected={layoutTarget?.selected === true}
				dragging={dragging}
				getAllDragOutlines={getAllDragOutlines}
				getLayoutTarget={getLayoutTarget}
				getOutlineMove={getOutlineMove}
				getTarget={getTarget}
				hasTarget={layoutTarget !== undefined}
				hovered={hovered}
				outline={outline}
				onDraggingChange={onDraggingChange}
				onHoverChange={onHoverChange}
				onSnapPointsChange={onSnapPointsChange}
				onSelect={onSelect}
				onDoubleClickTarget={onDoubleClickTarget}
				scale={scale}
				showSelectedOutline={layoutTarget?.showSelectedOutline ?? false}
				translateWithCommandKey={
					layoutTarget?.selectedForRotation === true &&
					Boolean(controlTarget?.rotationDrag)
				}
			/>
			{layoutTarget?.selectedForRotation &&
			controlTarget?.rotationDrag &&
			outline.path === null ? (
				<SelectedOutlineCanvasRotation
					getLatestTargetByKey={getLatestTargetByKey}
					getOutlineRotation={getOutlineRotation}
					layoutTarget={layoutTarget}
					onDraggingChange={onDraggingChange}
					outline={outline}
					transform3DMode={controlTarget.rotationDrag.transform3DMode}
				/>
			) : null}
		</>
	);
};

export const SelectedOutlineElement = React.memo(
	SelectedOutlineElementUnmemoized,
);
