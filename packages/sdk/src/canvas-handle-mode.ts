import {cropFieldKeys} from './canvas-layer-crop';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import {
	getEditorSequenceSelectionKey,
	type EditorSelectionItem,
} from './selection';

const rotateFieldKey = 'style.rotate';
const transformOriginFieldKey = 'style.transformOrigin';

export const getKeyframeOrEasingField = (item: EditorSelectionItem) => {
	if (item.type !== 'keyframe' && item.type !== 'easing') {
		return null;
	}

	return parseKeyframeFieldFromNodePath(item.nodePathInfo.auxiliaryKeys);
};

type SelectedTransformOriginInfo = {
	readonly sequenceKey: string;
	readonly displayFrame: number | null;
};

export type SelectedRotationInfo = {
	readonly sequenceKey: string;
	readonly displayFrame: number | null;
};

export type SelectedCropInfo = {
	readonly sequenceKey: string;
	readonly displayFrame: number | null;
};

const isCropFieldKey = (key: string): boolean =>
	Object.values(cropFieldKeys).some((cropFieldKey) => cropFieldKey === key);

export const getSelectedCropInfo = (
	selectedItems: readonly EditorSelectionItem[],
): SelectedCropInfo | null => {
	if (selectedItems.length !== 1) {
		return null;
	}

	const [selectedItem] = selectedItems;
	if (
		selectedItem.type === 'sequence-prop' &&
		isCropFieldKey(selectedItem.key)
	) {
		return {
			sequenceKey: getEditorSequenceSelectionKey(selectedItem.nodePathInfo),
			displayFrame: null,
		};
	}

	if (selectedItem.type !== 'keyframe' && selectedItem.type !== 'easing') {
		return null;
	}

	const field = getKeyframeOrEasingField(selectedItem);
	if (field?.type !== 'sequence' || !isCropFieldKey(field.fieldKey)) {
		return null;
	}

	return {
		sequenceKey: getEditorSequenceSelectionKey(selectedItem.nodePathInfo),
		displayFrame:
			selectedItem.type === 'keyframe'
				? selectedItem.frame
				: selectedItem.fromFrame,
	};
};

export const getSelectedTransformOriginInfo = (
	selectedItems: readonly EditorSelectionItem[],
): SelectedTransformOriginInfo | null => {
	if (selectedItems.length !== 1) {
		return null;
	}

	const [selectedItem] = selectedItems;
	if (
		selectedItem.type === 'sequence-prop' &&
		selectedItem.key === transformOriginFieldKey
	) {
		return {
			sequenceKey: getEditorSequenceSelectionKey(selectedItem.nodePathInfo),
			displayFrame: null,
		};
	}

	if (selectedItem.type !== 'keyframe' && selectedItem.type !== 'easing') {
		return null;
	}

	const field = getKeyframeOrEasingField(selectedItem);
	if (
		field?.type !== 'sequence' ||
		field.fieldKey !== transformOriginFieldKey
	) {
		return null;
	}

	return {
		sequenceKey: getEditorSequenceSelectionKey(selectedItem.nodePathInfo),
		displayFrame:
			selectedItem.type === 'keyframe'
				? selectedItem.frame
				: selectedItem.fromFrame,
	};
};

/** Which handles a selection shows on its layer instead of the scale and rotation handles. */
export type CanvasSelectionHandleMode = {
	/**
	 * `'crop'`: a crop prop, or a keyframe or easing of one, is selected.
	 * `'rotation'`: `style.rotate` or one of its keyframes or easings.
	 * `'transform-origin'`: `style.transformOrigin` or one of its keyframes or
	 * easings.
	 */
	readonly mode: 'crop' | 'rotation' | 'transform-origin';
	/** The `key` of the outline target of the layer. */
	readonly sequenceKey: string;
	/**
	 * The frame of the selected keyframe, or of the start of the selected
	 * easing. `null` if the prop itself is selected.
	 */
	readonly displayFrame: number | null;
};

export const getSelectedRotationInfo = (
	selectedItems: readonly EditorSelectionItem[],
): SelectedRotationInfo | null => {
	if (selectedItems.length !== 1) {
		return null;
	}

	const [selectedItem] = selectedItems;
	if (
		selectedItem.type === 'sequence-prop' &&
		selectedItem.key === rotateFieldKey
	) {
		return {
			sequenceKey: getEditorSequenceSelectionKey(selectedItem.nodePathInfo),
			displayFrame: null,
		};
	}

	if (selectedItem.type !== 'keyframe' && selectedItem.type !== 'easing') {
		return null;
	}

	const field = getKeyframeOrEasingField(selectedItem);
	if (field?.type !== 'sequence' || field.fieldKey !== rotateFieldKey) {
		return null;
	}

	return {
		sequenceKey: getEditorSequenceSelectionKey(selectedItem.nodePathInfo),
		displayFrame:
			selectedItem.type === 'keyframe'
				? selectedItem.frame
				: selectedItem.fromFrame,
	};
};

/**
 * The handle mode of a selection: which handles the layer of a selected prop,
 * keyframe or easing shows. `null` unless exactly one item is selected and it
 * belongs to a crop, rotation or transform origin prop.
 */
export const getCanvasSelectionHandleMode = ({
	selectedItems,
}: {
	readonly selectedItems: readonly EditorSelectionItem[];
}): CanvasSelectionHandleMode | null => {
	const crop = getSelectedCropInfo(selectedItems);
	if (crop !== null) {
		return {mode: 'crop', ...crop};
	}

	const rotation = getSelectedRotationInfo(selectedItems);
	if (rotation !== null) {
		return {mode: 'rotation', ...rotation};
	}

	const transformOrigin = getSelectedTransformOriginInfo(selectedItems);
	if (transformOrigin !== null) {
		return {mode: 'transform-origin', ...transformOrigin};
	}

	return null;
};
