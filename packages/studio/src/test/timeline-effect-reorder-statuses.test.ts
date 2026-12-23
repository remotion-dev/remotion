import {afterEach, expect, test} from 'bun:test';
import {
	getTimelineEffectReorderSelection,
	type EditorSelectionItem,
} from '@remotion/sdk';
import {
	Internals,
	type CanUpdateEffectPropsResponse,
	type CanUpdateSequencePropsResponse,
	type InteractivitySchema,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
} from 'remotion';
import {isEffectKnownUneditable} from '../helpers/optimistic-effect-projection';

const nodePath: SequencePropsSubscriptionKey = {
	absolutePath: '/project/src/Comp.tsx',
	nodePath: ['body', 0],
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
};
const definition = {
	type: 'test/exposure',
	label: 'Exposure',
	backend: '2d' as const,
	documentationLink: null,
	schema: {
		stops: {type: 'number', default: 0, hiddenFromList: false},
	} satisfies InteractivitySchema,
	calculateKey: JSON.stringify,
	setup: () => null,
	apply: () => undefined,
	cleanup: () => undefined,
	validateParams: () => undefined,
};
const editable = (effectIndex: number): CanUpdateEffectPropsResponse => ({
	canUpdate: true,
	effectIndex,
	callee: 'exposure',
	importPath: '@remotion/effects/exposure',
	hasUnlistedParams: false,
	props: {
		stops: {
			status: 'static',
			codeValue: 1,
			keyframeDisplayOffsetAdjustment: null,
		},
	},
});
const propStatusesFor = (
	effects: CanUpdateEffectPropsResponse[],
): PropStatuses => {
	const status: CanUpdateSequencePropsResponse = {
		canUpdate: true,
		props: {},
		durationDependentKeyframes: null,
		effectsSource: 'editable',
		effects,
	};
	return {[Internals.makeSequencePropsSubscriptionKey(nodePath)]: status};
};

const effectItem = (
	i: number,
): Extract<EditorSelectionItem, {type: 'sequence-effect'}> => ({
	type: 'sequence-effect',
	nodePathInfo: {
		sequenceSubscriptionKey: nodePath,
		auxiliaryKeys: [],
		index: 0,
		numberOfSequencesWithThisNodePath: 1,
		supportsEffects: true,
	},
	i,
});
const dragAll = (propStatuses: PropStatuses, count: number) =>
	getTimelineEffectReorderSelection({
		draggedItem: effectItem(0),
		selectedItems: new Array(count).fill(null).map((_, i) => effectItem(i)),
		effects: new Array(count).fill(null).map((_, effectIndex) => ({
			canReorder: !isEffectKnownUneditable({
				propStatuses,
				nodePath,
				effectIndex,
			}),
		})),
	});

afterEach(() => Internals.OptimisticEffects.clear());

test('dragging effects together with a copy that is still being saved', () => {
	const items = Internals.OptimisticEffects.getItems(nodePath, [
		definition,
		definition,
	]);
	Internals.OptimisticEffects.begin({
		nodePath,
		definitions: [definition, definition],
		action: {type: 'duplicate', ids: [items[0].id]},
	});
	expect(dragAll(propStatusesFor([editable(0), editable(1)]), 3)).toEqual([
		0, 1, 2,
	]);
});

test('dragging effects together with one whose status is not known', () => {
	expect(dragAll(propStatusesFor([editable(0)]), 2)).toEqual([0, 1]);
});

test('dragging effects together with one that is known to be uneditable', () => {
	expect(
		dragAll(
			propStatusesFor([
				editable(0),
				{canUpdate: false, effectIndex: 1, reason: 'computed'},
			]),
			2,
		),
	).toBe(null);
});
