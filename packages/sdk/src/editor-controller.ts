import type React from 'react';
import {useState} from 'react';
import type {
	DragOverrideValue,
	OverrideIdToNodePaths,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {createTimelineCalculator} from './calculate-timeline';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {createEditorHoverController, type EditorHoverController} from './hover';
import type {EditorOptimisticValue} from './optimistic-value';
import {
	createEditorSelectionController,
	type EditorSelectionController,
} from './selection';
import {
	findRemapping,
	remapEditorSelection,
	remapOverrideIdToNodePaths,
	type EditorSequenceNodePathRemapping,
} from './sequence-node-path-remapping';

type VisualModeSetters = React.ContextType<
	typeof Internals.VisualModeSettersContext
>;

export type EditorOptimisticValuesSetOptions = {
	readonly nodePathInfo: SequenceNodePathInfo;
	/** The position in the `effects` array if `key` is a parameter of an effect, `null` for a prop of the element. */
	readonly effectIndex: number | null;
	readonly key: string;
	readonly value: EditorOptimisticValue;
};

export type EditorOptimisticValuesController = {
	/** Preview a prop value on the mounted sequence without changing the source. */
	readonly set: (options: EditorOptimisticValuesSetOptions) => void;
	/** Remove every optimistic value of the sequence, including those of its effects. */
	readonly clear: (nodePathInfo: SequenceNodePathInfo) => void;
};

export type EditorController = {
	readonly layers: {
		readonly getSnapshot: () => readonly EditorLayer[];
		readonly getSequences: () => readonly TSequence[];
		readonly subscribe: (listener: () => void) => () => void;
	};
	readonly selection: EditorSelectionController;
	readonly hover: EditorHoverController;
	readonly optimisticValues: EditorOptimisticValuesController;
	/**
	 * Map `layer.sequence.controls.overrideId` values to the source nodes the
	 * sequences were mounted from. Populates `nodePathInfo` on each layer.
	 */
	readonly setSequenceNodePaths: (
		nodePaths: Record<string, SequencePropsSubscriptionKey>,
	) => void;
	/**
	 * Queue the `nodePathRemappings` of a source edit. They are applied when
	 * the next Fast Refresh update starts, immediately before React commits the
	 * refreshed tree, so registered node paths and the selection never pair the
	 * new elements with the old paths.
	 */
	readonly queueSequenceNodePathRemappings: (
		remappings: readonly EditorSequenceNodePathRemapping[],
	) => void;
	/**
	 * Apply the remappings of one source edit to the registered node paths and
	 * the selection right away, for hosts that swap the mounted tree themselves.
	 */
	readonly remapSequenceNodePaths: (
		remappings: readonly EditorSequenceNodePathRemapping[],
	) => void;
};

/** Where a controller without a canvas sends what only the canvas can apply. */
export type EditorControllerRemote = {
	readonly setOptimisticValue: EditorOptimisticValuesController['set'];
	readonly clearOptimisticValues: EditorOptimisticValuesController['clear'];
	readonly queueRemappings: EditorController['queueSequenceNodePathRemappings'];
	readonly remap: EditorController['remapSequenceNodePaths'];
};

type EditorControllerInternals = {
	readonly setRemote: (remote: EditorControllerRemote | null) => void;
	readonly setSequences: (sequences: TSequence[]) => void;
	readonly clear: () => void;
	readonly nodePaths: {
		readonly getSnapshot: () => OverrideIdToNodePaths;
		readonly subscribe: (listener: () => void) => () => void;
	};
	readonly setVisualModeSetters: (setters: VisualModeSetters | null) => void;
	readonly commitQueuedSequenceNodePathRemappings: () => void;
};

const controllerInternals = new WeakMap<
	EditorController,
	EditorControllerInternals
>();

const nodePathsAreEqual = (
	previous: OverrideIdToNodePaths,
	next: OverrideIdToNodePaths,
): boolean => {
	const previousIds = Object.keys(previous);
	if (previousIds.length !== Object.keys(next).length) {
		return false;
	}

	return previousIds.every((overrideId) => {
		const previousNodePath = previous[overrideId];
		const nextNodePath = next[overrideId];
		return (
			nextNodePath !== undefined &&
			Internals.makeSequencePropsSubscriptionKey(previousNodePath) ===
				Internals.makeSequencePropsSubscriptionKey(nextNodePath)
		);
	});
};

export const createEditorController = (): EditorController => {
	const calculateTimeline = createTimelineCalculator();
	let layersSnapshot: readonly EditorLayer[] = [];
	let sequences: TSequence[] = [];
	let nodePaths: OverrideIdToNodePaths = {};
	let visualModeSetters: VisualModeSetters | null = null;
	let remote: EditorControllerRemote | null = null;
	// One entry per source edit: the remappings of an edit must not be chained
	// with each other, only with those of earlier edits.
	let queuedRemappings: (readonly EditorSequenceNodePathRemapping[])[] = [];
	// The nodes that have optimistic values, which are not always registered.
	// `effectKeys` can be empty, so a node path does not say how many effects
	// there are to clear.
	const previewedNodes = new Map<
		string,
		{
			readonly key: SequencePropsSubscriptionKey;
			readonly effectIndexes: Set<number>;
		}
	>();
	const layersListeners = new Set<() => void>();
	const nodePathListeners = new Set<() => void>();

	const updateLayersSnapshot = (nextSnapshot: readonly EditorLayer[]) => {
		layersSnapshot = nextSnapshot;
		for (const listener of layersListeners) {
			listener();
		}
	};

	const recalculateLayers = () => {
		updateLayersSnapshot(
			calculateTimeline({
				sequences,
				overrideIdsToNodePaths: nodePaths,
			}).tracks,
		);
	};

	const setNodePaths = (nextNodePaths: OverrideIdToNodePaths) => {
		nodePaths = nextNodePaths;
		for (const listener of nodePathListeners) {
			listener();
		}

		recalculateLayers();
	};

	const selection = createEditorSelectionController();
	const hover = createEditorHoverController();
	const remapSequenceNodePaths = (
		remappings: readonly EditorSequenceNodePathRemapping[],
	) => {
		if (remappings.length === 0) {
			return;
		}

		const moves = new Map<
			string,
			{
				readonly from: SequencePropsSubscriptionKey;
				readonly to: SequencePropsSubscriptionKey | null;
			}
		>();
		for (const key of [
			...Object.values(nodePaths),
			...[...previewedNodes.values()].map((node) => node.key),
		]) {
			const remapping = findRemapping(key, remappings);
			if (
				remapping === null ||
				JSON.stringify(remapping.newNodePath) === JSON.stringify(key.nodePath)
			) {
				continue;
			}

			moves.set(Internals.makeSequencePropsSubscriptionKey(key), {
				from: key,
				to:
					remapping.newNodePath === null
						? null
						: {...key, nodePath: remapping.newNodePath},
			});
		}

		if (visualModeSetters !== null && moves.size > 0) {
			const moved = new Map<string, Record<string, DragOverrideValue>>();
			const movedEffects = new Map<string, Set<number>>();
			for (const fromKey of moves.keys()) {
				const node = previewedNodes.get(fromKey);
				if (node !== undefined) {
					movedEffects.set(fromKey, node.effectIndexes);
					previewedNodes.delete(fromKey);
				}
			}

			for (const [fromKey, {to}] of moves) {
				const effectIndexes = movedEffects.get(fromKey);
				if (to === null || effectIndexes === undefined) continue;
				const toKey = Internals.makeSequencePropsSubscriptionKey(to);
				previewedNodes.set(toKey, {
					key: previewedNodes.get(toKey)?.key ?? to,
					effectIndexes: new Set([
						...(previewedNodes.get(toKey)?.effectIndexes ?? []),
						...effectIndexes,
					]),
				});
			}

			visualModeSetters.updateDragOverridesBatch([
				...[...moves].map(([fromKey, {from}]) => ({
					nodePath: from,
					update: (current: Readonly<Record<string, DragOverrideValue>>) => {
						moved.set(fromKey, current);
						return {};
					},
				})),
				...[...moves].flatMap(([fromKey, {to}]) =>
					to === null
						? []
						: [
								{
									nodePath: to,
									update: (
										current: Readonly<Record<string, DragOverrideValue>>,
									) => ({...current, ...moved.get(fromKey)}),
								},
							],
				),
			]);
			const effectMoves = [...moves].flatMap(([fromKey, {from, to}]) =>
				[...(movedEffects.get(fromKey) ?? [])].map((effectIndex) => ({
					fromKey: `${fromKey}\0${effectIndex}`,
					from,
					to,
					effectIndex,
				})),
			);
			visualModeSetters.updateEffectDragOverridesBatch([
				...effectMoves.map(({fromKey, from, effectIndex}) => ({
					nodePath: from,
					effectIndex,
					update: (current: Readonly<Record<string, DragOverrideValue>>) => {
						moved.set(fromKey, current);
						return {};
					},
				})),
				...effectMoves.flatMap(({fromKey, to, effectIndex}) =>
					to === null
						? []
						: [
								{
									nodePath: to,
									effectIndex,
									update: (
										current: Readonly<Record<string, DragOverrideValue>>,
									) => ({...current, ...moved.get(fromKey)}),
								},
							],
				),
			]);
		}

		const nextNodePaths = remapOverrideIdToNodePaths(nodePaths, remappings);
		if (nextNodePaths !== null) {
			setNodePaths(nextNodePaths);
		}

		const currentSelection = selection.getSnapshot();
		const nextSelection = remapEditorSelection({
			selection: currentSelection,
			edits: [{nodePathRemappings: remappings}],
		});
		if (nextSelection !== currentSelection) {
			selection.setSnapshot(nextSelection);
		}

		// Hover keys embed node paths; the pointer restores it on the next move.
		hover.clear(null);
	};

	const controller: EditorController = {
		layers: {
			getSnapshot: () => layersSnapshot,
			getSequences: () => sequences,
			subscribe: (listener) => {
				layersListeners.add(listener);
				return () => layersListeners.delete(listener);
			},
		},
		selection,
		hover,
		optimisticValues: {
			set: (options) => {
				if (remote) {
					remote.setOptimisticValue(options);
					return;
				}

				const {nodePathInfo, effectIndex, key, value} = options;
				const nodePath = nodePathInfo.sequenceSubscriptionKey;
				const nodeKey = Internals.makeSequencePropsSubscriptionKey(nodePath);
				const node = previewedNodes.get(nodeKey) ?? {
					key: nodePath,
					effectIndexes: new Set<number>(),
				};
				previewedNodes.set(nodeKey, node);
				if (effectIndex === null) {
					visualModeSetters?.setDragOverrides(nodePath, key, value);
					return;
				}

				node.effectIndexes.add(effectIndex);
				visualModeSetters?.setEffectDragOverrides(
					nodePath,
					effectIndex,
					key,
					value,
				);
			},
			clear: (nodePathInfo) => {
				if (remote) {
					remote.clearOptimisticValues(nodePathInfo);
					return;
				}

				const nodePath = nodePathInfo.sequenceSubscriptionKey;
				visualModeSetters?.clearDragOverrides(nodePath);
				const nodeKey = Internals.makeSequencePropsSubscriptionKey(nodePath);
				for (const effectIndex of previewedNodes.get(nodeKey)?.effectIndexes ??
					[]) {
					visualModeSetters?.clearEffectDragOverrides(nodePath, effectIndex);
				}

				previewedNodes.delete(nodeKey);
			},
		},
		setSequenceNodePaths: (nextNodePaths) => {
			if (nodePathsAreEqual(nodePaths, nextNodePaths)) {
				return;
			}

			setNodePaths({...nextNodePaths});
		},
		queueSequenceNodePathRemappings: (remappings) => {
			if (remote) {
				remote.queueRemappings(remappings);
				return;
			}

			if (remappings.length > 0) {
				queuedRemappings.push(remappings);
			}
		},
		remapSequenceNodePaths: (remappings) => {
			if (remote) {
				remote.remap(remappings);
				return;
			}

			remapSequenceNodePaths(remappings);
		},
	};

	controllerInternals.set(controller, {
		setRemote: (nextRemote) => {
			remote = nextRemote;
		},
		setSequences: (nextSequences) => {
			sequences = nextSequences;
			recalculateLayers();
		},
		clear: () => {
			sequences = [];
			updateLayersSnapshot([]);
			controller.hover.clear(null);
		},
		nodePaths: {
			getSnapshot: () => nodePaths,
			subscribe: (listener) => {
				nodePathListeners.add(listener);
				return () => nodePathListeners.delete(listener);
			},
		},
		setVisualModeSetters: (setters) => {
			visualModeSetters = setters;
		},
		commitQueuedSequenceNodePathRemappings: () => {
			const pending = queuedRemappings;
			queuedRemappings = [];
			for (const remappings of pending) {
				remapSequenceNodePaths(remappings);
			}
		},
	});

	return controller;
};

export const useEditorController = (): EditorController => {
	const [controller] = useState(createEditorController);
	return controller;
};

export const getEditorControllerInternals = (
	controller: EditorController,
): EditorControllerInternals => {
	const internals = controllerInternals.get(controller);
	if (!internals) {
		throw new Error('Invalid editor controller');
	}

	return internals;
};
