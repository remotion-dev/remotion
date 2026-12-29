import {
	EditorInternals,
	getEditorMarkers,
	type EditorMarker,
} from '@remotion/sdk';
import React, {
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
} from 'react';
import {Internals} from 'remotion';
import {seek} from '../../api/seek';
import {useTimelineCalculator} from '../../helpers/calculate-timeline';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {
	BLACK,
	TIMELINE_BACKGROUND_COLOR,
	TRANSPARENT,
	WHITE,
} from '../../helpers/colors';
import {getXPositionOfItemInTimelineImperatively} from '../../helpers/get-left-of-timeline-slider';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {
	getInsertedElementSelection,
	subscribeToInsertedElementSelection,
} from '../../helpers/inserted-element-selection';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {noop} from '../../helpers/noop';
import {isPointerSessionRelease} from '../../helpers/pointer-session';
import {startThresholdPointerSession} from '../../helpers/start-threshold-pointer-session';
import {TIMELINE_PADDING} from '../../helpers/timeline-layout';
import {useSyncExternalStore} from '../../helpers/use-sync-external-store';
import {Checkmark} from '../../icons/Checkmark';
import {EditorPanelContext} from '../../state/editor-panels';
import {renderFrame} from '../../state/render-frame';
import {ActionTooltip} from '../ActionTooltip';
import {createCanvasDragPreview} from '../canvas-drag-preview';
import {ContextMenuForTarget} from '../ContextMenu';
import {getPrimaryKeyboardShortcutLabel} from '../keyboard-shortcuts';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {showNotification} from '../Notifications/NotificationCenter';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {commitTimelineTimingEdit} from './commit-timeline-timing-edit';
import {getCopyContextForAgentsMenuItem} from './get-copy-context-for-agents-menu-item';
import {getSequencesContextForAgents} from './get-sequences-context-for-agents';
import {
	finishDrawnMarkerSelection,
	forgetMarkerTab,
	getMarkerInsertions,
	reconcilePendingMarkers,
	subscribeToPendingMarkers,
} from './pending-markers';
import {
	saveSequencePropsWithResult,
	type SaveSequencePropChange,
} from './save-sequence-prop';
import {useTimelineRefs} from './timeline-refs';
import {
	getTimelineSelectionKey,
	getTimelineSelectionInteraction,
	TimelineSelectionOrderProvider,
	useTimelineMarkerSelection,
	type TimelineSelection,
} from './TimelineSelection';
import {TIMELINE_TIME_INDICATOR_HEIGHT} from './TimelineTimeIndicators';
import {TimelineWidthContext} from './TimelineWidthProvider';
import {useDeleteTimelineItems} from './use-delete-timeline-items';
import {TimelineRulerGestureContext} from './use-timeline-ruler-gesture';

const {getParentClock, toCompositionDelta, toParentDelta} = EditorInternals;

const FLAG_WIDTH = 15;
const FLAG_HEIGHT = 15;
const DRAG_THRESHOLD_PX = 3;
const markerColors = {
	Red: '#ff453a',
	Orange: '#ff9f0a',
	Yellow: '#ffd60a',
	Green: '#32d74b',
	Cyan: '#64d2ff',
	Blue: Internals.DEFAULT_MARKER_COLOR,
	Purple: '#bf5af2',
	Pink: '#ff375f',
};
const swatch: React.CSSProperties = {
	display: 'inline-flex',
	alignItems: 'center',
	justifyContent: 'center',
	width: 11.2,
	height: 11.2,
	borderRadius: '50%',
	color: BLACK,
};
const FLAG_PATH =
	'M1.5 0.5h12a1 1 0 0 1 1 1v6.2q0 1.4-1.15 2.25L7.5 14.3 1.65 9.95Q0.5 9.1 0.5 7.7V1.5a1 1 0 0 1 1-1Z';

const flagShapes = {
	point: {path: FLAG_PATH, width: FLAG_WIDTH, offset: FLAG_WIDTH / 2},
	start: {
		path: 'M7.5 0.5v13.8L1.65 9.95Q0.5 9.1 0.5 7.7V1.5a1 1 0 0 1 1-1Z',
		width: 8,
		offset: 7.5,
	},
	end: {
		path: 'M0.5 0.5h6a1 1 0 0 1 1 1v6.2q0 1.4-1.15 2.25L0.5 14.3Z',
		width: 8,
		offset: 0.5,
	},
};

type MarkerFlag =
	| {edge: 'start'; frame: number; endFrame: number}
	| {edge: 'point' | 'end'; frame: number};

const getMarkerFlags = (
	frame: number,
	duration: number,
	end: number,
	compositionDuration: number,
): MarkerFlag[] => {
	if (end < 0 || frame >= compositionDuration || compositionDuration === 0)
		return [];
	if (duration === 1) return [{edge: 'point', frame}];
	const endFrame = Math.max(frame, Math.min(end, compositionDuration - 1));
	return [
		{edge: 'start', frame: Math.max(0, frame), endFrame},
		{edge: 'end', frame: endFrame},
	];
};

const container: React.CSSProperties = {
	position: 'absolute',
	top: 0,
	left: 0,
	width: '100%',
	height: TIMELINE_TIME_INDICATOR_HEIGHT,
	overflow: 'hidden',
	pointerEvents: 'none',
};

const layer: React.CSSProperties = {
	position: 'absolute',
	isolation: 'isolate',
	top: TIMELINE_TIME_INDICATOR_HEIGHT - 1 - FLAG_HEIGHT,
	left: 0,
};

const flag: React.CSSProperties = {
	display: 'flex',
	padding: 0,
	border: 'none',
	backgroundColor: TRANSPARENT,
	cursor: 'default',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	touchAction: 'none',
};

const MarkerGlyph: React.FC<{
	readonly edge: MarkerFlag['edge'];
	readonly color: string;
	readonly selected: boolean;
	readonly rangeWidth: number;
}> = ({edge, color, selected, rangeWidth}) => {
	const shape = flagShapes[edge];
	return (
		<>
			{rangeWidth > 0 ? (
				<span
					aria-hidden
					data-marker-band=""
					style={{
						position: 'absolute',
						zIndex: -1,
						left: shape.offset,
						top: 2,
						height: FLAG_HEIGHT - 4,
						width: rangeWidth,
						backgroundColor: color,
						opacity: 0.16,
					}}
				/>
			) : null}
			<svg
				width={shape.width}
				height={FLAG_HEIGHT}
				viewBox={`0 0 ${shape.width} ${FLAG_HEIGHT}`}
			>
				<path
					d={shape.path}
					fill={color}
					stroke={selected ? WHITE : TIMELINE_BACKGROUND_COLOR}
					strokeLinejoin="round"
					strokeWidth={1}
				/>
			</svg>
		</>
	);
};

const TimelineMarkerFlag = React.memo<{
	readonly track: EditorMarker['track'];
	readonly frame: number;
	readonly edge: MarkerFlag['edge'];
	readonly note: string | null;
	readonly color: string;
	readonly left: number;
	readonly rangeWidth: number;
	readonly fps: number;
	readonly durationInFrames: number;
	readonly timelineWidth: number;
	readonly layerRef: React.RefObject<HTMLDivElement | null>;
	readonly shouldOpenMenu: (event: MouseEvent) => boolean | Promise<boolean>;
	readonly awaitingSelection: boolean;
}>(
	({
		track,
		frame,
		edge,
		note,
		color,
		left,
		rangeWidth,
		fps,
		durationInFrames,
		timelineWidth,
		layerRef,
		shouldOpenMenu,
		awaitingSelection,
	}) => {
		const {scrollableRef} = useTimelineRefs();

		const ref = useRef<HTMLButtonElement>(null);
		const {onSelect, selectable, selected, selectedItems, selectionItem} =
			useTimelineMarkerSelection(track.nodePathInfo);
		useLayoutEffect(() => {
			if (awaitingSelection && selected)
				finishDrawnMarkerSelection(track.sequence.id);
		}, [awaitingSelection, selected, track.sequence.id]);
		const deleteTimelineItems = useDeleteTimelineItems();
		const calculateTimeline = useTimelineCalculator();
		const {previewServerState} = useContext(StudioServerConnectionCtx);
		const sequencesRef = useContext(Internals.SequenceManagerRefContext);
		const overrideIdToNodePathMappingsRef = useContext(
			OverrideIdToNodePathMappingsRefContext,
		);
		const propStatusesRef = useContext(
			Internals.VisualModePropStatusesRefContext,
		);
		const {
			setPropStatuses,
			setPropStatusesBatch,
			updateDragOverrides,
			updateDragOverridesBatch,
		} = useContext(Internals.VisualModeSettersContext);
		const canEditSource =
			previewServerState.type === 'connected' && isStudioInteractivityEnabled();

		const onPointerDown = useCallback(
			(e: React.PointerEvent<HTMLButtonElement>) => {
				if (e.button !== 0) {
					return;
				}

				e.stopPropagation();
				e.preventDefault();
				const hasModifier = e.shiftKey || e.metaKey || e.ctrlKey;
				if (selectable && (hasModifier || !selected)) {
					onSelect(getTimelineSelectionInteraction(e));
				}

				if (hasModifier || !layerRef.current) {
					return;
				}

				const downEvent = e.nativeEvent;
				const isBand =
					e.target instanceof HTMLElement &&
					e.target.hasAttribute('data-marker-band');
				const mode = edge === 'point' || isBand ? 'move' : edge;
				const pxPerFrame =
					(timelineWidth - TIMELINE_PADDING * 2) / durationInFrames;
				const draggedKeys = new Set(
					(mode === 'move' && selected
						? selectedItems
						: selectionItem
							? [selectionItem]
							: []
					).map(getTimelineSelectionKey),
				);
				const markers =
					canEditSource && pxPerFrame > 0
						? getEditorMarkers(
								calculateTimeline({
									sequences: sequencesRef.current,
									overrideIdsToNodePaths:
										overrideIdToNodePathMappingsRef.current,
								}).tracks,
							)
						: [];
				const targetsByKey = new Map(
					markers.flatMap((marker) => {
						const {nodePathInfo, sequence} = marker.track;
						if (
							nodePathInfo === null ||
							!sequence.controls ||
							!draggedKeys.has(
								getTimelineSelectionKey({type: 'marker', nodePathInfo}),
							)
						) {
							return [];
						}

						const nodePath = nodePathInfo.sequenceSubscriptionKey;
						const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
						const statuses = propStatusesRef.current[key];
						if (
							!statuses?.canUpdate ||
							(mode !== 'end' && statuses.props.from?.status !== 'static') ||
							(mode !== 'move' &&
								statuses.props.durationInFrames?.status !== 'static')
						) {
							return [];
						}

						const startClock = getParentClock(marker.track, marker.from);
						const endClock = getParentClock(marker.track, marker.endFrame);
						const clock = mode === 'end' ? endClock : startClock;
						const minLocalDelta =
							mode === 'end'
								? 1 - marker.durationInFrames
								: Math.min(
										0,
										Math.ceil(toParentDelta(startClock, -marker.from)),
									);
						// Both ends are exclusive. A parent that ends between two
						// frames still shows its last integer frame.
						const lastFrame =
							Math.min(
								durationInFrames,
								Math.ceil(marker.track.parentVisibleEnd ?? Infinity),
							) - 1;
						const maxLocalDelta =
							mode === 'start'
								? marker.durationInFrames - 1
								: Math.max(
										0,
										Math.floor(
											toParentDelta(endClock, lastFrame - marker.endFrame),
										),
									);

						return [
							[
								key,
								{
									nodePath,
									schema: sequence.controls.schema,
									initialFrame: marker.track.localStart,
									initialDuration: marker.durationInFrames,
									minDelta: toCompositionDelta(clock, minLocalDelta),
									maxDelta: toCompositionDelta(clock, maxLocalDelta),
									clock,
								},
							] as const,
						];
					}),
				);
				const targets = [...targetsByKey.values()];
				const minDelta = Math.max(...targets.map((target) => target.minDelta));
				const maxDelta = Math.min(...targets.map((target) => target.maxDelta));
				const getChanges = (deltaFrames: number, includeUnchanged: boolean) =>
					targets.flatMap((target) => {
						const localDelta = Math.round(
							toParentDelta(target.clock, deltaFrames),
						);
						if (localDelta === 0 && !includeUnchanged) return [];

						const changes = [];
						if (mode !== 'end') {
							changes.push({
								fieldKey: 'from',
								value: target.initialFrame + localDelta,
								defaultValue: null,
							});
						}

						if (mode !== 'move') {
							const durationDelta = mode === 'start' ? -localDelta : localDelta;
							changes.push({
								fieldKey: 'durationInFrames',
								value: target.initialDuration + durationDelta,
								defaultValue: '1',
							});
						}

						return changes.map((change) => ({
							...change,
							fileName: target.nodePath.absolutePath,
							nodePath: target.nodePath,
							schema: target.schema,
						}));
					});

				startThresholdPointerSession({
					event: downEvent,
					captureTarget: layerRef.current,
					minimumMovement: null,
					onCancel: () => undefined,
					onStart: () => {
						let preview: ReturnType<typeof createCanvasDragPreview> | null =
							null;
						let deltaFrames = 0;
						let didMove = false;

						const onMove = (moveEvent: PointerEvent) => {
							const dx = moveEvent.clientX - downEvent.clientX;
							if (!didMove && Math.abs(dx) < DRAG_THRESHOLD_PX) {
								return;
							}

							didMove = true;
							if (targets.length === 0) {
								return;
							}

							const nextDelta = Math.min(
								maxDelta,
								Math.max(minDelta, Math.round(dx / pxPerFrame)),
							);
							if (nextDelta === deltaFrames) {
								return;
							}

							deltaFrames = nextDelta;
							preview ??= createCanvasDragPreview({
								updateDragOverrides,
								setPropStatuses,
								setPropStatusesBatch,
								getPropStatuses: (path) =>
									propStatusesRef.current[
										Internals.makeSequencePropsSubscriptionKey(path)
									],
							});
							preview.setDragOverridesBatch(
								getChanges(deltaFrames, true).map((change) => ({
									nodePath: change.nodePath,
									key: change.fieldKey,
									value: Internals.makeStaticDragOverride(change.value),
								})),
								updateDragOverridesBatch,
							);
						};

						return {
							onMove,
							onEnd: (reason, endEvent) => {
								if (!isPointerSessionRelease(reason, endEvent)) {
									preview?.cancel();
									return;
								}

								onMove(endEvent);
								if (!didMove) {
									if (selectable && selected && selectedItems.length > 1) {
										onSelect({mode: 'replace'});
									}

									return;
								}

								if (preview === null) {
									return;
								}

								const changes = getChanges(deltaFrames, false);
								if (
									changes.length === 0 ||
									previewServerState.type !== 'connected'
								) {
									preview.cancel();
									return;
								}

								const action = mode === 'move' ? 'Move' : 'Resize';
								const actionLabel =
									targets.length > 1
										? action + ' selected markers'
										: action + ' marker';
								commitTimelineTimingEdit({
									preview,
									operation: mode === 'move' ? 'move-marker' : 'resize-marker',
									movedKeyframes: null,
									changes,
									clientId: previewServerState.clientId,
									actionLabel,
								});
							},
						};
					},
				});
			},
			[
				calculateTimeline,
				canEditSource,
				durationInFrames,
				edge,
				layerRef,
				onSelect,
				overrideIdToNodePathMappingsRef,
				previewServerState,
				propStatusesRef,
				selectable,
				selected,
				selectedItems,
				selectionItem,
				sequencesRef,
				setPropStatuses,
				setPropStatusesBatch,
				timelineWidth,
				updateDragOverrides,
				updateDragOverridesBatch,
			],
		);

		const getContextMenuItems = useCallback((): ComboboxValue[] | false => {
			if (selectionItem?.type !== 'marker' || !selectable) {
				return false;
			}

			const items = selected
				? selectedItems.filter((item) => item.type === 'marker')
				: [selectionItem];
			if (!selected) {
				onSelect({mode: 'replace'});
			}

			const paths = new Map(
				items.map(({nodePathInfo}) => {
					const path = nodePathInfo.sequenceSubscriptionKey;
					return [Internals.makeSequencePropsSubscriptionKey(path), path];
				}),
			);
			const getColorTargets = () => {
				const targets = [];
				for (const [key, nodePath] of paths) {
					const status = propStatusesRef.current[key];
					const colorProp = status?.canUpdate ? status.props.color : null;
					if (colorProp?.status !== 'static') return [];
					targets.push({
						nodePath,
						color: colorProp.codeValue ?? Internals.DEFAULT_MARKER_COLOR,
					});
				}

				return targets;
			};

			const colorTargets = getColorTargets();
			const {controls} = track.sequence;
			const saveChanges = async (
				changes: SaveSequencePropChange[],
				actionLabel: string,
			) => {
				if (!canEditSource || previewServerState.type !== 'connected') return;
				const errorLabel = `Could not ${actionLabel.toLowerCase()}`;
				try {
					const response = await saveSequencePropsWithResult({
						changes,
						effectChanges: null,
						addedKeyframes: null,
						movedKeyframes: null,
						setPropStatuses,
						clientId: previewServerState.clientId,
						actionLabel,
					});
					if (response && !response.canUpdate) {
						showNotification(`${errorLabel}.`, 3000);
					}
				} catch (error) {
					showNotification(
						`${errorLabel}: ${error instanceof Error ? error.message : String(error)}`,
						3000,
					);
				}
			};

			const getRangeConversionChange = (): SaveSequencePropChange | null => {
				if (!controls) return null;
				const nodePath =
					overrideIdToNodePathMappingsRef.current[controls.overrideId];
				if (!nodePath) return null;
				const status =
					propStatusesRef.current[
						Internals.makeSequencePropsSubscriptionKey(nodePath)
					];
				const duration = status?.canUpdate
					? status.props.durationInFrames
					: null;
				if (duration?.status !== 'static' || (duration.codeValue ?? 1) !== 1)
					return null;
				return {
					fileName: nodePath.absolutePath,
					nodePath,
					fieldKey: 'durationInFrames',
					value: 2,
					defaultValue: '1',
					schema: controls.schema,
				};
			};

			return [
				getCopyContextForAgentsMenuItem({
					contextForAgents: () =>
						getSequencesContextForAgents({
							nodePathInfos: items.map((item) => item.nodePathInfo),
							tracks: calculateTimeline({
								sequences: sequencesRef.current,
								overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
							}).tracks,
						}),
				}),
				{
					type: 'divider',
					id: 'copy-context-for-agents-divider',
				},
				{
					type: 'item',
					id: 'marker-colors',
					value: 'marker-colors',
					label: 'Color',
					keyHint: null,
					quickSwitcherLabel: null,
					disabled: !canEditSource || !controls || colorTargets.length === 0,
					leftItem: null,
					onClick: noop,
					subMenu: {
						leaveLeftSpace: true,
						preselectIndex: 0,
						items: Object.entries(markerColors).map(([label, value]) => ({
							type: 'item',
							id: value,
							value,
							label,
							keyHint: null,
							quickSwitcherLabel: null,
							subMenu: null,
							leftItem: (
								<span style={{...swatch, backgroundColor: value}}>
									{colorTargets.length > 0 &&
									colorTargets.every((target) => target.color === value) ? (
										<Checkmark size={8} />
									) : null}
								</span>
							),
							onClick: () => {
								if (!controls) return;
								return saveChanges(
									getColorTargets()
										.filter((target) => target.color !== value)
										.map(({nodePath}) => ({
											fileName: nodePath.absolutePath,
											nodePath,
											fieldKey: 'color',
											value,
											defaultValue: JSON.stringify(
												Internals.DEFAULT_MARKER_COLOR,
											),
											schema: controls.schema,
										})),
									'Change marker color',
								);
							},
						})),
					},
				},
				...(edge === 'point'
					? [
							{
								type: 'item' as const,
								id: 'convert-marker-to-range',
								value: 'convert-marker-to-range',
								label: 'Convert to range',
								keyHint: null,
								leftItem: null,
								quickSwitcherLabel: null,
								subMenu: null,
								disabled: !canEditSource || getRangeConversionChange() === null,
								onClick: () => {
									const change = getRangeConversionChange();
									if (change)
										return saveChanges([change], 'Convert marker to range');
								},
							},
						]
					: []),
				{
					type: 'item',
					id: 'delete-marker',
					value: 'delete-marker',
					label: items.length > 1 ? `Delete ${items.length} markers` : 'Delete',
					keyHint: getPrimaryKeyboardShortcutLabel('deleteSelection'),
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: null,
					disabled: !canEditSource,
					onClick: () => deleteTimelineItems(items),
				},
			];
		}, [
			calculateTimeline,
			canEditSource,
			deleteTimelineItems,
			edge,
			onSelect,
			overrideIdToNodePathMappingsRef,
			previewServerState,
			propStatusesRef,
			selectable,
			selected,
			selectedItems,
			selectionItem,
			sequencesRef,
			setPropStatuses,
			track.sequence,
		]);

		const onKeyboardClick = useCallback(
			(e: React.MouseEvent<HTMLButtonElement>) => {
				if (e.detail !== 0) {
					return;
				}

				if (selectable) {
					onSelect(getTimelineSelectionInteraction(e));
				}

				seek(Math.round(frame));
			},
			[frame, onSelect, selectable],
		);

		const onWheel = useCallback(
			(e: React.WheelEvent<HTMLButtonElement>) => {
				if (!e.ctrlKey && !e.metaKey) {
					scrollableRef.current?.scrollBy(e.deltaX, 0);
				}
			},
			[scrollableRef],
		);

		const time = renderFrame(frame, fps);
		const shape = flagShapes[edge];

		return (
			<>
				<ActionTooltip
					label={`${note ?? 'Marker'}\n${time}`}
					shortcut={null}
					delay={500}
					dismissOnClick
					triggerStyle={{
						position: 'absolute',
						left: left - shape.offset,
						top: 0,
						pointerEvents: 'auto',
					}}
				>
					<button
						ref={ref}
						type="button"
						aria-label={`${selectable ? 'Select' : 'Go to'} marker${
							note ? ` ${note}` : ''
						}${edge === 'point' ? '' : ' ' + edge} at ${time}`}
						className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
						style={flag}
						onPointerDown={onPointerDown}
						onClick={onKeyboardClick}
						onWheel={onWheel}
					>
						<MarkerGlyph
							edge={edge}
							color={color}
							selected={selected || awaitingSelection}
							rangeWidth={rangeWidth}
						/>
					</button>
				</ActionTooltip>
				<ContextMenuForTarget
					triggerRef={ref}
					getItems={async (event) =>
						(await shouldOpenMenu(event)) ? getContextMenuItems() : false
					}
				/>
			</>
		);
	},
);

export const TimelineMarkers: React.FC<{
	readonly markers: readonly EditorMarker[];
}> = ({markers}) => {
	const {scrollableRef} = useTimelineRefs();

	const {preview, shouldOpenMenu} = useContext(TimelineRulerGestureContext);
	const insertions = useSyncExternalStore(
		subscribeToPendingMarkers,
		getMarkerInsertions,
		getMarkerInsertions,
	);
	const selection = useSyncExternalStore(
		subscribeToInsertedElementSelection,
		getInsertedElementSelection,
		getInsertedElementSelection,
	);
	const videoConfig = Internals.useUnsafeVideoConfig();
	const timelineWidth = useContext(TimelineWidthContext);
	const layerRef = useRef<HTMLDivElement>(null);
	const compositionId = videoConfig?.id ?? null;
	const tabId = useContext(EditorPanelContext)?.selected?.tabId ?? null;
	const durationInFrames = videoConfig?.durationInFrames ?? 0;

	useLayoutEffect(() => () => forgetMarkerTab(tabId), [tabId]);

	useLayoutEffect(() => {
		if (compositionId !== null) {
			reconcilePendingMarkers(tabId, compositionId, markers, selection);
		}
	}, [tabId, compositionId, insertions, markers, selection]);

	const visibleMarkers = useMemo(
		() =>
			markers.flatMap((marker) => {
				const flags = getMarkerFlags(
					marker.from,
					marker.durationInFrames,
					marker.endFrame,
					durationInFrames,
				);
				return flags.length ? [{marker, flags}] : [];
			}),
		[durationInFrames, markers],
	);
	const selectableItems = useMemo(
		() =>
			visibleMarkers.flatMap(({marker}): TimelineSelection[] =>
				marker.track.nodePathInfo === null
					? []
					: [{type: 'marker', nodePathInfo: marker.track.nodePathInfo}],
			),
		[visibleMarkers],
	);
	const hasLayer = videoConfig !== null && timelineWidth !== null;

	useLayoutEffect(() => {
		const scrollable = scrollableRef.current;
		const element = layerRef.current;
		if (!hasLayer || !scrollable || !element) {
			return;
		}

		const onScroll = () => {
			element.style.transform = `translateX(${-scrollable.scrollLeft}px)`;
		};

		onScroll();
		scrollable.addEventListener('scroll', onScroll);
		return () => {
			scrollable.removeEventListener('scroll', onScroll);
		};
	}, [hasLayer, timelineWidth, scrollableRef]);

	if (videoConfig === null || timelineWidth === null) {
		return null;
	}

	const getLeft = (frame: number) =>
		getXPositionOfItemInTimelineImperatively(
			frame,
			durationInFrames,
			timelineWidth,
		);
	const getRangeWidth = (markerFlag: MarkerFlag) =>
		markerFlag.edge === 'start'
			? getLeft(markerFlag.endFrame) - getLeft(markerFlag.frame)
			: 0;

	const previews = [
		...insertions.flatMap(({marker, mountedSequenceId}) =>
			mountedSequenceId === null &&
			marker.compositionId === compositionId &&
			marker.rulerPreviewId !== null &&
			marker.rulerPreviewId !== preview?.rulerPreviewId
				? [marker]
				: [],
		),
		...(preview ? [preview] : []),
	];
	const awaitingSelection = new Set(
		insertions.map((entry) => entry.mountedSequenceId),
	);

	return (
		<div style={container}>
			<div ref={layerRef} style={layer}>
				<TimelineSelectionOrderProvider items={selectableItems}>
					{visibleMarkers.flatMap(({marker, flags}) =>
						flags.map((markerFlag) => (
							<TimelineMarkerFlag
								key={`${marker.track.sequence.id}-${markerFlag.edge}`}
								track={marker.track}
								frame={markerFlag.frame}
								edge={markerFlag.edge}
								note={marker.children}
								color={marker.color}
								left={getLeft(markerFlag.frame)}
								rangeWidth={getRangeWidth(markerFlag)}
								fps={videoConfig.fps}
								durationInFrames={durationInFrames}
								timelineWidth={timelineWidth}
								layerRef={layerRef}
								shouldOpenMenu={shouldOpenMenu}
								awaitingSelection={awaitingSelection.has(
									marker.track.sequence.id,
								)}
							/>
						)),
					)}
				</TimelineSelectionOrderProvider>
				{previews.flatMap((range) =>
					getMarkerFlags(
						range.from,
						range.durationInFrames,
						range.from + range.durationInFrames - 1,
						durationInFrames,
					).map((markerFlag) => (
						<div
							key={`${range.rulerPreviewId}-${markerFlag.edge}`}
							aria-hidden
							style={{
								position: 'absolute',
								top: 0,
								left:
									getLeft(markerFlag.frame) -
									flagShapes[markerFlag.edge].offset,
								display: 'flex',
							}}
						>
							<MarkerGlyph
								edge={markerFlag.edge}
								color={Internals.DEFAULT_MARKER_COLOR}
								selected
								rangeWidth={getRangeWidth(markerFlag)}
							/>
						</div>
					)),
				)}
			</div>
		</div>
	);
};
