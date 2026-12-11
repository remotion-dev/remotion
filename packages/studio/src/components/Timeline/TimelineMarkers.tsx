import {getEditorMarkers, type EditorMarker} from '@remotion/sdk';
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
	BLACK_ALPHA_60,
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
} from '../../helpers/colors';
import {getXPositionOfItemInTimelineImperatively} from '../../helpers/get-left-of-timeline-slider';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	hoverableStyle,
} from '../../helpers/hoverable';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {isPointerSessionRelease} from '../../helpers/pointer-session';
import {startThresholdPointerSession} from '../../helpers/start-threshold-pointer-session';
import {TIMELINE_PADDING} from '../../helpers/timeline-layout';
import {useSyncExternalStore} from '../../helpers/use-sync-external-store';
import {renderFrame} from '../../state/render-frame';
import {ActionTooltip} from '../ActionTooltip';
import {createCanvasDragPreview} from '../canvas-drag-preview';
import {ContextMenuForTarget} from '../ContextMenu';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {commitTimelineTimingEdit} from './commit-timeline-timing-edit';
import {
	getPendingMarkers,
	reconcilePendingMarkers,
	subscribeToPendingMarkers,
} from './pending-markers';
import {scrollableRef} from './timeline-refs';
import {
	getTimelineSelectionKey,
	TimelineSelectionOrderProvider,
	useTimelineMarkerSelection,
	type TimelineSelection,
} from './TimelineSelection';
import {TIMELINE_TIME_INDICATOR_HEIGHT} from './TimelineTimeIndicators';
import {TimelineWidthContext} from './TimelineWidthProvider';
import {useDeleteTimelineItems} from './use-delete-timeline-items';

const FLAG_WIDTH = 11;
const FLAG_HEIGHT = 15;
const LABEL_GAP = 3;
const MIN_LABEL_WIDTH = 16;
const DRAG_THRESHOLD_PX = 3;
const FLAG_PATH =
	'M1.5 0.5h8a1 1 0 0 1 1 1v7.6L5.5 14.3 0.5 9.1V1.5a1 1 0 0 1 1-1Z';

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
	top: TIMELINE_TIME_INDICATOR_HEIGHT - 1 - FLAG_HEIGHT,
	left: 0,
};

const flag: React.CSSProperties = {
	display: 'flex',
	alignItems: 'flex-start',
	gap: LABEL_GAP,
	height: FLAG_HEIGHT,
	padding: 0,
	border: 'none',
	cursor: 'default',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	touchAction: 'none',
};

const flagIcon: React.CSSProperties = {
	flexShrink: 0,
	display: 'block',
};

const label: React.CSSProperties = {
	fontSize: 11,
	lineHeight: '13px',
	whiteSpace: 'nowrap',
	overflow: 'hidden',
	textOverflow: 'ellipsis',
};

const TimelineMarkerFlag = React.memo<{
	readonly track: EditorMarker['track'];
	readonly frame: number;
	readonly name: string | null;
	readonly color: string;
	readonly left: number;
	readonly maxLabelWidth: number;
	readonly fps: number;
	readonly durationInFrames: number;
	readonly timelineWidth: number;
}>(
	({
		track,
		frame,
		name,
		color,
		left,
		maxLabelWidth,
		fps,
		durationInFrames,
		timelineWidth,
	}) => {
		const ref = useRef<HTMLButtonElement>(null);
		const {onSelect, selectable, selected, selectedItems, selectionItem} =
			useTimelineMarkerSelection(track.nodePathInfo);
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
					onSelect({shiftKey: e.shiftKey, toggleKey: e.metaKey || e.ctrlKey});
				}

				if (hasModifier) {
					return;
				}

				const downEvent = e.nativeEvent;
				const pxPerFrame =
					(timelineWidth - TIMELINE_PADDING * 2) / durationInFrames;
				const draggedKeys = new Set(
					(selected ? selectedItems : selectionItem ? [selectionItem] : []).map(
						getTimelineSelectionKey,
					),
				);
				const targets =
					canEditSource && pxPerFrame > 0
						? [
								...new Map(
									getEditorMarkers(
										calculateTimeline({
											sequences: sequencesRef.current,
											overrideIdsToNodePaths:
												overrideIdToNodePathMappingsRef.current,
										}).tracks,
									).flatMap((marker) => {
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
										const key =
											Internals.makeSequencePropsSubscriptionKey(nodePath);
										const statuses = propStatusesRef.current[key];
										if (
											!statuses?.canUpdate ||
											statuses.props.frame?.status !== 'static'
										) {
											return [];
										}

										return [
											[
												key,
												{
													nodePath,
													schema: sequence.controls.schema,
													initialFrame: marker.track.localStart,
													timelineFrame: marker.frame,
													playbackRate: marker.track.keyframePlaybackRate,
												},
											] as const,
										];
									}),
								).values(),
							]
						: [];
				const minDelta = Math.min(
					0,
					-Math.min(...targets.map((target) => target.timelineFrame)),
				);
				const maxDelta = Math.max(
					0,
					durationInFrames -
						1 -
						Math.max(...targets.map((target) => target.timelineFrame)),
				);
				const getChanges = (deltaFrames: number) =>
					targets.map((target) => ({
						nodePath: target.nodePath,
						schema: target.schema,
						value: Math.round(
							target.initialFrame + deltaFrames * target.playbackRate,
						),
					}));

				startThresholdPointerSession({
					event: downEvent,
					captureTarget: e.currentTarget,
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
								getChanges(deltaFrames).map((change) => ({
									nodePath: change.nodePath,
									key: 'frame',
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
										onSelect({shiftKey: false, toggleKey: false});
									}

									seek(Math.round(frame));
									return;
								}

								if (preview === null) {
									return;
								}

								if (
									deltaFrames === 0 ||
									previewServerState.type !== 'connected'
								) {
									preview.cancel();
									return;
								}

								commitTimelineTimingEdit({
									preview,
									operation: 'move-marker',
									movedKeyframes: null,
									changes: getChanges(deltaFrames).map((change) => ({
										fileName: change.nodePath.absolutePath,
										nodePath: change.nodePath,
										fieldKey: 'frame',
										value: change.value,
										defaultValue: null,
										schema: change.schema,
									})),
									clientId: previewServerState.clientId,
									undoLabel:
										targets.length > 1
											? 'Move selected markers'
											: 'Move marker',
									redoLabel:
										targets.length > 1
											? 'Move selected markers back'
											: 'Move marker back',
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
				frame,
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
			if (selectionItem === null || !selectable) {
				return false;
			}

			const items = selected
				? selectedItems.filter((item) => item.type === 'marker')
				: [selectionItem];
			if (!selected) {
				onSelect({shiftKey: false, toggleKey: false});
			}

			return [
				{
					type: 'item',
					id: 'delete-marker',
					value: 'delete-marker',
					label:
						items.length > 1
							? `Delete ${items.length} markers`
							: 'Delete marker',
					keyHint: null,
					leftItem: null,
					subMenu: null,
					quickSwitcherLabel: null,
					disabled: !canEditSource,
					onClick: () => deleteTimelineItems(items),
				},
			];
		}, [
			canEditSource,
			deleteTimelineItems,
			onSelect,
			selectable,
			selected,
			selectedItems,
			selectionItem,
		]);

		const onKeyboardClick = useCallback(
			(e: React.MouseEvent<HTMLButtonElement>) => {
				if (e.detail !== 0) {
					return;
				}

				if (selectable) {
					onSelect({shiftKey: e.shiftKey, toggleKey: e.metaKey || e.ctrlKey});
				}

				seek(Math.round(frame));
			},
			[frame, onSelect, selectable],
		);

		const onWheel = useCallback((e: React.WheelEvent<HTMLButtonElement>) => {
			if (!e.ctrlKey && !e.metaKey) {
				scrollableRef.current?.scrollBy(e.deltaX, 0);
			}
		}, []);

		const time = renderFrame(frame, fps);

		return (
			<>
				<ActionTooltip
					label={`${name ?? 'Marker'} · ${time}`}
					shortcut={null}
					delay={500}
					dismissOnClick
					triggerStyle={{
						position: 'absolute',
						left: left - FLAG_WIDTH / 2,
						top: 0,
						pointerEvents: 'auto',
					}}
				>
					<button
						ref={ref}
						type="button"
						aria-label={`${selectable ? 'Select' : 'Go to'} marker${
							name ? ` ${name}` : ''
						} at ${time}`}
						className={`${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
						style={{
							...flag,
							...hoverableStyle({
								idleBackground: TRANSPARENT,
								hoverBackground: TRANSPARENT,
								idleColor: selected ? WHITE : LIGHT_TEXT,
								hoverColor: WHITE,
							}),
						}}
						onPointerDown={onPointerDown}
						onClick={onKeyboardClick}
						onWheel={onWheel}
					>
						<svg
							width={FLAG_WIDTH}
							height={FLAG_HEIGHT}
							viewBox={`0 0 ${FLAG_WIDTH} ${FLAG_HEIGHT}`}
							style={flagIcon}
						>
							<path
								d={FLAG_PATH}
								fill={color}
								stroke={selected ? WHITE : BLACK_ALPHA_60}
								strokeWidth={1}
							/>
						</svg>
						{name !== null && maxLabelWidth >= MIN_LABEL_WIDTH ? (
							<span style={{...label, maxWidth: maxLabelWidth}}>{name}</span>
						) : null}
					</button>
				</ActionTooltip>
				<ContextMenuForTarget triggerRef={ref} getItems={getContextMenuItems} />
			</>
		);
	},
);

export const TimelineMarkers: React.FC<{
	readonly markers: readonly EditorMarker[];
}> = ({markers}) => {
	const videoConfig = Internals.useUnsafeVideoConfig();
	const timelineWidth = useContext(TimelineWidthContext);
	const layerRef = useRef<HTMLDivElement>(null);
	const pendingMarkers = useSyncExternalStore(
		subscribeToPendingMarkers,
		getPendingMarkers,
		getPendingMarkers,
	);
	const compositionId = videoConfig?.id ?? null;
	const durationInFrames = videoConfig?.durationInFrames ?? 0;

	useLayoutEffect(() => {
		if (compositionId !== null) {
			reconcilePendingMarkers(compositionId, markers);
		}
	}, [compositionId, markers]);

	const visibleMarkers = useMemo(
		() =>
			markers.filter(
				(marker) => marker.frame >= 0 && marker.frame < durationInFrames,
			),
		[durationInFrames, markers],
	);
	const selectableItems = useMemo(
		() =>
			visibleMarkers.flatMap((marker): TimelineSelection[] =>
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
	}, [hasLayer, timelineWidth]);

	if (videoConfig === null || timelineWidth === null) {
		return null;
	}

	const getLeft = (frame: number) =>
		getXPositionOfItemInTimelineImperatively(
			frame,
			durationInFrames,
			timelineWidth,
		);

	return (
		<div style={container}>
			<div ref={layerRef} style={layer}>
				<TimelineSelectionOrderProvider items={selectableItems}>
					{visibleMarkers.map((marker, index) => {
						const left = getLeft(marker.frame);
						const next = visibleMarkers[index + 1];
						return (
							<TimelineMarkerFlag
								key={marker.track.sequence.id}
								track={marker.track}
								frame={marker.frame}
								name={marker.name}
								color={marker.color}
								left={left}
								maxLabelWidth={
									(next ? getLeft(next.frame) : timelineWidth) -
									left -
									FLAG_WIDTH -
									LABEL_GAP * 2
								}
								fps={videoConfig.fps}
								durationInFrames={durationInFrames}
								timelineWidth={timelineWidth}
							/>
						);
					})}
				</TimelineSelectionOrderProvider>
				{pendingMarkers.map((pending, index) =>
					pending.compositionId === compositionId ? (
						<svg
							// eslint-disable-next-line react/no-array-index-key
							key={index}
							width={FLAG_WIDTH}
							height={FLAG_HEIGHT}
							viewBox={`0 0 ${FLAG_WIDTH} ${FLAG_HEIGHT}`}
							style={{
								position: 'absolute',
								left: getLeft(pending.frame) - FLAG_WIDTH / 2,
								top: 0,
								opacity: 0.5,
							}}
						>
							<path
								d={FLAG_PATH}
								fill={pending.color ?? Internals.DEFAULT_MARKER_COLOR}
								stroke={BLACK_ALPHA_60}
								strokeWidth={1}
							/>
						</svg>
					) : null,
				)}
			</div>
		</div>
	);
};
