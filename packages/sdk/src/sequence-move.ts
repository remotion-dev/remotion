import {stringifySequenceSubscriptionKey} from '@remotion/studio-shared';
import type {
	CanUpdateEffectPropsResponse,
	CanUpdateSequencePropSource,
	InteractivitySchema,
	PropStatuses,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import type {EditorOptimisticValuesSetOptions} from './editor-controller';
import {findEditorLayers} from './find-layers';
import {
	getKeyframedSequenceDragTargets,
	isKeyframeInSequenceSource,
	type TimelineSequenceEffectKeyframeDragTarget,
	type TimelineSequenceKeyframeDragTarget,
} from './get-keyframed-sequence-drag-targets';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {getTimelineSequenceTimingLimits} from './get-timeline-sequence-timing-limits';
import type {EditorKeyframeChange, EditorKeyframeOperation} from './keyframes';
import type {EditorOptimisticValue} from './optimistic-value';
import {
	getEditorSequenceSelectionKey,
	type EditorSelectionItem,
} from './selection';
import {
	getEditorSequenceMoveReason,
	type EditorSequenceMoveReason,
} from './sequence-actions';
import type {EditorSequencePropChange} from './sequence-props-change';
import {
	getParentClock,
	toCompositionDelta,
	toParentDelta,
	type ParentClock,
} from './timeline-drag-clock';

const snapThresholdInPixels = 10;

type SequenceMoveKeyframeChange = EditorKeyframeChange<
	Extract<EditorKeyframeOperation, {type: 'move'}>
> & {
	/**
	 * How much the `keyframeDisplayOffsetAdjustment` of the prop status changes.
	 * `null` unless the layer is nested in a moved one.
	 */
	readonly keyframeDisplayOffsetAdjustmentDelta: number | null;
};

/** Where a move ends for one position of the pointer. Plain data. */
export type EditorSequenceMoveResult = {
	/** The movement in composition frames, after snapping and limits. */
	readonly delta: number;
	/** The composition frame that a layer snapped to. */
	readonly snapFrame: number | null;
	/** The values to preview, for `controller.optimisticValues.set()`. */
	readonly optimisticValues: readonly EditorOptimisticValuesSetOptions[];
	readonly effectOptimisticValues: readonly (EditorOptimisticValuesSetOptions & {
		readonly effectIndex: number;
	})[];
	readonly propChanges: readonly (EditorSequencePropChange & {
		readonly type: 'static';
	})[];
	readonly keyframeChanges: readonly SequenceMoveKeyframeChange[];
	readonly effectKeyframeChanges: readonly (SequenceMoveKeyframeChange & {
		readonly effectIndex: number;
	})[];
};

export type EditorSequenceMove =
	| {
			readonly canMove: true;
			/** The source nodes whose `from` prop changes. */
			readonly nodePathInfos: readonly SequenceNodePathInfo[];
			readonly getResult: (options: {
				/** The requested movement in composition frames. */
				readonly delta: number;
				/** `null` turns snapping off. */
				readonly snapping: {
					/** The width of one composition frame on the timeline. */
					readonly pixelsPerFrame: number;
				} | null;
			}) => EditorSequenceMoveResult;
	  }
	| {
			readonly canMove: false;
			/** Why the layers cannot be moved. The application writes the text. */
			readonly reason: EditorSequenceMoveReason;
			/** The layer that cannot be moved. */
			readonly nodePathInfo: SequenceNodePathInfo;
	  };

type SourceStatus = {
	readonly props: Record<string, CanUpdateSequencePropSource>;
	readonly effects: CanUpdateEffectPropsResponse[];
	/** The schema of each effect. `null` if the effects are the mounted ones. */
	readonly effectSchemas: readonly InteractivitySchema[] | null;
};

type MoveTarget = {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly initialFrom: number;
	readonly initialTimelineStart: number;
	readonly parentClock: ParentClock;
	readonly minimumDelta: number;
	readonly maximumDelta: number;
	readonly keyframes: readonly {
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly sequenceKeyframes: readonly TimelineSequenceKeyframeDragTarget[];
		readonly effectKeyframes: readonly TimelineSequenceEffectKeyframeDragTarget[];
	}[];
};

const getMovedKeyframesValue = (
	{
		status,
		isDescendant,
		parentPlaybackRate,
	}: TimelineSequenceKeyframeDragTarget,
	delta: number,
): EditorOptimisticValue => {
	const adjustment = status.keyframeDisplayOffsetAdjustment;
	if (isDescendant && adjustment === null) {
		throw new Error(
			'Expected descendant keyframes to use an outer frame clock',
		);
	}

	// A nested layer moves with its parent. In the clock of the nested layer, its
	// keyframes have the same position for every delta.
	const offset =
		isDescendant && adjustment !== null
			? adjustment
			: delta * parentPlaybackRate;
	return {
		type: 'keyframed',
		status: {
			...status,
			keyframeDisplayOffsetAdjustment: isDescendant ? null : adjustment,
			keyframes: status.keyframes.map((keyframe) => ({
				...keyframe,
				frame: keyframe.frame + offset,
			})),
		},
	};
};

const getMovedKeyframesChange = (
	nodePathInfo: SequenceNodePathInfo,
	{
		fieldKey,
		schema,
		status,
		isDescendant,
		parentPlaybackRate,
	}: TimelineSequenceKeyframeDragTarget,
	delta: number,
): SequenceMoveKeyframeChange => ({
	nodePathInfo,
	key: fieldKey,
	schema,
	operation: {
		type: 'move',
		moves: status.keyframes.map(({frame}) => ({
			fromFrame: frame,
			toFrame: frame + delta * parentPlaybackRate,
		})),
	},
	keyframeDisplayOffsetAdjustmentDelta: isDescendant
		? -delta * parentPlaybackRate
		: null,
});

/**
 * Moves a layer, or all selected layers if it is one of them, to another time.
 * Call it when a drag starts, and `getResult()` for every position of the pointer.
 */
export const getEditorSequenceMove = ({
	layers,
	sequences,
	sequenceNodePaths,
	draggedNodePathInfo,
	selectedItems,
	compositionDurationInFrames,
	getSourceStatus,
	getMediaDurationInSeconds,
}: {
	readonly layers: readonly EditorLayer[];
	readonly sequences: readonly TSequence[];
	/** As passed to `controller.setSequenceNodePaths()`. `null` uses those of `layers`. */
	readonly sequenceNodePaths: Readonly<
		Record<string, SequencePropsSubscriptionKey>
	> | null;
	readonly draggedNodePathInfo: SequenceNodePathInfo;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly compositionDurationInFrames: number;
	/** How a layer is written in the source, as `getNodeProps()` from @remotion/codemods reports it. */
	readonly getSourceStatus: (options: {
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly sequence: TSequence;
		/** The names of all props that the layer has a control for. */
		readonly keys: string[];
		/** Whether the layer is nested in a moved one, and only its keyframes move. */
		readonly isNested: boolean;
	}) => SourceStatus | null;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}): EditorSequenceMove => {
	const draggedSelectionKey =
		getEditorSequenceSelectionKey(draggedNodePathInfo);
	const selectedSequenceItems = selectedItems.filter(
		(item): item is EditorSelectionItem & {type: 'sequence'} =>
			item.type === 'sequence',
	);
	const draggedItemIsSelected = selectedSequenceItems.some(
		(item) =>
			getEditorSequenceSelectionKey(item.nodePathInfo) === draggedSelectionKey,
	);

	if (
		draggedItemIsSelected &&
		selectedSequenceItems.length !== selectedItems.length
	) {
		return {
			canMove: false,
			reason: 'mixed-selection',
			nodePathInfo: draggedNodePathInfo,
		};
	}

	const requestedNodePathInfos =
		draggedItemIsSelected && selectedSequenceItems.length > 1
			? selectedSequenceItems.map((item) => item.nodePathInfo)
			: [draggedNodePathInfo];
	const sequencesById = new Map(
		sequences.map((sequence) => [sequence.id, sequence]),
	);
	const movedLayers: {
		readonly layer: EditorLayer;
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly sequence: TSequence;
	}[] = [];
	const foundLayers = findEditorLayers({
		layers,
		nodePathInfos: requestedNodePathInfos,
	});
	for (const [index, layer] of foundLayers.entries()) {
		const sequence = layer ? sequencesById.get(layer.sequence.id) : undefined;
		if (!layer?.nodePathInfo || !sequence) {
			return {
				canMove: false,
				reason: 'not-linked-to-source',
				nodePathInfo: requestedNodePathInfos[index],
			};
		}

		movedLayers.push({layer, nodePathInfo: layer.nodePathInfo, sequence});
	}

	const isInside = (
		sequence: TSequence,
		isContainer: (sequenceId: string) => boolean,
	) => {
		let parentId = sequence.parent;
		while (parentId !== null) {
			if (isContainer(parentId)) {
				return true;
			}

			parentId = sequencesById.get(parentId)?.parent ?? null;
		}

		return false;
	};

	const nodePathsByOverrideId =
		sequenceNodePaths ??
		Object.fromEntries(
			layers.flatMap(({sequence, nodePathInfo}) =>
				sequence.controls && nodePathInfo
					? [
							[
								sequence.controls.overrideId,
								nodePathInfo.sequenceSubscriptionKey,
							],
						]
					: [],
			),
		);
	const getNodePathInfo = (
		sequence: TSequence,
		nodePath: SequencePropsSubscriptionKey,
	): SequenceNodePathInfo => {
		const layer = layers.find((item) => item.sequence.id === sequence.id);
		if (layer?.nodePathInfo) {
			return layer.nodePathInfo;
		}

		// A sequence that has no row in the timeline.
		const key = stringifySequenceSubscriptionKey(nodePath);
		const instances = sequences.filter((candidate) => {
			const overrideId = candidate.controls?.overrideId;
			const candidatePath = overrideId
				? nodePathsByOverrideId[overrideId]
				: undefined;
			return (
				candidatePath !== undefined &&
				stringifySequenceSubscriptionKey(candidatePath) === key
			);
		});
		return {
			sequenceSubscriptionKey: {
				...nodePath,
				videoConfigValues: sequence.controls?.videoConfigValues ?? null,
			},
			auxiliaryKeys: [],
			index: instances.indexOf(sequence),
			numberOfSequencesWithThisNodePath: instances.length,
			supportsEffects: sequence.controls?.supportsEffects === true,
		};
	};

	const readSourceStatus = (
		nodePathInfo: SequenceNodePathInfo,
		sequence: TSequence,
		isNested: boolean,
	) =>
		getSourceStatus({
			nodePathInfo,
			sequence,
			keys: Object.keys(
				Internals.getFlatSchemaWithAllKeys(sequence.controls?.schema ?? {}),
			),
			isNested,
		});

	const movedSequenceIds = new Set(
		movedLayers.map(({sequence}) => sequence.id),
	);
	const targets = new Map<string, MoveTarget>();
	const includedKeyframeNodePaths = new Set<string>();

	for (const {layer, nodePathInfo, sequence} of movedLayers) {
		// Moves with the selected layer around it.
		if (isInside(sequence, (id) => movedSequenceIds.has(id))) {
			continue;
		}

		const nodePath = nodePathInfo.sequenceSubscriptionKey;
		const status = readSourceStatus(nodePathInfo, sequence, false);
		const reason = getEditorSequenceMoveReason({
			track: {sequence, nodePathInfo},
			propStatuses: status
				? Internals.evaluateSourcePropStatuses(
						status.props,
						nodePath.videoConfigValues,
					)
				: null,
		});
		if (reason !== null || status === null) {
			return {
				canMove: false,
				reason: reason ?? 'source-unknown',
				nodePathInfo,
			};
		}

		// Several layers can come from one source node. It is written once.
		const key = stringifySequenceSubscriptionKey(nodePath);
		if (targets.has(key)) {
			continue;
		}

		const toPropStatuses = (
			path: SequencePropsSubscriptionKey,
			{props, effects}: SourceStatus,
		): PropStatuses => ({
			[Internals.makeSequencePropsSubscriptionKey(path)]: {
				canUpdate: true,
				props,
				effects,
				durationDependentKeyframes: null,
			},
		});
		const keyframes = sequences.flatMap((candidate) => {
			const isNested = candidate.id !== sequence.id;
			if (isNested && !isInside(candidate, (id) => id === sequence.id)) {
				return [];
			}

			const overrideId = candidate.controls?.overrideId;
			const candidatePath = overrideId
				? nodePathsByOverrideId[overrideId]
				: undefined;
			if (
				candidatePath === undefined ||
				(isNested && !isKeyframeInSequenceSource(nodePath, candidatePath))
			) {
				return [];
			}

			const candidateKey = stringifySequenceSubscriptionKey(candidatePath);
			if (includedKeyframeNodePaths.has(candidateKey)) {
				return [];
			}

			includedKeyframeNodePaths.add(candidateKey);
			const candidateInfo = isNested
				? getNodePathInfo(candidate, candidatePath)
				: nodePathInfo;
			const candidateStatus = isNested
				? readSourceStatus(candidateInfo, candidate, true)
				: status;
			if (candidateStatus === null) {
				return [];
			}

			return [
				{
					nodePathInfo: candidateInfo,
					...getKeyframedSequenceDragTargets({
						nodePath: candidatePath,
						sequence: candidate,
						sequences,
						effects: (
							candidateStatus.effectSchemas ??
							candidate.effects.map(({schema}) => schema)
						).map((schema) => ({definition: {schema}})),
						propStatuses: toPropStatuses(candidatePath, candidateStatus),
						isDescendant: isNested,
					}),
				},
			];
		});
		const parentClock = getParentClock(layer, layer.cascadedStart);
		const limits = getTimelineSequenceTimingLimits({
			getMediaDurationInSeconds,
			propStatuses: toPropStatuses(nodePath, status),
			track: layer,
			tracks: layers,
			sequences,
			// `getResult()` applies the end of the composition. It allows a layer
			// to end after it, as long as one frame stays inside.
			timelineDurationInFrames: Infinity,
			movingSequenceIds: movedSequenceIds,
		});
		targets.set(key, {
			nodePathInfo,
			initialFrom: sequence.from,
			initialTimelineStart: layer.cascadedStart,
			parentClock,
			minimumDelta: Math.max(
				toCompositionDelta(parentClock, 1 - sequence.duration - sequence.from),
				Math.min(
					0,
					toCompositionDelta(parentClock, limits.minimumFrom - sequence.from),
				),
			),
			maximumDelta: Math.max(
				0,
				toCompositionDelta(parentClock, limits.maximumFrom - sequence.from),
			),
			keyframes,
		});
	}

	const moved = [...targets.values()];
	const keyframedNodes = moved.flatMap((target) => target.keyframes);

	return {
		canMove: true,
		nodePathInfos: moved.map((target) => target.nodePathInfo),
		getResult: ({delta: requestedDelta, snapping}) => {
			let snapDelta: number | null = null;
			let snapDistance = Infinity;
			if (snapping) {
				for (const {initialTimelineStart} of moved) {
					const distance = Math.abs(
						(initialTimelineStart + requestedDelta) * snapping.pixelsPerFrame,
					);
					if (distance <= snapThresholdInPixels && distance < snapDistance) {
						snapDelta = 0 - initialTimelineStart;
						snapDistance = distance;
					}
				}
			}

			// All layers move by the same delta, inside the limits of each of them.
			const minimumDelta = Math.max(
				...moved.map((target) =>
					Math.max(
						target.minimumDelta,
						target.initialFrom >= 0
							? toCompositionDelta(target.parentClock, -target.initialFrom)
							: -Infinity,
					),
				),
			);
			const maximumDelta = Math.min(
				...moved.map((target) =>
					Math.min(
						target.maximumDelta,
						compositionDurationInFrames - 1 - target.initialTimelineStart,
					),
				),
			);
			const delta = Math.max(
				minimumDelta,
				Math.min(maximumDelta, snapDelta ?? requestedDelta),
			);
			const positions = moved.map((target) => ({
				target,
				from: target.initialFrom + toParentDelta(target.parentClock, delta),
			}));

			return {
				delta,
				snapFrame:
					snapping &&
					moved.some((target) => target.initialTimelineStart + delta === 0)
						? 0
						: null,
				optimisticValues: positions.flatMap(({target, from}) => [
					{
						nodePathInfo: target.nodePathInfo,
						key: 'from',
						value: {type: 'static', value: from},
					},
					...target.keyframes.flatMap((node) =>
						node.sequenceKeyframes.map((keyframes) => ({
							nodePathInfo: node.nodePathInfo,
							key: keyframes.fieldKey,
							value: getMovedKeyframesValue(keyframes, delta),
						})),
					),
				]),
				effectOptimisticValues: keyframedNodes.flatMap((node) =>
					node.effectKeyframes.map((keyframes) => ({
						nodePathInfo: node.nodePathInfo,
						effectIndex: keyframes.effectIndex,
						key: keyframes.fieldKey,
						value: getMovedKeyframesValue(keyframes, delta),
					})),
				),
				propChanges: positions.flatMap(({target, from}) =>
					from === target.initialFrom
						? []
						: [
								{
									type: 'static',
									nodePathInfo: target.nodePathInfo,
									key: 'from',
									value: from,
									defaultValue: 0,
									schema: NoReactInternals.sequenceSchema,
								},
							],
				),
				keyframeChanges:
					delta === 0
						? []
						: keyframedNodes.flatMap((node) =>
								node.sequenceKeyframes.map((keyframes) =>
									getMovedKeyframesChange(node.nodePathInfo, keyframes, delta),
								),
							),
				effectKeyframeChanges:
					delta === 0
						? []
						: keyframedNodes.flatMap((node) =>
								node.effectKeyframes.map((keyframes) => ({
									...getMovedKeyframesChange(
										node.nodePathInfo,
										keyframes,
										delta,
									),
									effectIndex: keyframes.effectIndex,
								})),
							),
			};
		},
	};
};
