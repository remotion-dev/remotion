import type {
	CanUpdateEffectPropsResponse,
	CanUpdateSequencePropSource,
	InteractivitySchema,
	TSequence,
} from 'remotion';
import {findEditorLayers} from './find-layers';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import type {EditorSelectionItem} from './selection';

export type ClipboardSourceStatus =
	| {
			readonly canUpdate: true;
			/** `null` if they are not known yet. */
			readonly props: Record<string, CanUpdateSequencePropSource> | null;
			/** The effects as the application shows them. `null` for each one that is not known yet. */
			readonly effects: readonly (CanUpdateEffectPropsResponse | null)[];
			/**
			 * The schema of each effect. `null` if the effects are the mounted ones.
			 * With schemas, `props` of an effect has to list the params that are not
			 * written as well.
			 */
			readonly effectSchemas: readonly InteractivitySchema[] | null;
	  }
	| {
			/** The source is known, but the layer cannot be edited. */
			readonly canUpdate: false;
	  };

export type ClipboardSource = {
	readonly layers: readonly EditorLayer[];
	/**
	 * How a layer is written in the source, as `getNodeProps()` from
	 * @remotion/codemods reports it. `null` if it is not known yet, for example
	 * while the layer is being saved.
	 */
	readonly getSourceStatus: (options: {
		readonly nodePathInfo: SequenceNodePathInfo;
		/** `null` if `layers` does not contain the layer. */
		readonly sequence: TSequence | null;
		/** The names of the props that are read, none for effects. */
		readonly keys: string[];
		/**
		 * The params to read by effect position, also if they are not written.
		 * `undefined` to read the params that are written.
		 */
		readonly effectKeys: string[][] | undefined;
	}) => ClipboardSourceStatus | null;
};

type LayerSelectionItem = Exclude<EditorSelectionItem, {type: 'guide'}>;

export const getClipboardLayer = (
	{layers}: ClipboardSource,
	nodePathInfo: SequenceNodePathInfo,
): EditorLayer | null =>
	findEditorLayers({layers, nodePathInfos: [nodePathInfo]})[0];

export const readClipboardSource = (
	source: ClipboardSource,
	{nodePathInfo}: LayerSelectionItem,
	keys: string[],
): ClipboardSourceStatus | null =>
	source.getSourceStatus({
		nodePathInfo,
		sequence: getClipboardLayer(source, nodePathInfo)?.sequence ?? null,
		keys,
		effectKeys: undefined,
	});

export const findClipboardEffect = (
	status: ClipboardSourceStatus | null,
	effectIndex: number,
): CanUpdateEffectPropsResponse | null =>
	status?.canUpdate
		? (status.effects.find((effect) => effect?.effectIndex === effectIndex) ??
			null)
		: null;

export const isClipboardSourceUnknown = (
	selection: LayerSelectionItem,
	status: ClipboardSourceStatus | null,
): boolean => {
	if (status === null) return true;
	if (!status.canUpdate) return false;
	const field = parseKeyframeFieldFromNodePath(
		selection.nodePathInfo.auxiliaryKeys,
	);
	const effectIndex =
		'i' in selection
			? selection.i
			: field?.type === 'effect'
				? field.effectIndex
				: null;
	if (effectIndex !== null) {
		const effect = findClipboardEffect(status, effectIndex);
		if (effect === null) {
			return status.props === null || status.effects[effectIndex] === null;
		}

		// Such an effect is only the last known one until the layer is known.
		// Its keyframes and easings can still be read.
		return (
			status.props === null && effect.canUpdate && effect.importPath === null
		);
	}

	return (
		status.props === null ||
		(selection.type === 'sequence-all-effects' && status.effects.includes(null))
	);
};

export const isAnyClipboardSourceUnknown = (
	source: ClipboardSource,
	selections: readonly EditorSelectionItem[],
): boolean =>
	selections.some(
		(selection) =>
			selection.type !== 'guide' &&
			isClipboardSourceUnknown(
				selection,
				readClipboardSource(source, selection, []),
			),
	);
