import {
	getRequiredPackageForEffectImportPath,
	parseEffectClipboardDataResult,
	type EffectClipboardData,
	type EffectClipboardParam,
	type EffectClipboardPasteType,
	type EffectClipboardSnapshot,
} from '@remotion/studio-shared';
import {
	Internals,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
	type VideoConfigValues,
} from 'remotion';
import type {ProjectEffectPropStatuses} from './clipboard-paste-check';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {getEditorPropStatuses} from './prop-statuses';
import type {EditorSelectionItem} from './selection';
import {propStatusToClipboardParam} from './sequence-prop-clipboard';

const attribute = 'data-remotion-effects-clipboard';

export type EffectsClipboardEnvelope = {
	readonly envelopeVersion: 1;
	readonly payload: EffectClipboardData;
	readonly sourceIdentity: string | null;
	readonly originalEffectIndices: number[];
};

// Also the text inside the HTML, which is part of the clipboard format.
export const getClipboardLabel = (effects: number): string =>
	effects === 1 ? 'Remotion effect' : `${effects} Remotion effects`;

export const makeEffectsClipboardHtml = (
	envelope: EffectsClipboardEnvelope,
): string =>
	// encodeURIComponent() keeps apostrophes, which end the attribute when parsing.
	`<span ${attribute}="${encodeURIComponent(JSON.stringify(envelope)).replaceAll("'", '%27')}">${getClipboardLabel(envelope.payload.effects.length)}</span>`;

export const parseEffectsClipboardHtml = (
	html: string,
): EffectsClipboardEnvelope | null => {
	const match = html.match(new RegExp(`${attribute}=["']([^"']+)["']`, 'i'));
	if (!match?.[1]) {
		return null;
	}

	try {
		const candidate = JSON.parse(decodeURIComponent(match[1])) as Record<
			string,
			unknown
		>;
		if (
			candidate.envelopeVersion !== 1 ||
			(candidate.sourceIdentity !== null &&
				typeof candidate.sourceIdentity !== 'string') ||
			!Array.isArray(candidate.originalEffectIndices) ||
			!candidate.originalEffectIndices.every(
				(index) => Number.isInteger(index) && index >= 0,
			)
		) {
			return null;
		}

		const result = parseEffectClipboardDataResult(
			JSON.stringify(candidate.payload),
		);
		if (result.status !== 'valid') {
			return null;
		}

		const originalEffectIndices = candidate.originalEffectIndices as number[];
		const sourceIdentity = candidate.sourceIdentity as string | null;
		if (
			(sourceIdentity === null && originalEffectIndices.length !== 0) ||
			(sourceIdentity !== null &&
				(originalEffectIndices.length !== result.data.effects.length ||
					new Set(originalEffectIndices).size !== originalEffectIndices.length))
		) {
			return null;
		}

		return {
			envelopeVersion: 1,
			payload: result.data,
			sourceIdentity,
			originalEffectIndices,
		};
	} catch {
		return null;
	}
};

export const makeTargetKey = (
	nodePath: SequencePropsSubscriptionKey,
): string => {
	return JSON.stringify({
		absolutePath: nodePath.absolutePath,
		nodePath: nodePath.nodePath,
		sequenceKeys: nodePath.sequenceKeys,
	});
};

export type PasteEffectsTarget =
	| {
			readonly type: 'valid';
			readonly nodePathInfo: SequenceNodePathInfo;
	  }
	| {
			readonly type: 'none';
	  }
	| {
			readonly type: 'multiple';
	  }
	| {
			readonly type: 'unsupported';
	  };

const getTargetSequenceNodePathInfo = (
	selection: EditorSelectionItem,
): SequenceNodePathInfo | null => {
	if (
		selection.type === 'sequence' ||
		selection.type === 'sequence-effect' ||
		selection.type === 'sequence-all-effects'
	) {
		return selection.nodePathInfo;
	}

	return null;
};

const getCopyType = (
	selection: EditorSelectionItem,
): EffectClipboardPasteType | null => {
	if (selection.type === 'sequence-effect') {
		return 'effects-additive';
	}

	if (selection.type === 'sequence-all-effects') {
		return 'effects-replacing';
	}

	return null;
};

export const getPasteEffectsTarget = (
	selectedItems: readonly EditorSelectionItem[],
): PasteEffectsTarget => {
	const targetNodePathInfos = selectedItems
		.map(getTargetSequenceNodePathInfo)
		.filter(
			(targetNodePathInfo): targetNodePathInfo is SequenceNodePathInfo =>
				targetNodePathInfo !== null,
		);
	const uniqueTargetKeys = new Set(
		targetNodePathInfos.map((targetNodePathInfo) =>
			makeTargetKey(targetNodePathInfo.sequenceSubscriptionKey),
		),
	);

	if (uniqueTargetKeys.size === 0) {
		return {type: 'none'};
	}

	if (uniqueTargetKeys.size !== 1) {
		return {type: 'multiple'};
	}

	const [nodePathInfo] = targetNodePathInfos;
	if (!nodePathInfo) {
		return {type: 'none'};
	}

	if (!nodePathInfo.supportsEffects) {
		return {type: 'unsupported'};
	}

	return {
		type: 'valid',
		nodePathInfo,
	};
};

// Effects that were cut return to their old place in the same layer.
export const getPasteEffectsInsertIndices = ({
	envelope,
	targetSequenceNodePath,
}: {
	readonly envelope: EffectsClipboardEnvelope | null;
	readonly targetSequenceNodePath: SequencePropsSubscriptionKey;
}): number[] | null =>
	envelope?.sourceIdentity === makeTargetKey(targetSequenceNodePath)
		? envelope.originalEffectIndices
		: null;

type CopyableEffectStatus = PropStatuses[string] extends infer TCodeValue
	? TCodeValue extends {canUpdate: true; effects: readonly unknown[]}
		? Extract<TCodeValue['effects'][number], {canUpdate: true}>
		: never
	: never;

const effectStatusToSnapshot = (
	effect: CopyableEffectStatus,
	videoConfigValues: VideoConfigValues | null,
): EffectClipboardSnapshot | null => {
	if (effect.importPath === null || effect.hasUnlistedParams) {
		return null;
	}

	const params: Record<string, EffectClipboardParam> = {};
	for (const [key, prop] of Object.entries(
		getEditorPropStatuses({
			props: effect.props,
			videoConfig: videoConfigValues,
			includeCallbackKeyframes: false,
		}),
	)) {
		if (prop.status === 'static' && prop.codeValue === undefined) {
			continue;
		}

		const param = propStatusToClipboardParam(prop);
		if (param === null) {
			return null;
		}

		params[key] = param;
	}

	return {
		callee: effect.callee,
		importPath: effect.importPath,
		params,
	};
};

export const getSnapshotsFromSelection = ({
	selection,
	propStatuses,
	projectEffectPropStatuses,
}: {
	selection: EditorSelectionItem;
	propStatuses: PropStatuses;
	projectEffectPropStatuses: ProjectEffectPropStatuses;
}): EffectClipboardSnapshot[] | null => {
	if (
		selection.type !== 'sequence-effect' &&
		selection.type !== 'sequence-all-effects'
	) {
		return null;
	}

	const {sequenceSubscriptionKey} = selection.nodePathInfo;
	const sequenceStatus = projectEffectPropStatuses(
		propStatuses,
		sequenceSubscriptionKey,
	)[Internals.makeSequencePropsSubscriptionKey(sequenceSubscriptionKey)];
	if (!sequenceStatus || !sequenceStatus.canUpdate) {
		return null;
	}

	const effects =
		selection.type === 'sequence-effect'
			? sequenceStatus.effects.filter(
					(effect) => effect.effectIndex === selection.i,
				)
			: sequenceStatus.effects;

	if (selection.type === 'sequence-effect' && effects.length !== 1) {
		return null;
	}

	const snapshots: EffectClipboardSnapshot[] = [];
	for (const effect of effects) {
		if (!effect.canUpdate) {
			return null;
		}

		const snapshot = effectStatusToSnapshot(
			effect,
			selection.nodePathInfo.sequenceSubscriptionKey.videoConfigValues,
		);
		if (snapshot === null) {
			return null;
		}

		snapshots.push(snapshot);
	}

	return snapshots;
};

type EffectSelection = Extract<
	EditorSelectionItem,
	{type: 'sequence-effect' | 'sequence-all-effects'}
>;

// Several rows can show the same line of code.
const getUniqueEffectSelections = <T extends EffectSelection>(
	selections: readonly T[],
): T[] => [
	...new Map(
		selections.map((selection) => [
			`${makeTargetKey(selection.nodePathInfo.sequenceSubscriptionKey)}:${selection.type === 'sequence-effect' ? selection.i : 'all'}`,
			selection,
		]),
	).values(),
];

export type EffectClipboardDataFromSelections =
	| {
			readonly type: 'valid';
			readonly payload: EffectClipboardData;
	  }
	| {
			readonly type: 'none';
	  }
	| {
			readonly type: 'mixed';
	  }
	| {
			readonly type: 'uncopyable';
	  }
	| {
			readonly type: 'unsupported-import';
	  };

export const getEffectClipboardDataFromSelections = ({
	selectedItems,
	propStatuses,
	projectEffectPropStatuses,
}: {
	selectedItems: readonly EditorSelectionItem[];
	propStatuses: PropStatuses;
	projectEffectPropStatuses: ProjectEffectPropStatuses;
}): EffectClipboardDataFromSelections => {
	const firstSelection = selectedItems[0];
	const type = firstSelection ? getCopyType(firstSelection) : null;
	if (type === null) {
		return {type: 'none'};
	}

	if (selectedItems.some((selection) => getCopyType(selection) !== type)) {
		return {type: 'mixed'};
	}

	const effects: EffectClipboardSnapshot[] = [];
	for (const selection of getUniqueEffectSelections(
		selectedItems as readonly EffectSelection[],
	)) {
		const snapshots = getSnapshotsFromSelection({
			selection,
			propStatuses,
			projectEffectPropStatuses,
		});
		if (snapshots === null) {
			return {type: 'uncopyable'};
		}

		effects.push(...snapshots);
	}

	if (
		effects.some(
			({importPath}) =>
				getRequiredPackageForEffectImportPath(importPath) === null,
		)
	) {
		return {type: 'unsupported-import'};
	}

	return {
		type: 'valid',
		payload: {
			type,
			version: 3,
			remotionClipboard: 'effects',
			effects,
		},
	};
};

export const getEffectsClipboardEnvelopeFromSelections = ({
	selectedItems,
	payload,
}: {
	selectedItems: readonly EditorSelectionItem[];
	payload: EffectClipboardData;
}): EffectsClipboardEnvelope => {
	if (
		payload.type !== 'effects-additive' ||
		selectedItems.some((selection) => selection.type !== 'sequence-effect')
	) {
		return {
			envelopeVersion: 1,
			payload,
			sourceIdentity: null,
			originalEffectIndices: [],
		};
	}

	const effectSelections = getUniqueEffectSelections(
		selectedItems as readonly Extract<
			EditorSelectionItem,
			{type: 'sequence-effect'}
		>[],
	);
	const firstSelection = effectSelections[0];
	if (!firstSelection || effectSelections.length !== payload.effects.length) {
		return {
			envelopeVersion: 1,
			payload,
			sourceIdentity: null,
			originalEffectIndices: [],
		};
	}

	const sourceIdentity = makeTargetKey(
		firstSelection.nodePathInfo.sequenceSubscriptionKey,
	);
	if (
		effectSelections.some(
			(selection) =>
				makeTargetKey(selection.nodePathInfo.sequenceSubscriptionKey) !==
				sourceIdentity,
		)
	) {
		return {
			envelopeVersion: 1,
			payload,
			sourceIdentity: null,
			originalEffectIndices: [],
		};
	}

	const indexedEffects = effectSelections
		.map((selection, index) => ({
			effectIndex: selection.i,
			effect: payload.effects[index] as EffectClipboardSnapshot,
		}))
		.sort((a, b) => a.effectIndex - b.effectIndex);

	return {
		envelopeVersion: 1,
		payload: {
			...payload,
			effects: indexedEffects.map(({effect}) => effect),
		},
		sourceIdentity,
		originalEffectIndices: indexedEffects.map(({effectIndex}) => effectIndex),
	};
};
