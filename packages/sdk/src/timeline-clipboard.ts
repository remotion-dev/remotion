import {
	parseEasingClipboardDataResult,
	parseEffectClipboardDataResult,
	parseEffectPropClipboardDataResult,
	parseKeyframeClipboardDataResult,
	parseSequencePropClipboardDataResult,
	type EffectClipboardParam,
	type EffectClipboardSnapshot,
} from '@remotion/studio-shared';
import type {InteractivitySchema} from 'remotion';
import {
	isAnyClipboardSourceUnknown,
	type ClipboardSource,
} from './clipboard-source-status';
import {getEasingClipboardData, getEasingPaste} from './easing-clipboard';
import {
	getEffectPropClipboardData,
	getEffectPropPaste,
} from './effect-prop-clipboard';
import {
	getClipboardLabel,
	getEffectsClipboardData,
	getEffectsClipboardEnvelopeFromSelections,
	getEffectsPaste,
	makeEffectsClipboardHtml,
	parseEffectsClipboardHtml,
} from './effects-clipboard';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {
	getKeyframeClipboardData,
	getKeyframesPaste,
} from './keyframe-clipboard';
import type {
	EditorKeyframeChange,
	EditorKeyframeEasing,
	EditorKeyframeOperation,
} from './keyframes';
import type {EditorPropUpdate} from './prop-edit';
import type {EditorSelectionItem} from './selection';
import {
	getLayerPropPaste,
	getSequencePropClipboardData,
} from './sequence-prop-clipboard';
import {withCurrentSourceKeys} from './with-current-source-keys';

type KeyframedParam = Extract<EffectClipboardParam, {type: 'keyframed'}>;

export type TimelineCopyReason =
	| 'nothing-selected'
	| 'mixed-selection'
	| 'multiple-selected'
	| 'source-unknown'
	| 'not-copyable'
	| 'unsupported-import'
	| 'not-continuous'
	| 'segment-not-found';

export type TimelineCopy =
	| {
			readonly canCopy: true;
			readonly type: 'keyframes' | 'easing';
			/** The plain text for the clipboard. Its format is not public. */
			readonly text: string;
	  }
	| {
			readonly canCopy: true;
			readonly type: 'effects';
			/** The plain text for the clipboard. Its format is not public. */
			readonly text: string;
			readonly effectCount: number;
	  }
	| {
			readonly canCopy: true;
			readonly type: 'effect-prop' | 'layer-prop';
			/** The plain text for the clipboard. Its format is not public. */
			readonly text: string;
	  }
	| {
			readonly canCopy: false;
			readonly type: 'keyframes';
			/** Why nothing is copied. The application writes the text. */
			readonly reason: Extract<
				TimelineCopyReason,
				'mixed-selection' | 'source-unknown' | 'not-continuous'
			>;
	  }
	| {
			readonly canCopy: false;
			readonly type: 'easing';
			/** Why nothing is copied. The application writes the text. */
			readonly reason: Extract<
				TimelineCopyReason,
				| 'multiple-selected'
				| 'source-unknown'
				| 'not-copyable'
				| 'segment-not-found'
			>;
	  }
	| {
			readonly canCopy: false;
			readonly type: 'effects';
			/** Why nothing is copied. The application writes the text. */
			readonly reason: Extract<
				TimelineCopyReason,
				| 'mixed-selection'
				| 'source-unknown'
				| 'not-copyable'
				| 'unsupported-import'
			>;
	  }
	| {
			readonly canCopy: false;
			readonly type: 'effect-prop' | 'layer-prop';
			/** Why nothing is copied. The application writes the text. */
			readonly reason: Extract<
				TimelineCopyReason,
				'multiple-selected' | 'source-unknown' | 'not-copyable'
			>;
	  }
	| {
			readonly canCopy: false;
			/** The selection contains nothing that can be copied. */
			readonly type: null;
			readonly reason: 'nothing-selected';
	  };

export type TimelineCutReason = Exclude<
	TimelineCopyReason,
	'multiple-selected' | 'not-continuous' | 'segment-not-found'
>;

export type TimelineCut =
	| {
			readonly canCut: true;
			/** The plain text for the clipboard. */
			readonly text: string;
			/** The HTML for the clipboard. Its format is not public. */
			readonly html: string;
			/**
			 * The items to delete with `getTimelineDeletion()`, after the clipboard
			 * was written.
			 */
			readonly selectedItems: readonly EditorSelectionItem[];
	  }
	| {
			readonly canCut: false;
			/** Why nothing is cut. The application writes the text. */
			readonly reason: TimelineCutReason;
	  };

export type TimelinePasteReason =
	| 'nothing-to-paste'
	| 'unsupported-version'
	| 'nothing-selected'
	| 'multiple-layers'
	| 'multiple-props'
	| 'effects-not-supported'
	| 'different-effect'
	| 'different-prop'
	| 'source-unknown'
	| 'not-editable'
	| 'incompatible'
	| 'segment-not-found';

export type TimelinePaste =
	| {
			readonly canPaste: true;
			readonly type: 'keyframes';
			/**
			 * The changes of one prop. More than one if the playback of the layer
			 * repeats or pauses between the keyframes. Save them as one undoable edit.
			 */
			readonly changes: readonly (Omit<EditorKeyframeChange, 'operation'> & {
				/** For `updateNodeKeyframes()` or `updateEffectKeyframes()` from @remotion/codemods. */
				readonly operation: {
					readonly type: 'paste';
					/** Whether the keyframes are written into a frame callback. */
					readonly isCallback: boolean;
					/** The frames in the clock of the prop, `null` if the codemod converts them. */
					readonly callbackFrames: readonly number[] | null;
					/** The keyframes, positioned in composition frames. */
					readonly keyframes: {displayFrame: number; value: unknown}[];
					readonly keyframeDisplayOffset: number;
					readonly keyframePlaybackRate: number;
					/** The easings between the keyframes. */
					readonly easing: EditorKeyframeEasing[];
				};
			})[];
	  }
	| {
			readonly canPaste: true;
			readonly type: 'easing';
			/** One change for each easing. Save them as one undoable edit. */
			readonly changes: readonly EditorKeyframeChange<
				Extract<EditorKeyframeOperation, {type: 'easing'}>
			>[];
	  }
	| {
			readonly canPaste: true;
			readonly type: 'effects';
			readonly nodePathInfo: SequenceNodePathInfo;
			/** For `pasteEffects()` from @remotion/codemods, like `mode` and `insertAtIndices`. */
			readonly effects: readonly EffectClipboardSnapshot[];
			readonly mode: 'append' | 'replace';
			/** Where effects return to that were cut from this layer. */
			readonly insertAtIndices: readonly number[] | null;
	  }
	| {
			readonly canPaste: true;
			readonly type: 'layer-prop';
			/** One change for each JSX element. Save them as one undoable edit. */
			readonly changes: readonly {
				readonly nodePathInfo: SequenceNodePathInfo;
				/** The interactivity schema of the element, for the codemods. */
				readonly schema: InteractivitySchema;
				/** For `updateNodeProps()` from @remotion/codemods. */
				readonly update: EditorPropUpdate & {
					/** The keyframes. `null` if `value` is pasted. */
					readonly clipboardParam: KeyframedParam | null;
				};
			}[];
	  }
	| {
			readonly canPaste: true;
			readonly type: 'effect-prop';
			/** One change for each effect. Save them as one undoable edit. */
			readonly changes: readonly {
				readonly nodePathInfo: SequenceNodePathInfo;
				readonly effectIndex: number;
				/** The interactivity schema of the effect, for the codemods. */
				readonly schema: InteractivitySchema;
				/** For `updateEffectProps()` from @remotion/codemods. */
				readonly update: Pick<EditorPropUpdate, 'key' | 'defaultValue'> &
					(
						| Pick<EditorPropUpdate, 'value'>
						| {
								/** The keyframes. */
								readonly effectParam: KeyframedParam;
						  }
					);
			}[];
	  }
	| {
			readonly canPaste: false;
			readonly type: 'keyframes';
			/** Why nothing is pasted. The application writes the text. */
			readonly reason: Extract<
				TimelinePasteReason,
				| 'unsupported-version'
				| 'nothing-selected'
				| 'multiple-props'
				| 'source-unknown'
				| 'not-editable'
				| 'incompatible'
			>;
	  }
	| {
			readonly canPaste: false;
			readonly type: 'easing';
			/** Why nothing is pasted. The application writes the text. */
			readonly reason: Extract<
				TimelinePasteReason,
				| 'unsupported-version'
				| 'nothing-selected'
				| 'source-unknown'
				| 'not-editable'
				| 'segment-not-found'
			>;
	  }
	| {
			readonly canPaste: false;
			readonly type: 'effects';
			/** Why nothing is pasted. The application writes the text. */
			readonly reason: Extract<
				TimelinePasteReason,
				| 'unsupported-version'
				| 'nothing-selected'
				| 'multiple-layers'
				| 'effects-not-supported'
			>;
	  }
	| {
			readonly canPaste: false;
			readonly type: 'layer-prop';
			/** Why nothing is pasted. The application writes the text. */
			readonly reason: Extract<
				TimelinePasteReason,
				| 'unsupported-version'
				| 'nothing-selected'
				| 'different-prop'
				| 'source-unknown'
				| 'not-editable'
				| 'incompatible'
			>;
	  }
	| {
			readonly canPaste: false;
			readonly type: 'effect-prop';
			/** Why nothing is pasted. The application writes the text. */
			readonly reason: Extract<
				TimelinePasteReason,
				| 'unsupported-version'
				| 'nothing-selected'
				| 'effects-not-supported'
				| 'different-effect'
				| 'different-prop'
				| 'source-unknown'
				| 'not-editable'
				| 'incompatible'
			>;
	  }
	| {
			readonly canPaste: false;
			/** The clipboard contains nothing that this function can paste. */
			readonly type: null;
			readonly reason: 'nothing-to-paste';
	  };

/** What the Copy shortcut writes to the clipboard. */
export const getTimelineCopy = ({
	selectedItems: selection,
	...source
}: ClipboardSource & {
	readonly selectedItems: readonly EditorSelectionItem[];
}): TimelineCopy => {
	const selectedItems = withCurrentSourceKeys(selection, source.layers);
	if (selectedItems.some((item) => item.type === 'keyframe')) {
		if (
			selectedItems.some(
				(item) => item.type !== 'keyframe' && item.type !== 'easing',
			)
		) {
			return {canCopy: false, type: 'keyframes', reason: 'mixed-selection'};
		}

		const payload = getKeyframeClipboardData(source, selectedItems);
		return payload === null
			? {
					canCopy: false,
					type: 'keyframes',
					reason: isAnyClipboardSourceUnknown(source, selectedItems)
						? 'source-unknown'
						: 'not-continuous',
				}
			: {canCopy: true, type: 'keyframes', text: JSON.stringify(payload)};
	}

	const easing = selectedItems.find((item) => item.type === 'easing');
	if (easing) {
		const payload =
			selectedItems.length > 1
				? 'multiple-selected'
				: getEasingClipboardData(source, easing);
		return typeof payload === 'string'
			? {
					canCopy: false,
					type: 'easing',
					reason:
						payload === 'not-keyframed' || payload === 'easing-not-editable'
							? 'not-copyable'
							: payload,
				}
			: {canCopy: true, type: 'easing', text: JSON.stringify(payload)};
	}

	const layerProp = selectedItems.find((item) => item.type === 'sequence-prop');
	if (layerProp) {
		const payload =
			selectedItems.length > 1
				? 'multiple-selected'
				: getSequencePropClipboardData(source, layerProp);
		return typeof payload === 'string'
			? {canCopy: false, type: 'layer-prop', reason: payload}
			: {canCopy: true, type: 'layer-prop', text: JSON.stringify(payload)};
	}

	const effectProp = selectedItems.find(
		(item) => item.type === 'sequence-effect-prop',
	);
	if (effectProp) {
		const payload =
			selectedItems.length > 1
				? 'multiple-selected'
				: getEffectPropClipboardData(source, effectProp);
		return typeof payload === 'string'
			? {canCopy: false, type: 'effect-prop', reason: payload}
			: {canCopy: true, type: 'effect-prop', text: JSON.stringify(payload)};
	}

	const effects = getEffectsClipboardData(source, selectedItems);
	if (effects.reason === 'nothing-selected') {
		return {canCopy: false, type: null, reason: effects.reason};
	}

	return effects.reason === null
		? {
				canCopy: true,
				type: 'effects',
				text: JSON.stringify(effects.payload),
				effectCount: effects.payload.effects.length,
			}
		: {canCopy: false, type: 'effects', reason: effects.reason};
};

/** What the Cut shortcut writes to the clipboard and deletes. Only effects can be cut. */
export const getTimelineCut = ({
	selectedItems: selection,
	...source
}: ClipboardSource & {
	readonly selectedItems: readonly EditorSelectionItem[];
}): TimelineCut => {
	const selectedItems = withCurrentSourceKeys(selection, source.layers);
	const effects = getEffectsClipboardData(source, selectedItems);
	if (effects.reason !== null) {
		return {canCut: false, reason: effects.reason};
	}

	return {
		canCut: true,
		text: getClipboardLabel(effects.payload.effects.length),
		html: makeEffectsClipboardHtml(
			getEffectsClipboardEnvelopeFromSelections({
				selectedItems,
				payload: effects.payload,
			}),
		),
		selectedItems,
	};
};

/** What pasting the content of the clipboard onto the selected items changes. */
export const getTimelinePaste = ({
	text,
	html,
	selectedItems: selection,
	playheadFrame,
	...source
}: ClipboardSource & {
	/** The plain text of the clipboard, an empty string if there is none. */
	readonly text: string;
	/** The HTML of the clipboard, an empty string if there is none. */
	readonly html: string;
	readonly selectedItems: readonly EditorSelectionItem[];
	/** The composition frame of the playhead. The first pasted keyframe is placed there. */
	readonly playheadFrame: number;
}): TimelinePaste => {
	const selectedItems = withCurrentSourceKeys(selection, source.layers);
	const keyframes = parseKeyframeClipboardDataResult(text);
	if (keyframes.status !== 'invalid') {
		return keyframes.status === 'valid'
			? getKeyframesPaste(source, keyframes.data, selectedItems, playheadFrame)
			: {canPaste: false, type: 'keyframes', reason: keyframes.status};
	}

	const easing = parseEasingClipboardDataResult(text);
	if (easing.status !== 'invalid') {
		return easing.status === 'valid'
			? getEasingPaste(source, easing.data.easing, selectedItems)
			: {canPaste: false, type: 'easing', reason: easing.status};
	}

	const layerProp = parseSequencePropClipboardDataResult(text);
	if (layerProp.status !== 'invalid') {
		return layerProp.status === 'valid'
			? getLayerPropPaste(source, layerProp.data, selectedItems)
			: {canPaste: false, type: 'layer-prop', reason: layerProp.status};
	}

	const effectProp = parseEffectPropClipboardDataResult(text);
	if (effectProp.status !== 'invalid') {
		return effectProp.status === 'valid'
			? getEffectPropPaste(source, effectProp.data, selectedItems)
			: {canPaste: false, type: 'effect-prop', reason: effectProp.status};
	}

	const envelope = parseEffectsClipboardHtml(html);
	if (envelope) {
		return getEffectsPaste({
			payload: envelope.payload,
			envelope,
			selectedItems,
		});
	}

	const effects = parseEffectClipboardDataResult(text);
	if (effects.status === 'invalid') {
		return {canPaste: false, type: null, reason: 'nothing-to-paste'};
	}

	return effects.status === 'valid'
		? getEffectsPaste({payload: effects.data, envelope: null, selectedItems})
		: {canPaste: false, type: 'effects', reason: effects.status};
};
