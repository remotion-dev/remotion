import {
	REACT_REFRESH_STARTED_EVENT,
	REACT_REFRESH_FINISHED_EVENT,
	type EventSourceEvent,
	type SequenceNodePathMutation,
} from '@remotion/studio-shared';
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import {flushSync} from 'react-dom';
import type {
	OverrideIdToNodePaths,
	SequenceNodePath,
	SequencePropsStatusRemapping,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';
import {FastRefreshContext} from '../../fast-refresh-context';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {markDuplicationSelectionMutationsApplied} from '../../helpers/duplicated-element-selection';
import {subscribeToExternalSourceChanges} from '../../helpers/external-source-changes';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {clearOptimisticEffectHistoryIfIdle} from '../../helpers/optimistic-effect-mutations';
import {
	reconcileOptimisticEffectPropStatuses,
	clearIdleOptimisticEffectPropStatuses,
} from '../../helpers/optimistic-effect-props';
import {subscribeToPreviewServerEvents} from '../../helpers/preview-server-events';
import {normalizeSourceFileName} from '../../helpers/rebase-source-request';
import {remapOptimisticEffects} from '../../helpers/remap-optimistic-effects';
import {
	getInstalledSequenceNodePathMutationId,
	getPendingSequenceNodePathMutations,
	subscribeToInstalledMutationBuild,
	subscribeToSequenceNodePathMutations,
	takePendingSequenceNodePathMutations,
} from '../../helpers/sequence-node-path-mutations';
import {acceptSequencePropsSourceVersion} from '../../helpers/sequence-props-source-version';
import {
	reconcileCanvasDragPreviewStatuses,
	resetCanvasDragPreviews,
	remapCanvasDragPreviews,
} from '../canvas-drag-preview';
import {ExpandedTracksSetterContext} from '../ExpandedTracksProvider';
import {deepEqual} from '../RenderModal/SchemaEditor/deep-equal';
import {
	hasSequencePropsFromEffectEdit,
	invalidateSequencePropsLocations,
	refreshSequencePropsSubscription,
	retryCancelledSequencePropsUpdates,
} from './sequence-props-subscription-store';
import {useTimelineSelection} from './TimelineSelection';

type TimelineObserver = {
	readonly nodes: OverrideIdToNodePaths;
	readonly remap: (
		mutations: SequenceNodePathMutation[],
		onlyWithoutFastRefresh: boolean,
		refreshing: boolean,
	) => SequencePropsStatusRemapping[];
};

type MountedTimelines = Set<React.RefObject<TimelineObserver>>;
const TimelinesContext = createContext<MountedTimelines | null>(null);

export const SequencePropsProvider: React.FC<{
	readonly children: React.ReactNode;
}> = ({children}) => {
	const [timelines] = useState<MountedTimelines>(() => new Set());
	return (
		<TimelinesContext.Provider value={timelines}>
			{children}
			{isStudioInteractivityEnabled() ? (
				<SourceUpdates timelines={timelines} />
			) : null}
		</TimelinesContext.Provider>
	);
};

const SourceUpdates = ({timelines}: {readonly timelines: MountedTimelines}) => {
	const getMountedNodes = useCallback(
		() =>
			Array.from(timelines).flatMap((timeline) =>
				Object.entries(timeline.current.nodes),
			),
		[timelines],
	);
	const {subscribeToEvent} = useContext(StudioServerConnectionCtx);
	const visualModeSetters = useContext(Internals.VisualModeSettersContext);
	const {setPropStatuses, setPropStatusesBatch, updateDragOverrides} =
		visualModeSetters;
	const fastRefreshes = useContext(FastRefreshContext);
	const [fastRefreshStarts, setFastRefreshStarts] = useState(0);
	const [sourceOnlyMutations, setSourceOnlyMutations] = useState(0);
	const lastRefresh = useRef<{started: number; completed: number} | null>(null);
	const effectRefreshInProgress = useRef(false);
	const effectMutationsToSettle = useRef<string[]>([]);
	useEffect(
		() =>
			subscribeToSequenceNodePathMutations((mutation) => {
				if (mutation.applyWithoutFastRefresh) {
					setSourceOnlyMutations((count) => count + 1);
					return;
				}

				for (const file of mutation.files) {
					const positions = new Map<string, {line: number; column: number}>();
					for (const {sourceLocations} of file.remappings) {
						if (!sourceLocations?.before || !sourceLocations.after) continue;
						const {before, after} = sourceLocations;
						if (before.line !== after.line || before.column !== after.column)
							positions.set(`${before.line}:${before.column}`, after);
					}

					if (positions.size === 0) continue;
					const seen = new Set<string>();
					const updates: Array<
						Parameters<typeof setPropStatusesBatch>[0][number]
					> = [];
					for (const [, nodePath] of getMountedNodes()) {
						if (nodePath.absolutePath !== file.absolutePath) continue;
						const key = Internals.makeSequencePropsSubscriptionKey(nodePath);
						if (seen.has(key)) continue;
						seen.add(key);
						updates.push({
							nodePath,
							update: (previous) => {
								if (!previous?.canUpdate || !previous.sourceLocation)
									return previous;
								const {line, column} = previous.sourceLocation;
								const next = positions.get(`${line}:${column}`);
								return next ? {...previous, sourceLocation: next} : previous;
							},
						});
					}

					setPropStatusesBatch(updates);
				}
			}),
		[getMountedNodes, setPropStatusesBatch],
	);
	useEffect(() => {
		const finishEffectRefresh = (refreshed: boolean) => {
			effectRefreshInProgress.current = false;
			refreshSequencePropsSubscription(null, {type: 'refresh-finished'});
			if (refreshed && effectMutationsToSettle.current.length === 0) {
				clearIdleOptimisticEffectPropStatuses();
				clearOptimisticEffectHistoryIfIdle();
			}

			Internals.OptimisticEffects.settle(effectMutationsToSettle.current);
			effectMutationsToSettle.current = [];
		};

		let refreshedBuild: string | null = null;
		const handleReactRefreshStarted = () => {
			effectRefreshInProgress.current = true;
			// The bundler also runs its own refresh after the one that installed a
			// build. The source is the same then, so kept subscriptions stay kept.
			const build =
				typeof __webpack_hash__ === 'string' ? __webpack_hash__ : null;
			refreshSequencePropsSubscription(null, {
				type: 'refresh-start',
				mutationId: getInstalledSequenceNodePathMutationId(),
				sameBuild: build !== null && build === refreshedBuild,
			});
			refreshedBuild = build;
			invalidateSequencePropsLocations();
			// Studio edits say which nodes they move, replace or delete. Every other
			// node of an edited file is still at its path, wherever its line is now,
			// and keeps its subscription. A refresh may install intermediate builds
			// before their mutation receipt can settle, so a node that was edited in
			// place is only read again after settlement.
			const editedFiles = new Set<string>();
			const editedInPlace = new Set<string>();
			const replaced = new Set<string>();
			for (const mutation of getPendingSequenceNodePathMutations()) {
				for (const file of mutation.files) {
					editedFiles.add(file.absolutePath);
					for (const remapping of file.remappings) {
						const before = JSON.stringify([
							file.absolutePath,
							remapping.oldNodePath,
						]);
						const after = JSON.stringify([
							file.absolutePath,
							remapping.newNodePath,
						]);
						if (
							before !== after ||
							(remapping.oldJsxName !== undefined &&
								remapping.newJsxName !== undefined &&
								remapping.oldJsxName !== remapping.newJsxName)
						) {
							replaced.add(before);
							replaced.add(after);
						} else if (!mutation.applyWithoutFastRefresh)
							editedInPlace.add(before);
					}
				}
			}

			for (const [overrideId, node] of getMountedNodes()) {
				const key = JSON.stringify([node.absolutePath, node.nodePath]);
				if (editedFiles.has(node.absolutePath) && !replaced.has(key))
					refreshSequencePropsSubscription(overrideId, {
						type: 'keep',
						updated: editedInPlace.has(key),
					});
			}

			Internals.OptimisticEffects.startRefresh();
			// Apply source-node remappings immediately before React commits the
			// refreshed tree. This keeps the old tree paired with the old statuses
			// and the new tree paired with the remapped statuses in the same task.
			flushSync(() => {
				setFastRefreshStarts((starts) => starts + 1);
			});
			// An update without refreshed React roots emits no finished event.
			queueMicrotask(() => {
				if (effectRefreshInProgress.current) finishEffectRefresh(false);
			});
		};

		window.addEventListener(
			REACT_REFRESH_STARTED_EVENT,
			handleReactRefreshStarted,
		);
		const handleReactRefreshFinished = () => finishEffectRefresh(true);
		window.addEventListener(
			REACT_REFRESH_FINISHED_EVENT,
			handleReactRefreshFinished,
		);
		const unsubscribe = subscribeToInstalledMutationBuild(() => {
			setFastRefreshStarts((starts) => starts + 1);
		});
		return () => {
			unsubscribe();
			window.removeEventListener(
				REACT_REFRESH_FINISHED_EVENT,
				handleReactRefreshFinished,
			);
			window.removeEventListener(
				REACT_REFRESH_STARTED_EVENT,
				handleReactRefreshStarted,
			);
		};
	}, [getMountedNodes]);
	useEffect(
		() =>
			subscribeToPreviewServerEvents((event) => {
				if (event.type === 'init')
					resetCanvasDragPreviews(visualModeSetters, {
						type: 'session',
						sessionId: event.sourceVersionSessionId,
					});
			}),
		[visualModeSetters],
	);
	useEffect(
		() =>
			subscribeToExternalSourceChanges((file) => {
				resetCanvasDragPreviews(visualModeSetters, {type: 'file', file});
				invalidateSequencePropsLocations();
				for (const [overrideId, node] of getMountedNodes()) {
					if (normalizeSourceFileName(node.absolutePath, '') === file) {
						// The watcher can report a change after React has already
						// refreshed. Only React's refresh events can pause source reads.
						refreshSequencePropsSubscription(overrideId, {
							type: 'source',
							nodePath: null,
						});
					}
				}
			}),
		[getMountedNodes, visualModeSetters],
	);
	useEffect(() => {
		const handleEvent = (event: EventSourceEvent) => {
			if (event.type !== 'sequence-props-updated') {
				return;
			}

			if (
				!acceptSequencePropsSourceVersion(
					updateDragOverrides,
					event.nodePath,
					event.sourceVersion,
				)
			)
				return;

			// Every save re-sends all subscribed nodes of the file. Keep unchanged
			// statuses so their consumers do not rerender.
			const result = reconcileCanvasDragPreviewStatuses(
				updateDragOverrides,
				event.nodePath,
				event.result,
			);
			setPropStatuses(event.nodePath, (prev) =>
				deepEqual(prev, result) ? prev : result,
			);
			reconcileOptimisticEffectPropStatuses(event.nodePath, result);
		};

		return subscribeToEvent('sequence-props-updated', handleEvent);
	}, [setPropStatuses, subscribeToEvent, updateDragOverrides]);

	useLayoutEffect(() => {
		const onlyWithoutFastRefresh =
			lastRefresh.current?.started === fastRefreshStarts &&
			lastRefresh.current.completed === fastRefreshes;
		lastRefresh.current = {
			started: fastRefreshStarts,
			completed: fastRefreshes,
		};
		const {mutations: settled, changes: mutations} =
			takePendingSequenceNodePathMutations(onlyWithoutFastRefresh);
		if (settled.length === 0) {
			return;
		}

		// Edited source gives locations another meaning, with or without a new
		// build, and lets the reads go ahead that waited for these edits.
		invalidateSequencePropsLocations();
		retryCancelledSequencePropsUpdates();
		effectMutationsToSettle.current.push(
			...settled.map((mutation) => mutation.mutationId),
		);
		if (!effectRefreshInProgress.current) {
			Internals.OptimisticEffects.settle(effectMutationsToSettle.current);
			effectMutationsToSettle.current = [];
		}

		markDuplicationSelectionMutationsApplied(settled, fastRefreshes);
		if (mutations.length === 0) return;

		for (const mutation of mutations) remapOptimisticEffects(mutation);

		remapCanvasDragPreviews(visualModeSetters, mutations);
		const remappings = Array.from(timelines).flatMap((timeline) =>
			timeline.current.remap(
				mutations,
				onlyWithoutFastRefresh,
				effectRefreshInProgress.current,
			),
		);
		visualModeSetters.remapPropStatuses(remappings);
	}, [
		fastRefreshes,
		fastRefreshStarts,
		sourceOnlyMutations,
		timelines,
		visualModeSetters,
	]);

	return null;
};

export const SequencePropsObserver = ({
	remapCollapsedLayers,
}: {
	readonly remapCollapsedLayers: (
		mutations: SequenceNodePathMutation[],
	) => void;
}) => {
	const timelines = useContext(TimelinesContext)!;
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {overrideIdToNodePathMappings} = useContext(
		Internals.OverrideIdsToNodePathsGettersContext,
	);
	const {setOverrideIdToNodePath} = useContext(
		Internals.OverrideIdsToNodePathsSettersContext,
	);
	const {migrateExpandedTracksForSubscriptionKey} = useContext(
		ExpandedTracksSetterContext,
	);
	const {remapSelectionNodePaths} = useTimelineSelection();

	const remap: TimelineObserver['remap'] = (
		mutations,
		onlyWithoutFastRefresh,
		refreshing,
	) => {
		remapSelectionNodePaths(mutations);
		remapCollapsedLayers(mutations);

		// Each edit can remap many siblings. Index paths once before matching
		// them against every mounted override ID.
		const indexedMutations = mutations.map((mutation) =>
			mutation.files.map((file) => {
				const byOldPath = new Map<string, (typeof file.remappings)[number]>();
				const byNewPath = new Map<string, (typeof file.remappings)[number]>();
				const insertedPaths = new Set<string>();
				const updatedPaths = new Set<string>();
				for (const remapping of file.remappings) {
					const oldPath =
						remapping.oldNodePath === null
							? null
							: JSON.stringify(remapping.oldNodePath);
					const newPath =
						remapping.newNodePath === null
							? null
							: JSON.stringify(remapping.newNodePath);

					// Preserve the first match when multiple remappings share a path.
					if (oldPath !== null && !byOldPath.has(oldPath)) {
						byOldPath.set(oldPath, remapping);
					}

					if (newPath !== null && !byNewPath.has(newPath)) {
						byNewPath.set(newPath, remapping);
					}

					if (oldPath === null && newPath !== null) {
						insertedPaths.add(newPath);
					}

					if (oldPath !== null && oldPath === newPath) {
						updatedPaths.add(oldPath);
					}
				}

				return {
					absolutePath: file.absolutePath,
					mutationId: mutation.mutationId,
					applyWithoutFastRefresh: mutation.applyWithoutFastRefresh ?? false,
					byOldPath,
					byNewPath,
					insertedPaths,
					updatedPaths,
				};
			}),
		);

		const statusRemappings: SequencePropsStatusRemapping[] = [];
		const overrideUpdates: Array<{
			overrideId: string;
			nodePath: SequencePropsSubscriptionKey | null;
		}> = [];
		const unmountingOverrideIds = new Set<string>();
		const overrideIdsToRefresh = new Map<string, SequenceNodePath | null>();

		for (const [overrideId, previousNodePath] of Object.entries(
			overrideIdToNodePathMappings,
		)) {
			let {nodePath} = previousNodePath;
			let sourceLocation: {line: number; column: number} | null = null;
			let wasRemapped = false;
			let wasDeleted = false;
			let runtimeNodePathExists = true;
			let runtimeNodePathNeedsRefresh = false;
			let invalidateStatus = false;
			let updateMutationId: string | null = null;
			let structuralRefresh = false;
			const previousNodePathString = JSON.stringify(previousNodePath.nodePath);

			for (const files of indexedMutations) {
				for (const file of files) {
					if (file.absolutePath !== previousNodePath.absolutePath) {
						continue;
					}

					// Source nodes and React's runtime instances can move independently.
					// Override IDs follow runtime instances, which may be reused when the
					// same JSX component takes over an old path. A different component remounts,
					// so move the old mapping with its source node and resubscribe instead.
					const runtimeNodePathSource = file.byOldPath.get(
						previousNodePathString,
					);
					const runtimeNodePathDestination = file.byNewPath.get(
						previousNodePathString,
					);
					const replacementComponentMatches =
						runtimeNodePathSource?.oldJsxName === undefined ||
						runtimeNodePathDestination?.newJsxName === undefined ||
						runtimeNodePathSource.oldJsxName ===
							runtimeNodePathDestination.newJsxName;
					const runtimeNodePathWasInserted = file.insertedPaths.has(
						previousNodePathString,
					);
					const runtimeNodePathWasUpdated = file.updatedPaths.has(
						previousNodePathString,
					);
					// The edit left the node at its path as the same component. Its
					// subscription stays and reads the changed node.
					const updatedInPlace =
						!file.applyWithoutFastRefresh &&
						runtimeNodePathSource !== undefined &&
						runtimeNodePathSource === runtimeNodePathDestination &&
						!runtimeNodePathWasInserted &&
						replacementComponentMatches;
					if (updatedInPlace) updateMutationId = file.mutationId;
					else if (
						!file.applyWithoutFastRefresh &&
						(runtimeNodePathWasUpdated || runtimeNodePathWasInserted)
					)
						structuralRefresh = true;
					if (runtimeNodePathSource) {
						runtimeNodePathExists = Boolean(
							runtimeNodePathDestination && replacementComponentMatches,
						);
						runtimeNodePathNeedsRefresh =
							runtimeNodePathExists &&
							(runtimeNodePathWasInserted ||
								(runtimeNodePathWasUpdated && !updatedInPlace));
					} else if (runtimeNodePathDestination) {
						runtimeNodePathExists = true;
						runtimeNodePathNeedsRefresh =
							runtimeNodePathWasInserted || runtimeNodePathWasUpdated;
					}

					// A status from before the edit would override the new props, unless
					// the edit itself returns the new status.
					if (
						!file.applyWithoutFastRefresh &&
						runtimeNodePathExists &&
						(runtimeNodePathWasInserted || runtimeNodePathWasUpdated) &&
						!(
							updatedInPlace &&
							hasSequencePropsFromEffectEdit(previousNodePath, file.mutationId)
						)
					) {
						invalidateStatus = true;
					}

					if (wasDeleted) {
						continue;
					}

					const remapping = file.byOldPath.get(JSON.stringify(nodePath));
					if (!remapping) {
						continue;
					}

					wasRemapped = true;
					sourceLocation = remapping.sourceLocations?.after ?? null;
					if (remapping.newNodePath === null) {
						wasDeleted = true;
						continue;
					}

					nodePath = remapping.newNodePath;
				}
			}

			if (!wasRemapped) {
				continue;
			}

			const nextNodePath = wasDeleted ? null : {...previousNodePath, nodePath};
			const nodePathChanged =
				JSON.stringify(nodePath) !== previousNodePathString;
			const previousStatusKey =
				Internals.makeSequencePropsSubscriptionKey(previousNodePath);
			const previousStatus = propStatusesRef.current[previousStatusKey] ?? null;
			let result = nodePathChanged ? null : previousStatus;
			if (
				sourceLocation &&
				previousStatus?.canUpdate &&
				(!nodePathChanged || !runtimeNodePathExists)
			) {
				result = {...previousStatus, sourceLocation};
			}

			statusRemappings.push({
				previousNodePath,
				nodePath: nextNodePath,
				result: invalidateStatus ? null : result,
			});

			overrideUpdates.push({
				overrideId,
				nodePath: runtimeNodePathExists ? previousNodePath : nextNodePath,
			});
			// Without Fast Refresh, React re-renders nothing and unmounts no one.
			if (!runtimeNodePathExists && !onlyWithoutFastRefresh)
				unmountingOverrideIds.add(overrideId);
			if (
				updateMutationId &&
				!structuralRefresh &&
				!nodePathChanged &&
				!wasDeleted &&
				runtimeNodePathExists
			) {
				refreshSequencePropsSubscription(overrideId, {
					type: 'update',
					mutationId: updateMutationId,
					refreshing,
				});
			} else if (
				runtimeNodePathNeedsRefresh ||
				(!wasDeleted &&
					(updateMutationId !== null ||
						nodePathChanged ||
						!runtimeNodePathExists))
			) {
				overrideIdsToRefresh.set(
					overrideId,
					onlyWithoutFastRefresh
						? (nextNodePath ?? previousNodePath).nodePath
						: null,
				);
			}
		}

		// An instance that React unmounts follows its node until then, unless an
		// instance that React keeps already renders that node. Two instances of
		// one node would each reconcile their own effects into it, forever.
		const nodeKey = ({absolutePath, nodePath}: SequencePropsSubscriptionKey) =>
			JSON.stringify([absolutePath, nodePath]);
		const keptNodes = new Set(
			Object.entries(overrideIdToNodePathMappings)
				.filter(([overrideId]) => !unmountingOverrideIds.has(overrideId))
				.map(([, nodePath]) => nodeKey(nodePath)),
		);
		for (const event of overrideUpdates) {
			if (
				event.nodePath &&
				unmountingOverrideIds.has(event.overrideId) &&
				keptNodes.has(nodeKey(event.nodePath))
			) {
				event.nodePath = null;
				overrideIdsToRefresh.set(event.overrideId, null);
			}

			setOverrideIdToNodePath(event.overrideId, event.nodePath);
		}

		for (const [overrideId, nodePath] of overrideIdsToRefresh) {
			refreshSequencePropsSubscription(overrideId, {
				type: 'source',
				nodePath,
			});
		}

		for (const event of statusRemappings) {
			if (event.nodePath === null) {
				continue;
			}

			migrateExpandedTracksForSubscriptionKey(
				event.previousNodePath,
				event.nodePath,
			);
		}

		return statusRemappings;
	};

	const observer = useRef<TimelineObserver>({
		nodes: overrideIdToNodePathMappings,
		remap,
	});
	useLayoutEffect(() => {
		observer.current = {nodes: overrideIdToNodePathMappings, remap};
	});
	useLayoutEffect(() => {
		timelines.add(observer);
		return () => {
			timelines.delete(observer);
		};
	}, [timelines]);
	return null;
};
