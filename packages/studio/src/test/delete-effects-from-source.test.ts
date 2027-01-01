import {afterAll, expect, test} from 'bun:test';
import type {SequencePropsSubscriptionKey} from 'remotion';
import {deleteEffectsFromSource} from '../components/Timeline/delete-effects-from-source';

const previousReadOnly = window.remotion_isReadOnlyStudio;
const previousFetch = globalThis.fetch;

afterAll(() => {
	window.remotion_isReadOnlyStudio = previousReadOnly;
	globalThis.fetch = previousFetch;
});

const key: SequencePropsSubscriptionKey = {
	absolutePath: '/project/src/Comp.tsx',
	nodePath: ['body', 0],
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
};

const selectEffect = (i: number) => ({
	type: 'sequence-effect' as const,
	nodePathInfo: {
		sequenceSubscriptionKey: key,
		auxiliaryKeys: ['effects', String(i)],
		index: 0,
		numberOfSequencesWithThisNodePath: 1,
		supportsEffects: true,
	},
	i,
});

test('Deleting effects reports why nothing was deleted', async () => {
	const fetchCalls: unknown[] = [];
	globalThis.fetch = ((input, init) => {
		fetchCalls.push({input, body: init?.body ?? null});
		return Promise.resolve({
			json: () => Promise.resolve({success: true, data: {success: true}}),
		} as Response);
	}) as typeof fetch;
	const getEffects = () => [{canDelete: false}, {canDelete: true}];

	window.remotion_isReadOnlyStudio = false;
	expect(await deleteEffectsFromSource([], getEffects, null)).toEqual({
		status: 'error',
		reason: 'No effects were selected',
	});
	expect(
		await deleteEffectsFromSource([selectEffect(0)], getEffects, null),
	).toEqual({
		status: 'error',
		reason: 'The effect source is unavailable for deletion.',
	});
	expect(fetchCalls).toEqual([]);

	expect(
		await deleteEffectsFromSource([selectEffect(1)], getEffects, null),
	).toEqual({status: 'success'});
	expect(fetchCalls).toEqual([
		{
			input: '/api/delete-effect',
			body: JSON.stringify([
				{
					type: 'single-effect',
					fileName: '/project/src/Comp.tsx',
					sequenceNodePath: key,
					effectIndex: 1,
				},
			]),
		},
	]);

	window.remotion_isReadOnlyStudio = true;
	expect(
		await deleteEffectsFromSource([selectEffect(1)], getEffects, null),
	).toEqual({status: 'error', reason: 'Effect editing is unavailable'});
	expect(fetchCalls).toHaveLength(1);
});
