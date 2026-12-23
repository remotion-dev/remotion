import {EFFECT_CATALOG, type EffectCatalogItem} from '@remotion/studio-shared';
import type {
	EffectsSource,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {getEffectPickerConfig} from './effect-picker-config';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import type {EditorSelectionItem} from './selection';
import {timelineSequenceNodePathToKey} from './timeline-sequence-node-path-to-key';

/**
 * The effects that an application can offer, in the order of the Remotion
 * Studio picker. `effect.config` holds the props that the picker writes on
 * insertion.
 */
export const getEffectCatalog = (): readonly EffectCatalogItem[] =>
	EFFECT_CATALOG.map((item) => ({
		...item,
		effect: {...item.effect, config: getEffectPickerConfig(item)},
	}));

export type EffectAdditionReason =
	| 'not-linked-to-source'
	| 'audio'
	| 'marker'
	| 'transition'
	| 'effects-not-inline'
	| 'overridden-by-spread';

export type EffectAddition =
	| {readonly canAdd: true}
	| {
			readonly canAdd: false;
			/** Why no effect can be added. The application writes the text. */
			readonly reason: EffectAdditionReason;
	  };

/**
 * Whether an effect can be added to a layer. A layer whose
 * `nodePathInfo.supportsEffects` is `false` gets the effect on an
 * `<HtmlInCanvas>` wrapper.
 */
export const getEffectAddition = ({
	sequence,
	nodePathInfo,
	effectsSource,
}: {
	readonly sequence: TSequence;
	readonly nodePathInfo: SequenceNodePathInfo | null;
	/** `effectsSource` from `getNodeProps()`, or `null` if it is not known yet. */
	readonly effectsSource: EffectsSource | null;
}): EffectAddition => {
	if (nodePathInfo === null) {
		return {canAdd: false, reason: 'not-linked-to-source'};
	}

	if (sequence.type === 'audio') {
		return {canAdd: false, reason: 'audio'};
	}

	if (sequence.marker) {
		return {canAdd: false, reason: 'marker'};
	}

	if (sequence.timelineTrack?.role === 'transition') {
		return {canAdd: false, reason: 'transition'};
	}

	if (
		nodePathInfo.supportsEffects &&
		effectsSource !== null &&
		effectsSource !== 'editable'
	) {
		return {canAdd: false, reason: effectsSource};
	}

	return {canAdd: true};
};

export type TimelineEffectDeletionReason = 'nothing-selected' | 'not-editable';

export type TimelineEffectDeletion =
	| {
			readonly canDelete: true;
			/** Each effect once, grouped by layer, as `deleteEffects()` expects. */
			readonly effects: readonly {
				readonly sequenceSubscriptionKey: SequencePropsSubscriptionKey;
				readonly effectIndex: number;
			}[];
	  }
	| {
			readonly canDelete: false;
			/** Why nothing is deleted. The application writes the text. */
			readonly reason: TimelineEffectDeletionReason;
	  };

export type TimelineEffectDeletionOptions = {
	readonly selectedItems: readonly EditorSelectionItem[];
	/**
	 * The effects of a layer as the application shows them. `null` if the
	 * layer is not found, then its selected effects are left out.
	 * `canDelete` is `false` only for an effect that is known to be
	 * uneditable. An effect whose status is not known yet counts as `true`.
	 */
	readonly getEffects: (
		sequenceSubscriptionKey: SequencePropsSubscriptionKey,
	) => readonly {readonly canDelete: boolean}[] | null;
};

/**
 * The effects that the Delete key deletes. Selected effects that cannot be
 * deleted are left out, the others are still deleted.
 */
export const getTimelineEffectDeletion = ({
	selectedItems,
	getEffects,
}: TimelineEffectDeletionOptions): TimelineEffectDeletion => {
	const grouped = new Map<
		string,
		{
			sequenceSubscriptionKey: SequencePropsSubscriptionKey;
			effectIndices: number[];
		}
	>();
	let hasEffectsThatCannotBeDeleted = false;
	for (const item of selectedItems) {
		if (item.type !== 'sequence-effect' && item.type !== 'sequence-all-effects')
			continue;
		const {sequenceSubscriptionKey} = item.nodePathInfo;
		const effects = getEffects(sequenceSubscriptionKey);
		if (effects === null) continue;
		const selectedIndices =
			item.type === 'sequence-effect'
				? [item.i]
				: effects.map((_, index) => index);
		const effectIndices = selectedIndices.filter(
			(index) => effects[index]?.canDelete === true,
		);
		if (effectIndices.length < selectedIndices.length) {
			hasEffectsThatCannotBeDeleted = true;
		}

		if (effectIndices.length === 0) {
			continue;
		}

		const key = JSON.stringify([
			sequenceSubscriptionKey.absolutePath,
			sequenceSubscriptionKey.nodePath,
		]);
		const existing = grouped.get(key);
		grouped.set(key, {
			sequenceSubscriptionKey,
			effectIndices: [
				...new Set([...(existing?.effectIndices ?? []), ...effectIndices]),
			],
		});
	}

	if (grouped.size === 0) {
		return {
			canDelete: false,
			reason: hasEffectsThatCannotBeDeleted
				? 'not-editable'
				: 'nothing-selected',
		};
	}

	return {
		canDelete: true,
		effects: [...grouped.values()].flatMap(
			({sequenceSubscriptionKey, effectIndices}) =>
				effectIndices.map((effectIndex) => ({
					sequenceSubscriptionKey,
					effectIndex,
				})),
		),
	};
};

export type TimelineEffectDuplicationReason =
	| 'nothing-selected'
	| 'not-editable';

export type TimelineEffectDuplication =
	| {
			readonly canDuplicate: true;
			/**
			 * The selected effects that can be duplicated, in the order of the
			 * selection. `nodePathInfo` is the one of the selected effect.
			 */
			readonly effects: readonly {
				readonly nodePathInfo: SequenceNodePathInfo;
				readonly effectIndex: number;
			}[];
	  }
	| {
			readonly canDuplicate: false;
			/** Why nothing is duplicated. The application writes the text. */
			readonly reason: TimelineEffectDuplicationReason;
	  };

export type TimelineEffectDuplicationOptions = {
	readonly selectedItems: readonly EditorSelectionItem[];
	/**
	 * The effects of a layer as the application shows them. `null` if the
	 * layer is not found, then its selected effects are left out.
	 * `canDuplicate` is `false` only for an effect that is known to be
	 * uneditable. An effect whose status is not known yet counts as `true`.
	 */
	readonly getEffects: (
		sequenceSubscriptionKey: SequencePropsSubscriptionKey,
	) => readonly {readonly canDuplicate: boolean}[] | null;
};

/**
 * The effects that the Duplicate action copies. Only selected single effects
 * count. Selected effects that cannot be duplicated are left out, the others
 * are still duplicated.
 */
export const getTimelineEffectDuplication = ({
	selectedItems,
	getEffects,
}: TimelineEffectDuplicationOptions): TimelineEffectDuplication => {
	const selectedEffects = selectedItems.flatMap((item) =>
		item.type === 'sequence-effect' ? [item] : [],
	);
	if (selectedEffects.length === 0) {
		return {canDuplicate: false, reason: 'nothing-selected'};
	}

	let hasEffectsThatCannotBeDuplicated = false;
	const effects = selectedEffects.flatMap((item) => {
		const layerEffects = getEffects(item.nodePathInfo.sequenceSubscriptionKey);
		if (layerEffects === null) {
			return [];
		}

		if (layerEffects[item.i]?.canDuplicate !== true) {
			hasEffectsThatCannotBeDuplicated = true;
			return [];
		}

		return [{nodePathInfo: item.nodePathInfo, effectIndex: item.i}];
	});
	if (effects.length === 0) {
		return {
			canDuplicate: false,
			reason: hasEffectsThatCannotBeDuplicated
				? 'not-editable'
				: 'nothing-selected',
		};
	}

	return {canDuplicate: true, effects};
};

/**
 * The positions of the effects that move together when one effect is
 * dragged: the selected effects of its layer if it is one of them, otherwise
 * only the effect. `null` if one of them cannot be moved, then the drag is
 * refused as a whole.
 */
export const getTimelineEffectReorderSelection = ({
	draggedItem,
	selectedItems,
	effects,
}: {
	readonly draggedItem: Extract<EditorSelectionItem, {type: 'sequence-effect'}>;
	readonly selectedItems: readonly EditorSelectionItem[];
	/** The effects of the layer of `draggedItem` as the application shows them. */
	readonly effects: readonly {readonly canReorder: boolean}[];
}): readonly number[] | null => {
	const nodePathKey = timelineSequenceNodePathToKey(
		draggedItem.nodePathInfo.sequenceSubscriptionKey,
	);
	const selectedIndices = selectedItems.flatMap((item) =>
		item.type === 'sequence-effect' &&
		timelineSequenceNodePathToKey(item.nodePathInfo.sequenceSubscriptionKey) ===
			nodePathKey
			? [item.i]
			: [],
	);
	const effectIndices = selectedIndices.includes(draggedItem.i)
		? [...new Set(selectedIndices)].sort((a, b) => a - b)
		: [draggedItem.i];
	return effectIndices.every((index) => effects[index]?.canReorder === true)
		? effectIndices
		: null;
};
