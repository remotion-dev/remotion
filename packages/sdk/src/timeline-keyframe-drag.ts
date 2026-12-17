import {moveKeyframesInPropStatus} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropStatusKeyframed,
	DragOverrideValue,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
} from 'remotion';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {
	canMoveEditorKeyframes,
	getEditorKeyframeMove,
	getEditorKeyframeMoves,
} from './keyframe-move';
import type {
	EditorSelectionInteraction,
	EditorSelectionItem,
} from './selection';
import {getEditorNodePathInfoKey} from './selection';

export type TimelineDraggedKeyframe = {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly frame: number;
};

type TimelineKeyframeDragTargetBase = {
	readonly displayFrame: number;
	readonly fieldKey: string;
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly propStatus: CanUpdateSequencePropStatusKeyframed;
	readonly schema: InteractivitySchema;
	readonly sourceFrame: number;
	readonly keyframePlaybackRate: number;
};

export type TimelineKeyframeDragTarget =
	| (TimelineKeyframeDragTargetBase & {
			readonly type: 'sequence';
	  })
	| (TimelineKeyframeDragTargetBase & {
			readonly type: 'effect';
			readonly effectIndex: number;
	  });

type TimelineKeyframeSelection = EditorSelectionItem & {type: 'keyframe'};

type TimelineEasingSelection = Extract<EditorSelectionItem, {type: 'easing'}>;

export const getTimelineKeyframeDragKey = ({
	nodePathInfo,
	frame,
}: TimelineDraggedKeyframe): string => {
	return `${getEditorNodePathInfoKey(nodePathInfo)}.keyframe.${frame}`;
};

const isKeyframeSelection = (
	selection: EditorSelectionItem,
): selection is TimelineKeyframeSelection => selection.type === 'keyframe';

const isEasingSelection = (
	selection: EditorSelectionItem,
): selection is TimelineEasingSelection => selection.type === 'easing';

const keyframesForEasing = (
	easing: TimelineEasingSelection,
): TimelineKeyframeSelection[] => [
	{
		type: 'keyframe',
		nodePathInfo: easing.nodePathInfo,
		frame: easing.fromFrame,
	},
	{
		type: 'keyframe',
		nodePathInfo: easing.nodePathInfo,
		frame: easing.toFrame,
	},
];

const deduplicateKeyframeSelections = (
	keyframes: readonly TimelineKeyframeSelection[],
) => {
	const seen = new Set<string>();
	return keyframes.filter((keyframe) => {
		const key = JSON.stringify({
			nodePathInfo: keyframe.nodePathInfo,
			frame: keyframe.frame,
		});
		if (seen.has(key)) {
			return false;
		}

		seen.add(key);
		return true;
	});
};

export const getKeyframesForTimelineKeyframeDrag = ({
	currentSelections,
	selectionItem,
	shouldDragExistingSelection,
}: {
	readonly currentSelections: readonly EditorSelectionItem[];
	readonly selectionItem: TimelineKeyframeSelection;
	readonly shouldDragExistingSelection: boolean;
}): TimelineKeyframeSelection[] => {
	const selectedKeyframes = currentSelections.filter(isKeyframeSelection);
	return shouldDragExistingSelection && selectedKeyframes.length > 0
		? selectedKeyframes
		: [selectionItem];
};

export const getKeyframesForTimelineEasingDrag = ({
	currentSelections,
	interaction,
	selectionItem,
	selected,
}: {
	readonly currentSelections: readonly EditorSelectionItem[];
	readonly interaction: EditorSelectionInteraction;
	readonly selectionItem: TimelineEasingSelection;
	readonly selected: boolean;
}): TimelineKeyframeSelection[] => {
	if (interaction.mode !== 'replace') {
		return keyframesForEasing(selectionItem);
	}

	const selectedKeyframes = currentSelections.filter(isKeyframeSelection);
	if (selectedKeyframes.length > 0) {
		return selectedKeyframes;
	}

	if (!selected) {
		return keyframesForEasing(selectionItem);
	}

	const selectedEasings = currentSelections.filter(isEasingSelection);
	return deduplicateKeyframeSelections(
		(selectedEasings.length > 0 ? selectedEasings : [selectionItem]).flatMap(
			keyframesForEasing,
		),
	);
};

export const getTimelineSelectionsAfterKeyframeDrag = ({
	delta,
	selections,
	shouldDragExistingSelection,
	targets,
}: {
	readonly delta: number;
	readonly selections: readonly EditorSelectionItem[];
	readonly shouldDragExistingSelection: boolean;
	readonly targets: readonly TimelineKeyframeDragTarget[];
}): readonly EditorSelectionItem[] =>
	shouldDragExistingSelection
		? targets.map((target) => ({
				type: 'keyframe',
				nodePathInfo: target.nodePathInfo,
				frame: target.displayFrame + delta,
			}))
		: selections;

export const getTimelineSelectionsAfterEasingKeyframeDrag = ({
	delta,
	selections,
	targets,
}: {
	readonly delta: number;
	readonly selections: readonly EditorSelectionItem[];
	readonly targets: readonly TimelineDraggedKeyframe[];
}): EditorSelectionItem[] => {
	const movedFrames = new Map(
		targets.map((target) => [
			getTimelineKeyframeDragKey(target),
			target.frame + delta,
		]),
	);

	return selections.map((selection) => {
		if (selection.type === 'keyframe') {
			const movedFrame = movedFrames.get(
				getTimelineKeyframeDragKey({
					nodePathInfo: selection.nodePathInfo,
					frame: selection.frame,
				}),
			);

			return movedFrame === undefined
				? selection
				: {
						...selection,
						frame: movedFrame,
					};
		}

		if (selection.type === 'easing') {
			const movedFromFrame =
				movedFrames.get(
					getTimelineKeyframeDragKey({
						nodePathInfo: selection.nodePathInfo,
						frame: selection.fromFrame,
					}),
				) ?? selection.fromFrame;
			const movedToFrame =
				movedFrames.get(
					getTimelineKeyframeDragKey({
						nodePathInfo: selection.nodePathInfo,
						frame: selection.toFrame,
					}),
				) ?? selection.toFrame;

			return movedFromFrame === selection.fromFrame &&
				movedToFrame === selection.toFrame
				? selection
				: {
						...selection,
						fromFrame: movedFromFrame,
						toFrame: movedToFrame,
					};
		}

		return selection;
	});
};

const getTargetGroupKey = (target: TimelineKeyframeDragTarget) => {
	return JSON.stringify({
		type: target.type,
		nodePath: target.nodePath,
		effectIndex: target.type === 'effect' ? target.effectIndex : null,
		fieldKey: target.fieldKey,
	});
};

const groupTargets = (targets: readonly TimelineKeyframeDragTarget[]) => {
	const groups = new Map<string, TimelineKeyframeDragTarget[]>();
	for (const target of targets) {
		const key = getTargetGroupKey(target);
		const group = groups.get(key) ?? [];
		group.push(target);
		groups.set(key, group);
	}

	return [...groups.values()];
};

export const canMoveTimelineKeyframeDragTargets = ({
	targets,
	delta,
}: {
	readonly targets: readonly TimelineKeyframeDragTarget[];
	readonly delta: number;
}) =>
	groupTargets(targets).every((group) =>
		canMoveEditorKeyframes({targets: group, delta}),
	);

export const getTimelineKeyframeDragOverrides = ({
	delta,
	targets,
}: {
	readonly delta: number;
	readonly targets: readonly TimelineKeyframeDragTarget[];
}) => {
	const sequenceUpdates: {
		nodePath: SequencePropsSubscriptionKey;
		key: string;
		value: DragOverrideValue;
	}[] = [];
	const effectUpdates: {
		nodePath: SequencePropsSubscriptionKey;
		effectIndex: number;
		key: string;
		value: DragOverrideValue;
	}[] = [];
	for (const group of groupTargets(targets)) {
		const [first] = group;
		if (!first) continue;
		const status = moveKeyframesInPropStatus({
			status: first.propStatus,
			moves: getEditorKeyframeMoves(group, delta),
		});
		if (status.status !== 'keyframed') continue;
		const value = {type: 'keyframed' as const, status};
		if (first.type === 'sequence')
			sequenceUpdates.push({
				nodePath: first.nodePath,
				key: first.fieldKey,
				value,
			});
		else
			effectUpdates.push({
				nodePath: first.nodePath,
				effectIndex: first.effectIndex,
				key: first.fieldKey,
				value,
			});
	}

	return {sequenceUpdates, effectUpdates};
};

export const getTimelineKeyframeDragMoves = ({
	delta,
	targets,
}: {
	readonly delta: number;
	readonly targets: readonly TimelineKeyframeDragTarget[];
}) => {
	const currentTargets = targets.filter(
		(target, index, all) =>
			all.findIndex(
				(candidate) =>
					getTargetGroupKey(candidate) === getTargetGroupKey(target) &&
					candidate.sourceFrame === target.sourceFrame,
			) === index,
	);
	return {
		sequenceKeyframes: currentTargets
			.filter(
				(target): target is TimelineKeyframeDragTarget & {type: 'sequence'} =>
					target.type === 'sequence',
			)
			.map((target) => ({
				fileName: target.fileName,
				nodePath: target.nodePath,
				fieldKey: target.fieldKey,
				...getEditorKeyframeMove(target, delta),
				schema: target.schema,
			})),
		effectKeyframes: currentTargets
			.filter(
				(target): target is TimelineKeyframeDragTarget & {type: 'effect'} =>
					target.type === 'effect',
			)
			.map((target) => ({
				fileName: target.fileName,
				nodePath: target.nodePath,
				effectIndex: target.effectIndex,
				fieldKey: target.fieldKey,
				...getEditorKeyframeMove(target, delta),
				schema: target.schema,
			})),
	};
};

export const getFrameDelta = ({
	clientXDelta,
	durationInFrames,
	timelineContentWidth,
}: {
	readonly clientXDelta: number;
	readonly durationInFrames: number;
	readonly timelineContentWidth: number;
}) => {
	if (timelineContentWidth <= 0) {
		return 0;
	}

	return Math.round((clientXDelta / timelineContentWidth) * durationInFrames);
};
