import {expect, test} from 'bun:test';
import type {SequenceNodePath, SequencePropsSubscriptionKey} from 'remotion';
import {getCanvasControllerInternals} from '../canvas-controller';
import {
	createCanvasController,
	type CanvasController,
	type CanvasSelectionItem,
	type SequenceNodePathInfo,
} from '../index';

const file = '/src/Composition.tsx';
const otherFile = '/src/Other.tsx';

const path = (index: number): SequenceNodePath => [
	'children',
	index,
	'openingElement',
];

const key = (
	filePath: string,
	nodePath: SequenceNodePath,
): SequencePropsSubscriptionKey => ({
	absolutePath: filePath,
	nodePath,
	sequenceKeys: [],
	effectKeys: [],
	videoConfigValues: null,
});

const info = (
	filePath: string,
	nodePath: SequenceNodePath,
): SequenceNodePathInfo => ({
	sequenceSubscriptionKey: key(filePath, nodePath),
	auxiliaryKeys: [],
	index: 0,
	numberOfSequencesWithThisNodePath: 1,
	supportsEffects: true,
});

const item = (
	filePath: string,
	nodePath: SequenceNodePath,
): CanvasSelectionItem => ({
	type: 'sequence',
	nodePathInfo: info(filePath, nodePath),
});

const selectedPaths = (controller: CanvasController) =>
	controller.selection.getSnapshot().selectedItems.map((selected) => {
		if (selected.type === 'guide') {
			throw new Error('Unexpected guide');
		}

		const {absolutePath, nodePath} =
			selected.nodePathInfo.sequenceSubscriptionKey;
		return `${absolutePath}:${nodePath[1]}`;
	});

const move = (from: number | null, to: number | null) => ({
	filePath: file,
	oldNodePath: from === null ? null : path(from),
	newNodePath: to === null ? null : path(to),
});

const recordOverrideClears = (controller: CanvasController) => {
	const cleared: SequenceNodePath[] = [];
	getCanvasControllerInternals(controller).setVisualModeSetters({
		setDragOverrides: () => undefined,
		clearDragOverrides: (nodePath: SequencePropsSubscriptionKey) => {
			cleared.push(nodePath.nodePath);
		},
	} as never);
	return cleared;
};

test('a node is followed through the queued changes, one change after another', () => {
	const controller = createCanvasController();
	controller.setMountedSourceVersion('a');
	const node = {filePath: file, nodePath: path(1)};
	expect(controller.getCurrentSequenceNodePath(node)).toEqual({
		type: 'ok',
		node,
	});

	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [move(1, 2), move(null, 1)],
		rewrittenFiles: [],
	});
	expect(controller.getCurrentSequenceNodePath(node)).toEqual({
		type: 'ok',
		node: {filePath: file, nodePath: path(2)},
	});

	controller.queueSourceChange({
		version: 'c',
		nodePathRemappings: [move(2, 0), move(0, 1), move(1, 2)],
		rewrittenFiles: [],
	});
	expect(controller.getCurrentSequenceNodePath(node)).toEqual({
		type: 'ok',
		node: {filePath: file, nodePath: path(0)},
	});

	controller.queueSourceChange({
		version: 'd',
		nodePathRemappings: [move(0, null)],
		rewrittenFiles: [],
	});
	expect(controller.getCurrentSequenceNodePath(node)).toEqual({
		type: 'removed',
	});
});

test('a node of a rewritten file is unknown until the preview caught up', () => {
	const controller = createCanvasController();
	controller.setMountedSourceVersion(1);
	controller.queueSourceChange({
		version: 2,
		nodePathRemappings: [move(0, 1)],
		rewrittenFiles: [],
	});
	controller.queueSourceChange({
		version: 3,
		nodePathRemappings: [],
		rewrittenFiles: [file],
	});
	expect(
		controller.getCurrentSequenceNodePath({filePath: file, nodePath: path(0)}),
	).toEqual({type: 'unknown'});
	const other = {filePath: otherFile, nodePath: path(0)};
	expect(controller.getCurrentSequenceNodePath(other)).toEqual({
		type: 'ok',
		node: other,
	});

	controller.setMountedSourceVersion(2);
	expect(
		controller.getCurrentSequenceNodePath({filePath: file, nodePath: path(1)}),
	).toEqual({type: 'unknown'});

	controller.setMountedSourceVersion(3);
	const node = {filePath: file, nodePath: path(1)};
	expect(controller.getCurrentSequenceNodePath(node)).toEqual({
		type: 'ok',
		node,
	});
});

test('mounting a version applies the changes up to it to node paths and selection', () => {
	const controller = createCanvasController();
	const internals = getCanvasControllerInternals(controller);
	controller.setMountedSourceVersion('a');
	controller.setSequenceNodePaths({
		x: key(file, path(0)),
		y: key(file, path(1)),
	});
	controller.selection.setSelectedItems([item(file, path(1))]);

	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [move(1, 2)],
		rewrittenFiles: [],
	});
	controller.queueSourceChange({
		version: 'c',
		nodePathRemappings: [move(2, 3)],
		rewrittenFiles: [],
	});
	expect(selectedPaths(controller)).toEqual([`${file}:1`]);

	controller.setMountedSourceVersion('b');
	expect(selectedPaths(controller)).toEqual([`${file}:2`]);
	expect(internals.nodePaths.getSnapshot().y.nodePath).toEqual(path(2));

	controller.setMountedSourceVersion('c');
	expect(selectedPaths(controller)).toEqual([`${file}:3`]);
	expect(internals.nodePaths.getSnapshot().y.nodePath).toEqual(path(3));
});

test('mounting the newest version directly applies every queued change', () => {
	const controller = createCanvasController();
	controller.setMountedSourceVersion('a');
	controller.selection.setSelectedItems([item(file, path(0))]);
	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [move(0, 1)],
		rewrittenFiles: [],
	});
	controller.queueSourceChange({
		version: 'c',
		nodePathRemappings: [move(1, 2)],
		rewrittenFiles: [],
	});
	controller.setMountedSourceVersion('c');
	expect(selectedPaths(controller)).toEqual([`${file}:2`]);
});

test('a removed node leaves the selection when the removal is mounted', () => {
	const controller = createCanvasController();
	controller.setMountedSourceVersion('a');
	controller.selection.setSelectedItems([
		item(file, path(0)),
		item(file, path(1)),
	]);
	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [move(0, null), move(1, 0)],
		rewrittenFiles: [],
	});
	controller.setMountedSourceVersion('b');
	expect(selectedPaths(controller)).toEqual([`${file}:0`]);
});

test('after a free rewrite, items stay selected while their node path is registered', () => {
	const controller = createCanvasController();
	controller.setMountedSourceVersion(1);
	controller.setSequenceNodePaths({
		x: key(file, path(0)),
		y: key(file, path(1)),
		z: key(otherFile, path(5)),
	});
	controller.selection.setSelectedItems([
		item(file, path(0)),
		item(file, path(1)),
		item(otherFile, path(7)),
	]);
	controller.queueSourceChange({
		version: 2,
		nodePathRemappings: [],
		rewrittenFiles: [file],
	});
	controller.setMountedSourceVersion(2);
	expect(selectedPaths(controller)).toHaveLength(3);

	controller.setSequenceNodePaths({x: key(file, path(0))});
	expect(selectedPaths(controller)).toEqual([`${file}:0`, `${otherFile}:7`]);

	controller.setSequenceNodePaths({
		x: key(file, path(0)),
		y: key(file, path(1)),
	});
	expect(selectedPaths(controller)).toEqual([
		`${file}:0`,
		`${file}:1`,
		`${otherFile}:7`,
	]);

	controller.setSequenceNodePaths({x: key(file, path(0))});
	controller.selection.setSelectedItems([item(file, path(0))]);
	controller.setSequenceNodePaths({
		x: key(file, path(0)),
		y: key(file, path(1)),
	});
	expect(selectedPaths(controller)).toEqual([`${file}:0`]);
});

test('remappings around a free rewrite are followed and confirmed by the registration', () => {
	const controller = createCanvasController();
	const internals = getCanvasControllerInternals(controller);
	controller.setMountedSourceVersion(1);
	controller.setSequenceNodePaths({x: key(file, path(0))});
	controller.selection.setSelectedItems([item(file, path(0))]);
	controller.queueSourceChange({
		version: 2,
		nodePathRemappings: [move(0, 4)],
		rewrittenFiles: [],
	});
	controller.queueSourceChange({
		version: 3,
		nodePathRemappings: [],
		rewrittenFiles: [file],
	});
	controller.setMountedSourceVersion(3);
	expect(internals.nodePaths.getSnapshot().x.nodePath).toEqual(path(4));
	expect(selectedPaths(controller)).toEqual([`${file}:4`]);
	controller.setSequenceNodePaths({x: key(file, path(3))});
	expect(selectedPaths(controller)).toEqual([]);
});

test('returning to a version restores the selection it was left with', () => {
	const controller = createCanvasController();
	controller.setMountedSourceVersion('a');
	const registered = {x: key(file, path(0)), y: key(file, path(1))};
	controller.setSequenceNodePaths(registered);
	controller.selection.setSelectedItems([item(file, path(0))]);

	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [move(0, 1), move(1, 0)],
		rewrittenFiles: [],
	});
	controller.setMountedSourceVersion('b');
	expect(selectedPaths(controller)).toEqual([`${file}:1`]);
	controller.selection.setSelectedItems([item(file, path(0))]);

	controller.queueSourceChange({
		version: 'a',
		nodePathRemappings: [],
		rewrittenFiles: [file],
	});
	expect(selectedPaths(controller)).toEqual([`${file}:0`]);
	controller.setMountedSourceVersion('a');
	controller.setSequenceNodePaths(registered);
	expect(selectedPaths(controller)).toEqual([`${file}:0`]);

	controller.selection.setSelectedItems([]);
	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [],
		rewrittenFiles: [file],
	});
	controller.setMountedSourceVersion('b');
	controller.setSequenceNodePaths(registered);
	expect(selectedPaths(controller)).toEqual([`${file}:0`]);

	controller.selection.setSelectedItems([item(file, path(1))]);
	controller.queueSourceChange({
		version: 'a',
		nodePathRemappings: [],
		rewrittenFiles: [file],
	});
	controller.setMountedSourceVersion('a');
	expect(selectedPaths(controller)).toEqual([]);
});

test('the selection that was left is the one before the changes that are not mounted', () => {
	const controller = createCanvasController();
	controller.setMountedSourceVersion('a');
	controller.selection.setSelectedItems([item(file, path(0))]);
	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [move(0, 3)],
		rewrittenFiles: [],
	});
	controller.queueSourceChange({
		version: 'c',
		nodePathRemappings: [],
		rewrittenFiles: [otherFile],
	});
	controller.setMountedSourceVersion('c');
	controller.selection.clear();
	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [],
		rewrittenFiles: [otherFile],
	});
	controller.setMountedSourceVersion('b');
	expect(selectedPaths(controller)).toEqual([`${file}:3`]);
});

test('a restored selection only keeps the nodes that are mounted', () => {
	const controller = createCanvasController();
	controller.setMountedSourceVersion('a');
	controller.selection.setSelectedItems([
		item(file, path(0)),
		item(otherFile, path(0)),
	]);
	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [],
		rewrittenFiles: [file],
	});
	controller.setMountedSourceVersion('b');
	controller.queueSourceChange({
		version: 'a',
		nodePathRemappings: [],
		rewrittenFiles: [file],
	});
	controller.setMountedSourceVersion('a');
	expect(selectedPaths(controller)).toHaveLength(2);
	controller.setSequenceNodePaths({x: key(file, path(0))});
	expect(selectedPaths(controller)).toEqual([`${file}:0`]);
});

test('a selection made while a version is pending wins over the restored one', () => {
	const controller = createCanvasController();
	controller.setMountedSourceVersion('a');
	controller.selection.setSelectedItems([item(file, path(0))]);
	controller.queueSourceChange({
		version: 'b',
		nodePathRemappings: [move(0, 1), move(1, 0)],
		rewrittenFiles: [],
	});
	controller.selection.setSelectedItems([item(file, path(1))]);
	controller.setMountedSourceVersion('b');
	expect(selectedPaths(controller)).toEqual([`${file}:0`]);
});

test('a version that was never queued keeps the queued changes', () => {
	const controller = createCanvasController();
	controller.selection.setSelectedItems([item(file, path(0))]);
	controller.queueSourceChange({
		version: 6,
		nodePathRemappings: [move(0, 1)],
		rewrittenFiles: [],
	});
	controller.setMountedSourceVersion(5);
	expect(selectedPaths(controller)).toEqual([`${file}:0`]);
	expect(
		controller.getCurrentSequenceNodePath({filePath: file, nodePath: path(0)}),
	).toEqual({type: 'ok', node: {filePath: file, nodePath: path(1)}});
	controller.setMountedSourceVersion(6);
	expect(selectedPaths(controller)).toEqual([`${file}:1`]);
});

test('an override is cleared when its version or a later one is mounted', () => {
	const controller = createCanvasController();
	const cleared = recordOverrideClears(controller);
	controller.setMountedSourceVersion(1);
	controller.queueSourceChange({
		version: 2,
		nodePathRemappings: [],
		rewrittenFiles: [],
	});
	controller.queueSourceChange({
		version: 3,
		nodePathRemappings: [],
		rewrittenFiles: [],
	});
	controller.queueSourceChange({
		version: 4,
		nodePathRemappings: [],
		rewrittenFiles: [],
	});
	controller.overrides.clearAtSourceVersion(info(file, path(0)), 2);
	controller.overrides.clearAtSourceVersion(info(file, path(1)), 4);
	expect(cleared).toEqual([]);

	controller.setMountedSourceVersion(3);
	expect(cleared).toEqual([path(0)]);
	controller.setMountedSourceVersion(4);
	expect(cleared).toEqual([path(0), path(1)]);
});

test('an override of a version that is not queued is cleared right away', () => {
	const controller = createCanvasController();
	const cleared = recordOverrideClears(controller);
	controller.setMountedSourceVersion(1);
	controller.overrides.clearAtSourceVersion(info(file, path(0)), 1);
	expect(cleared).toEqual([path(0)]);
});

test('previewing a sequence again keeps its override when the older edit is mounted', () => {
	const controller = createCanvasController();
	const cleared = recordOverrideClears(controller);
	controller.setMountedSourceVersion(1);
	controller.queueSourceChange({
		version: 2,
		nodePathRemappings: [],
		rewrittenFiles: [],
	});
	controller.overrides.clearAtSourceVersion(info(file, path(0)), 2);
	controller.overrides.set(info(file, path(0)), 'style.opacity', {
		type: 'static',
		value: 0.5,
	});
	controller.setMountedSourceVersion(2);
	expect(cleared).toEqual([]);
});
