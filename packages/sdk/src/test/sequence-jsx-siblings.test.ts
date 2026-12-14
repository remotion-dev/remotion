import {expect, test} from 'bun:test';
import type {SequencePropsSubscriptionKey} from 'remotion';
import {areEditorSequenceNodesJsxSiblings} from '../sequence-jsx-siblings';

type NodeKey = Pick<SequencePropsSubscriptionKey, 'absolutePath' | 'nodePath'>;

const child = (
	index: number,
	absolutePath: string = '/src/Comp.tsx',
): NodeKey => ({
	absolutePath,
	nodePath: ['body', 0, 'argument', 'children', index, 'openingElement'],
});

test('children of the same JSX element in the same file are siblings', () => {
	expect(areEditorSequenceNodesJsxSiblings(child(1), child(3))).toBe(true);
	expect(areEditorSequenceNodesJsxSiblings(child(3), child(1))).toBe(true);
	expect(areEditorSequenceNodesJsxSiblings(child(1), child(1))).toBe(true);
});

test('nodes in different files are not siblings', () => {
	expect(
		areEditorSequenceNodesJsxSiblings(child(1), child(3, '/src/Other.tsx')),
	).toBe(false);
});

test('nodes with different parents are not siblings', () => {
	expect(
		areEditorSequenceNodesJsxSiblings(child(1), {
			absolutePath: '/src/Comp.tsx',
			nodePath: ['body', 1, 'argument', 'children', 3, 'openingElement'],
		}),
	).toBe(false);
	expect(
		areEditorSequenceNodesJsxSiblings(child(1), {
			absolutePath: '/src/Comp.tsx',
			nodePath: [
				'body',
				0,
				'argument',
				'children',
				1,
				'children',
				0,
				'openingElement',
			],
		}),
	).toBe(false);
});

test('nodes that are not JSX children are not siblings', () => {
	const root: NodeKey = {
		absolutePath: '/src/Comp.tsx',
		nodePath: ['body', 0, 'argument', 'openingElement'],
	};
	const attribute: NodeKey = {
		absolutePath: '/src/Comp.tsx',
		nodePath: ['body', 0, 'argument', 'attributes', 1, 'openingElement'],
	};
	const withoutOpeningElement: NodeKey = {
		absolutePath: '/src/Comp.tsx',
		nodePath: ['body', 0, 'argument', 'children', 1, 'closingElement'],
	};
	const namedChild: NodeKey = {
		absolutePath: '/src/Comp.tsx',
		nodePath: ['body', 0, 'argument', 'children', 'first', 'openingElement'],
	};

	expect(areEditorSequenceNodesJsxSiblings(root, root)).toBe(false);
	expect(areEditorSequenceNodesJsxSiblings(attribute, attribute)).toBe(false);
	expect(
		areEditorSequenceNodesJsxSiblings(withoutOpeningElement, child(1)),
	).toBe(false);
	expect(
		areEditorSequenceNodesJsxSiblings(child(1), withoutOpeningElement),
	).toBe(false);
	expect(areEditorSequenceNodesJsxSiblings(namedChild, child(1))).toBe(false);
	expect(areEditorSequenceNodesJsxSiblings(child(1), namedChild)).toBe(false);
});
