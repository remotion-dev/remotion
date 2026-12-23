import {afterEach, expect, test} from 'bun:test';
import {
	Internals,
	type InteractivitySchema,
	type SequencePropsSubscriptionKey,
	type TSequence,
} from 'remotion';
import {projectEffectSequence} from '../helpers/optimistic-effect-projection';

const nodePath: SequencePropsSubscriptionKey = {
	absolutePath: '/project/src/Comp.tsx',
	nodePath: ['body', 0],
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
};

const brightness = {
	type: 'test/brightness',
	label: 'Brightness',
	backend: '2d' as const,
	documentationLink: null,
	schema: {
		amount: {type: 'number', default: 1, hiddenFromList: false},
	} satisfies InteractivitySchema,
	calculateKey: JSON.stringify,
	setup: () => null,
	apply: () => undefined,
	cleanup: () => undefined,
	validateParams: () => undefined,
};

const makeSequence = (effects: TSequence['effects']) =>
	({
		effects,
		effectRuntimeValues: [],
	}) as unknown as TSequence;

afterEach(() => {
	Internals.OptimisticEffects.clear();
});

test('restores a layer copy effects after a sibling copy reconciles the shared nodePath to empty', () => {
	const firstOwner = {};
	const secondOwner = {};
	const firstSequence = makeSequence([brightness]);

	// Frame 5: first copy registers [brightness], second copy registers after it.
	Internals.OptimisticEffects.getItems(nodePath, [brightness]);
	Internals.OptimisticEffects.reconcile(nodePath, [brightness], firstOwner);
	Internals.OptimisticEffects.reconcile(nodePath, [], secondOwner);

	// Frame 50: first copy unmounts; second copy (no effects) takes over and reconciles to [].
	Internals.OptimisticEffects.releaseReconcileOwner(
		Internals.OptimisticEffects.keyForNode(nodePath),
		firstOwner,
	);
	Internals.OptimisticEffects.reconcile(nodePath, [], secondOwner);
	expect(Internals.OptimisticEffects.getItems(nodePath, null)).toEqual([]);

	// Frame 5 again: remounted first copy reconciles after the sibling and restores the entry.
	const remountedFirstOwner = {};
	Internals.OptimisticEffects.reconcile(
		nodePath,
		[brightness],
		remountedFirstOwner,
	);
	const snapshotItems = Internals.OptimisticEffects.get(nodePath)?.items ?? [];
	expect(snapshotItems.map((item) => item.definition)).toEqual([brightness]);
	expect(
		projectEffectSequence(firstSequence, nodePath, snapshotItems).effects,
	).toEqual([brightness]);
});

test('still projects pending optimistic operations over sequence effects', () => {
	Internals.OptimisticEffects.getItems(nodePath, [brightness]);
	Internals.OptimisticEffects.begin({
		nodePath,
		definitions: [brightness],
		action: {
			type: 'delete',
			ids: [Internals.OptimisticEffects.getItems(nodePath, null)[0].id],
		},
	});

	expect(
		projectEffectSequence(makeSequence([brightness]), nodePath, null).effects,
	).toEqual([]);
});
