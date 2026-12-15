import type React from 'react';
import {useState} from 'react';
import type {
	OverrideIdToNodePaths,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {createTimelineCalculator} from './calculate-timeline';
import type {
	SequenceNodePathInfo,
	TimelineTrackData,
} from './get-timeline-sequence-sort-key';
import {createEditorHoverController, type EditorHoverController} from './hover';
import type {EditorOptimisticValue} from './optimistic-value';
import {
	createEditorSelectionController,
	type EditorSelectionController,
} from './selection';
import {
	remapEditorSelection,
	remapOverrideIdToNodePaths,
	type EditorSequenceNodePathRemapping,
} from './sequence-node-path-remapping';

type VisualModeSetters = React.ContextType<
	typeof Internals.VisualModeSettersContext
>;

export type EditorOptimisticValuesController = {
	/** Preview a prop value on the mounted sequence without changing the source. */
	readonly set: (
		nodePathInfo: SequenceNodePathInfo,
		key: string,
		value: EditorOptimisticValue,
	) => void;
	/** Remove every optimistic value of the sequence. */
	readonly clear: (nodePathInfo: SequenceNodePathInfo) => void;
};

export type EditorController = {
	readonly timeline: {
		readonly getSnapshot: () => readonly TimelineTrackData[];
		readonly getSequences: () => readonly TSequence[];
		readonly subscribe: (listener: () => void) => () => void;
	};
	readonly selection: EditorSelectionController;
	readonly hover: EditorHoverController;
	readonly optimisticValues: EditorOptimisticValuesController;
	/**
	 * Map `track.sequence.controls.overrideId` values to the source nodes the
	 * sequences were mounted from. Populates `nodePathInfo` on the timeline.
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
	let timelineSnapshot: readonly TimelineTrackData[] = [];
	let sequences: TSequence[] = [];
	let nodePaths: OverrideIdToNodePaths = {};
	let visualModeSetters: VisualModeSetters | null = null;
	let remote: EditorControllerRemote | null = null;
	// One entry per source edit: the remappings of an edit must not be chained
	// with each other, only with those of earlier edits.
	let queuedRemappings: (readonly EditorSequenceNodePathRemapping[])[] = [];
	const timelineListeners = new Set<() => void>();
	const nodePathListeners = new Set<() => void>();

	const updateTimelineSnapshot = (
		nextSnapshot: readonly TimelineTrackData[],
	) => {
		timelineSnapshot = nextSnapshot;
		for (const listener of timelineListeners) {
			listener();
		}
	};

	const recalculateTimeline = () => {
		updateTimelineSnapshot(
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

		recalculateTimeline();
	};

	const selection = createEditorSelectionController();
	const hover = createEditorHoverController();
	const remapSequenceNodePaths = (
		remappings: readonly EditorSequenceNodePathRemapping[],
	) => {
		if (remappings.length === 0) {
			return;
		}

		const nextNodePaths = remapOverrideIdToNodePaths(nodePaths, remappings);
		if (nextNodePaths !== null) {
			setNodePaths(nextNodePaths);
		}

		const nextSelection = remapEditorSelection(
			selection.getSnapshot(),
			remappings,
		);
		if (nextSelection !== null) {
			selection.setSnapshot(nextSelection);
		}

		// Hover keys embed node paths; the pointer restores it on the next move.
		hover.clear(null);
	};

	const controller: EditorController = {
		timeline: {
			getSnapshot: () => timelineSnapshot,
			getSequences: () => sequences,
			subscribe: (listener) => {
				timelineListeners.add(listener);
				return () => timelineListeners.delete(listener);
			},
		},
		selection,
		hover,
		optimisticValues: {
			set: (nodePathInfo, key, value) => {
				if (remote) {
					remote.setOptimisticValue(nodePathInfo, key, value);
					return;
				}

				visualModeSetters?.setDragOverrides(
					nodePathInfo.sequenceSubscriptionKey,
					key,
					value,
				);
			},
			clear: (nodePathInfo) => {
				if (remote) {
					remote.clearOptimisticValues(nodePathInfo);
					return;
				}

				visualModeSetters?.clearDragOverrides(
					nodePathInfo.sequenceSubscriptionKey,
				);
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
			recalculateTimeline();
		},
		clear: () => {
			sequences = [];
			updateTimelineSnapshot([]);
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
