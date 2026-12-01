import type {
	AddEffectRequest,
	ApiRoutes,
	PasteEffectsRequest,
	ReorderEffectRequest,
} from '@remotion/studio-shared';
import {
	getAllSchemaKeys,
	getRequiredPackageForEffectImportPath,
} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropSource,
	EffectDefinition,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import type {EffectPreviewFactory} from '../components/effect-preview-loaders';
import {installRequiredPackages} from './install-required-package';
import {
	getOptimisticEffectPropHistory,
	snapshotOptimisticEffectProps,
} from './optimistic-effect-props';
import {getSourceRequestFiles} from './rebase-source-request';
import {getSourceMutationRevision} from './source-mutation-queue';
import {
	createHistoryEntry,
	publishHistory,
	recordHistoryEntry,
} from './studio-history';

export type StudioSourceOperation = keyof ApiRoutes | '/api/write-static-file';
type EffectOperation = ReturnType<typeof Internals.OptimisticEffects.begin>;
type Target = {
	sequenceNodePath: SequencePropsSubscriptionKey;
	effectIndex: number;
	type: string | null;
};
// Only transport fields are visited: effect params can themselves contain
// objects named effectIndex or sequenceNodePath.
const mapTargets = (
	endpoint: StudioSourceOperation,
	body: unknown,
	map: (target: Target) => Target | Target[],
): unknown => {
	const object = body as Record<string, unknown>;
	const mapArray = (targets: unknown) =>
		(targets as Target[]).flatMap((target) => map(target));
	switch (endpoint) {
		case '/api/save-effect-props':
		case '/api/add-effect-keyframe':
		case '/api/update-effect-keyframe-settings':
			return map(body as Target);
		case '/api/delete-effect':
		case '/api/duplicate-effect':
			return mapArray(body);
		case '/api/save-multiple-effect-props':
			return {...object, edits: mapArray(object.edits)};
		case '/api/save-sequence-props': {
			const moved = object.movedKeyframes as Record<string, unknown> | null;
			return moved
				? {
						...object,
						movedKeyframes: {
							...moved,
							effectKeyframes: mapArray(moved.effectKeyframes),
						},
					}
				: body;
		}

		case '/api/add-keyframes':
		case '/api/delete-keyframes':
		case '/api/move-keyframes':
		case '/api/batch-update-keyframe-settings':
			return {...object, effectKeyframes: mapArray(object.effectKeyframes)};
		default:
			return body;
	}
};

const placeholderDefinition = (name: string): EffectDefinition<unknown> => ({
	type: `pending-${name}`,
	label: `${name}()`,
	documentationLink: null,
	backend: '2d',
	calculateKey: () => name,
	setup: () => null,
	apply: () => undefined,
	cleanup: () => undefined,
	schema: {},
	validateParams: () => undefined,
});

export const captureOptimisticEffectMutation = (
	endpoint: StudioSourceOperation,
	body: unknown,
) => {
	const entry = createHistoryEntry(
		endpoint === '/api/undo'
			? 'undo'
			: endpoint === '/api/redo'
				? 'redo'
				: 'edit',
		getSourceRequestFiles(body),
	);
	entry.sourceRevision = getSourceMutationRevision();
	entry.propHistory =
		typeof body === 'object' && body !== null
			? getOptimisticEffectPropHistory(body)
			: [];
	const {changes} = entry;
	const bindings: ({
		nodePath: SequencePropsSubscriptionKey;
		ids: string[];
	} | null)[] = [];
	const preparations: {
		operation: EffectOperation;
		name: string;
		importPath: string;
		params: Record<string, unknown>;
	}[] = [];
	const addChange = (
		nodePath: SequencePropsSubscriptionKey,
		action: Parameters<typeof Internals.OptimisticEffects.begin>[0]['action'],
	) => {
		const before = Internals.OptimisticEffects.getItems(nodePath, null);
		snapshotOptimisticEffectProps(
			nodePath,
			before.map((item) => item.id),
		);
		const operation = Internals.OptimisticEffects.begin({
			nodePath,
			definitions: [],
			action,
		});
		changes.push({operation});
		return operation;
	};

	let reorderOperation: EffectOperation | null = null;
	const pasteOperations: (EffectOperation | null)[] = [];

	if (entry.type !== 'edit') {
		entry.propRestores = (entry.target?.propHistory ?? []).map((prop) =>
			prop.restore(entry.type as 'undo' | 'redo'),
		);
		const targetChanges = entry.target?.changes ?? [];
		const byNode = new Map<string, EffectOperation[]>();
		for (const change of targetChanges) {
			const key =
				JSON.stringify(change.operation.nodePath.nodePath) +
				change.operation.nodePath.absolutePath;
			byNode.set(key, [...(byNode.get(key) ?? []), change.operation]);
		}

		for (const operations of byNode.values()) {
			const first = operations[0];
			const last = operations[operations.length - 1];
			addChange(first.nodePath, {
				type: 'restore',
				get items() {
					return entry.type === 'undo' ? first.beforeItems : last.afterItems;
				},
				get fromItems() {
					return entry.type === 'undo' ? last.afterItems : first.beforeItems;
				},
				movedIds: operations.flatMap((operation) =>
					operation.action.type === 'reorder' ? operation.action.ids : [],
				),
			});
		}
	} else {
		const grouped = new Map<
			string,
			{nodePath: SequencePropsSubscriptionKey; ids: string[]}
		>();
		mapTargets(endpoint, body, (target) => {
			const nodePath = target.sequenceNodePath;
			const state = Internals.OptimisticEffects.get(nodePath);
			if (!state) {
				bindings.push(null);
				return target;
			}

			const ids =
				target.type === 'all-effects'
					? state.items.map((item) => item.id)
					: [state.items[target.effectIndex]?.id].filter(
							(id): id is string => id !== undefined,
						);
			if (ids.length === 0 && target.type !== 'all-effects')
				throw new Error(
					'This effect was removed before the edit could be saved.',
				);
			bindings.push({nodePath, ids});
			if (
				endpoint === '/api/delete-effect' ||
				endpoint === '/api/duplicate-effect'
			) {
				const key = JSON.stringify([nodePath.absolutePath, nodePath.nodePath]);
				const group = grouped.get(key) ?? {nodePath, ids: []};
				group.ids.push(...ids.filter((id) => !group.ids.includes(id)));
				grouped.set(key, group);
			}

			return target;
		});
		for (const {nodePath, ids} of grouped.values()) {
			addChange(nodePath, {
				type: endpoint === '/api/delete-effect' ? 'delete' : 'duplicate',
				ids,
			});
		}

		if (endpoint === '/api/reorder-effect') {
			const request = body as ReorderEffectRequest;
			const state = Internals.OptimisticEffects.get(request.sequenceNodePath);
			if (state) {
				const ids = request.fromIndices.map((index) => {
					const id = state.items[index]?.id;
					if (!id) {
						throw new Error(
							'This effect was removed before the edit could be saved.',
						);
					}

					return id;
				});
				const remaining = state.items.filter((item) => !ids.includes(item.id));
				reorderOperation = addChange(request.sequenceNodePath, {
					type: 'reorder',
					ids,
					beforeId: remaining[request.toIndex]?.id ?? null,
				});
			}
		}

		if (endpoint === '/api/add-effect') {
			const request = body as AddEffectRequest;
			if (
				!request.wrapInHtmlInCanvas &&
				Internals.OptimisticEffects.get(request.sequenceNodePath)
			) {
				preparations.push({
					operation: addChange(request.sequenceNodePath, {
						type: 'add',
						definition: placeholderDefinition(request.effectName),
						descriptor: null,
						index: null,
					}),
					name: request.effectName,
					importPath: request.effectImportPath,
					params: request.effectConfig,
				});
			}
		}

		if (endpoint === '/api/paste-effects') {
			const request = body as PasteEffectsRequest;
			const state = Internals.OptimisticEffects.get(
				request.targetSequenceNodePath,
			);
			if (state) {
				if (request.type === 'effects-replacing')
					addChange(request.targetSequenceNodePath, {
						type: 'delete',
						ids: state.items.map((item) => item.id),
					});
				const ordered = request.effects
					.map((effect, index) => ({effect, index}))
					.sort(
						(a, b) =>
							(request.insertAtIndices?.[a.index] ?? a.index) -
							(request.insertAtIndices?.[b.index] ?? b.index),
					);
				for (const {effect, index} of ordered) {
					const operation = addChange(request.targetSequenceNodePath, {
						type: 'add',
						definition: placeholderDefinition(effect.callee),
						descriptor: null,
						index: request.insertAtIndices?.[index] ?? null,
					});
					pasteOperations[index] = operation;
					Internals.OptimisticEffects.setPropStatuses(
						request.targetSequenceNodePath,
						operation.addedIds[0],
						Object.fromEntries(
							Object.entries(effect.params).map(
								([key, param]): [string, CanUpdateSequencePropSource] => [
									key,
									param.type === 'static'
										? {
												status: 'static',
												codeValue: param.value,
												keyframeDisplayOffsetAdjustment: null,
											}
										: {
												status: 'keyframed',
												interpolationFunction: param.interpolationFunction,
												keyframes: param.keyframes,
												easing: param.easing,
												clamping: param.clamping,
												output: param.output,
												posterize: param.posterize,
												keyframeDisplayOffsetAdjustment: null,
											},
								],
							),
						),
					);

					preparations.push({
						operation,
						name: effect.callee,
						importPath: effect.importPath,
						params: Object.fromEntries(
							Object.entries(effect.params).map(([key, value]) => [
								key,
								value.type === 'static'
									? value.value
									: value.keyframes[0]?.value,
							]),
						),
					});
				}
			}
		}
	}

	recordHistoryEntry(entry);
	const previewPreparation = Promise.all(
		preparations.map(async ({operation, name, importPath, params}) => {
			try {
				const {effectPreviewLoaders} =
					await import('../components/effect-preview-loaders');
				const exports = await effectPreviewLoaders[importPath]?.();
				const factory = exports?.[name] as EffectPreviewFactory | undefined;
				if (factory)
					Internals.OptimisticEffects.setAddedDescriptor(
						operation,
						factory(params),
					);
			} catch {
				// Unsupported previews still persist normally and arrive through HMR.
			}
		}),
	);
	const rollback = () => {
		entry.status = 'failed';
		for (const restore of entry.propRestores) restore.rollback();
		for (const {operation} of changes)
			Internals.OptimisticEffects.rollback(operation);
		publishHistory();
	};

	const resolveIndex = (nodePath: SequencePropsSubscriptionKey, id: string) => {
		const currentNode =
			Internals.OptimisticEffects.getSnapshot().find((snapshot) =>
				snapshot.persistedItems.some((item) => item.id === id),
			)?.nodePath ?? nodePath;
		const index = Internals.OptimisticEffects.resolveIndex(currentNode, id);
		if (index === null)
			throw new Error(
				'This effect was removed before the edit could be saved.',
			);
		return index;
	};

	return {
		files: entry.files,
		getEffectMetadata: () => {
			const nodes = new Map<
				string,
				{nodePath: SequencePropsSubscriptionKey; effects: string[][]}
			>();
			for (const {operation} of changes) {
				const items =
					Internals.OptimisticEffects.getItemsAfterOperation(operation);
				if (items === null) continue;
				const {nodePath} = operation;
				nodes.set(JSON.stringify([nodePath.absolutePath, nodePath.nodePath]), {
					nodePath,
					effects: items.map((item) =>
						getAllSchemaKeys(item.definition.schema),
					),
				});
			}

			return [...nodes.values()];
		},
		rollback,
		prepare: async () => {
			if (entry.status === 'failed')
				throw new Error('The edit this action depended on could not be saved.');
			await previewPreparation;
			if (
				endpoint === '/api/add-effect' &&
				typeof window !== 'undefined' &&
				!window.remotion_browserStudio
			) {
				const packageName = getRequiredPackageForEffectImportPath(
					(body as AddEffectRequest).effectImportPath,
				);
				if (packageName)
					await installRequiredPackages([{name: packageName, version: null}]);
			}
		},
		resolve: (rebasedBody: unknown): unknown => {
			if (
				entry.status === 'failed' ||
				changes.some(
					({operation}) =>
						operation.status === 'cancelled' || operation.status === 'failed',
				)
			)
				throw new Error('The edit this action depended on could not be saved.');
			let cursor = 0;
			entry.dispatched = true;
			const mapped = mapTargets(endpoint, rebasedBody, (target) => {
				const binding = bindings[cursor++];
				if (!binding) return target;
				const {nodePath} = binding;
				if (target.type === 'all-effects')
					return binding.ids.map((id) => ({
						...target,
						type: 'single-effect',
						effectIndex: resolveIndex(nodePath, id),
					}));
				return {...target, effectIndex: resolveIndex(nodePath, binding.ids[0])};
			});
			if (reorderOperation?.action.type === 'reorder') {
				const {action, nodePath} = reorderOperation;
				const fromIndices = action.ids.map((id) => resolveIndex(nodePath, id));
				const before =
					action.beforeId === null
						? Internals.OptimisticEffects.get(nodePath)!.persistedItems.length
						: resolveIndex(nodePath, action.beforeId);
				return {
					...(mapped as object),
					fromIndices,
					toIndex:
						before - fromIndices.filter((index) => index < before).length,
				};
			}

			if (
				endpoint === '/api/paste-effects' &&
				(body as PasteEffectsRequest).insertAtIndices !== null &&
				pasteOperations.length > 0
			) {
				const items = [
					...Internals.OptimisticEffects.get(
						pasteOperations.find(Boolean)!.nodePath,
					)!.persistedItems.map((item) => item.id),
				];
				const indices: number[] = [];
				for (const {operation} of changes) {
					if (operation.action.type !== 'add') continue;
					const index =
						operation.action.beforeId === null
							? items.length
							: items.indexOf(operation.action.beforeId);
					if (index < 0)
						throw new Error(
							'The effect insertion point is no longer available.',
						);
					indices[pasteOperations.indexOf(operation)] = index;
					items.splice(index, 0, operation.addedIds[0]);
				}

				return {...(mapped as object), insertAtIndices: indices};
			}

			return mapped;
		},
		acknowledge: (mutationId: string | null) => {
			if (
				mutationId === null &&
				[
					'/api/add-effect',
					'/api/delete-effect',
					'/api/duplicate-effect',
					'/api/reorder-effect',
					'/api/paste-effects',
				].includes(endpoint)
			) {
				rollback();
				return;
			}

			entry.status = 'saved';
			for (const restore of entry.propRestores) restore.acknowledge();
			if (mutationId !== null)
				Internals.OptimisticEffects.acknowledgeOperations(
					changes.map(({operation}) => operation),
					mutationId,
				);
			else
				for (const {operation} of changes)
					Internals.OptimisticEffects.rollback(operation);
			publishHistory();
		},
	};
};
