import {
	canMoveKeyframesWithoutCollisions,
	moveKeyframesInPropStatus,
} from '@remotion/studio-shared';
import type {CanUpdateSequencePropStatusKeyframed} from 'remotion';
import {
	getKeyframeAtDisplayFrameInRanges,
	getKeyframePlaybackRate,
	resolveKeyframeSourceFrame,
} from './keyframe-frames';
import {getKeyframeRanges} from './keyframe-ranges';
import type {EditorOptimisticValue} from './optimistic-value';

export type EditorKeyframeMove = {
	readonly fromFrame: number;
	readonly toFrame: number;
};

/** A keyframe that is moved along the timeline. */
export type EditorKeyframeMoveTarget = {
	readonly propStatus: CanUpdateSequencePropStatusKeyframed;
	/** The keyframe in composition frames. */
	readonly displayFrame: number;
	/** The keyframe in the clock of the interpolation. */
	readonly sourceFrame: number;
	readonly keyframePlaybackRate: number;
};

/** Keeps every moved keyframe inside the composition. */
export const getBoundedKeyframeDragDelta = ({
	delta,
	durationInFrames,
	targets,
}: {
	readonly delta: number;
	readonly durationInFrames: number;
	readonly targets: readonly {readonly displayFrame: number}[];
}) => {
	if (targets.length === 0 || durationInFrames <= 0) {
		return 0;
	}

	const minDelta = Math.max(...targets.map((target) => -target.displayFrame));
	const maxDelta = Math.min(
		...targets.map((target) => durationInFrames - 1 - target.displayFrame),
	);

	return Math.min(Math.max(delta, minDelta), maxDelta);
};

/** Converts a movement in composition frames into a move of the source keyframe. */
export const getEditorKeyframeMove = (
	target: EditorKeyframeMoveTarget,
	delta: number,
): EditorKeyframeMove => {
	const timing = getKeyframeRanges(target.propStatus);
	const toFrame = timing
		? (getKeyframeAtDisplayFrameInRanges(
				target.displayFrame + delta,
				timing(),
				target.propStatus,
			)?.frame ?? NaN)
		: resolveKeyframeSourceFrame(
				target.sourceFrame +
					delta *
						getKeyframePlaybackRate(
							target.propStatus,
							target.keyframePlaybackRate,
						),
				target.propStatus,
			);
	return {fromFrame: target.sourceFrame, toFrame};
};

export const getEditorKeyframeMoves = (
	targets: readonly EditorKeyframeMoveTarget[],
	delta: number,
): EditorKeyframeMove[] => {
	const moves = targets.map((target) => getEditorKeyframeMove(target, delta));
	if (moves.length < 2) {
		return moves;
	}

	const destinations = new Map<number, number>();
	return moves.filter(({fromFrame, toFrame}) => {
		if (destinations.get(fromFrame) === toFrame) {
			return false;
		}

		destinations.set(fromFrame, toFrame);
		return true;
	});
};

/**
 * Whether the keyframes of one prop can be moved by `delta` frames: every
 * moved keyframe exists and no two moved keyframes end up on the same frame.
 * A keyframe that is not moved and lies on a destination frame is replaced.
 */
export const canMoveEditorKeyframes = ({
	targets,
	delta,
}: {
	/** Keyframes of the same prop. */
	readonly targets: readonly EditorKeyframeMoveTarget[];
	readonly delta: number;
}): boolean => {
	const [first] = targets;
	if (!first) {
		return true;
	}

	const moves = getEditorKeyframeMoves(targets, delta);
	return (
		moves.every((move) => Number.isFinite(move.toFrame)) &&
		canMoveKeyframesWithoutCollisions({status: first.propStatus, moves})
	);
};

/** The keyframed status of a prop after moving some of its keyframes. */
export const getMovedEditorKeyframeStatus = ({
	targets,
	delta,
}: {
	/** Keyframes of the same prop. */
	readonly targets: readonly EditorKeyframeMoveTarget[];
	readonly delta: number;
}): CanUpdateSequencePropStatusKeyframed => {
	const [first] = targets;
	if (!first) {
		throw new Error('Expected a keyframe to move');
	}

	const moved = moveKeyframesInPropStatus({
		status: first.propStatus,
		moves: getEditorKeyframeMoves(targets, delta),
	});
	if (moved.status !== 'keyframed') {
		throw new Error('Expected keyframed status');
	}

	return moved;
};

/** Previews moved keyframes as an optimistic value. */
export const getMovedEditorKeyframeOptimisticValue = ({
	targets,
	delta,
}: {
	readonly targets: readonly EditorKeyframeMoveTarget[];
	readonly delta: number;
}): EditorOptimisticValue => {
	// The timing of a layer is a function, which cannot be sent to an isolated preview.
	const {keyframeRanges: _, ...status} = {
		keyframeRanges: null,
		...getMovedEditorKeyframeStatus({targets, delta}),
	};
	return {type: 'keyframed', status};
};
