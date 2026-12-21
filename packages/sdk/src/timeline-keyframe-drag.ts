import type {CanUpdateSequencePropStatus, InteractivitySchema} from 'remotion';
import type {EditorOptimisticValuesController} from './editor-controller';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {
	canMoveEditorKeyframes,
	getBoundedKeyframeDragDelta,
	getEditorKeyframeMoves,
	getMovedEditorKeyframeOptimisticValue,
	getMovedEditorKeyframeStatus,
	type EditorKeyframeMoveTarget,
} from './keyframe-move';
import {hasKeyframeAtSourceFrame} from './keyframe-navigation';
import type {
	EditorKeyframeChange,
	EditorKeyframeOperation,
	EditorKeyframeTrack,
} from './keyframes';
import {getEditorKeyframeSourceFrame, withTrackTiming} from './keyframes';
import {getCanvasOutlineSelectionInteraction} from './outline-interaction';
import {
	isPointerSessionRelease,
	startCapturedPointerSession,
} from './pointer-session';
import type {
	EditorSelectionInteraction,
	EditorSelectionItem,
} from './selection';
import {getEditorNodePathInfoKey, getEditorSelectionItemKey} from './selection';

const DRAG_THRESHOLD_PX = 3;

type KeyframeSelection = Extract<EditorSelectionItem, {type: 'keyframe'}>;

type EasingSelection = Extract<EditorSelectionItem, {type: 'easing'}>;

/** The prop, or the parameter of an effect, that a keyframe on the timeline belongs to. */
export type TimelineKeyframeProp = {
	/** The registered source node of the sequence. */
	readonly nodePathInfo: SequenceNodePathInfo;
	/** The position in the `effects` array if `key` is a parameter of an effect, `null` for a prop of the element. */
	readonly effectIndex: number | null;
	readonly track: EditorKeyframeTrack;
	/** The interactivity schema of the element or of the effect. */
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly propStatus: CanUpdateSequencePropStatus | null;
};

export type TimelineKeyframeDragEnd = {
	/**
	 * One change for every prop with moved keyframes. Empty if the keyframes did
	 * not move, if they cannot be moved there, and if the drag was cancelled. The
	 * optimistic values are cleared after the call in this case.
	 */
	readonly changes: readonly EditorKeyframeChange<
		Extract<EditorKeyframeOperation, {type: 'move'}>
	>[];
	/**
	 * Everything that is selected, at the new frames. `null` if the selection
	 * stays as it is. After dragging a selected keyframe, selected keyframes that
	 * do not exist are left out.
	 */
	readonly selectedItems: readonly EditorSelectionItem[] | null;
};

type DragGroup = {
	readonly prop: TimelineKeyframeProp;
	readonly targets: EditorKeyframeMoveTarget[];
};

const getKeyframesOfEasing = ({
	nodePathInfo,
	fromFrame,
	toFrame,
}: EasingSelection): KeyframeSelection[] =>
	[fromFrame, toFrame].map((frame) => ({
		type: 'keyframe',
		nodePathInfo,
		frame,
	}));

const getKeyframesToDrag = ({
	item,
	selected,
	replacesSelection,
	selectedItems,
}: {
	readonly item: KeyframeSelection | EasingSelection;
	readonly selected: boolean;
	readonly replacesSelection: boolean;
	readonly selectedItems: readonly EditorSelectionItem[];
}): readonly KeyframeSelection[] => {
	const selectedKeyframes = selectedItems.filter(
		(selection) => selection.type === 'keyframe',
	);
	if (item.type === 'keyframe') {
		return selected && replacesSelection ? selectedKeyframes : [item];
	}

	if (!replacesSelection) {
		return getKeyframesOfEasing(item);
	}

	if (selectedKeyframes.length > 0) {
		return selectedKeyframes;
	}

	if (!selected) {
		return getKeyframesOfEasing(item);
	}

	return [
		...new Map(
			selectedItems
				.filter((selection) => selection.type === 'easing')
				.flatMap(getKeyframesOfEasing)
				.map((keyframe) => [getEditorSelectionItemKey(keyframe), keyframe]),
		).values(),
	];
};

const getSelectionAfterDrag = ({
	delta,
	keyframes,
	groupsByNodePath,
	selectedItems,
}: {
	readonly delta: number;
	readonly keyframes: readonly KeyframeSelection[];
	readonly groupsByNodePath: ReadonlyMap<string, DragGroup>;
	readonly selectedItems: readonly EditorSelectionItem[];
}): EditorSelectionItem[] | null => {
	const movedKeys = new Set(keyframes.map(getEditorSelectionItemKey));
	let changed = false;
	const getFrame = (nodePathInfo: SequenceNodePathInfo, frame: number) => {
		const key = getEditorSelectionItemKey({
			type: 'keyframe',
			nodePathInfo,
			frame,
		});
		if (!movedKeys.has(key)) {
			return frame;
		}

		changed = true;
		return frame + delta;
	};

	const items = new Map(
		selectedItems.map((selection): [string, EditorSelectionItem] => {
			if (selection.type === 'keyframe') {
				const keyframe = {
					...selection,
					frame: getFrame(selection.nodePathInfo, selection.frame),
				};
				return [getEditorSelectionItemKey(keyframe), keyframe];
			}

			if (selection.type !== 'easing') {
				return [getEditorSelectionItemKey(selection), selection];
			}

			// The segment index follows the order of the keyframes, which changes
			// when a keyframe is moved past another one.
			let {segmentIndex} = selection;
			const group = groupsByNodePath.get(
				getEditorNodePathInfoKey(selection.nodePathInfo),
			);
			if (group !== undefined) {
				const {propStatus} = group.targets[0];
				const sourceFrame = getEditorKeyframeSourceFrame({
					track: group.prop.track,
					propStatus,
					frame: selection.fromFrame,
				});
				const movedSourceFrame =
					getEditorKeyframeMoves(group.targets, delta).find(
						(move) => move.fromFrame === sourceFrame,
					)?.toFrame ?? sourceFrame;
				const index = getMovedEditorKeyframeStatus({
					targets: group.targets,
					delta,
				}).keyframes.findIndex(({frame}) => frame === movedSourceFrame);
				if (index !== -1 && index !== segmentIndex) {
					segmentIndex = index;
					changed = true;
				}
			}

			const easing = {
				...selection,
				fromFrame: getFrame(selection.nodePathInfo, selection.fromFrame),
				toFrame: getFrame(selection.nodePathInfo, selection.toFrame),
				segmentIndex,
			};
			return [getEditorSelectionItemKey(easing), easing];
		}),
	);

	return changed ? [...items.values()] : null;
};

/**
 * Handles a pointer press on a keyframe of the timeline, or on the line between
 * two keyframes: selects it, and moves keyframes while the pointer is dragged.
 * Returns a function that cancels the drag, or `null` if the press cannot
 * become a drag.
 */
export const startTimelineKeyframeDrag = ({
	event,
	captureTarget,
	item,
	getSelectedItems,
	onSelect,
	getKeyframeProp,
	timelineWidth,
	durationInFrames,
	optimisticValues,
	onDragStart,
	onDragMove,
	onDragEnd,
}: {
	readonly event: Pick<
		PointerEvent,
		| 'button'
		| 'pointerId'
		| 'clientX'
		| 'shiftKey'
		| 'metaKey'
		| 'ctrlKey'
		| 'preventDefault'
		| 'stopPropagation'
	>;
	readonly captureTarget: Element;
	/** The pressed keyframe, or the pressed line between two keyframes. */
	readonly item: KeyframeSelection | EasingSelection;
	/** Called at the press before `onSelect()`, and again when the keyframes were moved. */
	readonly getSelectedItems: () => readonly EditorSelectionItem[];
	readonly onSelect: (interaction: EditorSelectionInteraction) => void;
	/**
	 * Called once for every keyframe that should move, when the pointer has
	 * moved far enough. A keyframe is left out if this returns `null`, or if the
	 * prop has no keyframe at that frame.
	 */
	readonly getKeyframeProp: (
		keyframe: KeyframeSelection,
	) => TimelineKeyframeProp | null;
	/** The width of the whole composition on the timeline in pixels, without padding. */
	readonly timelineWidth: number;
	readonly durationInFrames: number;
	readonly optimisticValues: EditorOptimisticValuesController;
	/** Called with the keyframes that move, at their current frames. */
	readonly onDragStart:
		| ((keyframes: readonly KeyframeSelection[]) => void)
		| null;
	/** Called with the previewed movement in composition frames whenever it changes. */
	readonly onDragMove: ((delta: number) => void) | null;
	/** Called once if a drag was possible, also after a click and a cancellation. */
	readonly onDragEnd: (end: TimelineKeyframeDragEnd) => void;
}): (() => void) | null => {
	if (event.button !== 0) {
		return null;
	}

	event.preventDefault();
	event.stopPropagation();

	const interaction = getCanvasOutlineSelectionInteraction(event);
	const replacesSelection = interaction.mode === 'replace';
	const itemKey = getEditorSelectionItemKey(item);
	const selectedItems = getSelectedItems();
	const selected = selectedItems.some(
		(selection) => getEditorSelectionItemKey(selection) === itemKey,
	);
	const isKeyframe = item.type === 'keyframe';
	const selectsOnPress = isKeyframe
		? !replacesSelection
		: replacesSelection && !selected;
	const selectsOnRelease = isKeyframe
		? replacesSelection && !selected
		: !selectsOnPress;
	const keyframesToDrag = getKeyframesToDrag({
		item,
		selected,
		replacesSelection,
		selectedItems,
	});
	if (selectsOnPress) {
		onSelect(interaction);
	}

	const startClientX = event.clientX;
	const movedKeyframes: KeyframeSelection[] = [];
	const groupsByNodePath = new Map<string, DragGroup>();
	let groups: DragGroup[] | null = null;
	let dragged = false;
	let delta = 0;
	let previewed = false;

	const getGroups = () => {
		if (groups !== null) {
			return groups;
		}

		const groupsByProp = new Map<string, DragGroup>();
		for (const keyframe of keyframesToDrag) {
			const prop = getKeyframeProp(keyframe);
			if (prop?.propStatus?.status !== 'keyframed') {
				continue;
			}

			const propStatus = withTrackTiming(prop.track, prop.propStatus);
			const sourceFrame = getEditorKeyframeSourceFrame({
				track: prop.track,
				propStatus,
				frame: keyframe.frame,
			});
			if (!hasKeyframeAtSourceFrame(propStatus.keyframes, sourceFrame)) {
				continue;
			}

			const propKey = JSON.stringify([
				prop.nodePathInfo.sequenceSubscriptionKey,
				prop.effectIndex,
				prop.key,
			]);
			const group = groupsByProp.get(propKey) ?? {prop, targets: []};
			groupsByProp.set(propKey, group);
			group.targets.push({
				propStatus,
				displayFrame: keyframe.frame,
				sourceFrame,
				keyframePlaybackRate: prop.track.keyframePlaybackRate,
			});
			groupsByNodePath.set(
				getEditorNodePathInfoKey(keyframe.nodePathInfo),
				group,
			);
			movedKeyframes.push(keyframe);
		}

		groups = [...groupsByProp.values()];
		return groups;
	};

	const canMove = () =>
		getGroups().every(({targets}) => canMoveEditorKeyframes({targets, delta}));

	const clearOptimisticValues = () => {
		if (!previewed) {
			return;
		}

		previewed = false;
		for (const {prop} of getGroups()) {
			optimisticValues.clear(prop.nodePathInfo);
		}
	};

	let cancel: () => void = () => undefined;
	const onEscape = (keyEvent: KeyboardEvent) => {
		if (keyEvent.key === 'Escape') {
			keyEvent.preventDefault();
			keyEvent.stopImmediatePropagation();
			cancel();
		}
	};

	cancel = startCapturedPointerSession({
		event,
		captureTarget,
		onMove: (moveEvent) => {
			const clientXDelta = moveEvent.clientX - startClientX;
			if (!dragged && Math.abs(clientXDelta) < DRAG_THRESHOLD_PX) {
				return;
			}

			const currentGroups = getGroups();
			if (currentGroups.length === 0) {
				cancel();
				return;
			}

			const nextDelta = getBoundedKeyframeDragDelta({
				delta:
					timelineWidth > 0
						? Math.round((clientXDelta / timelineWidth) * durationInFrames)
						: 0,
				durationInFrames,
				targets: currentGroups.flatMap(({targets}) => targets),
			});
			if (dragged && nextDelta === delta) {
				return;
			}

			if (!dragged) {
				dragged = true;
				onDragStart?.(movedKeyframes);
			}

			delta = nextDelta;
			if (!canMove()) {
				clearOptimisticValues();
				onDragMove?.(0);
				return;
			}

			previewed = true;
			for (const {prop, targets} of currentGroups) {
				optimisticValues.set({
					nodePathInfo: prop.nodePathInfo,
					effectIndex: prop.effectIndex,
					key: prop.key,
					value: getMovedEditorKeyframeOptimisticValue({targets, delta}),
				});
			}

			onDragMove?.(delta);
		},
		onEnd: (reason, endEvent) => {
			window.removeEventListener('keydown', onEscape, true);
			const released = isPointerSessionRelease(reason, endEvent);
			if (dragged && released && delta !== 0 && canMove()) {
				const missingKeys = new Set(
					keyframesToDrag
						.filter((keyframe) => !movedKeyframes.includes(keyframe))
						.map(getEditorSelectionItemKey),
				);
				onDragEnd({
					changes: getGroups().map(({prop, targets}) => ({
						nodePathInfo: prop.nodePathInfo,
						effectIndex: prop.effectIndex,
						key: prop.key,
						schema: prop.schema,
						operation: {
							type: 'move',
							moves: getEditorKeyframeMoves(targets, delta),
						},
					})),
					selectedItems: getSelectionAfterDrag({
						delta,
						keyframes: movedKeyframes,
						groupsByNodePath,
						selectedItems: getSelectedItems().filter(
							(selection) =>
								!isKeyframe ||
								!missingKeys.has(getEditorSelectionItemKey(selection)),
						),
					}),
				});
				return;
			}

			if (
				released &&
				selectsOnRelease &&
				(!dragged || (isKeyframe && delta === 0))
			) {
				onSelect(interaction);
			}

			onDragEnd({changes: [], selectedItems: null});
			clearOptimisticValues();
		},
	});
	window.addEventListener('keydown', onEscape, true);

	return cancel;
};
