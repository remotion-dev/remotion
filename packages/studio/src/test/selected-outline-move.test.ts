import {expect, test} from 'bun:test';
import type {
	EditorSequencePropChange,
	SequenceNodePathInfo,
} from '@remotion/sdk';
import type {InteractivitySchema, SequencePropsSubscriptionKey} from 'remotion';
import {
	canStartSelectedOutlineMove,
	getSelectedOutlineMoveSaveRequest,
	getSelectedOutlineRotationActionLabel,
} from '../components/selected-outline-move';

const schema = {
	'style.translate': {type: 'translate', default: '0px 0px'},
} satisfies InteractivitySchema;

const makeNodePath = (name: string): SequencePropsSubscriptionKey => ({
	absolutePath: '/project/src/Comp.tsx',
	nodePath: ['body', name],
	sequenceKeys: ['style.translate'],
	effectKeys: [],
	videoConfigValues: null,
});

const makeChange = (
	name: string,
	defaultValue: string | null,
): EditorSequencePropChange => ({
	type: 'static',
	nodePathInfo: {
		sequenceSubscriptionKey: makeNodePath(name),
		auxiliaryKeys: [],
		index: 0,
		numberOfSequencesWithThisNodePath: 1,
		supportsEffects: true,
	} satisfies SequenceNodePathInfo,
	key: 'style.translate',
	value: '1px 2px',
	schema,
	defaultValue,
});

test('a move becomes one save request', () => {
	const moved = {...makeNodePath('b'), nodePath: ['body', 'moved']};
	const {nodePathInfo} = makeChange('c', null);
	const base = {
		fileName: '/project/src/Comp.tsx',
		fieldKey: 'style.translate',
		value: '1px 2px',
		schema,
	};
	expect(
		getSelectedOutlineMoveSaveRequest({
			changes: [
				makeChange('a', '0px 0px'),
				{
					type: 'keyframe',
					nodePathInfo,
					key: 'style.translate',
					value: '1px 2px',
					schema,
					frame: 20,
				},
				makeChange('b', null),
			],
			getNodePath: (nodePath) =>
				nodePath.nodePath[1] === 'b' ? moved : nodePath,
		}),
	).toEqual({
		changes: [
			{...base, nodePath: makeNodePath('a'), defaultValue: '"0px 0px"'},
			{...base, nodePath: moved, defaultValue: null},
		],
		addedKeyframes: [{...base, nodePath: makeNodePath('c'), sourceFrame: 20}],
	});
});

test('nothing is saved if the source of one layer is gone', () => {
	expect(
		getSelectedOutlineMoveSaveRequest({
			changes: [makeChange('a', null), makeChange('b', null)],
			getNodePath: (nodePath) =>
				nodePath.nodePath[1] === 'b' ? null : nodePath,
		}),
	).toBe(null);
});

test('a position that is not in pixels still starts a move', () => {
	for (const [reasons, canStart] of [
		[[], false],
		[['computed', 'status-unknown'], false],
		[['computed', 'not-in-pixels'], true],
		[['computed', null], true],
	] as const) {
		expect(canStartSelectedOutlineMove({layers: [], reasons})).toBe(canStart);
	}
});

test('a rotation of several layers has its own undo label', () => {
	expect(getSelectedOutlineRotationActionLabel(1)).toBe('Rotate sequence');
	expect(getSelectedOutlineRotationActionLabel(2)).toBe(
		'Rotate selected sequences',
	);
});
