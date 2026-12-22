import {afterEach, expect, test} from 'bun:test';
import {act, cleanup, render} from '@testing-library/react';
import {
	Internals,
	type CanUpdateSequencePropsResponse,
	type EffectsSource,
	type SequencePropsSubscriptionKey,
} from 'remotion';
import {useEffectsSource} from '../helpers/get-effects-source';

afterEach(cleanup);

const makeNodePath = (index: number): SequencePropsSubscriptionKey => ({
	absolutePath: '/project/src/Comp.tsx',
	nodePath: ['body', index],
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
});
const ownNodePath = makeNodePath(0);
const ownKey = Internals.makeSequencePropsSubscriptionKey(ownNodePath);
const otherKey = Internals.makeSequencePropsSubscriptionKey(makeNodePath(1));

const status = (
	effectsSource: EffectsSource,
	opacity: number,
): CanUpdateSequencePropsResponse => ({
	canUpdate: true,
	props: {
		opacity: {
			status: 'static',
			codeValue: opacity,
			keyframeDisplayOffsetAdjustment: null,
		},
	},
	durationDependentKeyframes: null,
	effectsSource,
	effects: [],
});

test('a layer rerenders only when its own effects source changes', () => {
	const statuses = new Map<string, CanUpdateSequencePropsResponse>([
		[ownKey, status('editable', 1)],
		[otherKey, status('editable', 1)],
	]);
	const listeners = new Map<string | null, Set<() => void>>();
	const store = {
		subscribe: (key: string | null, listener: () => void) => {
			const set = listeners.get(key) ?? new Set();
			set.add(listener);
			listeners.set(key, set);
			return () => set.delete(listener);
		},
		getSnapshot: (key: string | null) =>
			key === null ? null : (statuses.get(key) ?? null),
	};
	const setStatus = (key: string, next: CanUpdateSequencePropsResponse) =>
		act(() => {
			statuses.set(key, next);
			for (const listener of listeners.get(key) ?? []) listener();
		});

	const seen: (EffectsSource | null)[] = [];
	const Row = () => {
		seen.push(useEffectsSource(ownNodePath));
		return null;
	};

	render(
		<Internals.VisualModePropStatusesSubscriptionContext.Provider value={store}>
			<Row />
		</Internals.VisualModePropStatusesSubscriptionContext.Provider>,
	);
	expect(seen).toEqual(['editable']);

	setStatus(otherKey, status('overridden-by-spread', 0.5));
	setStatus(ownKey, status('editable', 0.5));
	expect(seen).toEqual(['editable']);

	setStatus(ownKey, status('overridden-by-spread', 0.5));
	expect(seen).toEqual(['editable', 'overridden-by-spread']);
});
