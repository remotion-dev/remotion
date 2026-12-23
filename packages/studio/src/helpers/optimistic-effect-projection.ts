import type {getTimelineLayerMove, getTimelinePaste} from '@remotion/sdk';
import {
	Internals,
	type PropStatuses,
	type CanUpdateEffectPropsResponse,
	type CanUpdateSequencePropSource,
	type CanUpdateSequencePropsResponse,
	type RuntimeValueStore,
	type SequencePropsSubscriptionKey,
	type TSequence,
} from 'remotion';
import {useSyncExternalStore} from './use-sync-external-store';

const descriptorRuntimeValues = new WeakMap<object, RuntimeValueStore>();
const projectionCache = new WeakMap<
	PropStatuses,
	WeakMap<object, PropStatuses>
>();
const baselineById = new Map<string, CanUpdateEffectPropsResponse>();
type ChainBaseline = {
	compiledIds: string;
	sourceEffects: readonly CanUpdateEffectPropsResponse[] | null;
	sourceStatus: Extract<
		CanUpdateSequencePropsResponse,
		{canUpdate: true}
	> | null;
	awaitingFresh: boolean;
};
const chainBaselines = new Map<string, ChainBaseline>();
const baselineChainsById = new Map<string, ChainBaseline>();
Internals.OptimisticEffects.subscribe(() => {
	if (Internals.OptimisticEffects.getSnapshot().length > 0) return;
	baselineById.clear();
	chainBaselines.clear();
	baselineChainsById.clear();
});
const projectedStatuses = new WeakMap<PropStatuses, ReadonlySet<string>>();

export const useOptimisticEffectSnapshot = (): ReturnType<
	typeof Internals.OptimisticEffects.getSnapshot
> =>
	useSyncExternalStore(
		Internals.OptimisticEffects.subscribe,
		Internals.OptimisticEffects.getSnapshot,
		Internals.OptimisticEffects.getSnapshot,
	);

export const projectEffectSequence = <T extends TSequence>(
	sequence: T,
	nodePath: SequencePropsSubscriptionKey,
	projectedItems: ReturnType<
		typeof Internals.OptimisticEffects.getItems
	> | null,
): T => {
	const existing = Internals.OptimisticEffects.get(nodePath);
	const hasPending =
		existing?.operations.some(
			(operation) =>
				operation.status === 'queued' || operation.status === 'acknowledged',
		) ?? false;
	if (projectedItems === null && existing && !hasPending) {
		// Keep the inspector aligned with `OptimisticEffects.projectEffects`, which returns the
		// mounted copy's own effects whenever no optimistic operation is pending. Otherwise, a
		// sibling copy sharing the same nodePath can overwrite the cached list after seeking.
		return sequence;
	}

	const items =
		projectedItems ??
		Internals.OptimisticEffects.getItems(nodePath, sequence.effects);
	return {
		...sequence,
		effects: items.map((item) => item.definition),
		effectRuntimeValues: items.map((item) => {
			const source =
				item.runtimeSourceIndex === null
					? null
					: sequence.effectRuntimeValues?.[item.runtimeSourceIndex];
			if (source) return source;
			const descriptor = item.descriptor ?? item.definition;
			let store = descriptorRuntimeValues.get(descriptor);
			if (!store) {
				store = Internals.createRuntimeValueStore(
					(item.descriptor?.params ?? {}) as Record<string, unknown>,
				).store;
				descriptorRuntimeValues.set(descriptor, store);
			}

			return store;
		}),
	};
};

const getStaticPropStatuses = (
	keys: string[],
	params: Record<string, unknown>,
): Record<string, CanUpdateSequencePropSource> =>
	Object.fromEntries(
		keys.map((key) => [
			key,
			{
				status: 'static',
				codeValue: params[key],
				keyframeDisplayOffsetAdjustment: null,
			},
		]),
	);

export const setPendingEffectStatus = (
	id: string,
	{
		name,
		importPath,
		params,
	}: {name: string; importPath: string; params: Record<string, unknown>},
) => {
	baselineById.set(id, {
		canUpdate: true,
		callee: name,
		importPath,
		hasUnlistedParams: false,
		effectIndex: 0,
		props: getStaticPropStatuses(Object.keys(params), params),
	});
};

export const projectEffectPropStatuses = (
	propStatuses: PropStatuses,
	nodePath: SequencePropsSubscriptionKey,
): PropStatuses => {
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	if (projectedStatuses.get(propStatuses)?.has(key)) return propStatuses;
	const snapshot = Internals.OptimisticEffects.get(nodePath);
	const source = propStatuses[key];
	if (!snapshot || (source && !source.canUpdate)) return propStatuses;
	const baselineKey = JSON.stringify([
		nodePath.absolutePath,
		nodePath.nodePath,
	]);
	const compiledIds = snapshot.compiledItems.map((item) => item.id).join(',');
	let baseline =
		chainBaselines.get(baselineKey) ??
		snapshot.items.map((item) => baselineChainsById.get(item.id)).find(Boolean);
	if (!baseline) {
		baseline = {
			compiledIds,
			sourceEffects: null,
			sourceStatus: null,
			awaitingFresh: false,
		};
	}

	chainBaselines.set(baselineKey, baseline);
	for (const item of snapshot.items) baselineChainsById.set(item.id, baseline);
	if (source) baseline.sourceStatus = source;

	if (compiledIds !== baseline.compiledIds) {
		baseline.compiledIds = compiledIds;
		baseline.awaitingFresh =
			!source || source.effects === baseline.sourceEffects;
	}

	if (source && source.effects !== baseline.sourceEffects) {
		baseline.sourceEffects = source.effects;
		baseline.awaitingFresh = false;
		for (const item of snapshot.compiledItems) {
			const effect = source.effects.find(
				(candidate) => candidate.effectIndex === item.sourceIndex,
			);
			if (effect) baselineById.set(item.id, effect);
		}
	}

	const sequenceStatus: Extract<
		CanUpdateSequencePropsResponse,
		{canUpdate: true}
	> = source ??
		baseline.sourceStatus ?? {
			canUpdate: true,
			props: {},
			effects: [],
			effectsSource: 'editable',
			durationDependentKeyframes: null,
		};
	const cached = projectionCache.get(propStatuses)?.get(snapshot);
	if (cached) return cached;
	const projected: PropStatuses = {
		...propStatuses,
		[key]: {
			...sequenceStatus,
			effects: snapshot.items.map((item, effectIndex) => {
				const raw =
					!source || baseline.awaitingFresh || item.sourceIndex === null
						? null
						: source.effects.find(
								(candidate) => candidate.effectIndex === item.sourceIndex,
							);
				const existing =
					raw ??
					baselineById.get(item.id) ??
					(item.originId ? baselineById.get(item.originId) : null);
				if (
					existing &&
					(item.descriptor === null || raw || !existing.canUpdate)
				) {
					baselineById.set(item.id, existing);
					return existing.canUpdate
						? {
								...existing,
								effectIndex,
								props: {...existing.props, ...item.propStatuses},
							}
						: {...existing, effectIndex};
				}

				const params = (item.descriptor?.params ?? {}) as Record<
					string,
					unknown
				>;
				const pending = existing?.canUpdate ? existing : null;
				const effect: CanUpdateEffectPropsResponse = {
					canUpdate: true,
					callee:
						pending?.callee ??
						item.definition.type.split('/').at(-1) ??
						item.definition.label,
					importPath: pending?.importPath ?? null,
					hasUnlistedParams: false,
					effectIndex,
					props: {
						...getStaticPropStatuses(
							Object.keys(
								Internals.getFlatSchemaWithAllKeys(item.definition.schema),
							),
							params,
						),
						...pending?.props,
					},
				};
				baselineById.set(item.id, effect);
				return {...effect, props: {...effect.props, ...item.propStatuses}};
			}),
		},
	};
	projectedStatuses.set(
		projected,
		new Set([...(projectedStatuses.get(propStatuses) ?? []), key]),
	);
	const cache =
		projectionCache.get(propStatuses) ?? new WeakMap<object, PropStatuses>();
	cache.set(snapshot, projected);
	projectionCache.set(propStatuses, cache);
	return projected;
};

export const getProjectedEffectPropStatuses = (
	args: Parameters<typeof Internals.getEffectPropStatusesCtx>[0],
): ReturnType<typeof Internals.getEffectPropStatusesCtx> =>
	Internals.getEffectPropStatusesCtx({
		...args,
		propStatuses: projectEffectPropStatuses(args.propStatuses, args.nodePath),
	});

export const isEffectKnownUneditable = (
	args: Parameters<typeof getProjectedEffectPropStatuses>[0],
): boolean => {
	// A copy that is still being saved has no status yet.
	const status = getProjectedEffectPropStatuses(args);
	return (
		status.type === 'cannot-update-effect' && status.reason !== 'not-found'
	);
};

export const getProjectedEffects = ({
	nodePath: sourceNodePath,
	sequence,
	propStatuses,
}: {
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly sequence: TSequence;
	readonly propStatuses: PropStatuses;
}): {
	readonly effects: ReturnType<typeof Internals.OptimisticEffects.getItems>;
	readonly propStatuses: PropStatuses;
} => {
	const nodePath = {
		...sourceNodePath,
		videoConfigValues: sequence.controls?.videoConfigValues ?? null,
	};
	// Registers the effects of the node, which the projection then reads.
	const effects = Internals.OptimisticEffects.getItems(
		nodePath,
		sequence.effects,
	);
	return {
		effects,
		propStatuses: projectEffectPropStatuses(propStatuses, nodePath),
	};
};

export const getClipboardSourceStatus = ({
	nodePathInfo: {sequenceSubscriptionKey: nodePath},
	sequence,
	propStatuses,
}: Omit<
	Parameters<Parameters<typeof getTimelinePaste>[0]['getSourceStatus']>[0],
	'keys'
> & {
	readonly propStatuses: PropStatuses;
}): ReturnType<Parameters<typeof getTimelinePaste>[0]['getSourceStatus']> => {
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	const source = propStatuses[key];
	if (source && !source.canUpdate) {
		return {canUpdate: false};
	}

	// Registers the effects of the node, which the projection then reads.
	const items = sequence
		? Internals.OptimisticEffects.getItems(nodePath, sequence.effects)
		: null;
	const projected = projectEffectPropStatuses(propStatuses, nodePath)[key];
	if (!projected?.canUpdate) {
		return null;
	}

	return {
		canUpdate: true,
		props: source ? source.props : null,
		// Without a source, the projection invents effects without an import path.
		effects: source
			? projected.effects
			: projected.effects.map((effect) =>
					effect.canUpdate && effect.importPath !== null ? effect : null,
				),
		effectSchemas: items?.map(({definition}) => definition.schema) ?? null,
	};
};

export const getSequenceMoveSourceStatus = ({
	nodePathInfo,
	sequence,
	isNested,
	propStatuses: sourceStatuses,
}: Omit<
	Parameters<Parameters<typeof getTimelineLayerMove>[0]['getSourceStatus']>[0],
	'keys'
> & {
	readonly propStatuses: PropStatuses;
}): ReturnType<
	Parameters<typeof getTimelineLayerMove>[0]['getSourceStatus']
> => {
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	// The projection can keep an older status while the source is loading.
	// Only the keyframes of nested layers may use it.
	if (!isNested && !sourceStatuses[key]?.canUpdate) {
		return null;
	}

	const {effects, propStatuses} = getProjectedEffects({
		nodePath,
		sequence,
		propStatuses: sourceStatuses,
	});
	const status = propStatuses[key];
	return status?.canUpdate
		? {
				props: status.props,
				effects: status.effects,
				effectSchemas: effects.map(({definition}) => definition.schema),
			}
		: null;
};
