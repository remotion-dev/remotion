import type {
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {getSelectedOutlineActiveSchema} from './active-schema';
import type {EditorOptimisticValuesSetOptions} from './editor-controller';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframeSourceFrame,
} from './keyframe-frames';
import type {EditorOptimisticValue} from './optimistic-value';
import type {
	EditorSequencePropChange,
	EditorSequencePropStatusResolver,
} from './sequence-props-change';
import {
	parseEditorTranslateWithUnits,
	serializeEditorTranslate,
} from './translate-value';

const editorTranslateFieldKey = 'style.translate';

/** Why a layer cannot be moved. The application writes the text. */
export type EditorCanvasLayerMoveReason =
	| 'not-linked-to-source'
	| 'no-translate-prop'
	| 'status-unknown'
	| 'computed'
	| 'unsupported-keyframes'
	| 'not-in-pixels';

type EditorCanvasLayerMoveStart = {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly schema: InteractivitySchema;
	/** The position before the move, in composition pixels. */
	readonly x: number;
	readonly y: number;
	readonly z: number | null;
	readonly source:
		| {
				readonly type: 'static';
				readonly value: unknown;
				readonly defaultValue: string | null;
		  }
		| {
				readonly type: 'keyframed';
				readonly status: CanUpdateSequencePropStatusKeyframed;
				/** In the frame clock of the interpolation. */
				readonly frame: number;
		  };
};

/** The start of a move. It can be sent to another document. */
export type EditorCanvasLayerMove = {
	/** One entry per source node that moves. */
	readonly layers: readonly EditorCanvasLayerMoveStart[];
	/**
	 * One entry per layer that was passed, in the same order: why it cannot be
	 * moved, or `null` if it moves.
	 */
	readonly reasons: readonly (EditorCanvasLayerMoveReason | null)[];
};

/**
 * Which layers can be moved by changing `style.translate`, and from where.
 * Call it once when a move starts.
 */
export const getEditorCanvasLayerMove = ({
	layers,
	frame,
	getSequencePropStatuses,
	getOptimisticValues,
}: {
	readonly layers: readonly (Pick<
		EditorLayer,
		'nodePathInfo' | 'keyframeDisplayOffset' | 'keyframePlaybackRate'
	> & {readonly sequence: Pick<TSequence, 'controls'>})[];
	/** The frame of the composition at which the layers are moved. */
	readonly frame: number;
	/** `null` if the source is not known. Every move is then a static change. */
	readonly getSequencePropStatuses: EditorSequencePropStatusResolver | null;
	/** The optimistic values that are currently shown, or `null`. */
	readonly getOptimisticValues:
		| ((
				nodePathInfo: SequenceNodePathInfo,
		  ) => Record<string, EditorOptimisticValue>)
		| null;
}): EditorCanvasLayerMove => {
	const moved: EditorCanvasLayerMoveStart[] = [];
	// Instances of one source node share a value, so only the first one is moved.
	const reasonsBySource = new Map<string, EditorCanvasLayerMoveReason | null>();

	const getReason = ({
		sequence: {controls},
		nodePathInfo,
		keyframeDisplayOffset,
		keyframePlaybackRate,
	}: (typeof layers)[number]): EditorCanvasLayerMoveReason | null => {
		if (nodePathInfo === null || controls === null) {
			return 'not-linked-to-source';
		}

		const sourcePropStatuses =
			getSequencePropStatuses?.(nodePathInfo, [editorTranslateFieldKey]) ??
			null;
		const propStatuses =
			sourcePropStatuses === null
				? undefined
				: Internals.evaluateSourcePropStatuses(
						sourcePropStatuses,
						controls.videoConfigValues,
					);
		const optimisticValues = getOptimisticValues?.(nodePathInfo) ?? {};
		const runtimeValues = controls.runtimeValues.getSnapshot();
		// Optimistic values can switch enum variants, which decides whether translate is active.
		const field = getSelectedOutlineActiveSchema({
			schema: controls.schema,
			currentRuntimeValueDotNotation: runtimeValues,
			dragOverrides: optimisticValues,
			propStatus: propStatuses,
			frame: (frame - keyframeDisplayOffset) * keyframePlaybackRate,
		})[editorTranslateFieldKey];
		if (field?.type !== 'translate') {
			return 'no-translate-prop';
		}

		const propStatus: CanUpdateSequencePropStatus | null =
			propStatuses?.[editorTranslateFieldKey] ?? null;
		if (propStatus === null && getSequencePropStatuses !== null) {
			return 'status-unknown';
		}

		if (propStatus?.status === 'computed') {
			return 'computed';
		}

		if (
			propStatus?.status === 'keyframed' &&
			propStatus.interpolationFunction !== 'interpolate'
		) {
			return 'unsupported-keyframes';
		}

		const sourceKey = Internals.makeSequencePropsSubscriptionKey(
			nodePathInfo.sequenceSubscriptionKey,
		);
		const reasonOfFirstInstance = reasonsBySource.get(sourceKey);
		if (reasonOfFirstInstance !== undefined) {
			return reasonOfFirstInstance;
		}

		const sourceFrame = getKeyframeSourceFrame({
			displayFrame: frame,
			keyframeDisplayOffset: getKeyframeDisplayOffset({
				propStatus,
				keyframeDisplayOffset,
				keyframePlaybackRate,
			}),
			keyframePlaybackRate,
			propStatus,
		});
		const optimisticValue = optimisticValues[editorTranslateFieldKey];
		let value: unknown;
		if (propStatus === null) {
			const resolved = Internals.resolveDragOverrideValue({
				dragOverrideValue: optimisticValue,
				frame: sourceFrame,
			});
			value =
				resolved.type === 'resolved'
					? resolved.value
					: (runtimeValues[editorTranslateFieldKey] ?? field.default);
		} else {
			value = Internals.getEffectiveVisualModeValue({
				propStatus,
				dragOverrideValue: optimisticValue,
				defaultValue: field.default,
				frame: getKeyframeLocalFrame(sourceFrame, propStatus),
				shouldResortToDefaultValueIfUndefined: true,
			});
		}

		const parsed = parseEditorTranslateWithUnits(String(value ?? '0px 0px'));
		if (parsed === null || parsed[0].unit !== 'px' || parsed[1].unit !== 'px') {
			reasonsBySource.set(sourceKey, 'not-in-pixels');
			return 'not-in-pixels';
		}

		reasonsBySource.set(sourceKey, null);
		moved.push({
			nodePathInfo,
			schema: controls.schema,
			x: parsed[0].value,
			y: parsed[1].value,
			z: parsed[2]?.value ?? null,
			source:
				propStatus?.status === 'keyframed'
					? {type: 'keyframed', status: propStatus, frame: sourceFrame}
					: {
							type: 'static',
							value:
								propStatus === null
									? runtimeValues[editorTranslateFieldKey]
									: propStatus.codeValue,
							defaultValue: field.default ?? null,
						},
		});
		return null;
	};

	const reasons = layers.map(getReason);
	return {layers: moved, reasons};
};

/**
 * The result of moving the layers by a distance: the changes to write into the
 * source, and the values that show them on the canvas before that.
 */
export const getEditorCanvasLayerMoveChanges = ({
	move,
	deltaX,
	deltaY,
}: {
	readonly move: EditorCanvasLayerMove;
	/** The distance from the start of the move, in composition pixels. */
	readonly deltaX: number;
	readonly deltaY: number;
}): {
	/** Only the layers whose value differs from the source. */
	readonly changes: readonly EditorSequencePropChange[];
	/** One value per moved source node, for `controller.optimisticValues.set()`. */
	readonly optimisticValues: readonly EditorOptimisticValuesSetOptions[];
} => {
	const changes: EditorSequencePropChange[] = [];
	const optimisticValues: EditorOptimisticValuesSetOptions[] = [];

	for (const {nodePathInfo, schema, x, y, z, source} of move.layers) {
		const value = serializeEditorTranslate({
			translate: [x + deltaX, y + deltaY, z],
		});
		const base = {nodePathInfo, key: editorTranslateFieldKey};
		if (source.type === 'keyframed') {
			optimisticValues.push({
				...base,
				value: Internals.makeKeyframedDragOverride({
					status: source.status,
					frame: source.frame,
					value,
				}),
			});
			if (value !== serializeEditorTranslate({translate: [x, y, z]})) {
				changes.push({
					...base,
					type: 'keyframe',
					value,
					schema,
					frame: source.frame,
				});
			}

			continue;
		}

		optimisticValues.push({
			...base,
			value: Internals.makeStaticDragOverride(value),
		});
		const isUnsetDefault =
			source.value === undefined && value === source.defaultValue;
		if (value !== source.value && !isUnsetDefault) {
			changes.push({
				...base,
				type: 'static',
				value,
				schema,
				defaultValue: source.defaultValue,
			});
		}
	}

	return {changes, optimisticValues};
};

/**
 * How far an arrow key moves layers: one composition pixel, ten with Shift.
 * `null` for every other key.
 */
export const getEditorCanvasNudgeDelta = ({
	key,
	shiftKey,
}: {
	/** The `key` of the `KeyboardEvent`. */
	readonly key: string;
	readonly shiftKey: boolean;
}): {readonly deltaX: number; readonly deltaY: number} | null => {
	const distance = shiftKey ? 10 : 1;
	switch (key) {
		case 'ArrowLeft':
			return {deltaX: -distance, deltaY: 0};
		case 'ArrowRight':
			return {deltaX: distance, deltaY: 0};
		case 'ArrowUp':
			return {deltaX: 0, deltaY: -distance};
		case 'ArrowDown':
			return {deltaX: 0, deltaY: distance};
		default:
			return null;
	}
};
