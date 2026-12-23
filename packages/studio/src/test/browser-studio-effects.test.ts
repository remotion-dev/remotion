import {afterEach, expect, test} from 'bun:test';
import type {BrowserStudioEffectOperations} from '@remotion/studio-shared';
import {
	addEffect,
	deleteEffects,
	duplicateEffects,
	pasteEffects,
	reorderEffect,
	saveEffectProps,
	saveMultipleEffectProps,
} from '../components/effect-operations-api';
import {canUseEffectOperations} from '../helpers/browser-studio-operations';
import {makeBrowserStudioOperations} from './make-browser-studio-operations';

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
	globalThis,
	'window',
);

afterEach(() => {
	if (originalWindowDescriptor) {
		Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
		return;
	}

	Reflect.deleteProperty(globalThis, 'window');
});

test('routes effect mutations through the explicit remotion.new capability', async () => {
	const calls: string[] = [];
	const effects: BrowserStudioEffectOperations = {
		addEffect: (request) => {
			calls.push(`add:${request.effectName}`);
			return Promise.resolve({
				success: true,
				nodePathMutation: {
					mutationId: 'add-effect',
					files: [],
					timelineSelection: null,
				},
				insertedEffect: {
					effectIndex: request.sequenceNodePath.effectKeys.length,
					nodePath: request.sequenceNodePath.nodePath,
				},
			});
		},
		deleteEffects: (request) => {
			calls.push(`delete:${request.length}`);
			return Promise.resolve({success: true, nodePathMutation: null});
		},
		duplicateEffects: (request) => {
			calls.push(`duplicate:${request.length}`);
			return Promise.resolve({
				success: true,
				nodePathMutation: {
					mutationId: 'duplicate-effects',
					files: [],
					timelineSelection: null,
				},
				duplicatedEffects: request.map((effect) => ({
					absolutePath: effect.fileName,
					nodePath: effect.sequenceNodePath.nodePath,
					effectIndex: effect.effectIndex + 1,
				})),
			});
		},
		pasteEffects: (request) => {
			calls.push(`paste:${request.effects.length}`);
			return Promise.resolve({success: true, nodePathMutation: null});
		},
		reorderEffect: (request) => {
			calls.push(`reorder:${request.fromIndices.join(',')}:${request.toIndex}`);
			return Promise.resolve({success: true, nodePathMutation: null});
		},
		saveEffectProps: (request) => {
			calls.push(`save:${request.key}`);
			return Promise.resolve({
				canUpdate: true,
				sequenceNodePath: request.sequenceNodePath,
				nodePathMutation: null,
				callee: 'brightness',
				importPath: '@remotion/effects/brightness',
				hasUnlistedParams: false,
				effectIndex: request.effectIndex,
				props: {},
			});
		},
		saveMultipleEffectProps: (request) => {
			calls.push(`save-multiple:${request.edits.length}`);
			return Promise.resolve({results: [], nodePathMutation: null});
		},
	};
	Object.defineProperty(globalThis, 'window', {
		configurable: true,
		value: {
			remotion_browserStudio: makeBrowserStudioOperations({effects}),
			remotion_isReadOnlyStudio: true,
		},
	});
	const nodePath = {
		absolutePath: '/project/src/Comp.tsx',
		nodePath: ['program', 'body', 1],
		sequenceKeys: [],
		effectKeys: [['amount']],
		videoConfigValues: null,
	};
	const schema = {
		amount: {type: 'number' as const, default: 1, hiddenFromList: false},
	};

	expect(canUseEffectOperations()).toBe(true);
	await addEffect({
		wrapInHtmlInCanvas: null,
		fileName: 'src/Comp.tsx',
		sequenceNodePath: nodePath,
		effectName: 'brightness',
		effectImportPath: '@remotion/effects/brightness',
		effectConfig: {amount: 1},
		clientId: 'browser-studio',
	});
	await duplicateEffects([
		{
			fileName: 'src/Comp.tsx',
			sequenceNodePath: nodePath,
			effectIndex: 0,
		},
	]);
	await reorderEffect({
		fileName: 'src/Comp.tsx',
		sequenceNodePath: nodePath,
		fromIndices: [0],
		toIndex: 1,
		clientId: 'browser-studio',
	});
	await saveEffectProps({
		type: 'value',
		fileName: 'src/Comp.tsx',
		sequenceNodePath: nodePath,
		effectIndex: 0,
		key: 'amount',
		value: '0.5',
		defaultValue: '1',
		schema,
		clientId: 'browser-studio',
	});
	await saveMultipleEffectProps({
		edits: [],
		clientId: 'browser-studio',
		actionLabel: 'Update effect props',
	});
	await pasteEffects({
		targetFileName: 'src/Comp.tsx',
		targetSequenceNodePath: nodePath,
		type: 'effects-additive',
		effects: [],
		clientId: 'browser-studio',
		insertAtIndices: null,
	});
	await deleteEffects([
		{
			type: 'single-effect',
			fileName: 'src/Comp.tsx',
			sequenceNodePath: nodePath,
			effectIndex: 0,
		},
	]);

	expect(calls).toEqual([
		'add:brightness',
		'duplicate:1',
		'reorder:0:1',
		'save:amount',
		'save-multiple:0',
		'paste:0',
		'delete:1',
	]);
});
