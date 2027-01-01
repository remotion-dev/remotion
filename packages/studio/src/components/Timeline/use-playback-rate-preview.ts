import {stringifySequenceSubscriptionKey} from '@remotion/studio-shared';
import {useCallback, useContext} from 'react';
import type {
	CanUpdateSequencePropsResponse,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import {OverrideIdToNodePathMappingsRefContext} from '../SequencePropsSubscriptionProvider';
import {getPlaybackRateKeyframeChanges} from './get-playback-rate-keyframe-changes';
import {useSequencePropPreview} from './use-sequence-prop-preview';

type PropChange = {
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly fieldKey: string;
	readonly value: unknown;
	readonly defaultValue: unknown;
};

type KeyframePreviews = ReturnType<
	typeof getPlaybackRateKeyframeChanges
>['previews'];

const applyKeyframePreviews = (
	previous: CanUpdateSequencePropsResponse,
	keyframes: KeyframePreviews,
): CanUpdateSequencePropsResponse => {
	if (!previous.canUpdate) return previous;
	let {props} = previous;
	let {effects} = previous;
	for (const keyframe of keyframes) {
		if (keyframe.effectIndex === null) {
			if (props === previous.props) props = {...props};
			props[keyframe.fieldKey] = keyframe.status;
		} else {
			const effect = effects[keyframe.effectIndex];
			if (!effect?.canUpdate) continue;
			if (effects === previous.effects) effects = [...effects];
			effects[keyframe.effectIndex] = {
				...effect,
				props: {
					...effect.props,
					[keyframe.fieldKey]: keyframe.status,
				},
			};
		}
	}

	return props === previous.props && effects === previous.effects
		? previous
		: {...previous, props, effects};
};

export const usePlaybackRatePreview = () => {
	const {
		getPreview: getRetimingPreview,
		takePreview: takeRetimingPreview,
		cancelPreview,
	} = useSequencePropPreview();
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const overrideIdToNodePathMappingsRef = useContext(
		OverrideIdToNodePathMappingsRefContext,
	);
	const getKeyframePreviews = useCallback(
		(changes: readonly PropChange[]): KeyframePreviews => {
			const rateChanges = changes.flatMap((change) => {
				if (
					change.fieldKey !== 'playbackRate' ||
					typeof change.value !== 'number'
				) {
					return [];
				}

				const currentStatus = Internals.getPropStatusesCtx(
					propStatusesRef.current,
					change.nodePath,
				)?.playbackRate;
				// Editing a point on a speed curve does not retime the other props.
				if (currentStatus && currentStatus.status !== 'static') return [];
				const previousPlaybackRate =
					currentStatus?.status === 'static' &&
					typeof currentStatus.codeValue === 'number'
						? currentStatus.codeValue
						: change.defaultValue;
				return typeof previousPlaybackRate === 'number'
					? [
							{
								nodePath: change.nodePath,
								key: stringifySequenceSubscriptionKey(change.nodePath),
								previousPlaybackRate,
								playbackRate: change.value,
							},
						]
					: [];
			});
			const keyframePreviews: KeyframePreviews[number][] = [];
			const appliedRates = new Map(
				rateChanges.map((change) => [change.key, change.previousPlaybackRate]),
			);
			const innerFirst = [...rateChanges].sort(
				(first, second) =>
					second.nodePath.nodePath.length - first.nodePath.nodePath.length,
			);
			let propStatuses = propStatusesRef.current;
			for (const change of innerFirst) {
				const previews = getPlaybackRateKeyframeChanges({
					nodePath: change.nodePath,
					sequences: sequencesRef.current.map((sequence) => {
						const overrideId = sequence.controls?.overrideId;
						const path = overrideId
							? overrideIdToNodePathMappingsRef.current[overrideId]
							: undefined;
						const rate = path
							? appliedRates.get(stringifySequenceSubscriptionKey(path))
							: undefined;
						return rate === undefined
							? sequence
							: {...sequence, sequencePlaybackRate: rate};
					}),
					overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
					propStatuses,
					previousPlaybackRate: change.previousPlaybackRate,
					playbackRate: change.playbackRate,
				}).previews.map((keyframe) => {
					if (keyframe.status.keyframePlaybackRateAdjustment !== 1) {
						return keyframe;
					}

					const {keyframePlaybackRateAdjustment: _, ...status} =
						keyframe.status;
					return {...keyframe, status};
				});
				keyframePreviews.push(...previews);
				appliedRates.set(change.key, change.playbackRate);

				const nextStatuses = {...propStatuses};
				for (const keyframe of previews) {
					const key = Internals.makeSequencePropsSubscriptionKey(
						keyframe.nodePath,
					);
					const status = nextStatuses[key];
					if (status)
						nextStatuses[key] = applyKeyframePreviews(status, [keyframe]);
				}

				propStatuses = nextStatuses;
			}

			return keyframePreviews;
		},
		[overrideIdToNodePathMappingsRef, propStatusesRef, sequencesRef],
	);
	const {updateDragOverridesBatch, updateEffectDragOverridesBatch} = useContext(
		Internals.VisualModeSettersContext,
	);
	const applyRetimingPreview = useCallback(
		(
			retimingPreview: ReturnType<typeof getRetimingPreview>,
			keyframes: KeyframePreviews,
		) => {
			retimingPreview.setDragOverridesBatch(
				keyframes.flatMap((item) =>
					item.effectIndex === null
						? [
								{
									nodePath: item.nodePath,
									key: item.fieldKey,
									value: {type: 'keyframed' as const, status: item.status},
								},
							]
						: [],
				),
				updateDragOverridesBatch,
			);
			retimingPreview.setEffectDragOverridesBatch(
				keyframes.flatMap((item) =>
					item.effectIndex === null
						? []
						: [
								{
									nodePath: item.nodePath,
									effectIndex: item.effectIndex,
									key: item.fieldKey,
									value: {type: 'keyframed' as const, status: item.status},
								},
							],
				),
				updateEffectDragOverridesBatch,
			);
		},
		[updateDragOverridesBatch, updateEffectDragOverridesBatch],
	);
	const preview = useCallback(
		(changes: readonly PropChange[]) => {
			const keyframes = getKeyframePreviews(changes);
			cancelPreview();
			applyRetimingPreview(getRetimingPreview(), keyframes);
		},
		[
			getKeyframePreviews,
			cancelPreview,
			applyRetimingPreview,
			getRetimingPreview,
		],
	);
	const take = useCallback(
		(
			changes: readonly PropChange[],
			isReplaced: ((keyframe: KeyframePreviews[number]) => boolean) | null,
		) => {
			const keyframePreviews = getKeyframePreviews(changes).filter(
				(keyframe) => !isReplaced?.(keyframe),
			);
			const retimingPreview = takeRetimingPreview();
			applyRetimingPreview(retimingPreview, keyframePreviews);
			const retimedNodes = new Map<
				string,
				{
					nodePath: SequencePropsSubscriptionKey;
					keyframes: KeyframePreviews[number][];
				}
			>();
			for (const keyframe of keyframePreviews) {
				const currentPath = retimingPreview.getNodePath(keyframe.nodePath);
				if (currentPath === null) {
					retimingPreview.cancel();
					return null;
				}

				const key = Internals.makeSequencePropsSubscriptionKey(currentPath);
				const node = retimedNodes.get(key) ?? {
					nodePath: currentPath,
					keyframes: [],
				};
				node.keyframes.push(keyframe);
				retimedNodes.set(key, node);
			}

			return {
				preview: retimingPreview,
				commit: () => {
					retimingPreview.setPropStatusesBatch(
						[...retimedNodes.values()].map(({nodePath: path, keyframes}) => ({
							nodePath: path,
							update: (previous) => applyKeyframePreviews(previous, keyframes),
						})),
					);
				},
			};
		},
		[getKeyframePreviews, takeRetimingPreview, applyRetimingPreview],
	);
	return {preview, take, cancel: cancelPreview};
};
