import type {
	AddEffectRequest,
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
import {setPendingEffectStatus} from './optimistic-effect-projection';
import {
	getOptimisticEffectPropHistory,
	snapshotOptimisticEffectProps,
} from './optimistic-effect-props';
import {
	getSourceRequestFiles,
	normalizeSourceFileName,
} from './rebase-source-request';
import type {StudioSourceOperation} from './source-history';
import {
	getActiveSourceMutationRevision,
	getLastDispatchedSourceMutationRevision,
	getSourceMutationRevision,
} from './source-mutation-queue';

type EffectOperation = ReturnType<typeof Internals.OptimisticEffects.begin>;
type Target = {
	sequenceNodePath: SequencePropsSubscriptionKey;
	effectIndex: number;
	type: string | null;
};
type EffectPreview = {
	entryId: string;
	files: string[];
	operations: EffectOperation[];
	dependency: EffectPreview | null;
	failed: boolean;
	propHistory: ReturnType<typeof getOptimisticEffectPropHistory>;
	propRestores: ReturnType<
		ReturnType<typeof getOptimisticEffectPropHistory>[number]['restore']
	>[];
};

const previews = new Map<string, EffectPreview>();
const pending = new Set<EffectPreview>();

const hasFailed = (preview: EffectPreview) =>
	preview.failed ||
	preview.dependency?.failed ||
	preview.operations.some(
		(operation) =>
			operation.status === 'cancelled' || operation.status === 'failed',
	);

const rollbackPreview = (preview: EffectPreview) => {
	if (preview.failed) return;
	preview.failed = true;
	pending.delete(preview);
	if (previews.get(preview.entryId) === preview) {
		previews.delete(preview.entryId);
	}

	for (const restore of preview.propRestores) restore.rollback();
	for (const operation of preview.operations)
		Internals.OptimisticEffects.rollback(operation);
};

export const reconcileOptimisticEffectHistory = (
	liveIds: ReadonlySet<string>,
) => {
	for (const id of previews.keys()) {
		if (!liveIds.has(id)) previews.delete(id);
	}
};

export const clearOptimisticEffectHistory = () => {
	for (const preview of pending) rollbackPreview(preview);
	previews.clear();
};

export const invalidateOptimisticEffectHistory = (
	file: string,
	resetSavedHistory: boolean,
) => {
	const touchesFile = (preview: EffectPreview) =>
		preview.files.some((name) => normalizeSourceFileName(name, '') === file);
	for (const preview of pending) {
		if (touchesFile(preview)) rollbackPreview(preview);
	}

	for (const [id, preview] of previews) {
		if (touchesFile(preview) || (resetSavedHistory && !pending.has(preview))) {
			previews.delete(id);
		}
	}
};

export const clearOptimisticEffectHistoryIfIdle = () => {
	if (
		pending.size > 0 ||
		getActiveSourceMutationRevision() !== null ||
		getLastDispatchedSourceMutationRevision() !== getSourceMutationRevision()
	)
		return;
	previews.clear();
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
			return map(body as Target);
		case '/api/delete-effect':
		case '/api/duplicate-effect':
			return mapArray(body);
		case '/api/save-multiple-effect-props':
			return {...object, edits: mapArray(object.edits)};
		case '/api/save-sequence-props': {
			const moved = object.movedKeyframes as Record<string, unknown> | null;
			const effectEdits = object.effectEdits as unknown[] | null;
			if (!moved && !effectEdits) return body;
			return {
				...object,
				...(moved
					? {
							movedKeyframes: {
								...moved,
								effectKeyframes: mapArray(moved.effectKeyframes),
							},
						}
					: {}),
				...(effectEdits ? {effectEdits: mapArray(effectEdits)} : {}),
			};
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
	entryId: string,
) => {
	const operations: EffectOperation[] = [];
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
		operations.push(operation);
		return operation;
	};

	const direction =
		endpoint === '/api/undo'
			? 'undo'
			: endpoint === '/api/redo'
				? 'redo'
				: null;
	const recordedPreview = direction !== null ? previews.get(entryId) : null;
	const preview: EffectPreview = {
		entryId,
		files: recordedPreview?.files ?? getSourceRequestFiles(body),
		operations,
		dependency:
			direction !== null
				? ([...pending].findLast((item) => item.entryId === entryId) ?? null)
				: null,
		failed: false,
		propHistory:
			direction === null && typeof body === 'object' && body !== null
				? getOptimisticEffectPropHistory(body)
				: [],
		propRestores:
			direction === null
				? []
				: (recordedPreview?.propHistory ?? []).map((prop) =>
						prop.restore(direction),
					),
	};
	let reorderOperation: EffectOperation | null = null;
	const pasteOperations: (EffectOperation | null)[] = [];

	if (direction !== null) {
		const byNode = new Map<string, EffectOperation[]>();
		for (const operation of recordedPreview?.operations ?? []) {
			const key =
				JSON.stringify(operation.nodePath.nodePath) +
				operation.nodePath.absolutePath;
			byNode.set(key, [...(byNode.get(key) ?? []), operation]);
		}

		for (const nodeOperations of byNode.values()) {
			const first = nodeOperations[0];
			const last = nodeOperations[nodeOperations.length - 1];
			addChange(first.nodePath, {
				type: 'restore',
				get items() {
					return direction === 'undo' ? first.beforeItems : last.afterItems;
				},
				get fromItems() {
					return direction === 'undo' ? last.afterItems : first.beforeItems;
				},
				movedIds: nodeOperations.flatMap((operation) =>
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
												keyframeSyntax: 'expression',
												interpolationFunction: param.interpolationFunction,
												keyframes: param.keyframes,
												easing: param.easing,
												clamping: param.clamping,
												output: param.output,
												outputType: null,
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

	for (const preparation of preparations)
		setPendingEffectStatus(preparation.operation.addedIds[0], preparation);

	pending.add(preview);
	if (direction === null) previews.set(entryId, preview);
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
		rollbackPreview(preview);
		for (const dependent of pending) {
			if (hasFailed(dependent)) rollbackPreview(dependent);
		}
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
		files: preview.files,
		getEffectMetadata: () => {
			const nodes = new Map<
				string,
				{nodePath: SequencePropsSubscriptionKey; effects: string[][]}
			>();
			for (const operation of operations) {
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
			if (hasFailed(preview))
				throw new Error('The edit this action depended on could not be saved.');
			await previewPreparation;
			if (
				(endpoint === '/api/add-effect' || endpoint === '/api/paste-effects') &&
				typeof window !== 'undefined' &&
				!window.remotion_browserStudio
			) {
				const importPaths =
					endpoint === '/api/add-effect'
						? [(body as AddEffectRequest).effectImportPath]
						: (body as PasteEffectsRequest).effects.map(
								(effect) => effect.importPath,
							);
				const packages = importPaths.flatMap((importPath) => {
					const name = getRequiredPackageForEffectImportPath(importPath);
					return name ? [{name, version: null}] : [];
				});
				if (packages.length > 0) await installRequiredPackages(packages);
			}
		},
		resolve: (rebasedBody: unknown): unknown => {
			if (hasFailed(preview))
				throw new Error('The edit this action depended on could not be saved.');
			let cursor = 0;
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
				for (const operation of operations) {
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
			if (preview.failed) return;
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

			pending.delete(preview);
			for (const restore of preview.propRestores) restore.acknowledge();
			if (mutationId !== null)
				Internals.OptimisticEffects.acknowledgeOperations(
					operations,
					mutationId,
				);
			else
				for (const operation of operations)
					Internals.OptimisticEffects.rollback(operation);
		},
	};
};
