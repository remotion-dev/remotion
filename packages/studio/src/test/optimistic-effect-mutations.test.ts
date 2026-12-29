import {afterEach, beforeEach, expect, test} from 'bun:test';
import type {
	ApiRoutes,
	DeleteEffectRequest,
	DuplicateEffectRequest,
	SaveEffectPropsRequest,
	SaveEffectPropsResponse,
	SaveSequencePropsRequest,
	UndoRequest,
} from '@remotion/studio-shared';
import {optimisticUpdateForEffectPropStatuses} from '@remotion/studio-shared';
import {act, cleanup, render, screen} from '@testing-library/react';
import {createElement} from 'react';
import type {
	CanUpdateSequencePropsResponse,
	EffectDefinition,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import {portals} from '../components/Menu/portals';
import {NotificationCenter} from '../components/Notifications/NotificationCenter';
import {enqueueStudioSourceMutation as enqueueSourceMutation} from '../helpers/enqueue-studio-source-mutation';
import {clearOptimisticEffectHistory} from '../helpers/optimistic-effect-mutations';
import {
	attachOptimisticEffectPropHistory,
	createOptimisticEffectPropUpdate,
} from '../helpers/optimistic-effect-props';
import {
	getConfirmedSourceHistory,
	getSourceHistoryView,
	receiveSourceHistory,
	startSourceHistorySession,
} from '../helpers/source-history';
import {waitForSourceMutationQueue} from '../helpers/source-mutation-queue';

const nodePath: SequencePropsSubscriptionKey = {
	absolutePath: '/project/Video.tsx',
	nodePath: ['program', 'body', 0],
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
};
const definition = (name: string): EffectDefinition<unknown> => ({
	type: name,
	label: name,
	documentationLink: null,
	backend: '2d',
	calculateKey: () => name,
	setup: () => null,
	apply: () => undefined,
	cleanup: () => undefined,
	schema: {},
	validateParams: () => undefined,
});
const success = (mutationId: string) => ({
	success: true,
	nodePathMutation: {mutationId, files: [], timelineSelection: null},
});
const duplicate = (effectIndex: number): DuplicateEffectRequest => [
	{
		fileName: nodePath.absolutePath,
		sequenceNodePath: nodePath,
		effectIndex,
	},
];

const emptyHistory = {
	revision: 0,
	lastEditRevision: 0,
	lastEditId: null,
	undo: [],
	redo: [],
	undoLabel: null,
	redoLabel: null,
};
beforeEach(() => {
	startSourceHistorySession({...emptyHistory, sessionId: crypto.randomUUID()});
});

const enqueueStudioSourceMutation = <Endpoint extends keyof ApiRoutes, T>(
	endpoint: Endpoint,
	body: ApiRoutes[Endpoint]['Request'],
	run: (rebasedBody: unknown) => Promise<T>,
) =>
	enqueueSourceMutation(
		endpoint,
		body,
		async (rebasedBody, _guard, operationId) => {
			const result = await run(rebasedBody);
			if (operationId === null) return result;
			const previous = getConfirmedSourceHistory();
			const revision = previous.revision + 1;
			if (endpoint === '/api/undo' || endpoint === '/api/redo') {
				const from = endpoint === '/api/undo' ? 'undo' : 'redo';
				const to = from === 'undo' ? 'redo' : 'undo';
				const target = previous[from].at(-1);
				if (
					!target ||
					target.id !== (rebasedBody as UndoRequest).expectedEntryId
				) {
					throw new Error(
						'The requested history entry is no longer available.',
					);
				}

				receiveSourceHistory({
					...previous,
					revision,
					[from]: previous[from].slice(0, -1),
					[to]: [...previous[to], {...target, order: revision, operationId}],
				});
			} else {
				receiveSourceHistory({
					...previous,
					revision,
					lastEditRevision: revision,
					lastEditId: operationId,
					undo: [
						...previous.undo,
						{id: operationId, operationId, order: revision},
					],
					redo: [],
				});
			}

			return result;
		},
	);

const replay = <T>(direction: 'undo' | 'redo', run: () => Promise<T>) =>
	enqueueStudioSourceMutation(
		direction === 'undo' ? '/api/undo' : '/api/redo',
		{expectedEntryId: getSourceHistoryView()[direction].at(-1)!.id},
		run,
	);

afterEach(async () => {
	await waitForSourceMutationQueue();
	startSourceHistorySession({...emptyHistory, sessionId: null});
	clearOptimisticEffectHistory();
	Internals.OptimisticEffects.clear();
});

test('serializes effect identities through deletion, duplication, property edits and undo before HMR', async () => {
	Internals.OptimisticEffects.getItems(nodePath, [
		definition('exposure'),
		definition('duotone'),
	]);
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const calls: string[] = [];
	const deletion = enqueueStudioSourceMutation(
		'/api/delete-effect',
		[
			{
				fileName: nodePath.absolutePath,
				sequenceNodePath: nodePath,
				type: 'single-effect',
				effectIndex: 0,
			},
		],
		async (body) => {
			await held;
			calls.push(
				`delete:${(body as DeleteEffectRequest)[0].type === 'single-effect' ? (body as {effectIndex: number}[])[0].effectIndex : 'all'}`,
			);
			return success('queue-delete');
		},
	);
	const duplication = enqueueStudioSourceMutation(
		'/api/duplicate-effect',
		duplicate(0),
		async (body) => {
			calls.push(
				`duplicate:${(body as DuplicateEffectRequest)[0].effectIndex}`,
			);
			return success('queue-duplicate');
		},
	);
	const property = enqueueStudioSourceMutation(
		'/api/save-effect-props',
		{
			fileName: nodePath.absolutePath,
			sequenceNodePath: nodePath,
			effectIndex: 1,
			key: 'amount',
			type: 'value',
			value: '0.5',
			defaultValue: '1',
			schema: {},
			clientId: 'test',
		} satisfies SaveEffectPropsRequest,
		async (body): Promise<SaveEffectPropsResponse> => {
			const {effectIndex, sequenceNodePath} = body as SaveEffectPropsRequest;
			calls.push(`save:${effectIndex}`);
			return {
				canUpdate: true,
				callee: 'duotone',
				importPath: null,
				effectIndex,
				props: {},
				hasUnlistedParams: false,
				sequenceNodePath,
				nodePathMutation: null,
			};
		},
	);
	const undoProperty = replay('undo', async () => {
		calls.push('undo-property');
		return {success: true, nodePathMutation: null};
	});
	expect(
		Internals.OptimisticEffects.getItems(nodePath, null).map(
			(item) => item.definition.label,
		),
	).toEqual(['duotone', 'duotone']);
	const undoDuplicate = replay('undo', async () => {
		calls.push('undo-duplicate');
		return success('queue-undo');
	});
	expect(
		Internals.OptimisticEffects.getItems(nodePath, null).map(
			(item) => item.definition.label,
		),
	).toEqual(['duotone']);
	const redoDuplicate = replay('redo', async () => {
		calls.push('redo-duplicate');
		return success('queue-redo');
	});
	expect(
		Internals.OptimisticEffects.getItems(nodePath, null).map(
			(item) => item.definition.label,
		),
	).toEqual(['duotone', 'duotone']);
	expect(calls).toEqual([]);
	release();
	await Promise.all([
		deletion,
		duplication,
		property,
		undoProperty,
		undoDuplicate,
		redoDuplicate,
	]);
	expect(calls).toEqual([
		'delete:0',
		'duplicate:0',
		'save:1',
		'undo-property',
		'undo-duplicate',
		'redo-duplicate',
	]);
	expect(
		Internals.OptimisticEffects.get(nodePath)?.persistedItems.map(
			(item) => item.definition.label,
		),
	).toEqual(['duotone', 'duotone']);
	Internals.OptimisticEffects.settle([
		'queue-delete',
		'queue-duplicate',
		'queue-undo',
		'queue-redo',
	]);
	expect(
		Internals.OptimisticEffects.get(nodePath)?.compiledItems.map(
			(item) => item.definition.label,
		),
	).toEqual(['duotone', 'duotone']);
});

test('failed inserts cancel dependent edits and undo without cancelling independent later intent', async () => {
	Internals.OptimisticEffects.getItems(nodePath, [
		definition('exposure'),
		definition('duotone'),
	]);
	let reject = (_error: Error) => {};
	const held = new Promise<never>((_resolve, rejectPromise) => {
		reject = rejectPromise;
	});
	const calls: number[] = [];
	const first = enqueueStudioSourceMutation(
		'/api/duplicate-effect',
		duplicate(0),
		() => held,
	);
	const dependent = enqueueStudioSourceMutation(
		'/api/duplicate-effect',
		duplicate(1),
		async () => {
			throw new Error('Dependent request must not reach the server');
		},
	);
	const undoDependent = replay('undo', async () => {
		throw new Error('Undo must not target an older successful server edit');
	});
	const redoDependent = replay('redo', async () => {
		throw new Error('Redo must not target an unrelated server edit');
	});
	const independent = enqueueStudioSourceMutation(
		'/api/duplicate-effect',
		duplicate(3),
		async (body) => {
			calls.push((body as DuplicateEffectRequest)[0].effectIndex);
			return success('independent-duplicate');
		},
	);
	const results = Promise.allSettled([
		first,
		dependent,
		undoDependent,
		redoDependent,
		independent,
	]);
	reject(new Error('Injected write failure'));
	expect((await results).map((result) => result.status)).toEqual([
		'rejected',
		'rejected',
		'rejected',
		'rejected',
		'fulfilled',
	]);
	expect(calls).toEqual([1]);
	expect(
		Internals.OptimisticEffects.getItems(nodePath, null).map(
			(item) => item.definition.label,
		),
	).toEqual(['exposure', 'duotone', 'duotone']);
	expect(getSourceHistoryView().undo).toHaveLength(1);
});

test('no-op effect responses do not add a local undo entry', async () => {
	Internals.OptimisticEffects.getItems(nodePath, [definition('exposure')]);
	await enqueueSourceMutation(
		'/api/reorder-effect',
		{
			fileName: nodePath.absolutePath,
			sequenceNodePath: nodePath,
			fromIndices: [0],
			toIndex: 0,
			clientId: 'test',
		},
		async () => ({success: true, nodePathMutation: null}),
	);
	expect(getSourceHistoryView().undo).toHaveLength(0);
	expect(getSourceHistoryView().redo).toHaveLength(0);
	expect(
		Internals.OptimisticEffects.getItems(nodePath, null).map(
			(item) => item.definition.label,
		),
	).toEqual(['exposure']);
});

test('undoing independent edits rebases over earlier failed insertions and deletions', async () => {
	for (const failedAction of ['duplicate', 'delete'] as const) {
		Internals.OptimisticEffects.getItems(nodePath, [
			definition('exposure'),
			definition('duotone'),
		]);
		let reject = (_error: Error) => {};
		const held = new Promise<never>((_resolve, rejectPromise) => {
			reject = rejectPromise;
		});
		const first = enqueueStudioSourceMutation(
			failedAction === 'duplicate'
				? '/api/duplicate-effect'
				: '/api/delete-effect',
			failedAction === 'duplicate'
				? duplicate(0)
				: [{...duplicate(0)[0], type: 'single-effect'}],
			() => held,
		);
		const independent = enqueueStudioSourceMutation(
			'/api/duplicate-effect',
			duplicate(failedAction === 'duplicate' ? 2 : 0),
			async (body) => {
				expect((body as DuplicateEffectRequest)[0].effectIndex).toBe(1);
				return success(`independent-${failedAction}`);
			},
		);
		const undoIndependent = replay('undo', async () =>
			success(`independent-undo-${failedAction}`),
		);
		const results = Promise.allSettled([first, independent, undoIndependent]);
		reject(new Error('Injected write failure'));
		expect((await results).map((result) => result.status)).toEqual([
			'rejected',
			'fulfilled',
			'fulfilled',
		]);
		expect(
			Internals.OptimisticEffects.getItems(nodePath, null).map(
				(item) => item.definition.label,
			),
		).toEqual(['exposure', 'duotone']);
		clearOptimisticEffectHistory();
		Internals.OptimisticEffects.clear();
	}
});

test('a reset of a layer prop and an effect param follows the effect when an earlier insert fails', async () => {
	Internals.OptimisticEffects.getItems(nodePath, [
		definition('exposure'),
		definition('duotone'),
	]);
	let reject = (_error: Error) => {};
	const held = new Promise<never>((_resolve, rejectPromise) => {
		reject = rejectPromise;
	});
	const failed = enqueueStudioSourceMutation(
		'/api/duplicate-effect',
		duplicate(0),
		() => held,
	);
	const reset = enqueueStudioSourceMutation(
		'/api/save-sequence-props',
		{
			edits: [],
			effectEdits: [
				{
					type: 'value',
					fileName: nodePath.absolutePath,
					sequenceNodePath: nodePath,
					effectIndex: 2,
					key: 'amount',
					value: '0',
					defaultValue: null,
					schema: {},
				},
			],
			addedKeyframes: null,
			movedKeyframes: null,
			clientId: 'test',
			actionLabel: 'Reset props',
		} satisfies SaveSequencePropsRequest,
		async (body) =>
			(body as SaveSequencePropsRequest).effectEdits?.map(
				(edit) => edit.effectIndex,
			),
	);
	reject(new Error('Injected write failure'));
	await expect(failed).rejects.toThrow('Injected write failure');
	expect(await reset).toEqual([1]);
});

test('queued property undo stays visible when the earlier save response arrives', async () => {
	const [item] = Internals.OptimisticEffects.getItems(nodePath, [
		definition('exposure'),
	]);
	const schema = {
		amount: {type: 'number' as const, default: 1, hiddenFromList: false},
	};
	const previous: CanUpdateSequencePropsResponse = {
		canUpdate: true,
		props: {},
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		effects: [
			{
				canUpdate: true,
				effectIndex: 0,
				callee: 'exposure',
				importPath: null,
				hasUnlistedParams: false,
				props: {
					amount: {
						status: 'static',
						codeValue: 1,
						keyframeDisplayOffsetAdjustment: null,
					},
				},
			},
		],
	};
	const update = createOptimisticEffectPropUpdate({
		nodePath,
		effectIndex: 0,
		fieldKey: 'amount',
		schema,
		applyOptimistic: (status) =>
			optimisticUpdateForEffectPropStatuses({
				previous: status,
				effectIndex: 0,
				fieldKey: 'amount',
				value: 0.5,
				schema,
			}),
	});
	update.applyOptimistic(previous);
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const request = attachOptimisticEffectPropHistory<SaveEffectPropsRequest>(
		{
			fileName: nodePath.absolutePath,
			sequenceNodePath: nodePath,
			effectIndex: 0,
			key: 'amount',
			type: 'value',
			value: '0.5',
			defaultValue: '1',
			schema,
			clientId: 'test',
		},
		[update],
	);
	const saved = enqueueStudioSourceMutation(
		'/api/save-effect-props',
		request,
		async (): Promise<SaveEffectPropsResponse> => {
			await held;
			return {
				canUpdate: true,
				sequenceNodePath: nodePath,
				nodePathMutation: null,
				effectIndex: 0,
				callee: 'exposure',
				importPath: null,
				hasUnlistedParams: false,
				props: {
					amount: {
						status: 'static',
						codeValue: 0.5,
						keyframeDisplayOffsetAdjustment: null,
					},
				},
			};
		},
	).then((response) => update.applyResponse(previous, response));
	const undone = replay('undo', async () => ({
		success: true,
		nodePathMutation: null,
	}));
	expect(
		Internals.OptimisticEffects.getPropStatuses(nodePath, item.id)?.amount,
	).toMatchObject({status: 'static', codeValue: 1});
	release();
	await Promise.all([saved, undone]);
	expect(
		Internals.OptimisticEffects.getPropStatuses(nodePath, item.id)?.amount,
	).toMatchObject({status: 'static', codeValue: 1});
	const redone = replay('redo', async () => ({
		success: true,
		nodePathMutation: null,
	}));
	expect(
		Internals.OptimisticEffects.getPropStatuses(nodePath, item.id)?.amount,
	).toMatchObject({status: 'static', codeValue: 0.5});
	await redone;
});

test('undo and redo rebase a group reorder without replaying an earlier failed move', async () => {
	const original = Internals.OptimisticEffects.getItems(nodePath, [
		definition('exposure'),
		definition('duotone'),
		definition('brightness'),
		definition('tint'),
	]);
	let reject = (_error: Error) => {};
	const held = new Promise<never>((_resolve, rejectPromise) => {
		reject = rejectPromise;
	});
	const request = {
		fileName: nodePath.absolutePath,
		sequenceNodePath: nodePath,
		fromIndices: [0],
		toIndex: 1,
		clientId: 'test',
	};
	const failed = enqueueStudioSourceMutation(
		'/api/reorder-effect',
		request,
		() => held,
	);
	const independent = enqueueStudioSourceMutation(
		'/api/reorder-effect',
		{...request, fromIndices: [0, 1]},
		async (body) => {
			expect(body).toMatchObject({fromIndices: [1, 0], toIndex: 1});
			return success('independent-reorder');
		},
	);
	const undone = replay('undo', async () =>
		success('independent-undo-reorder'),
	);
	const results = Promise.allSettled([failed, independent, undone]);
	reject(new Error('Injected write failure'));
	expect((await results).map((result) => result.status)).toEqual([
		'rejected',
		'fulfilled',
		'fulfilled',
	]);
	expect(
		Internals.OptimisticEffects.getItems(nodePath, null).map((item) => item.id),
	).toEqual(original.map((item) => item.id));
	Internals.OptimisticEffects.settle([
		'independent-reorder',
		'independent-undo-reorder',
	]);
	const redone = replay('redo', async () =>
		success('independent-redo-reorder'),
	);
	const expected = [original[2], original[0], original[1], original[3]].map(
		(item) => item.id,
	);
	expect(
		Internals.OptimisticEffects.getItems(nodePath, null).map((item) => item.id),
	).toEqual(expected);
	await redone;
	expect(
		Internals.OptimisticEffects.get(nodePath)?.persistedItems.map(
			(item) => item.id,
		),
	).toEqual(expected);
});

test('external edits cancel only the affected file, including queued undo and late replies', async () => {
	const {recordExternalSourceChange, setExternalSourceSession} =
		await import('../helpers/external-source-changes');
	setExternalSourceSession('external-edit-test');
	const otherNode = {...nodePath, absolutePath: '/project/Other.tsx'};
	Internals.OptimisticEffects.getItems(nodePath, [definition('exposure')]);
	Internals.OptimisticEffects.getItems(otherNode, [definition('blur')]);
	let release = () => {};
	let entered = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const dispatched = new Promise<void>((resolve) => {
		entered = resolve;
	});
	const calls: string[] = [];
	try {
		const first = enqueueStudioSourceMutation(
			'/api/duplicate-effect',
			duplicate(0),
			async () => {
				entered();
				await held;
				return success('late-external-duplicate');
			},
		);
		const firstResult = first.catch((error: Error) => error.message);
		await dispatched;
		const dependent = enqueueStudioSourceMutation(
			'/api/duplicate-effect',
			duplicate(1),
			() => {
				calls.push('stale');
				return Promise.resolve(success('must-not-run'));
			},
		);
		const dependentResult = dependent.catch((error: Error) => error.message);
		const undo = replay('undo', () => {
			calls.push('stale-undo');
			return Promise.resolve(success('must-not-undo'));
		});
		const undoResult = undo.catch((error: Error) => error.message);
		const independent = enqueueStudioSourceMutation(
			'/api/duplicate-effect',
			[
				{
					fileName: otherNode.absolutePath,
					sequenceNodePath: otherNode,
					effectIndex: 0,
				},
			],
			() => {
				calls.push('other');
				return Promise.resolve(success('other-file-duplicate'));
			},
		);
		expect(Internals.OptimisticEffects.getItems(otherNode, null)).toHaveLength(
			2,
		);
		recordExternalSourceChange(
			nodePath.absolutePath,
			{
				sessionId: 'external-edit-test',
				revision: 1,
			},
			false,
		);
		const external = Internals.OptimisticEffects.getItems(nodePath, [
			definition('contrast'),
		]);
		expect(external.map((item) => item.definition.label)).toEqual(['contrast']);
		expect(Internals.OptimisticEffects.getItems(otherNode, null)).toHaveLength(
			2,
		);
		release();
		for (const result of await Promise.all([
			firstResult,
			dependentResult,
			undoResult,
		]))
			expect(result).toContain('edited outside Studio');
		await independent;
		expect(calls).toEqual(['other']);
		expect(
			Internals.OptimisticEffects.getItems(nodePath, null).map(
				(item) => item.definition.label,
			),
		).toEqual(['contrast']);
		expect(
			Internals.OptimisticEffects.get(otherNode)?.persistedItems,
		).toHaveLength(2);
		const undone = replay('undo', () =>
			Promise.resolve(success('other-file-undo')),
		);
		expect(Internals.OptimisticEffects.getItems(otherNode, null)).toHaveLength(
			1,
		);
		await undone;
		await replay('redo', () => Promise.resolve(success('other-file-redo')));
		await enqueueStudioSourceMutation(
			'/api/duplicate-effect',
			duplicate(0),
			() => Promise.resolve(success('new-primary-duplicate')),
		);
		await replay('undo', () =>
			Promise.resolve(success('undo-primary-duplicate')),
		);
		await replay('undo', () =>
			Promise.resolve(success('undo-other-duplicate')),
		);
		expect(Internals.OptimisticEffects.getItems(otherNode, null)).toHaveLength(
			1,
		);
		recordExternalSourceChange(
			nodePath.absolutePath,
			{
				sessionId: 'external-edit-test',
				revision: 2,
			},
			false,
		);
		expect(Internals.OptimisticEffects.getItems(otherNode, null)).toHaveLength(
			1,
		);
		const redoOther = replay('redo', () =>
			Promise.resolve(success('redo-unaffected-file')),
		);
		expect(Internals.OptimisticEffects.getItems(otherNode, null)).toHaveLength(
			2,
		);
		await redoOther;
	} finally {
		release();
		await waitForSourceMutationQueue();
		setExternalSourceSession(null);
	}
});

test('animated paste and duplication preserve keyframes through settlement', async () => {
	const {captureOptimisticEffectMutation} =
		await import('../helpers/optimistic-effect-mutations');
	const originalInstalledPackages = window.remotion_installedPackages;
	window.remotion_installedPackages = ['@remotion/effects'];
	Internals.OptimisticEffects.getItems(nodePath, []);
	const param = {
		type: 'keyframed' as const,
		interpolationFunction: 'interpolate' as const,
		keyframes: [
			{frame: 0, value: 0},
			{frame: 30, value: 1},
		],
		easing: [{type: 'linear' as const}],
		clamping: {left: 'clamp' as const, right: 'clamp' as const},
		output: 'linear' as const,
		posterize: 2,
	};
	const pasted = captureOptimisticEffectMutation(
		'/api/paste-effects',
		{
			type: 'effects-additive',
			targetSequenceNodePath: nodePath,
			effects: [
				{
					callee: 'brightness',
					importPath: '@remotion/effects/brightness',
					params: {amount: param},
				},
			],
			insertAtIndices: null,
		},
		'paste',
	);
	const copied = captureOptimisticEffectMutation(
		'/api/duplicate-effect',
		duplicate(0),
		'duplicate',
	);
	try {
		await pasted.prepare();
	} finally {
		window.remotion_installedPackages = originalInstalledPackages;
	}

	const expected = {
		status: 'keyframed' as const,
		keyframeSyntax: 'expression' as const,
		interpolationFunction: param.interpolationFunction,
		keyframes: param.keyframes,
		easing: param.easing,
		clamping: param.clamping,
		output: param.output,
		outputType: null,
		posterize: param.posterize,
		keyframeDisplayOffsetAdjustment: null,
	};
	for (const item of Internals.OptimisticEffects.getItems(nodePath, null)) {
		expect(item.propStatuses?.amount).toEqual(expected);
	}

	const {reconcileOptimisticEffectPropStatuses} =
		await import('../helpers/optimistic-effect-props');
	const {getProjectedEffectPropStatuses, projectEffectPropStatuses} =
		await import('../helpers/optimistic-effect-projection');
	let source: CanUpdateSequencePropsResponse = {
		canUpdate: true,
		props: {},
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		effects: [0, 1].map((effectIndex) => ({
			canUpdate: true,
			effectIndex,
			callee: 'brightness',
			importPath: '@remotion/effects/brightness',
			hasUnlistedParams: false,
			props: {amount: expected},
		})),
	};
	const read = (effectIndex: number) =>
		getProjectedEffectPropStatuses({
			nodePath,
			effectIndex,
			propStatuses: {
				[Internals.makeSequencePropsSubscriptionKey(nodePath)]: source,
			},
		});
	for (const index of [0, 1])
		expect(read(index)).toMatchObject({props: {amount: expected}});
	// The effects can be copied before they are saved, like after it.
	const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
	expect(
		projectEffectPropStatuses({[key]: {...source, effects: []}}, nodePath)[key],
	).toMatchObject({effects: source.effects});
	expect(
		Internals.interpolateKeyframedStatus({
			status: expected,
			frame: 15,
			forceSpringAllowTail: null,
		}),
	).toBeCloseTo(14 / 30);
	pasted.acknowledge('animated-paste');
	copied.acknowledge('animated-duplicate');
	Internals.OptimisticEffects.settle(['animated-paste', 'animated-duplicate']);
	source = {...source, effects: [...source.effects]};
	reconcileOptimisticEffectPropStatuses(nodePath, source);
	for (const index of [0, 1])
		expect(read(index)).toMatchObject({props: {amount: expected}});
	for (const item of Internals.OptimisticEffects.getItems(nodePath, null))
		expect(item.propStatuses?.amount).toBeUndefined();
});

test('pasting an effect installs its package before the paste is saved', async () => {
	const originalFetch = globalThis.fetch;
	const originalInstalledPackages = window.remotion_installedPackages;
	const originalIsStudio = window.remotion_isStudio;
	const requests: string[] = [];
	window.remotion_installedPackages = [];
	window.remotion_isStudio = true;
	const testPortals = Array.from({length: 6}, (_, index) => {
		const element = document.createElement('div');
		element.id = `menuportal-${index}`;
		document.body.appendChild(element);
		return element;
	});
	const originalPortals = [...portals];
	portals.splice(0, portals.length, ...testPortals);
	render(createElement(NotificationCenter));
	globalThis.fetch = ((endpoint: string, init: RequestInit) => {
		requests.push(`${endpoint} ${init.body}`);
		return Promise.resolve(Response.json({success: true, data: {}}));
	}) as typeof fetch;
	try {
		Internals.OptimisticEffects.getItems(nodePath, []);
		await act(() =>
			enqueueStudioSourceMutation(
				'/api/paste-effects',
				{
					targetFileName: nodePath.absolutePath,
					targetSequenceNodePath: nodePath,
					type: 'effects-additive',
					effects: [
						{
							callee: 'brightness',
							importPath: '@remotion/effects/brightness',
							params: {},
						},
					],
					clientId: 'client',
					insertAtIndices: null,
				},
				() => {
					requests.push('/api/paste-effects');
					return Promise.resolve(success('paste'));
				},
			),
		);
		expect(requests).toEqual([
			expect.stringMatching(
				/^\/api\/install-package .*"name":"@remotion\/effects"/,
			),
			'/api/paste-effects',
		]);
		expect(window.remotion_installedPackages).toContain('@remotion/effects');
		expect(screen.getByText('Installed @remotion/effects')).toBeDefined();
	} finally {
		cleanup();
		for (const portal of testPortals) portal.remove();
		portals.splice(0, portals.length, ...originalPortals);
		globalThis.fetch = originalFetch;
		window.remotion_installedPackages = originalInstalledPackages;
		window.remotion_isStudio = originalIsStudio;
	}
});

test('a pending pre-compose check keeps the redo stack available', async () => {
	const request = {
		nodes: [{fileName: nodePath.absolutePath, nodePath: nodePath.nodePath}],
		compositionFile: '/project/Root.tsx',
		compositionId: 'Main',
		existingCompositionIds: ['Main'],
		metadata: {width: 1280, height: 720, fps: 30, durationInFrames: 60},
	};
	await enqueueStudioSourceMutation(
		'/api/precompose-jsx-nodes',
		{...request, mode: 'edit', name: null},
		() =>
			Promise.resolve({
				success: true,
				canPrecompose: true,
				nodePathMutation: null,
			}),
	);
	await replay('undo', () =>
		Promise.resolve({success: true, nodePathMutation: null}),
	);
	const [entry] = getSourceHistoryView().redo;
	expect(entry).toBeDefined();

	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const check = enqueueStudioSourceMutation(
		'/api/precompose-jsx-nodes',
		{...request, mode: 'check'},
		async () => {
			await held;
			return {success: true, canPrecompose: true, nodePathMutation: null};
		},
	);
	const pendingView = getSourceHistoryView();
	const redone = replay('redo', () =>
		Promise.resolve({success: true, nodePathMutation: null}),
	);
	release();
	expect(pendingView.undo).toHaveLength(0);
	expect(pendingView.redo.map(({id}) => id)).toEqual([entry.id]);
	await Promise.all([check, redone]);
	expect(getSourceHistoryView().undo.map(({id}) => id)).toEqual([entry.id]);
	expect(getSourceHistoryView().redo).toHaveLength(0);
});
