import {
	findEditorLayers,
	getEditorKeyframeSourceFrame,
	getEditorKeyframeToggle,
} from '@remotion/sdk';
import React, {useCallback, useContext, useMemo, useRef} from 'react';
import type {
	CanUpdateSequencePropStatus,
	DragOverrideValue,
	GetDragOverrides,
	GetEffectDragOverrides,
	InteractivitySchema,
	PropStatuses,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals, useVideoConfig} from 'remotion';
import type {CodePosition} from '../../error-overlay/react-overlay/utils/get-source-map';
import {canUseKeyframeOperations} from '../../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {BLUE, LIGHT_GRAY, LIGHT_TEXT, WHITE} from '../../helpers/colors';
import {formatContextForAgents} from '../../helpers/format-file-location';
import type {
	SequenceNodePathInfo,
	EditorLayer,
} from '../../helpers/get-timeline-sequence-sort-key';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {isMac} from '../../helpers/is-mac';
import {getProjectedEffectPropStatuses} from '../../helpers/optimistic-effect-projection';
import {persistFrameForVideo} from '../../helpers/persist-frame';
import {
	buildTimelineTree,
	type TimelineTreeNode,
} from '../../helpers/timeline-layout';
import {timelineNodePathInfoToKey} from '../../helpers/timeline-node-path-key';
import {ActionTooltip} from '../ActionTooltip';
import {ContextMenuForTarget} from '../ContextMenu';
import {ExpandedTracksSetterContext} from '../ExpandedTracksProvider';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {showNotification} from '../Notifications/NotificationCenter';
import {callAddKeyframes} from './call-add-keyframe';
import {useDeleteKeyframes} from './call-delete-keyframe';
import {getCopyContextForAgentsMenuItem} from './get-copy-context-for-agents-menu-item';
import {getKeyframeContextName} from './get-keyframe-context-name';
import {getKeyframeRequests} from './get-keyframe-requests';
import {getLayerKeyframeTiming} from './sequence-keyframe-timing';
import {
	getStudioSequencePropStatus,
	type LayerKeyframeTiming,
	withKeyframeTiming,
} from './sequence-keyframe-timing';
import {useTimelineRefs} from './timeline-refs';
import {TimelineKeyframeDiamondIcon} from './TimelineKeyframeDiamondIcon';
import {useTimelineKeyframeTracksRef} from './TimelineKeyframeTracksContext';
import {
	getTimelineSelectionFromNodePathInfo,
	getTimelineSelectionKey,
	useTimelineSelection,
	type TimelineSelection,
} from './TimelineSelection';

const NAV_BUTTON_SIZE = 14;
const INSPECTOR_NAV_BUTTON_WIDTH = NAV_BUTTON_SIZE / 2;
const INSPECTOR_PREVIOUS_BUTTON_EXTRA_GAP = 1;

const controlsContainerStyle: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	flexShrink: 0,
	gap: 1,
	marginRight: 4,
};

const inspectorControlsContainerStyle: React.CSSProperties = {
	...controlsContainerStyle,
	paddingLeft:
		NAV_BUTTON_SIZE -
		INSPECTOR_NAV_BUTTON_WIDTH -
		INSPECTOR_PREVIOUS_BUTTON_EXTRA_GAP,
};

const navButtonStyle: React.CSSProperties = {
	alignItems: 'center',
	background: 'none',
	border: 'none',
	color: WHITE,
	cursor: 'default',
	display: 'flex',
	flexShrink: 0,
	height: NAV_BUTTON_SIZE,
	justifyContent: 'center',
	lineHeight: 1,
	outline: 'none',
	padding: 0,
	userSelect: 'none',
	WebkitUserSelect: 'none',
	width: NAV_BUTTON_SIZE,
};

const inspectorNavButtonStyle: React.CSSProperties = {
	width: INSPECTOR_NAV_BUTTON_WIDTH,
};

const inspectorPreviousNavButtonStyle: React.CSSProperties = {
	...inspectorNavButtonStyle,
	marginRight: INSPECTOR_PREVIOUS_BUTTON_EXTRA_GAP,
};

const diamondButtonStyle: React.CSSProperties = {
	...navButtonStyle,
	background: 'none',
};

const svgStyle: React.CSSProperties = {display: 'block', flexShrink: 0};

type KeyframeControlTarget = Omit<
	Parameters<typeof getEditorKeyframeToggle>[0],
	'durationInFrames' | 'optimisticValue' | 'defaultValue'
> & {
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly optimisticValue: DragOverrideValue | undefined;
	readonly defaultValue: unknown;
};

const getToggle = ({
	fileName: _fileName,
	nodePath: _nodePath,
	optimisticValue,
	defaultValue,
	...target
}: KeyframeControlTarget & {readonly durationInFrames: number}) =>
	getEditorKeyframeToggle({
		...target,
		optimisticValue: optimisticValue ?? null,
		defaultValue: defaultValue ?? null,
	});

const isKeyframeControlSelection = (
	selection: TimelineSelection,
): selection is TimelineSelection & {
	readonly type: 'sequence-prop' | 'sequence-effect-prop';
} => {
	return (
		selection.type === 'sequence-prop' ||
		selection.type === 'sequence-effect-prop'
	);
};

export const getSelectedKeyframeControlNodePathInfos = ({
	clickedNodePathInfo,
	selectedItems,
}: {
	readonly clickedNodePathInfo: SequenceNodePathInfo;
	readonly selectedItems: readonly TimelineSelection[];
}): readonly SequenceNodePathInfo[] => {
	const clickedSelection =
		getTimelineSelectionFromNodePathInfo(clickedNodePathInfo);
	if (
		clickedSelection === null ||
		!isKeyframeControlSelection(clickedSelection)
	) {
		return [clickedNodePathInfo];
	}

	const clickedSelectionKey = getTimelineSelectionKey(clickedSelection);
	const selectedKeyframeControls = selectedItems.filter(
		isKeyframeControlSelection,
	);
	const clickedIsSelected = selectedKeyframeControls.some(
		(selection) => getTimelineSelectionKey(selection) === clickedSelectionKey,
	);

	if (!clickedIsSelected || selectedKeyframeControls.length <= 1) {
		return [clickedNodePathInfo];
	}

	return selectedKeyframeControls.map((selection) => selection.nodePathInfo);
};

const findFieldNode = (
	nodes: readonly TimelineTreeNode[],
	nodePathInfoKey: string,
): (TimelineTreeNode & {readonly kind: 'field'}) | null => {
	for (const node of nodes) {
		if (timelineNodePathInfoToKey(node.nodePathInfo) === nodePathInfoKey) {
			return node.kind === 'field' ? node : null;
		}

		if (node.kind === 'group') {
			const child = findFieldNode(node.children, nodePathInfoKey);
			if (child !== null) {
				return child;
			}
		}
	}

	return null;
};

const resolveKeyframeControlTarget = ({
	nodePathInfo,
	tracks,
	propStatuses,
	getDragOverrides,
	getEffectDragOverrides,
	timelinePosition,
}: {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly getDragOverrides: GetDragOverrides;
	readonly getEffectDragOverrides: GetEffectDragOverrides;
	readonly timelinePosition: number;
}): KeyframeControlTarget | null => {
	const [track] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [nodePathInfo],
	});
	if (!track || track.nodePathInfo === null || !track.sequence.controls) {
		return null;
	}

	const tree = buildTimelineTree({
		optimisticEffects: Internals.OptimisticEffects.get(
			nodePathInfo.sequenceSubscriptionKey,
		),
		sequence: track.sequence,
		nodePathInfo: track.nodePathInfo,
		getDragOverrides,
		getEffectDragOverrides,
		propStatuses,
		includeTextContent: false,
		includeSourceControls: false,
		includeInspectorOnlyFields: false,
		runtimeValues: null,
	});
	const fieldNode = findFieldNode(
		tree,
		timelineNodePathInfoToKey(nodePathInfo),
	);
	if (fieldNode === null || fieldNode.field === null) {
		return null;
	}

	const {field} = fieldNode;
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const base = {
		nodePathInfo,
		fileName: nodePath.absolutePath,
		nodePath,
		track: {
			keyframeDisplayOffset: track.keyframeDisplayOffset,
			keyframePlaybackRate: track.keyframePlaybackRate,
		},
		key: field.key,
		defaultValue: field.fieldSchema.default,
		frame: timelinePosition,
	};
	if (field.kind === 'sequence-field') {
		const propStatus = getStudioSequencePropStatus(
			propStatuses,
			nodePath,
			field.key,
			getLayerKeyframeTiming(track.sequence),
		);
		return propStatus === null
			? null
			: {
					...base,
					effectIndex: null,
					schema: track.sequence.controls.schema,
					propStatus,
					optimisticValue: (getDragOverrides(nodePath) ?? {})[field.key],
				};
	}

	const {effectIndex} = field;
	const effectStatus = getProjectedEffectPropStatuses({
		propStatuses,
		nodePath,
		effectIndex,
	});
	const effectPropStatus = withKeyframeTiming(
		effectStatus.type === 'can-update-effect'
			? (effectStatus.props?.[field.key] ?? null)
			: null,
		fieldNode.keyframeTiming,
	);
	return effectPropStatus === null
		? null
		: {
				...base,
				effectIndex,
				schema: field.effectSchema,
				propStatus: effectPropStatus,
				optimisticValue: getEffectDragOverrides(nodePath, effectIndex)[
					field.key
				],
			};
};

export const shouldShowTimelineKeyframeControls = ({
	propStatus,
	selected,
	keyframable,
}: {
	propStatus: CanUpdateSequencePropStatus | null;
	selected: boolean;
	keyframable: boolean;
}): boolean => {
	if (propStatus === null) {
		return false;
	}

	if (!keyframable && propStatus.status !== 'keyframed') {
		return false;
	}

	if (selected) {
		return true;
	}

	return propStatus.status === 'keyframed';
};

export type TimelineKeyframeControlsMode = 'timeline' | 'inspector';

export const shouldShowTimelineKeyframeNavigation = ({
	propStatus,
	selected,
}: {
	readonly propStatus: CanUpdateSequencePropStatus;
	readonly selected: boolean;
}) => {
	if (propStatus.status === 'computed') {
		return false;
	}

	if (selected) {
		return true;
	}

	return propStatus.status === 'keyframed';
};

export const TimelineKeyframeControls: React.FC<{
	readonly fieldKey: string;
	readonly propStatus: CanUpdateSequencePropStatus;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly validatedLocation: CodePosition;
	readonly keyframeTiming: LayerKeyframeTiming | null;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
	readonly defaultValue: unknown;
	readonly dragOverrideValue: DragOverrideValue | undefined;
	readonly schema: InteractivitySchema;
	readonly effectIndex: number | null;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly mode?: TimelineKeyframeControlsMode;
}> = ({
	fieldKey,
	propStatus,
	nodePath,
	validatedLocation,
	keyframeTiming,
	keyframeDisplayOffset,
	keyframePlaybackRate,
	defaultValue,
	dragOverrideValue,
	schema,
	effectIndex,
	nodePathInfo,
	mode = 'timeline',
}) => {
	const {ensureFrameIsInViewport, getCurrentFrame} = useTimelineRefs();

	const videoConfig = useVideoConfig();
	const timelinePosition = Internals.Timeline.useTimelinePosition();
	const seekFrame = Internals.Timeline.useTimelineSeekFrame();
	const setters = useContext(Internals.VisualModeSettersContext);
	const {getSnapshot} = useContext(
		Internals.VisualModePropStatusesSubscriptionContext,
	);
	const deleteKeyframes = useDeleteKeyframes({notifyOnError: true});
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {getDragOverrides, getEffectDragOverrides} = useContext(
		Internals.VisualModeDragOverridesContext,
	);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {expandParentTracks} = useContext(ExpandedTracksSetterContext);
	const {selectedItems, selectItems} = useTimelineSelection();
	const tracksRef = useTimelineKeyframeTracksRef();

	const clientId =
		previewServerState.type === 'connected'
			? previewServerState.clientId
			: null;

	const target = useMemo(
		() => ({
			nodePathInfo,
			nodePath,
			fileName: validatedLocation.source,
			track: {keyframeDisplayOffset, keyframePlaybackRate},
			key: fieldKey,
			propStatus,
			optimisticValue: dragOverrideValue,
			defaultValue,
			schema,
			effectIndex,
		}),
		[
			defaultValue,
			dragOverrideValue,
			effectIndex,
			fieldKey,
			keyframeDisplayOffset,
			keyframePlaybackRate,
			nodePath,
			nodePathInfo,
			propStatus,
			schema,
			validatedLocation.source,
		],
	);
	const {durationInFrames} = videoConfig;
	const {
		hasKeyframe,
		keyframable,
		previousFrame,
		nextFrame,
		change: changeAtPlayhead,
	} = getToggle({
		...target,
		frame: timelinePosition,
		durationInFrames,
	});
	const propertySelected = useMemo(() => {
		const propertySelection =
			getTimelineSelectionFromNodePathInfo(nodePathInfo);
		if (propertySelection === null) {
			return false;
		}

		const propertySelectionKey = getTimelineSelectionKey(propertySelection);
		return selectedItems.some(
			(selection) =>
				getTimelineSelectionKey(selection) === propertySelectionKey,
		);
	}, [nodePathInfo, selectedItems]);
	const showNavigationButtons = shouldShowTimelineKeyframeNavigation({
		propStatus,
		selected: propertySelected,
	});

	const sourceFrameIsFinite = Number.isFinite(
		getEditorKeyframeSourceFrame({...target, frame: timelinePosition}),
	);
	const canToggleKeyframe =
		sourceFrameIsFinite &&
		canUseKeyframeOperations() &&
		propStatus.status !== 'computed' &&
		changeAtPlayhead !== null;
	const toggleDisabledReason =
		propStatus.status === 'static' &&
		propStatus.keyframeUnavailableReason === 'outside-component-function'
			? 'Keyframes need the element inside a component function'
			: sourceFrameIsFinite && keyframable && changeAtPlayhead === null
				? 'This property has no value to keyframe'
				: null;

	const seekToDisplayFrame = useCallback(
		(frame: number, direction: 'fit-left' | 'fit-right') => {
			seekFrame((current) => {
				const next = {...current, [videoConfig.id]: frame};
				persistFrameForVideo(videoConfig.id, frame);
				return next;
			});
			ensureFrameIsInViewport({
				direction,
				durationInFrames,
				frame,
			});
		},
		[seekFrame, durationInFrames, videoConfig.id, ensureFrameIsInViewport],
	);

	const onPrevious = useCallback(
		(e: React.SyntheticEvent<HTMLButtonElement>) => {
			e.stopPropagation();
			if (previousFrame !== null) {
				seekToDisplayFrame(previousFrame, 'fit-left');
			}
		},
		[previousFrame, seekToDisplayFrame],
	);

	const onNext = useCallback(
		(e: React.SyntheticEvent<HTMLButtonElement>) => {
			e.stopPropagation();
			if (nextFrame !== null) {
				seekToDisplayFrame(nextFrame, 'fit-right');
			}
		},
		[nextFrame, seekToDisplayFrame],
	);

	const onToggleKeyframe = useCallback(
		async (e: React.SyntheticEvent<HTMLButtonElement>) => {
			e.stopPropagation();
			if (
				!clientId ||
				!canUseKeyframeOperations() ||
				propStatus.status === 'computed'
			) {
				return;
			}

			const currentFrame = getCurrentFrame();
			const clicked = {...target, frame: currentFrame};
			const clickedToggle = getToggle({...clicked, durationInFrames});
			if (
				!Number.isFinite(getEditorKeyframeSourceFrame(clicked)) ||
				clickedToggle.change === null
			) {
				return;
			}

			const selectedNodePathInfos = getSelectedKeyframeControlNodePathInfos({
				clickedNodePathInfo: nodePathInfo,
				selectedItems,
			});
			const clickedNodePathInfoKey = timelineNodePathInfoToKey(nodePathInfo);
			const changes = selectedNodePathInfos.flatMap((selectedNodePathInfo) => {
				const selected =
					timelineNodePathInfoToKey(selectedNodePathInfo) ===
					clickedNodePathInfoKey
						? clicked
						: resolveKeyframeControlTarget({
								nodePathInfo: selectedNodePathInfo,
								tracks: tracksRef.current,
								propStatuses: propStatusesRef.current,
								getDragOverrides,
								getEffectDragOverrides,
								timelinePosition: currentFrame,
							});
				const change =
					selected && getToggle({...selected, durationInFrames}).change;
				return change
					? [
							{
								fileName: selected.fileName,
								nodePath: selected.nodePath,
								change,
							},
						]
					: [];
			});

			if (clickedToggle.hasKeyframe) {
				const removals = changes.flatMap(({change, ...keyframe}) => {
					const {operation} = change;
					return operation.type === 'remove'
						? [{...keyframe, change: {...change, operation}}]
						: [];
				});

				selectItems(
					removals.flatMap(({change}) => {
						const propertySelection = getTimelineSelectionFromNodePathInfo(
							change.nodePathInfo,
						);
						return propertySelection === null ? [] : [propertySelection];
					}),
					{reveal: true},
				);
				await deleteKeyframes({
					...getKeyframeRequests(removals),
					clientId,
				}).catch(() => undefined);
				return;
			}

			const additions = changes.flatMap(({change, ...keyframe}) => {
				const {operation} = change;
				return operation.type === 'add'
					? [{...keyframe, change: {...change, operation}}]
					: [];
			});
			if (additions.length === 0) {
				return;
			}

			try {
				await callAddKeyframes({
					...getKeyframeRequests(additions),
					setters,
					getSnapshot,
					clientId,
				});
			} catch (error) {
				showNotification(
					`Could not add keyframe: ${error instanceof Error ? error.message : String(error)}`,
					4000,
				);
				return;
			}

			for (const {change} of additions) {
				expandParentTracks(change.nodePathInfo);
			}

			if (mode === 'timeline') {
				selectItems(
					additions.map(({change}) => ({
						type: 'keyframe' as const,
						nodePathInfo: change.nodePathInfo,
						frame: currentFrame,
					})),
					{reveal: true},
				);
			}
		},
		[
			clientId,
			deleteKeyframes,
			durationInFrames,
			expandParentTracks,
			getDragOverrides,
			getEffectDragOverrides,
			getSnapshot,
			mode,
			nodePathInfo,
			propStatus,
			propStatusesRef,
			selectItems,
			selectedItems,
			setters,
			target,
			tracksRef,
			getCurrentFrame,
		],
	);

	const getKeyframeContextMenuItems = useCallback(
		(): ComboboxValue[] => [
			getCopyContextForAgentsMenuItem({
				contextForAgents: formatContextForAgents({
					location: validatedLocation,
					name: getKeyframeContextName(
						{type: 'keyframe', nodePathInfo, frame: getCurrentFrame()},
						keyframeTiming,
						propStatusesRef.current,
					),
					root: window.remotion_cwd,
				}),
			}),
		],
		[
			getCurrentFrame,
			keyframeTiming,
			nodePathInfo,
			propStatusesRef,
			validatedLocation,
		],
	);

	return (
		<KeyframeButtons
			mode={mode}
			previousDisabled={previousFrame === null}
			nextDisabled={nextFrame === null}
			showNavigationButtons={showNavigationButtons}
			toggleDisabled={!canToggleKeyframe || !clientId}
			toggleDisabledReason={toggleDisabledReason}
			hasKeyframeAtCurrentFrame={hasKeyframe}
			onPrevious={onPrevious}
			onNext={onNext}
			onToggleKeyframe={onToggleKeyframe}
			getKeyframeContextMenuItems={getKeyframeContextMenuItems}
		/>
	);
};

const KeyframeButtonsUnmemoized = ({
	mode,
	previousDisabled,
	nextDisabled,
	showNavigationButtons,
	toggleDisabled,
	toggleDisabledReason,
	hasKeyframeAtCurrentFrame,
	onPrevious,
	onNext,
	onToggleKeyframe,
	getKeyframeContextMenuItems,
}: {
	readonly mode: TimelineKeyframeControlsMode;
	readonly previousDisabled: boolean;
	readonly nextDisabled: boolean;
	readonly showNavigationButtons: boolean;
	readonly toggleDisabled: boolean;
	readonly toggleDisabledReason: string | null;
	readonly hasKeyframeAtCurrentFrame: boolean;
	readonly onPrevious: React.ReactEventHandler<HTMLButtonElement>;
	readonly onNext: React.ReactEventHandler<HTMLButtonElement>;
	readonly onToggleKeyframe: React.ReactEventHandler<HTMLButtonElement>;
	readonly getKeyframeContextMenuItems: () => ComboboxValue[];
}) => {
	const diamondRef = useRef<HTMLButtonElement>(null);
	const previousStyle = useMemo(
		(): React.CSSProperties => ({
			...navButtonStyle,
			...(mode === 'inspector' ? inspectorPreviousNavButtonStyle : null),
			opacity: previousDisabled ? 0.35 : 1,
			visibility: showNavigationButtons ? 'visible' : 'hidden',
		}),
		[mode, previousDisabled, showNavigationButtons],
	);

	const nextStyle = useMemo(
		(): React.CSSProperties => ({
			...navButtonStyle,
			...(mode === 'inspector' ? inspectorNavButtonStyle : null),
			opacity: nextDisabled ? 0.35 : 1,
			visibility: showNavigationButtons ? 'visible' : 'hidden',
		}),
		[mode, nextDisabled, showNavigationButtons],
	);

	const diamondStyle = useMemo(
		(): React.CSSProperties => ({
			...diamondButtonStyle,
			opacity: toggleDisabled ? 0.35 : 1,
		}),
		[toggleDisabled],
	);

	const diamondColor = hasKeyframeAtCurrentFrame ? BLUE : LIGHT_TEXT;
	const toggleKeyframeLabel = hasKeyframeAtCurrentFrame
		? 'Remove keyframe'
		: 'Add keyframe';

	return (
		<div
			onPointerDownCapture={(event) => {
				// Pointer activation leaves Space available to the Studio playhead.
				event.preventDefault();
				const active = event.currentTarget.ownerDocument.activeElement;
				if (active instanceof HTMLElement) active.blur();
			}}
			style={
				mode === 'inspector'
					? inspectorControlsContainerStyle
					: controlsContainerStyle
			}
		>
			<ActionTooltip
				label="Previous keyframe"
				shortcut={null}
				delay={800}
				dismissOnClick
				triggerStyle={{
					visibility: showNavigationButtons ? 'visible' : 'hidden',
				}}
			>
				<button
					type="button"
					style={previousStyle}
					disabled={previousDisabled}
					onPointerDown={previousDisabled ? undefined : onPrevious}
					onClick={(event) => {
						if (event.detail === 0) onPrevious(event);
					}}
					aria-label="Previous keyframe"
				>
					<svg width="14" height="14" viewBox="0 0 10 10" style={svgStyle}>
						<path d="M7 1.5L3 5L7 8.5Z" fill={LIGHT_GRAY} />
					</svg>
				</button>
			</ActionTooltip>
			<ActionTooltip
				label={
					toggleDisabled && toggleDisabledReason !== null
						? toggleDisabledReason
						: toggleKeyframeLabel
				}
				shortcut={null}
				delay={800}
				dismissOnClick
			>
				<button
					ref={diamondRef}
					type="button"
					style={diamondStyle}
					className={
						mode === 'inspector' ? FOCUS_VISIBLE_ONLY_CLASS_NAME : undefined
					}
					disabled={toggleDisabled}
					onPointerDown={
						toggleDisabled
							? undefined
							: (event) => {
									if (event.button !== 0 || (isMac && event.ctrlKey)) {
										event.stopPropagation();
										return;
									}

									onToggleKeyframe(event);
								}
					}
					onClick={(event) => {
						if (event.detail === 0) onToggleKeyframe(event);
					}}
					aria-label={toggleKeyframeLabel}
				>
					<TimelineKeyframeDiamondIcon color={diamondColor} size={12} />
				</button>
			</ActionTooltip>
			{mode === 'inspector' && hasKeyframeAtCurrentFrame ? (
				<ContextMenuForTarget
					triggerRef={diamondRef}
					getItems={getKeyframeContextMenuItems}
				/>
			) : null}
			<ActionTooltip
				label="Next keyframe"
				shortcut={null}
				delay={800}
				dismissOnClick
				triggerStyle={{
					visibility: showNavigationButtons ? 'visible' : 'hidden',
				}}
			>
				<button
					type="button"
					style={nextStyle}
					disabled={nextDisabled}
					onPointerDown={nextDisabled ? undefined : onNext}
					onClick={(event) => {
						if (event.detail === 0) onNext(event);
					}}
					aria-label="Next keyframe"
				>
					<svg width="14" height="14" viewBox="0 0 10 10" style={svgStyle}>
						<path d="M3 1.5L7 5L3 8.5Z" fill={LIGHT_GRAY} />
					</svg>
				</button>
			</ActionTooltip>
		</div>
	);
};

const KeyframeButtons = React.memo(KeyframeButtonsUnmemoized);
