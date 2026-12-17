import type {
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
} from 'remotion';
import {Internals} from 'remotion';
import type {EditorOptimisticValuesController} from './editor-controller';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {
	canMoveEditorKeyframes,
	getBoundedKeyframeDragDelta,
	getEditorKeyframeMoves,
	getMovedEditorKeyframeOptimisticValue,
	type EditorKeyframeMoveTarget,
} from './keyframe-move';
import type {EditorKeyframeChange, EditorKeyframeTrack} from './keyframes';
import {getEditorKeyframeSourceFrame, withTrackTiming} from './keyframes';
import {
	isPointerSessionRelease,
	startCapturedPointerSession,
} from './pointer-session';

export const editorKeyframeDragThresholdPx = 3;

/** A keyframe that a timeline drag moves. */
export type EditorKeyframeDragTarget = {
	readonly nodePathInfo: SequenceNodePathInfo;
	/** The position in the `effects` array if `key` is a parameter of an effect, `null` for a prop of the element. */
	readonly effectIndex: number | null;
	readonly track: EditorKeyframeTrack;
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly propStatus: CanUpdateSequencePropStatusKeyframed;
	/** The keyframe in composition frames. */
	readonly frame: number;
};

export type EditorKeyframeDragEnd = {
	/**
	 * One move per prop whose keyframes changed position. Empty when the
	 * pointer did not move past the drag threshold, returned to the start,
	 * or the move cannot be applied; the optimistic values are cleared in that case.
	 * Otherwise, persist the changes and clear the optimistic values of every
	 * `nodePathInfo` afterwards.
	 */
	readonly changes: readonly EditorKeyframeChange[];
	/** How far the keyframes moved, in composition frames. */
	readonly delta: number;
	readonly dragged: boolean;
	/** False when the gesture was cancelled, e.g. by the window losing focus. */
	readonly released: boolean;
};

type DragGroup = {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly effectIndex: number | null;
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly targets: EditorKeyframeMoveTarget[];
};

const groupEditorKeyframeDragTargets = (
	targets: readonly EditorKeyframeDragTarget[],
): DragGroup[] => {
	const groups = new Map<string, DragGroup>();
	for (const target of targets) {
		const sourceFrame = getEditorKeyframeSourceFrame({
			track: target.track,
			propStatus: target.propStatus,
			frame: target.frame,
		});
		if (
			!target.propStatus.keyframes.some(
				(keyframe) => keyframe.frame === sourceFrame,
			)
		) {
			continue;
		}

		const groupKey = `${Internals.makeSequencePropsSubscriptionKey(
			target.nodePathInfo.sequenceSubscriptionKey,
		)}\0${target.effectIndex}\0${target.key}`;
		const group = groups.get(groupKey) ?? {
			nodePathInfo: target.nodePathInfo,
			effectIndex: target.effectIndex,
			schema: target.schema,
			key: target.key,
			targets: [],
		};
		groups.set(groupKey, group);
		group.targets.push({
			propStatus: withTrackTiming(target.track, target.propStatus),
			displayFrame: target.frame,
			sourceFrame,
			keyframePlaybackRate: target.track.keyframePlaybackRate,
		});
	}

	return [...groups.values()];
};

/**
 * Moves keyframes along the timeline with the pointer. The moved positions
 * are previewed through `optimisticValues` and reported once the pointer is
 * released. Returns a function that cancels the gesture.
 */
export const startEditorKeyframeDrag = ({
	event,
	captureTarget,
	targets,
	pixelsPerFrame,
	durationInFrames,
	optimisticValues,
	onDragStart,
	onDragMove,
	onDragEnd,
}: {
	readonly event: Pick<PointerEvent, 'button' | 'pointerId' | 'clientX'>;
	readonly captureTarget: Element;
	readonly targets: readonly EditorKeyframeDragTarget[];
	/** The width of one composition frame on the timeline. */
	readonly pixelsPerFrame: number;
	readonly durationInFrames: number;
	readonly optimisticValues: EditorOptimisticValuesController;
	readonly onDragStart: (() => void) | null;
	/** Called with the previewed movement in composition frames whenever it changes. */
	readonly onDragMove: ((delta: number) => void) | null;
	readonly onDragEnd: (end: EditorKeyframeDragEnd) => void;
}): (() => void) => {
	const groups = groupEditorKeyframeDragTargets(targets);
	const moveTargets = groups.flatMap((group) => group.targets);
	const startClientX = event.clientX;
	let dragged = false;
	let lastDelta = 0;
	let previewed = false;

	const clearOptimisticValues = () => {
		if (!previewed) {
			return;
		}

		previewed = false;
		for (const group of groups) {
			optimisticValues.clear(group.nodePathInfo);
		}
	};

	const canMove = (delta: number) =>
		groups.every((group) =>
			canMoveEditorKeyframes({targets: group.targets, delta}),
		);

	return startCapturedPointerSession({
		event,
		captureTarget,
		onMove: (moveEvent) => {
			const clientXDelta = moveEvent.clientX - startClientX;
			if (!dragged && Math.abs(clientXDelta) < editorKeyframeDragThresholdPx) {
				return;
			}

			if (moveTargets.length === 0 || pixelsPerFrame <= 0) {
				return;
			}

			moveEvent.preventDefault();
			const delta = getBoundedKeyframeDragDelta({
				delta: Math.round(clientXDelta / pixelsPerFrame),
				durationInFrames,
				targets: moveTargets,
			});
			if (dragged && delta === lastDelta) {
				return;
			}

			if (!dragged) {
				dragged = true;
				onDragStart?.();
			}

			lastDelta = delta;
			// A move that cannot be applied shows the keyframes at their original
			// positions until the pointer moves on.
			if (!canMove(delta)) {
				clearOptimisticValues();
				onDragMove?.(0);
				return;
			}

			previewed = true;
			for (const group of groups) {
				optimisticValues.set({
					nodePathInfo: group.nodePathInfo,
					effectIndex: group.effectIndex,
					key: group.key,
					value: getMovedEditorKeyframeOptimisticValue({
						targets: group.targets,
						delta,
					}),
				});
			}

			onDragMove?.(delta);
		},
		onEnd: (reason, endEvent) => {
			const released = isPointerSessionRelease(reason, endEvent);
			const moved =
				dragged && released && lastDelta !== 0 && canMove(lastDelta);
			if (!moved) {
				clearOptimisticValues();
				onDragEnd({changes: [], delta: 0, dragged, released});
				return;
			}

			onDragEnd({
				changes: groups.map(
					(group): EditorKeyframeChange => ({
						nodePathInfo: group.nodePathInfo,
						effectIndex: group.effectIndex,
						key: group.key,
						schema: group.schema,
						operation: {
							type: 'move',
							moves: getEditorKeyframeMoves(group.targets, lastDelta),
						},
					}),
				),
				delta: lastDelta,
				dragged,
				released,
			});
		},
	});
};
