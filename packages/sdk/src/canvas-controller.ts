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
	SequenceNodePathInfo,
	TimelineTrackData,
} from './get-timeline-sequence-sort-key';
import {createCanvasHoverController, type CanvasHoverController} from './hover';
import {
	createCanvasSelectionController,
	getCanvasSelectionItemKey,
	type CanvasSelectionController,
	type CanvasSelectionItem,
	type CanvasSelectionSnapshot,
} from './selection';
import {
	getCurrentSequenceNodePath,
	keepMountedCanvasSelection,
	remapCanvasSelection,
	remapOverrideIdToNodePaths,
	type CanvasCurrentSequenceNodePath,
	type CanvasSequenceNodePathRemapping,
	type CanvasSequenceNodeReference,
	type CanvasSourceChange,
	type CanvasSourceVersion,
} from './sequence-node-path-remapping';

type VisualModeSetters = React.ContextType<
	typeof Internals.VisualModeSettersContext
>;

export type CanvasOverridesController = {
	/** Preview a prop value on the mounted sequence without changing the source. */
	readonly set: (
		nodePathInfo: SequenceNodePathInfo,
		key: string,
		value: DragOverrideValue,
	) => void;
	/** Remove every override of the sequence. */
	readonly clear: (nodePathInfo: SequenceNodePathInfo) => void;
	/**
	 * Remove every override of the sequence once the preview shows `version`
	 * or a later one, so the previewed value stays until the source that holds
	 * it is mounted. Clears right away when no change to `version` is queued.
	 * Setting or clearing an override of the sequence cancels this.
	 */
	readonly clearAtSourceVersion: (
		nodePathInfo: SequenceNodePathInfo,
		version: CanvasSourceVersion,
	) => void;
};

export type CanvasController = {
	readonly timeline: {
		readonly getSnapshot: () => readonly TimelineTrackData[];
		readonly subscribe: (listener: () => void) => () => void;
	};
	readonly selection: CanvasSelectionController;
	readonly hover: CanvasHoverController;
	readonly overrides: CanvasOverridesController;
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
		remappings: readonly CanvasSequenceNodePathRemapping[],
	) => void;
	/**
	 * Apply the remappings of one source edit to the registered node paths and
	 * the selection right away, for hosts that swap the mounted tree themselves.
	 */
	readonly remapSequenceNodePaths: (
		remappings: readonly CanvasSequenceNodePathRemapping[],
	) => void;
	/**
	 * Tell the Canvas that the source changed while the preview still shows an
	 * older version. The change is kept until `setMountedSourceVersion()`
	 * reports that the preview caught up. Call it once per change, in order.
	 *
	 * The selection at the version that is left is remembered. When the source
	 * returns to a version, as after undo, name it like before to get its
	 * selection back once it is mounted.
	 */
	readonly queueSourceChange: (change: CanvasSourceChange) => void;
	/**
	 * Tell the Canvas which version the preview shows, when the Fast Refresh
	 * update of that version starts or right after swapping the mounted tree.
	 * The queued changes up to that version are applied to the registered node
	 * paths and the selection, and the overrides waiting for them are cleared.
	 * If the version is the newest one, its selection is restored unless the
	 * user selected something else in the meantime.
	 *
	 * Items in files that were rewritten without remappings stay selected
	 * while their node path is among those registered with
	 * `setSequenceNodePaths()`, so register the node paths again afterwards.
	 *
	 * A version that was never queued is taken for the one the queued changes
	 * started from.
	 */
	readonly setMountedSourceVersion: (version: CanvasSourceVersion) => void;
	/**
	 * Where a node that the preview shows is in the newest version of the
	 * source, for editing it before the preview caught up.
	 */
	readonly getCurrentSequenceNodePath: (
		node: CanvasSequenceNodeReference,
	) => CanvasCurrentSequenceNodePath;
};

const MAX_QUEUED_SOURCE_CHANGES = 500;
const MAX_REMEMBERED_SELECTIONS = 1000;

const selectionItemsAreEqual = (
	a: CanvasSelectionItem | null,
	b: CanvasSelectionItem | null,
) =>
	a === null || b === null
		? a === b
		: getCanvasSelectionItemKey(a) === getCanvasSelectionItemKey(b);

type CanvasControllerInternals = {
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
	CanvasController,
	CanvasControllerInternals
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

export const createCanvasController = (): CanvasController => {
	const calculateTimeline = createTimelineCalculator();
	let timelineSnapshot: readonly TimelineTrackData[] = [];
	let sequences: TSequence[] = [];
	let nodePaths: OverrideIdToNodePaths = {};
	let visualModeSetters: VisualModeSetters | null = null;
	// One entry per source edit: the remappings of an edit must not be chained
	// with each other, only with those of earlier edits.
	let queuedRemappings: (readonly CanvasSequenceNodePathRemapping[])[] = [];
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

	const selection = createCanvasSelectionController();
	const hover = createCanvasHoverController();

	let mountedSourceVersion: CanvasSourceVersion | null = null;
	let sourceChanges: CanvasSourceChange[] = [];
	const selectionsBySourceVersion = new Map<
		CanvasSourceVersion,
		CanvasSelectionSnapshot
	>();
	let pendingSelection: {
		readonly version: CanvasSourceVersion;
		readonly snapshot: CanvasSelectionSnapshot;
		readonly confirmEveryFile: boolean;
	} | null = null;
	let unconfirmedSelection: {
		readonly snapshot: CanvasSelectionSnapshot;
		readonly files: ReadonlySet<string> | null;
	} | null = null;
	let overrideClears: {
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly version: CanvasSourceVersion;
	}[] = [];
	let settingSelection = false;

	selection.subscribe(() => {
		if (!settingSelection) {
			pendingSelection = null;
			unconfirmedSelection = null;
		}
	});

	const setSelection = (snapshot: CanvasSelectionSnapshot) => {
		const previous = selection.getSnapshot();
		if (
			previous.selectedItems.length === snapshot.selectedItems.length &&
			previous.selectedItems.every((item, index) =>
				selectionItemsAreEqual(item, snapshot.selectedItems[index]),
			) &&
			selectionItemsAreEqual(previous.anchor, snapshot.anchor)
		) {
			return;
		}

		settingSelection = true;
		try {
			selection.setSnapshot(snapshot);
		} finally {
			settingSelection = false;
		}
	};

	const cancelOverrideClear = (nodePathInfo: SequenceNodePathInfo) => {
		const key = Internals.makeSequencePropsSubscriptionKey(
			nodePathInfo.sequenceSubscriptionKey,
		);
		overrideClears = overrideClears.filter(
			(entry) =>
				Internals.makeSequencePropsSubscriptionKey(
					entry.nodePathInfo.sequenceSubscriptionKey,
				) !== key,
		);
	};

	const remapSequenceNodePaths = (
		remappings: readonly CanvasSequenceNodePathRemapping[],
	) => {
		if (remappings.length === 0) {
			return;
		}

		const nextNodePaths = remapOverrideIdToNodePaths(nodePaths, remappings);
		if (nextNodePaths !== null) {
			setNodePaths(nextNodePaths);
		}

		const nextSelection = remapCanvasSelection(
			selection.getSnapshot(),
			remappings,
		);
		if (nextSelection !== null) {
			setSelection(nextSelection);
		}

		if (unconfirmedSelection !== null) {
			unconfirmedSelection = {
				snapshot:
					remapCanvasSelection(unconfirmedSelection.snapshot, remappings) ??
					unconfirmedSelection.snapshot,
				files: unconfirmedSelection.files,
			};
		}

		// Hover keys embed node paths; the pointer restores it on the next move.
		hover.clear(null);
	};

	const controller: CanvasController = {
		timeline: {
			getSnapshot: () => timelineSnapshot,
			subscribe: (listener) => {
				timelineListeners.add(listener);
				return () => timelineListeners.delete(listener);
			},
		},
		selection,
		hover,
		overrides: {
			set: (nodePathInfo, key, value) => {
				cancelOverrideClear(nodePathInfo);
				visualModeSetters?.setDragOverrides(
					nodePathInfo.sequenceSubscriptionKey,
					key,
					value,
				);
			},
			clear: (nodePathInfo) => {
				cancelOverrideClear(nodePathInfo);
				visualModeSetters?.clearDragOverrides(
					nodePathInfo.sequenceSubscriptionKey,
				);
			},
			clearAtSourceVersion: (nodePathInfo, version) => {
				cancelOverrideClear(nodePathInfo);
				if (sourceChanges.some((change) => change.version === version)) {
					overrideClears.push({nodePathInfo, version});
				} else {
					visualModeSetters?.clearDragOverrides(
						nodePathInfo.sequenceSubscriptionKey,
					);
				}
			},
		},
		setSequenceNodePaths: (nextNodePaths) => {
			if (!nodePathsAreEqual(nodePaths, nextNodePaths)) {
				setNodePaths({...nextNodePaths});
			}

			if (unconfirmedSelection !== null) {
				setSelection(
					keepMountedCanvasSelection({
						snapshot: unconfirmedSelection.snapshot,
						files: unconfirmedSelection.files,
						mountedNodePaths: nodePaths,
					}),
				);
			}
		},
		queueSequenceNodePathRemappings: (remappings) => {
			if (remappings.length > 0) {
				queuedRemappings.push(remappings);
			}
		},
		remapSequenceNodePaths,
		queueSourceChange: (change) => {
			let current = pendingSelection?.snapshot ?? null;
			if (current === null) {
				current = unconfirmedSelection?.snapshot ?? selection.getSnapshot();
				for (const {nodePathRemappings} of sourceChanges) {
					current =
						remapCanvasSelection(current, nodePathRemappings) ?? current;
				}
			}

			const currentVersion =
				sourceChanges.at(-1)?.version ?? mountedSourceVersion;
			if (currentVersion !== null) {
				selectionsBySourceVersion.delete(currentVersion);
				selectionsBySourceVersion.set(currentVersion, current);
				if (selectionsBySourceVersion.size > MAX_REMEMBERED_SELECTIONS) {
					const oldest = selectionsBySourceVersion.keys().next();
					if (!oldest.done) {
						selectionsBySourceVersion.delete(oldest.value);
					}
				}
			}

			const remembered = selectionsBySourceVersion.get(change.version);
			pendingSelection =
				remembered === undefined
					? {
							version: change.version,
							snapshot:
								remapCanvasSelection(current, change.nodePathRemappings) ??
								current,
							confirmEveryFile:
								pendingSelection?.confirmEveryFile ??
								(unconfirmedSelection !== null &&
									unconfirmedSelection.files === null),
						}
					: {
							version: change.version,
							snapshot: remembered,
							confirmEveryFile: true,
						};

			sourceChanges.push(change);
			if (sourceChanges.length > MAX_QUEUED_SOURCE_CHANGES) {
				const [oldest, next, ...rest] = sourceChanges;
				sourceChanges = [
					{
						version: next.version,
						nodePathRemappings: next.nodePathRemappings,
						rewrittenFiles: [
							...next.rewrittenFiles,
							...oldest.rewrittenFiles,
							...oldest.nodePathRemappings.map(({filePath}) => filePath),
						],
					},
					...rest,
				];
			}
		},
		setMountedSourceVersion: (version) => {
			const index = sourceChanges.findLastIndex(
				(change) => change.version === version,
			);
			const mounted = sourceChanges.slice(0, index + 1);
			sourceChanges = sourceChanges.slice(index + 1);
			mountedSourceVersion = version;
			const rewrittenFiles = new Set(
				mounted.flatMap((change) => change.rewrittenFiles),
			);
			for (const {nodePathRemappings} of mounted) {
				remapSequenceNodePaths(nodePathRemappings);
			}

			const restored =
				pendingSelection !== null && pendingSelection.version === version
					? pendingSelection
					: null;
			if (restored !== null || rewrittenFiles.size > 0) {
				const files =
					restored?.confirmEveryFile || unconfirmedSelection?.files === null
						? null
						: new Set([
								...(unconfirmedSelection?.files ?? []),
								...rewrittenFiles,
							]);
				const snapshot =
					restored?.snapshot ??
					unconfirmedSelection?.snapshot ??
					selection.getSnapshot();
				unconfirmedSelection =
					files !== null && files.size === 0 ? null : {snapshot, files};
				if (restored !== null) {
					pendingSelection = null;
					setSelection(snapshot);
				}
			}

			const queuedVersions = new Set(
				sourceChanges.map((change) => change.version),
			);
			overrideClears = overrideClears.filter((entry) => {
				if (queuedVersions.has(entry.version)) {
					return true;
				}

				visualModeSetters?.clearDragOverrides(
					entry.nodePathInfo.sequenceSubscriptionKey,
				);
				return false;
			});
		},
		getCurrentSequenceNodePath: (node) =>
			getCurrentSequenceNodePath(node, sourceChanges),
	};

	controllerInternals.set(controller, {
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

export const useCanvasController = (): CanvasController => {
	const [controller] = useState(createCanvasController);
	return controller;
};

export const getCanvasControllerInternals = (
	controller: CanvasController,
): CanvasControllerInternals => {
	const internals = controllerInternals.get(controller);
	if (!internals) {
		throw new Error('Invalid Canvas controller');
	}

	return internals;
};
