import type {VideoConfigValues} from 'remotion';
import type {
	CanUpdateSequencePropsResponse,
	CanUpdateSequencePropStatus,
} from 'remotion';
import {getEasingIndexToRemove} from './optimistic-delete-keyframe';
import {updateSourcePropStatus} from './update-source-prop-status';

export type OptimisticKeyframeMove = {
	readonly fieldKey: string;
	readonly fromFrame: number;
	readonly toFrame: number;
};

const getMoveMap = (
	moves: readonly {fromFrame: number; toFrame: number}[],
): Map<number, number> | null => {
	const moveMap = new Map<number, number>();
	for (const move of moves) {
		if (move.fromFrame === move.toFrame) {
			continue;
		}

		if (moveMap.has(move.fromFrame)) {
			return null;
		}

		moveMap.set(move.fromFrame, move.toFrame);
	}

	return moveMap;
};

const getMovedKeyframes = ({
	status,
	moves,
}: {
	status: CanUpdateSequencePropStatus;
	moves: readonly {fromFrame: number; toFrame: number}[];
}): {
	keyframes: Extract<
		CanUpdateSequencePropStatus,
		{status: 'keyframed'}
	>['keyframes'];
	removedKeyframeIndexes: number[];
	sortedKeyframeIndexes: number[];
} | null => {
	if (status.status !== 'keyframed') {
		return null;
	}

	const moveMap = getMoveMap(moves);
	if (moveMap === null) {
		return null;
	}

	if (moveMap.size === 0) {
		return {
			keyframes: status.keyframes,
			removedKeyframeIndexes: [],
			sortedKeyframeIndexes: status.keyframes.map((_, index) => index),
		};
	}

	const frames = new Set(status.keyframes.map((keyframe) => keyframe.frame));
	for (const fromFrame of moveMap.keys()) {
		if (!frames.has(fromFrame)) {
			return null;
		}
	}

	const movedFromFrames = new Set(moveMap.keys());
	const movedToFrames = new Set(moveMap.values());
	const removedKeyframeIndexes: number[] = [];
	const nextKeyframes = status.keyframes.flatMap((keyframe, index) => {
		const movedFrame = moveMap.get(keyframe.frame);
		if (movedFrame !== undefined) {
			return [{...keyframe, frame: movedFrame}];
		}

		if (
			movedToFrames.has(keyframe.frame) &&
			!movedFromFrames.has(keyframe.frame)
		) {
			removedKeyframeIndexes.push(index);
			return [];
		}

		return [keyframe];
	});

	const nextFrames = new Set<number>();
	for (const keyframe of nextKeyframes) {
		if (nextFrames.has(keyframe.frame)) {
			return null;
		}

		nextFrames.add(keyframe.frame);
	}

	const sortedKeyframeIndexes = nextKeyframes
		.map((_, index) => index)
		.sort((a, b) => nextKeyframes[a].frame - nextKeyframes[b].frame);

	return {
		keyframes: sortedKeyframeIndexes.map((index) => nextKeyframes[index]),
		removedKeyframeIndexes,
		sortedKeyframeIndexes,
	};
};

const removeEasingForRemovedKeyframes = ({
	easing,
	keyframeCount,
	removedKeyframeIndexes,
}: {
	easing: Extract<CanUpdateSequencePropStatus, {status: 'keyframed'}>['easing'];
	keyframeCount: number;
	removedKeyframeIndexes: number[];
}) => {
	const nextEasing = [...easing];
	const sortedRemovedKeyframeIndexes = [...removedKeyframeIndexes].sort(
		(a, b) => b - a,
	);
	for (const [
		removalIndex,
		removedKeyframeIndex,
	] of sortedRemovedKeyframeIndexes.entries()) {
		if (nextEasing.length === 0) {
			break;
		}

		nextEasing.splice(
			getEasingIndexToRemove({
				removedKeyframeIndex,
				keyframeCountBeforeRemoval: keyframeCount - removalIndex,
			}),
			1,
		);
	}

	return nextEasing;
};

export const canMoveKeyframesWithoutCollisions = ({
	status,
	moves,
}: {
	status: CanUpdateSequencePropStatus;
	moves: readonly {fromFrame: number; toFrame: number}[];
}): boolean => {
	return getMovedKeyframes({status, moves}) !== null;
};

export const moveKeyframesInPropStatus = ({
	status,
	moves,
}: {
	status: CanUpdateSequencePropStatus;
	moves: readonly {fromFrame: number; toFrame: number}[];
}): CanUpdateSequencePropStatus => {
	if (status.status !== 'keyframed') {
		return status;
	}

	const moved = getMovedKeyframes({status, moves});
	if (
		moved === null ||
		(moved.removedKeyframeIndexes.length === 0 &&
			moved.keyframes === status.keyframes)
	) {
		return status;
	}

	const easing = removeEasingForRemovedKeyframes({
		easing: status.easing,
		keyframeCount: status.keyframes.length,
		removedKeyframeIndexes: moved.removedKeyframeIndexes,
	});

	const {sortedKeyframeIndexes} = moved;
	const keptSegmentIndexes = new Set(
		sortedKeyframeIndexes.filter(
			(keyframeIndex, sortedIndex) =>
				sortedKeyframeIndexes[sortedIndex + 1] === keyframeIndex + 1,
		),
	);
	const otherEasings = easing.filter(
		(_, segmentIndex) => !keptSegmentIndexes.has(segmentIndex),
	);
	const sortedEasing =
		easing.length === sortedKeyframeIndexes.length - 1
			? sortedKeyframeIndexes
					.slice(0, -1)
					.map((keyframeIndex) =>
						keptSegmentIndexes.has(keyframeIndex)
							? easing[keyframeIndex]
							: otherEasings.shift()!,
					)
			: easing;

	return {
		...status,
		keyframes: moved.keyframes,
		easing: sortedEasing,
	};
};

export const optimisticMoveSequenceKeyframes = ({
	previous,
	videoConfigValues,
	keyframes,
}: {
	previous: CanUpdateSequencePropsResponse;
	videoConfigValues: VideoConfigValues | null;
	keyframes: readonly OptimisticKeyframeMove[];
}): CanUpdateSequencePropsResponse => {
	if (!previous.canUpdate) {
		return previous;
	}

	const movesByField = new Map<string, OptimisticKeyframeMove[]>();
	for (const keyframe of keyframes) {
		const moves = movesByField.get(keyframe.fieldKey) ?? [];
		moves.push(keyframe);
		movesByField.set(keyframe.fieldKey, moves);
	}

	const props = {...previous.props};
	for (const [fieldKey, moves] of movesByField) {
		const status = props[fieldKey];
		if (!status) {
			continue;
		}

		props[fieldKey] = updateSourcePropStatus({
			source: status,
			videoConfigValues,
			update: (evaluatedStatus) =>
				moveKeyframesInPropStatus({status: evaluatedStatus, moves}),
		});
	}

	return {
		...previous,
		props,
	};
};

export const optimisticMoveEffectKeyframes = ({
	previous,
	videoConfigValues,
	keyframes,
}: {
	previous: CanUpdateSequencePropsResponse;
	videoConfigValues: VideoConfigValues | null;
	keyframes: readonly (OptimisticKeyframeMove & {effectIndex: number})[];
}): CanUpdateSequencePropsResponse => {
	if (!previous.canUpdate) {
		return previous;
	}

	const movesByEffect = new Map<number, OptimisticKeyframeMove[]>();
	for (const keyframe of keyframes) {
		const moves = movesByEffect.get(keyframe.effectIndex) ?? [];
		moves.push(keyframe);
		movesByEffect.set(keyframe.effectIndex, moves);
	}

	const effects = previous.effects.map((effect) => {
		if (!effect.canUpdate) {
			return effect;
		}

		const movesForEffect = movesByEffect.get(effect.effectIndex);
		if (!movesForEffect) {
			return effect;
		}

		const props = {...effect.props};
		const movesByField = new Map<string, OptimisticKeyframeMove[]>();
		for (const move of movesForEffect) {
			const moves = movesByField.get(move.fieldKey) ?? [];
			moves.push(move);
			movesByField.set(move.fieldKey, moves);
		}

		for (const [fieldKey, moves] of movesByField) {
			const status = props[fieldKey];
			if (!status) {
				continue;
			}

			props[fieldKey] = updateSourcePropStatus({
				source: status,
				videoConfigValues,
				update: (evaluatedStatus) =>
					moveKeyframesInPropStatus({status: evaluatedStatus, moves}),
			});
		}

		return {
			...effect,
			props,
		};
	});

	return {
		...previous,
		effects,
	};
};
