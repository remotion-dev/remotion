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
	});

export const findClipboardEffect = (
	status: ClipboardSourceStatus | null,
	effectIndex: number,
): CanUpdateEffectPropsResponse | null =>
	status?.canUpdate
		? (status.effects.find((effect) => effect?.effectIndex === effectIndex) ??
			null)
		: null;

/** Whether the selected item is not known yet, which is not the same as uneditable. */
export const isClipboardSourceUnknown = (
	selection: LayerSelectionItem,
	status: ClipboardSourceStatus | null,
): boolean => {
	if (status === null) return true;
	if (!status.canUpdate) return false;
	if ('i' in selection) {
		return (
			findClipboardEffect(status, selection.i) === null &&
			(status.props === null || status.effects[selection.i] === null)
		);
	}

	return (
		status.props === null ||
		(selection.type === 'sequence-all-effects' && status.effects.includes(null))
	);
};
